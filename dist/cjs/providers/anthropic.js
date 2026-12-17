"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ANTHROPIC_DEFAULT_MODEL = void 0;
exports.anthropic = anthropic;
const http_js_1 = require("../http.js");
exports.ANTHROPIC_DEFAULT_MODEL = "claude-sonnet-5-5";
function anthropic(cfg) {
    const base = cfg.baseURL ?? "https://api.anthropic.com";
    const timeoutMs = cfg.timeoutMs ?? 60_000;
    const build = (messages, o, stream) => {
        const system = [o.system, ...messages.filter(m => m.role === "system").map(m => m.content)]
            .filter(Boolean).join("\n\n");
        return {
            model: o.model ?? cfg.model ?? exports.ANTHROPIC_DEFAULT_MODEL,
            max_tokens: o.maxTokens ?? 1024,
            ...(system && { system }),
            ...(o.temperature !== undefined && { temperature: o.temperature }),
            messages: messages.filter(m => m.role !== "system"),
            stream,
        };
    };
    const headers = { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" };
    return {
        async chat(messages, o = {}) {
            const body = build(messages, o, false);
            const res = await (0, http_js_1.request)("anthropic", `${base}/v1/messages`, { headers, body, signal: o.signal, timeoutMs });
            const json = await res.json();
            return {
                text: (json.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join(""),
                provider: "anthropic",
                model: json.model ?? body.model,
                usage: { inputTokens: json.usage?.input_tokens, outputTokens: json.usage?.output_tokens },
                raw: json,
            };
        },
        async *stream(messages, o = {}) {
            const body = build(messages, o, true);
            const res = await (0, http_js_1.request)("anthropic", `${base}/v1/messages`, { headers, body, signal: o.signal, timeoutMs });
            for await (const data of (0, http_js_1.sse)(res)) {
                try {
                    const ev = JSON.parse(data);
                    if (ev.type === "content_block_delta" && ev.delta?.text)
                        yield ev.delta.text;
                }
                catch { }
            }
        },
    };
}
