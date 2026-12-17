"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROVIDERS = exports.ENV_KEYS = void 0;
exports.loadEnv = loadEnv;
exports.getApiKey = getApiKey;
exports.detectProviders = detectProviders;
exports.writeEnv = writeEnv;
exports.assertProvider = assertProvider;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const errors_js_1 = require("./errors.js");
/** Env var names checked for each provider, in priority order. */
exports.ENV_KEYS = {
    anthropic: ["ANTHROPIC_API_KEY", "CLAUDE_API_KEY"],
    openai: ["OPENAI_API_KEY"],
    gemini: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
};
exports.PROVIDERS = Object.keys(exports.ENV_KEYS);
/** Load a .env file into process.env (does not override existing vars). Returns true if loaded. */
function loadEnv(path = ".env") {
    const file = (0, node_path_1.resolve)(process.cwd(), path);
    if (!(0, node_fs_1.existsSync)(file))
        return false;
    for (const line of (0, node_fs_1.readFileSync)(file, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*?)\s*$/);
        if (!m || line.trim().startsWith("#"))
            continue;
        const val = m[2].replace(/^(['"])(.*)\1$/, "$2");
        if (process.env[m[1]] === undefined)
            process.env[m[1]] = val;
    }
    return true;
}
/** Returns the API key for a provider from the environment, if any. */
function getApiKey(provider) {
    for (const k of exports.ENV_KEYS[provider])
        if (process.env[k])
            return process.env[k];
}
/** Lists the providers that have an API key available in the environment. */
function detectProviders() {
    return exports.PROVIDERS.filter(p => getApiKey(p));
}
/** Writes/updates KEY=value pairs in a .env file, preserving other lines. */
function writeEnv(values, path = ".env") {
    const file = (0, node_path_1.resolve)(process.cwd(), path);
    let lines = (0, node_fs_1.existsSync)(file) ? (0, node_fs_1.readFileSync)(file, "utf8").split(/\r?\n/) : [];
    for (const [k, v] of Object.entries(values)) {
        const i = lines.findIndex(l => l.startsWith(`${k}=`));
        if (i >= 0)
            lines[i] = `${k}=${v}`;
        else
            lines.push(`${k}=${v}`);
    }
    (0, node_fs_1.writeFileSync)(file, lines.filter((l, i, a) => l !== "" || i < a.length - 1).join("\n") + "\n");
    return file;
}
function assertProvider(p) {
    if (!exports.PROVIDERS.includes(p))
        throw new errors_js_1.LLMError(`Unknown provider "${p}". Use one of: ${exports.PROVIDERS.join(", ")}`);
}
