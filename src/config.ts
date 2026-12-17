import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { LLMError } from "./errors.js";
import type { ProviderName } from "./types.js";

/** Env var names checked for each provider, in priority order. */
export const ENV_KEYS: Record<ProviderName, string[]> = {
  anthropic: ["ANTHROPIC_API_KEY", "CLAUDE_API_KEY"],
  openai: ["OPENAI_API_KEY"],
  gemini: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
};

export const PROVIDERS = Object.keys(ENV_KEYS) as ProviderName[];

/** Load a .env file into process.env (does not override existing vars). Returns true if loaded. */
export function loadEnv(path = ".env"): boolean {
  const file = resolve(process.cwd(), path);
  if (!existsSync(file)) return false;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    const val = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
  return true;
}

/** Returns the API key for a provider from the environment, if any. */
export function getApiKey(provider: ProviderName): string | undefined {
  for (const k of ENV_KEYS[provider]) if (process.env[k]) return process.env[k];
}

/** Lists the providers that have an API key available in the environment. */
export function detectProviders(): ProviderName[] {
  return PROVIDERS.filter(p => getApiKey(p));
}

/** Writes/updates KEY=value pairs in a .env file, preserving other lines. */
export function writeEnv(values: Record<string, string>, path = ".env"): string {
  const file = resolve(process.cwd(), path);
  let lines = existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : [];
  for (const [k, v] of Object.entries(values)) {
    const i = lines.findIndex(l => l.startsWith(`${k}=`));
    if (i >= 0) lines[i] = `${k}=${v}`;
    else lines.push(`${k}=${v}`);
  }
  writeFileSync(file, lines.filter((l, i, a) => l !== "" || i < a.length - 1).join("\n") + "\n");
  return file;
}

export function assertProvider(p: string): asserts p is ProviderName {
  if (!PROVIDERS.includes(p as ProviderName))
    throw new LLMError(`Unknown provider "${p}". Use one of: ${PROVIDERS.join(", ")}`);
}
