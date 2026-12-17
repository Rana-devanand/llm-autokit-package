export class LLMError extends Error {
    status;
    provider;
    body;
    constructor(message, status, provider, body) {
        super(message);
        this.status = status;
        this.provider = provider;
        this.body = body;
        this.name = "LLMError";
    }
}
