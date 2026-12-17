import { request, sse } from "../http.js";
import type { ChatOptions, ChatResponse, LLMConfig, Message, Provider } from "../types.js";

export const ANTHROPIC_DEFAULT_MODEL = "claude-sonnet-5-5";

export function anthropic(cfg: LLMConfig): Provider {
  const base = cfg.baseURL ?? "https://api.anthropic.com";
  const timeoutMs = cfg.timeoutMs ?? 60_000;

  const build = (messages: Message[], o: ChatOptions, stream: boolean) => {
    const system = [o.system, ...messages.filter(m => m.role === "system").map(m => m.content)]
      .filter(Boolean).join("\n\n");
    return {
      model: o.model ?? cfg.model ?? ANTHROPIC_DEFAULT_MODEL,
      max_tokens: o.maxTokens ?? 1024,
      ...(system && { system }),
      ...(o.temperature !== undefined && { temperature: o.temperature }),
      messages: messages.filter(m => m.role !== "system"),
      stream,
    };
  };
  const headers = { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" };

  return {
    async chat(messages, o = {}): Promise<ChatResponse> {
      const body = build(messages, o, false);
      const res = await request("anthropic", `${base}/v1/messages`, { headers, body, signal: o.signal, timeoutMs });
      const json: any = await res.json();
      return {
        text: (json.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join(""),
        provider: "anthropic",
        model: json.model ?? body.model,
        usage: { inputTokens: json.usage?.input_tokens, outputTokens: json.usage?.output_tokens },
        raw: json,
      };
    },
    async *stream(messages, o = {}) {
      const body = build(messages, o, true);
      const res = await request("anthropic", `${base}/v1/messages`, { headers, body, signal: o.signal, timeoutMs });
      for await (const data of sse(res)) {
        try {
          const ev = JSON.parse(data);
          if (ev.type === "content_block_delta" && ev.delta?.text) yield ev.delta.text as string;
        } catch {}
      }
    },
  };
}
