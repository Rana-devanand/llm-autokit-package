import { request, sse } from "../http.js";
export const OPENAI_DEFAULT_MODEL = "gpt-4o-mini";
export function openai(cfg) {
    const base = cfg.baseURL ?? "https://api.openai.com/v1";
    const timeoutMs = cfg.timeoutMs ?? 60_000;
    const headers = { authorization: `Bearer ${cfg.apiKey}` };
    const build = (messages, o, stream) => ({
        model: o.model ?? cfg.model ?? OPENAI_DEFAULT_MODEL,
        messages: o.system ? [{ role: "system", content: o.system }, ...messages] : messages,
        ...(o.temperature !== undefined && { temperature: o.temperature }),
        ...(o.maxTokens !== undefined && { max_tokens: o.maxTokens }),
        stream,
    });
    return {
        async chat(messages, o = {}) {
            const body = build(messages, o, false);
            const res = await request("openai", `${base}/chat/completions`, { headers, body, signal: o.signal, timeoutMs });
            const json = await res.json();
            return {
                text: json.choices?.[0]?.message?.content ?? "",
                provider: "openai",
                model: json.model ?? body.model,
                usage: { inputTokens: json.usage?.prompt_tokens, outputTokens: json.usage?.completion_tokens },
                raw: json,
            };
        },
        async *stream(messages, o = {}) {
            const body = build(messages, o, true);
            const res = await request("openai", `${base}/chat/completions`, { headers, body, signal: o.signal, timeoutMs });
            for await (const data of sse(res)) {
                if (data === "[DONE]")
                    return;
                try {
                    const t = JSON.parse(data).choices?.[0]?.delta?.content;
                    if (t)
                        yield t;
                }
                catch { }
            }
        },
    };
}
