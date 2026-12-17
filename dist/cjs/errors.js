"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LLMError = void 0;
class LLMError extends Error {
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
exports.LLMError = LLMError;
