export type Provider = "claude" | "openai" | "gemini";

export interface Message {
  role: "user" | "assistant";
  content: string;
}

export interface ChatOptions {
  /** Override the default model from config.ts. */
  model?: string;
  /** System prompt / instructions. */
  system?: string;
  /** 0 = focused, 1 = creative. */
  temperature?: number;
  /** Maximum tokens in the reply. */
  maxTokens?: number;
  /** Pass an AbortController's signal to cancel the request. */
  signal?: AbortSignal;
}

export interface ChatResult {
  text: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

/* ---------- LLM manager ---------- */

/** How you want the answer: plain text, Markdown, or parsed JSON. */
export type Format = "text" | "markdown" | "json";

export interface ManagerOptions extends ChatOptions {
  /** Try this provider first (default: first one in PROVIDER_ORDER). */
  provider?: Provider;
  /** Switch to the next provider when one fails. Default: true. */
  fallback?: boolean;
  /** Called each time a provider fails and the manager moves on — handy for logging. */
  onFallback?: (failed: Provider, error: Error) => void;
}

export interface GenerateOptions extends ManagerOptions {
  /** Shape of the answer. With "json" the result's `data` is a parsed object. */
  format?: Format;
  /** For format "json": describe the shape you want, e.g. '{ "name": string, "age": number }'. */
  schema?: string | object;
}

/** Options for generateWith(): one provider, switching between its models from models.json. */
export interface GenerateWithOptions extends ChatOptions, Pick<GenerateOptions, "format" | "schema"> {
  /** Switch to the next model of the same provider when one fails. Default: true. */
  switchModels?: boolean;
  /** Called each time a model fails and the next one is about to be tried. */
  onSwitch?: (failedModel: string, error: Error) => void;
}

/** A reply plus the provider that actually produced it. */
export interface ManagedResult extends ChatResult {
  provider: Provider;
}

export interface GenerateResult<T = string> extends ManagedResult {
  /** The answer: a string, or parsed JSON when format is "json". */
  data: T;
}
