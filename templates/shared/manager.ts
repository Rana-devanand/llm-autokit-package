/**
 * LLM manager — the only file most apps need.
 *
 * You never pick a provider yourself. Calls go to the default provider first
 * (see getProviderOrder in config.ts); if it fails (bad key, rate limit, outage,
 * invalid JSON...) the manager automatically switches to the next one.
 * Providers without an API key in .env are skipped.
 *
 * 1) generate — one-shot request, you choose the response format
 *      const { data } = await generate("Capital of France?");
 *      const { data } = await generate("Summarize this: ...", { format: "markdown" });
 *      const { data } = await generate<{ name: string; age: number }>("Extract: Sam is 30", {
 *        format: "json",
 *        schema: '{ "name": string, "age": number }',
 *      });
 *
 * 2) chat — multi-turn conversation
 *      const { text, provider } = await chat([
 *        { role: "user", content: "My name is Sam." },
 *        { role: "assistant", content: "Hi Sam!" },
 *        { role: "user", content: "What's my name?" },
 *      ]);
 *
 * 3) stream — tokens as they arrive
 *      for await (const chunk of stream("Write a haiku")) process.stdout.write(chunk);
 *
 * 4) generateWith — stay on ONE provider and switch between its models (listed in models.json)
 *      const { data, model } = await generateWith("claude", "Explain closures", { model: "claude-opus-5-5" });
 *      // claude-opus-5-5 fails? the next Claude model in models.json is tried. Never another provider.
 *
 * Common options: { provider, fallback, model, system, temperature, maxTokens, signal, onFallback }
 *   provider  — try this one first (e.g. "openai")
 *   fallback  — set false to disable switching
 *   model     — applies to the first provider tried (model names differ per provider)
 */
import { chatClaude, streamClaude } from "./claude";
import { ENV_KEYS, MODELS, getProviderOrder, hasApiKey } from "./config";
import { chatGemini, streamGemini } from "./gemini";
import { chatOpenAI, streamOpenAI } from "./openai";
import type {
  ChatOptions,
  Format,
  GenerateOptions,
  GenerateResult,
  GenerateWithOptions,
  ManagedResult,
  ManagerOptions,
  Message,
  Provider,
} from "./types";

const adapters = {
  claude: { chat: chatClaude, stream: streamClaude },
  openai: { chat: chatOpenAI, stream: streamOpenAI },
  gemini: { chat: chatGemini, stream: streamGemini },
} satisfies Record<Provider, unknown>;

/** Thrown when every provider failed. `attempts` lists what went wrong with each. */
export class AllProvidersFailedError extends Error {
  constructor(public readonly attempts: { provider: Provider; error: Error }[]) {
    super(`All providers failed:\n${attempts.map((a) => `  - ${a.provider}: ${a.error.message}`).join("\n")}`);
    this.name = "AllProvidersFailedError";
  }
}

/** Thrown by generateWith() when every model of the chosen provider failed. */
export class AllModelsFailedError extends Error {
  constructor(
    public readonly provider: Provider,
    public readonly attempts: { model: string; error: Error }[]
  ) {
    super(`All ${provider} models failed:\n${attempts.map((a) => `  - ${a.model}: ${a.error.message}`).join("\n")}`);
    this.name = "AllModelsFailedError";
  }
}

/* ---------- public API ---------- */

/** One-shot request. Choose the answer shape with `format` ("text" | "markdown" | "json"). */
export async function generate<T = string>(
  prompt: string,
  options: GenerateOptions = {}
): Promise<GenerateResult<T>> {
  const { format, schema, ...rest } = options;
  const system = buildSystem(rest.system, format, schema);

  return withFallback(rest, async (provider, callOptions) => {
    const result = await adapters[provider].chat([{ role: "user", content: prompt }], { ...callOptions, system });
    // Parsing inside the attempt means invalid JSON also triggers a fallback.
    return { ...result, provider, data: readData<T>(result.text, format) };
  });
}

/**
 * One-shot request restricted to a single provider. Other providers are never used.
 *
 * The model comes from `options.model`, or the provider's "default" in models.json. It must be
 * listed in models.json. If it fails, the other models listed for that provider are tried in order
 * (turn that off with `switchModels: false`).
 *
 *   await generateWith("openai", "Hi");                                   // default OpenAI model
 *   await generateWith("openai", "Hi", { model: "gpt-4o" });              // pick one from models.json
 *   await generateWith("gemini", "Hi", { switchModels: false });          // exactly one model, no switching
 */
export async function generateWith<T = string>(
  provider: Provider,
  prompt: string,
  options: GenerateWithOptions = {}
): Promise<GenerateResult<T>> {
  const { format, schema, model, switchModels = true, onSwitch, ...rest } = options;
  const system = buildSystem(rest.system, format, schema);
  const order = modelOrder(provider, model, switchModels);
  const attempts: AllModelsFailedError["attempts"] = [];

  for (const [index, name] of order.entries()) {
    try {
      const result = await adapters[provider].chat([{ role: "user", content: prompt }], { ...rest, model: name, system });
      return { ...result, provider, data: readData<T>(result.text, format) };
    } catch (e) {
      if (rest.signal?.aborted) throw e;
      const error = e instanceof Error ? e : new Error(String(e));
      attempts.push({ model: name, error });
      if (order[index + 1]) onSwitch?.(name, error);
    }
  }
  throw new AllModelsFailedError(provider, attempts);
}

