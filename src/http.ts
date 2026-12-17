import { LLMError } from "./errors.js";

export async function request(
  provider: string,
  url: string,
  init: { headers: Record<string, string>; body: unknown; signal?: AbortSignal; timeoutMs: number }
): Promise<Response> {
  const timeout = AbortSignal.timeout(init.timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...init.headers },
      body: JSON.stringify(init.body),
      signal,
    });
  } catch (e) {
    throw new LLMError(`${provider} request failed: ${(e as Error).message}`, undefined, provider);
  }
  if (!res.ok) {
    const text = await res.text();
    let body: unknown = text;
    try { body = JSON.parse(text); } catch {}
    throw new LLMError(`${provider} API error ${res.status}: ${text.slice(0, 300)}`, res.status, provider, body);
  }
  return res;
}

/** Parses a Server-Sent Events response, yielding each `data:` payload. */
export async function* sse(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, "");
      buf = buf.slice(i + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
}
