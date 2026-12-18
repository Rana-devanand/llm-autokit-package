/**
 * Configuration: API-key secret names, provider order and the model list (models.ts).
 *
 * Keys are Supabase secrets, read with Deno.env.get:
 *   locally    supabase/functions/.env                 (loaded by `supabase functions serve`)
 *   deployed   supabase secrets set --env-file supabase/functions/.env
 */
import type { Provider } from "./types.ts";
import modelsFile from "./models.ts";

/** Secret that holds each provider's API key. */
export const ENV_KEYS: Record<Provider, string> = {
  claude: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
};

/* ---------- models.ts: which models each provider may use ---------- */

/** One provider's entry in models.ts. */
export interface ModelList {
  /** Used when you don't pass `options.model`. */
  default: string;
  /** Every model you allow for this provider. Order = the order generateWith() switches in. */
  models: string[];
}

/** Used when models.ts is incomplete. */
const BUILT_IN_MODELS: Record<Provider, ModelList> = {
  claude: { default: "claude-sonnet-5-5", models: ["claude-sonnet-5-5"] },
  openai: { default: "gpt-4o-mini", models: ["gpt-4o-mini"] },
  gemini: { default: "gemini-2.5-flash", models: ["gemini-2.5-flash"] },
};

function loadModels(): Record<Provider, ModelList> {
  const result = {} as Record<Provider, ModelList>;
  for (const provider of Object.keys(ENV_KEYS) as Provider[]) {
    const entry = modelsFile[provider];
    const listed = Array.isArray(entry?.models) ? entry.models.filter((m) => typeof m === "string" && m) : [];
    const fallback = BUILT_IN_MODELS[provider].default;
    const chosen = typeof entry?.default === "string" && entry.default ? entry.default : (listed[0] ?? fallback);
    // The default is always part of the list, and always first.
    result[provider] = { default: chosen, models: [chosen, ...listed.filter((m) => m !== chosen)] };
  }
  return result;
}

/** Everything from models.ts. */
export const MODELS: Record<Provider, ModelList> = loadModels();

/** Model used when you don't pass `options.model` — the "default" in models.ts. */
export const DEFAULT_MODELS: Record<Provider, string> = {
  claude: MODELS.claude.default,
  openai: MODELS.openai.default,
  gemini: MODELS.gemini.default,
};

/** Models you allowed for a provider in models.ts. */
export const listModels = (provider: Provider): string[] => [...MODELS[provider].models];

/**
 * Order the LLM manager tries providers in. The first one is the default;
 * the rest are fallbacks. Override without code via a secret:
 *   LLM_PROVIDER_ORDER=openai,claude,gemini
 */
const DEFAULT_ORDER: Provider[] = ["claude", "openai", "gemini"];

export function getProviderOrder(): Provider[] {
  const fromEnv = (Deno.env.get("LLM_PROVIDER_ORDER") ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name): name is Provider => name in ENV_KEYS);
  return fromEnv.length ? fromEnv : DEFAULT_ORDER;
}

export const DEFAULT_MAX_TOKENS = 1024;
export const TIMEOUT_MS = 60_000;

export const hasApiKey = (provider: Provider): boolean => Boolean(Deno.env.get(ENV_KEYS[provider]));

export function getApiKey(provider: Provider): string {
  const key = Deno.env.get(ENV_KEYS[provider]);
  if (!key) throw new Error(`Missing ${ENV_KEYS[provider]}. Set it with: supabase secrets set ${ENV_KEYS[provider]}=...`);
  return key;
}
