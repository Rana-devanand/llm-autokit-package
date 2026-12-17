export declare function request(provider: string, url: string, init: {
    headers: Record<string, string>;
    body: unknown;
    signal?: AbortSignal;
    timeoutMs: number;
}): Promise<Response>;
/** Parses a Server-Sent Events response, yielding each `data:` payload. */
export declare function sse(res: Response): AsyncGenerator<string>;
