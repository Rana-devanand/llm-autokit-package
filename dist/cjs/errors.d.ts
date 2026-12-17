export declare class LLMError extends Error {
    readonly status?: number | undefined;
    readonly provider?: string | undefined;
    readonly body?: unknown | undefined;
    constructor(message: string, status?: number | undefined, provider?: string | undefined, body?: unknown | undefined);
}