/** Multi-turn conversation. */
export async function chat(messages: Message[], options: ManagerOptions = {}): Promise<ManagedResult> {
  return withFallback(options, async (provider, callOptions) => ({
    ...(await adapters[provider].chat(messages, callOptions)),
    provider,
  }));
}

/**
 * Stream the reply chunk by chunk. Falls back only if a provider fails before
 * sending anything — once text has started flowing, errors are thrown as-is.
 */
export async function* stream(
  input: string | Message[],
  options: ManagerOptions = {}
): AsyncGenerator<string> {
  const messages: Message[] = typeof input === "string" ? [{ role: "user", content: input }] : input;
  const providers = pickProviders(options);
  const attempts: AllProvidersFailedError["attempts"] = [];

  for (const [index, provider] of providers.entries()) {
    let started = false;
    try {
      for await (const chunk of adapters[provider].stream(messages, optionsFor(options, index))) {
        started = true;
        yield chunk;
      }
      return;
    } catch (e) {
      if (started || options.signal?.aborted) throw e;
      recordFailure(attempts, provider, e, providers[index + 1], options);
    }
  }
  throw new AllProvidersFailedError(attempts);
}

/* ---------- internals ---------- */

/** Run `attempt` against each provider in order until one succeeds. */
async function withFallback<T>(
  options: ManagerOptions,
  attempt: (provider: Provider, callOptions: ChatOptions) => Promise<T>
): Promise<T> {
  const providers = pickProviders(options);
  const attempts: AllProvidersFailedError["attempts"] = [];

  for (const [index, provider] of providers.entries()) {
    try {
      return await attempt(provider, optionsFor(options, index));
    } catch (e) {
      if (options.signal?.aborted) throw e;
      recordFailure(attempts, provider, e, providers[index + 1], options);
    }
  }
  throw new AllProvidersFailedError(attempts);
}

/** Providers to try, in order: preferred first, then the configured order, skipping those without keys. */
function pickProviders({ provider, fallback = true }: ManagerOptions): Provider[] {
  // Forced provider without fallback: let its own "missing key" error surface.
  if (provider && !fallback) return [provider];

  const order = getProviderOrder();
  const ranked = provider ? [provider, ...order.filter((p) => p !== provider)] : order;
  const available = ranked.filter(hasApiKey);

  if (!available.length) {
    throw new Error(`No API keys found. Add at least one to .env: ${Object.values(ENV_KEYS).join(", ")}`);
  }
  return fallback ? available : available.slice(0, 1);
}

/** Strip manager-only fields. `model` is provider-specific, so only the first provider gets it. */
function optionsFor(options: ManagerOptions, index: number): ChatOptions {
  const { provider, fallback, onFallback, ...callOptions } = options;
  return index === 0 ? callOptions : { ...callOptions, model: undefined };
}

function recordFailure(
  attempts: AllProvidersFailedError["attempts"],
  provider: Provider,
  e: unknown,
  next: Provider | undefined,
  options: ManagerOptions
) {
  const error = e instanceof Error ? e : new Error(String(e));
  attempts.push({ provider, error });
  if (next) options.onFallback?.(provider, error);
}

/** Models to try for one provider: the chosen one first, then the rest of the list (if switching is on). */
function modelOrder(provider: Provider, requested: string | undefined, switchModels: boolean): string[] {
  const { default: fallbackDefault, models } = MODELS[provider];
  const first = requested ?? fallbackDefault;

  if (!models.includes(first)) {
    throw new Error(
      `Model "${first}" is not listed for ${provider} in models.json. Add it there, or choose one of: ${models.join(", ")}`
    );
  }
  return switchModels ? [first, ...models.filter((m) => m !== first)] : [first];
}

const buildSystem = (system: string | undefined, format?: Format, schema?: GenerateOptions["schema"]) =>
  [system, formatInstruction(format, schema)].filter(Boolean).join("\n\n") || undefined;

const readData = <T>(text: string, format?: Format) => (format === "json" ? parseJson(text) : text) as T;

function formatInstruction(format?: Format, schema?: GenerateOptions["schema"]): string | undefined {
  switch (format) {
    case "text":
      return "Reply in plain text only. Do not use Markdown.";
    case "markdown":
      return "Format the reply in Markdown.";
    case "json": {
      const shape = schema ? ` matching this shape: ${typeof schema === "string" ? schema : JSON.stringify(schema)}` : "";
      return `Reply with valid JSON only${shape}. No prose, no code fences.`;
    }
  }
}

/** Parse JSON from a model reply, tolerating code fences or surrounding text. */
function parseJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.search(/[[{]/);
    const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {}
    }
    throw new Error("Model did not return valid JSON");
  }
}
