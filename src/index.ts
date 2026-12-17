export { createLLM, autoConfigure, ask, askStream, DEFAULT_MODELS } from "./client.js";
export { detectProviders, getApiKey, loadEnv, writeEnv, ENV_KEYS, PROVIDERS } from "./config.js";
export { LLMError } from "./errors.js";
export type {
  ChatOptions, ChatResponse, LLMClient, LLMConfig, Message, Provider, ProviderName, Usage,
} from "./types.js";
