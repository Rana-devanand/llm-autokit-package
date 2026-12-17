export class LLMError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly provider?: string,
    public readonly body?: unknown
  ) {
    super(message);
    this.name = "LLMError";
  }
}
