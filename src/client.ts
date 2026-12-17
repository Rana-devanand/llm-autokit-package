import { assertProvider, detectProviders, ENV_KEYS, getApiKey, loadEnv } from "./config.js";
import { LLMError } from "./errors.js";
import { anthropic, ANTHROPIC_DEFAULT_MODEL } from "./providers/anthropic.js";
import { gemini, GEMINI_DEFAULT_MODEL } from "./providers/gemini.js";
import { openai, OPENAI_DEFAULT_MODEL } from "./providers/openai.js";
import type { ChatOptions, LLMClient, LLMConfig, Provider, ProviderName } from "./types.js";

export const DEFAULT_MODELS: Record<ProviderName, string> = {
  anthropic: ANTHROPIC_DEFAULT_MODEL,
  openai: OPENAI_DEFAULT_MODEL,
  gemini: GEMINI_DEFAULT_MODEL,
};

const factories: Record<ProviderName, (c: LLMConfig) => Provider> = { anthropic, openai, gemini };

/**
 * Create a client for one provider.
 * `apiKey` is optional — if omitted it's read from the environment
 * (ANTHROPIC_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY), loading `.env` if present.
 */
export function createLLM(config: Omit<LLMConfig, "apiKey"> & { apiKey?: string }): LLMClient {
  assertProvider(config.provider);
  loadEnv();
  const apiKey = config.apiKey ?? getApiKey(config.provider);
  if (!apiKey)
    throw new LLMError(
      `No API key for "${config.provider}". Pass apiKey or set ${ENV_KEYS[config.provider][0]}.`,
      undefined,
      config.provider
    );
  const full: LLMConfig = { ...config, apiKey };
  const impl = factories[config.provider](full);
  const model = config.model ?? DEFAULT_MODELS[config.provider];
  return {
    provider: config.provider,
    model,
    chat: (m, o) => impl.chat(m, o),
    stream: (m, o) => impl.stream(m, o),
    async ask(prompt: string, o?: ChatOptions) {
      return (await impl.chat([{ role: "user", content: prompt }], o)).text;
    },
  };
}

/**
 * Zero-config: loads `.env`, finds the first provider with a key and returns a client.
 * Pass `prefer` to choose among several configured providers.
 */
export function autoConfigure(opts: { prefer?: ProviderName; model?: string } = {}): LLMClient {
  loadEnv();
  const found = detectProviders();
  if (!found.length)
    throw new LLMError(
      "No LLM API keys found. Run `npx llm-autokit init` or set ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY."
    );
  const provider = opts.prefer && found.includes(opts.prefer) ? opts.prefer : found[0];
  if (opts.prefer && provider !== opts.prefer)
    throw new LLMError(`Preferred provider "${opts.prefer}" has no API key. Configured: ${found.join(", ")}`);
  return createLLM({ provider, model: opts.model });
}

/** One-shot helper: auto-configure and ask a question. */
export async function ask(prompt: string, opts: ChatOptions & { provider?: ProviderName } = {}): Promise<string> {
  const { provider, ...rest } = opts;
  return autoConfigure({ prefer: provider }).ask(prompt, rest);
}

/** One-shot streaming helper. */
export function askStream(prompt: string, opts: ChatOptions & { provider?: ProviderName } = {}) {
  const { provider, ...rest } = opts;
  return autoConfigure({ prefer: provider }).stream([{ role: "user", content: prompt }], rest);
}
