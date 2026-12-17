import type { ChatOptions, LLMClient, LLMConfig, ProviderName } from "./types.js";
export declare const DEFAULT_MODELS: Record<ProviderName, string>;
/**
 * Create a client for one provider.
 * `apiKey` is optional — if omitted it's read from the environment
 * (ANTHROPIC_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY), loading `.env` if present.
 */
export declare function createLLM(config: Omit<LLMConfig, "apiKey"> & {
    apiKey?: string;
}): LLMClient;
/**
 * Zero-config: loads `.env`, finds the first provider with a key and returns a client.
 * Pass `prefer` to choose among several configured providers.
 */
export declare function autoConfigure(opts?: {
    prefer?: ProviderName;
    model?: string;
}): LLMClient;
/** One-shot helper: auto-configure and ask a question. */
export declare function ask(prompt: string, opts?: ChatOptions & {
    provider?: ProviderName;
}): Promise<string>;
/** One-shot streaming helper. */
export declare function askStream(prompt: string, opts?: ChatOptions & {
    provider?: ProviderName;
}): AsyncGenerator<string, void, unknown>;
