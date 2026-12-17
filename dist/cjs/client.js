"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_MODELS = void 0;
exports.createLLM = createLLM;
exports.autoConfigure = autoConfigure;
exports.ask = ask;
exports.askStream = askStream;
const config_js_1 = require("./config.js");
const errors_js_1 = require("./errors.js");
const anthropic_js_1 = require("./providers/anthropic.js");
const gemini_js_1 = require("./providers/gemini.js");
const openai_js_1 = require("./providers/openai.js");
exports.DEFAULT_MODELS = {
    anthropic: anthropic_js_1.ANTHROPIC_DEFAULT_MODEL,
    openai: openai_js_1.OPENAI_DEFAULT_MODEL,
    gemini: gemini_js_1.GEMINI_DEFAULT_MODEL,
};
const factories = { anthropic: anthropic_js_1.anthropic, openai: openai_js_1.openai, gemini: gemini_js_1.gemini };
/**
 * Create a client for one provider.
 * `apiKey` is optional — if omitted it's read from the environment
 * (ANTHROPIC_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY), loading `.env` if present.
 */
function createLLM(config) {
    (0, config_js_1.assertProvider)(config.provider);
    (0, config_js_1.loadEnv)();
    const apiKey = config.apiKey ?? (0, config_js_1.getApiKey)(config.provider);
    if (!apiKey)
        throw new errors_js_1.LLMError(`No API key for "${config.provider}". Pass apiKey or set ${config_js_1.ENV_KEYS[config.provider][0]}.`, undefined, config.provider);
    const full = { ...config, apiKey };
    const impl = factories[config.provider](full);
    const model = config.model ?? exports.DEFAULT_MODELS[config.provider];
    return {
        provider: config.provider,
        model,
        chat: (m, o) => impl.chat(m, o),
        stream: (m, o) => impl.stream(m, o),
        async ask(prompt, o) {
            return (await impl.chat([{ role: "user", content: prompt }], o)).text;
        },
    };
}
/**
 * Zero-config: loads `.env`, finds the first provider with a key and returns a client.
 * Pass `prefer` to choose among several configured providers.
 */
function autoConfigure(opts = {}) {
    (0, config_js_1.loadEnv)();
    const found = (0, config_js_1.detectProviders)();
    if (!found.length)
        throw new errors_js_1.LLMError("No LLM API keys found. Run `npx llm-autokit init` or set ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY.");
    const provider = opts.prefer && found.includes(opts.prefer) ? opts.prefer : found[0];
    if (opts.prefer && provider !== opts.prefer)
        throw new errors_js_1.LLMError(`Preferred provider "${opts.prefer}" has no API key. Configured: ${found.join(", ")}`);
    return createLLM({ provider, model: opts.model });
}
/** One-shot helper: auto-configure and ask a question. */
async function ask(prompt, opts = {}) {
    const { provider, ...rest } = opts;
    return autoConfigure({ prefer: provider }).ask(prompt, rest);
}
/** One-shot streaming helper. */
function askStream(prompt, opts = {}) {
    const { provider, ...rest } = opts;
    return autoConfigure({ prefer: provider }).stream([{ role: "user", content: prompt }], rest);
}
