/**
 * Supabase Edge Function: an HTTP front door for the LLM manager.
 *
 * Deploy:   supabase functions deploy llm
 * Secrets:  supabase secrets set --env-file supabase/functions/.env
 * Local:    supabase functions serve llm
 *
 * Call it with POST and a JSON body. `action` picks the function:
 *
 *   { "action": "generate", "prompt": "Capital of France?" }
 *   { "action": "generate", "prompt": "Sam is 30", "options": { "format": "json", "schema": "{ \"name\": string }" } }
 *   { "action": "chat", "messages": [{ "role": "user", "content": "Hi" }] }
 *   { "action": "generateWith", "provider": "claude", "prompt": "Hi", "options": { "model": "claude-opus-5-5" } }
 *   { "action": "stream", "prompt": "Write a haiku" }          -> Server-Sent Events: data: {"text":"..."}
 *
 * From your app (supabase-js):
 *   const { data } = await supabase.functions.invoke("llm", { body: { action: "generate", prompt: "Hi" } });
 *
 * Callers must send a valid Supabase JWT (the default). Do not turn that off, or anyone
 * on the internet can spend your API credits.
 */
import {
  AllModelsFailedError,
  AllProvidersFailedError,
  chat,
  generate,
  generateWith,
  stream,
  type Message,
  type Provider,
} from "../_shared/llm/index.ts";

const PROVIDERS: Provider[] = ["claude", "openai", "gemini"];
const MAX_TOKENS_LIMIT = 4096;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

/** A mistake in the request, answered with HTTP 400. */
class BadRequest extends Error {}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  try {
    const body = await readBody(req);
    const options = readOptions(body.options, req.signal);

    switch (body.action) {
      case "generate":
        return json(await generate(readPrompt(body), options));
      case "chat":
        return json(await chat(readMessages(body), options));
      case "generateWith":
        return json(await generateWith(readProvider(body.provider), readPrompt(body), options));
      case "stream":
        return await sse(stream(body.messages ? readMessages(body) : readPrompt(body), options));
      default:
        throw new BadRequest(`Unknown action. Use one of: generate, chat, generateWith, stream.`);
    }
  } catch (e) {
    return errorResponse(e);
  }
});

/* ---------- request parsing ---------- */

type Body = Record<string, unknown> & { action?: string; options?: unknown };

async function readBody(req: Request): Promise<Body> {
  try {
    const body = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {}
  throw new BadRequest("Send a JSON object as the request body.");
}

function readPrompt(body: Body): string {
  if (typeof body.prompt !== "string" || !body.prompt.trim()) throw new BadRequest(`"prompt" must be a non-empty string.`);
  return body.prompt;
}

function readMessages(body: Body): Message[] {
  const list = body.messages;
  const valid =
    Array.isArray(list) &&
    list.length > 0 &&
    list.every(
      (m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string"
    );
  if (!valid) throw new BadRequest(`"messages" must be a non-empty array of { role: "user" | "assistant", content: string }.`);
  return list as Message[];
}

function readProvider(value: unknown): Provider {
  if (!PROVIDERS.includes(value as Provider)) throw new BadRequest(`"provider" must be one of: ${PROVIDERS.join(", ")}.`);
  return value as Provider;
}

/**
 * Only these options may come from the caller. Callbacks and anything else are dropped.
 * The request's own signal is attached, so a caller that disconnects cancels the LLM call.
 */
function readOptions(raw: unknown, signal: AbortSignal) {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const format = ["text", "markdown", "json"].includes(o.format as string) ? (o.format as "text" | "markdown" | "json") : undefined;
  const maxTokens = number(o.maxTokens);

  return {
    provider: PROVIDERS.includes(o.provider as Provider) ? (o.provider as Provider) : undefined,
    fallback: typeof o.fallback === "boolean" ? o.fallback : undefined,
    switchModels: typeof o.switchModels === "boolean" ? o.switchModels : undefined,
    model: text(o.model),
    system: text(o.system),
    temperature: number(o.temperature),
    // Capped so a caller cannot ask for an unlimited reply on your bill.
    maxTokens: maxTokens === undefined ? undefined : Math.min(Math.max(1, maxTokens), MAX_TOKENS_LIMIT),
    format,
    schema: typeof o.schema === "string" || (o.schema && typeof o.schema === "object") ? (o.schema as string | object) : undefined,
    signal,
  };
}

/* ---------- responses ---------- */

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, "content-type": "application/json" } });
}

/** Turn the chunk generator into a Server-Sent Events response. */
async function sse(chunks: AsyncGenerator<string>): Promise<Response> {
  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController, data: unknown, event?: string) =>
    controller.enqueue(encoder.encode(`${event ? `event: ${event}\n` : ""}data: ${JSON.stringify(data)}\n\n`));

  // Read the first chunk up front: if every provider fails before sending anything,
  // the caller gets a proper error status instead of an empty 200 stream.
  const first = await chunks.next();

  const body = new ReadableStream({
    async start(controller) {
      try {
        if (!first.done) send(controller, { text: first.value });
        for await (const text of chunks) send(controller, { text });
        send(controller, "[DONE]");
      } catch (e) {
        send(controller, { error: messageOf(e) }, "error");
      }
      controller.close();
    },
    cancel() {
      chunks.return(undefined);
    },
  });

  return new Response(body, {
    headers: { ...CORS, "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}

function errorResponse(e: unknown): Response {
  if (e instanceof BadRequest) return json({ error: e.message }, 400);
  // generateWith() with a model that is not in models.ts
  if (e instanceof Error && e.message.includes("is not listed for")) return json({ error: e.message }, 400);
  if (e instanceof AllProvidersFailedError) {
    return json({ error: "All providers failed.", attempts: e.attempts.map((a) => ({ provider: a.provider, error: a.error.message })) }, 502);
  }
  if (e instanceof AllModelsFailedError) {
    return json({ error: `All ${e.provider} models failed.`, attempts: e.attempts.map((a) => ({ model: a.model, error: a.error.message })) }, 502);
  }
  if (e instanceof Error && e.message.startsWith("No API keys found")) return json({ error: e.message }, 500);
  console.error(e);
  return json({ error: messageOf(e) }, 500);
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
