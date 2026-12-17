"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GEMINI_DEFAULT_MODEL = void 0;
exports.gemini = gemini;
const http_js_1 = require("../http.js");
exports.GEMINI_DEFAULT_MODEL = "gemini-2.5-flash";
function gemini(cfg) {
    const base = cfg.baseURL ?? "https://generativelanguage.googleapis.com/v1beta";
    const timeoutMs = cfg.timeoutMs ?? 60_000;
    const headers = { "x-goog-api-key": cfg.apiKey };
    const build = (messages, o) => {
        const system = [o.system, ...messages.filter(m => m.role === "system").map(m => m.content)]
            .filter(Boolean).join("\n\n");
        return {
            ...(system && { systemInstruction: { parts: [{ text: system }] } }),
            contents: messages
                .filter(m => m.role !== "system")
                .map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
            generationConfig: {
                ...(o.temperature !== undefined && { temperature: o.temperature }),
                ...(o.maxTokens !== undefined && { maxOutputTokens: o.maxTokens }),
            },
        };
    };
    const textOf = (j) => (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    return {
        async chat(messages, o = {}) {
            const model = o.model ?? cfg.model ?? exports.GEMINI_DEFAULT_MODEL;
            const res = await (0, http_js_1.request)("gemini", `${base}/models/${model}:generateContent`, {
                headers, body: build(messages, o), signal: o.signal, timeoutMs,
            });
            const json = await res.json();
            return {
                text: textOf(json),
                provider: "gemini",
                model,
                usage: { inputTokens: json.usageMetadata?.promptTokenCount, outputTokens: json.usageMetadata?.candidatesTokenCount },
                raw: json,
            };
        },
        async *stream(messages, o = {}) {
            const model = o.model ?? cfg.model ?? exports.GEMINI_DEFAULT_MODEL;
            const res = await (0, http_js_1.request)("gemini", `${base}/models/${model}:streamGenerateContent?alt=sse`, {
                headers, body: build(messages, o), signal: o.signal, timeoutMs,
            });
            for await (const data of (0, http_js_1.sse)(res)) {
                try {
                    const t = textOf(JSON.parse(data));
                    if (t)
                        yield t;
                }
                catch { }
            }
        },
    };
}
