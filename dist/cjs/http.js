"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.request = request;
exports.sse = sse;
const errors_js_1 = require("./errors.js");
async function request(provider, url, init) {
    const timeout = AbortSignal.timeout(init.timeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    let res;
    try {
        res = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json", ...init.headers },
            body: JSON.stringify(init.body),
            signal,
        });
    }
    catch (e) {
        throw new errors_js_1.LLMError(`${provider} request failed: ${e.message}`, undefined, provider);
    }
    if (!res.ok) {
        const text = await res.text();
        let body = text;
        try {
            body = JSON.parse(text);
        }
        catch { }
        throw new errors_js_1.LLMError(`${provider} API error ${res.status}: ${text.slice(0, 300)}`, res.status, provider, body);
    }
    return res;
}
/** Parses a Server-Sent Events response, yielding each `data:` payload. */
async function* sse(res) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    while (true) {
        const { done, value } = await reader.read();
        if (done)
            break;
        buf += decoder.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).replace(/\r$/, "");
            buf = buf.slice(i + 1);
            if (line.startsWith("data:"))
                yield line.slice(5).trim();
        }
    }
}
