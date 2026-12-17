export type ProviderName = "anthropic" | "openai" | "gemini";
export interface Message {
    role: "system" | "user" | "assistant";
    content: string;
}
export interface LLMConfig {
    provider: ProviderName;
    apiKey: string;
    /** Defaults to a sensible model per provider. */
    model?: string;
    /** Override for proxies / compatible gateways. */
    baseURL?: string;
    /** Request timeout in ms (default 60000). */
    timeoutMs?: number;
}
export interface ChatOptions {
    model?: string;
    system?: string;
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
}
export interface Usage {
    inputTokens?: number;
    outputTokens?: number;
}
export interface ChatResponse {
    text: string;
    provider: ProviderName;
    model: string;
    usage?: Usage;
    raw: unknown;
}
export interface Provider {
    chat(messages: Message[], opts?: ChatOptions): Promise<ChatResponse>;
    stream(messages: Message[], opts?: ChatOptions): AsyncGenerator<string, void, unknown>;
}
export interface LLMClient extends Provider {
    readonly provider: ProviderName;
    readonly model: string;
    /** Shortcut: send a single user prompt and get the reply text. */
    ask(prompt: string, opts?: ChatOptions): Promise<string>;
}
