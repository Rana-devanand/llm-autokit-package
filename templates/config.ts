/**
 * Configuration: API-key env variable names, provider order and the model list (models.json).
 * Add the keys to your .env file (see .env.example).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Provider } from "./types";

// Load .env automatically (Node 20.6+). Skip silently if unavailable
// or if your app already loads it (e.g. with dotenv).
try {
  (process as unknown as { loadEnvFile?: () => void }).loadEnvFile?.();
} catch {}

/** Env variable that holds each provider's API key. */
export const ENV_KEYS: Record<Provider, string> = {
  claude: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
};

/* ---------- models.json: which models each provider may use ---------- */

/** One provider's entry in models.json. */
export interface ModelList {
  /** Used when you don't pass `options.model`. */
  default: string;
  /** Every model you allow for this provider. Order = the order generateWith() switches in. */
  models: string[];
}

/**
 * Where models.json lives, relative to the folder you run your app from.
 * (`npx llm-autokit init --dir <name>` sets this for you.) Override with LLM_MODELS_FILE in .env.
 */
const MODELS_FILE = process.env.LLM_MODELS_FILE ?? "llm/models.json";

/** Used when models.json is missing or incomplete. */
const BUILT_IN_MODELS: Record<Provider, ModelList> = {
  claude: { default: "claude-sonnet-5-5", models: ["claude-sonnet-5-5"] },
  openai: { default: "gpt-4o-mini", models: ["gpt-4o-mini"] },
  gemini: { default: "gemini-2.5-flash", models: ["gemini-2.5-flash"] },
};

function loadModels(): Record<Provider, ModelList> {
  let file: Record<string, Partial<ModelList> | undefined>;
  try {
    file = JSON.parse(readFileSync(resolve(process.cwd(), MODELS_FILE), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`[llm] Could not read ${MODELS_FILE}: ${(e as Error).message}`);
    return BUILT_IN_MODELS;
  }

  const result = {} as Record<Provider, ModelList>;
  for (const provider of Object.keys(ENV_KEYS) as Provider[]) {
    const entry = file[provider];
    const listed = Array.isArray(entry?.models) ? entry.models.filter((m) => typeof m === "string" && m) : [];
    const fallback = BUILT_IN_MODELS[provider].default;
    const chosen = typeof entry?.default === "string" && entry.default ? entry.default : (listed[0] ?? fallback);
    // The default is always part of the list, and always first.
    result[provider] = { default: chosen, models: [chosen, ...listed.filter((m) => m !== chosen)] };
  }
  return result;
}

/** Everything from models.json (read once at startup). */
export const MODELS: Record<Provider, ModelList> = loadModels();

/** Model used when you don't pass `options.model` — the "default" in models.json. */
export const DEFAULT_MODELS: Record<Provider, string> = {
  claude: MODELS.claude.default,
  openai: MODELS.openai.default,
  gemini: MODELS.gemini.default,
};

/** Models you allowed for a provider in models.json — handy for a model picker. */
export const listModels = (provider: Provider): string[] => [...MODELS[provider].models];

/**
 * Order the LLM manager tries providers in. The first one is the default;
 * the rest are fallbacks. Override without code via .env:
 *   LLM_PROVIDER_ORDER=openai,claude,gemini
 */
const DEFAULT_ORDER: Provider[] = ["claude", "openai", "gemini"];

export function getProviderOrder(): Provider[] {
  const fromEnv = (process.env.LLM_PROVIDER_ORDER ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name): name is Provider => name in ENV_KEYS);
  return fromEnv.length ? fromEnv : DEFAULT_ORDER;
}

export const DEFAULT_MAX_TOKENS = 1024;
export const TIMEOUT_MS = 60_000;

export const hasApiKey = (provider: Provider): boolean => Boolean(process.env[ENV_KEYS[provider]]);

export function getApiKey(provider: Provider): string {
  const key = process.env[ENV_KEYS[provider]];
  if (!key) throw new Error(`Missing ${ENV_KEYS[provider]}. Add it to your .env file.`);
  return key;
}
