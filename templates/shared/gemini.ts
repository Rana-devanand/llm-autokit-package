/**
 * Gemini (Google)  —  env: GEMINI_API_KEY
 *
 * Examples:
 *   const text = await askGemini("Explain closures in one line");
 *
 *   const res = await chatGemini(
 *     [{ role: "user", content: "Hi" }],
 *     { system: "Be brief", temperature: 0.3, maxTokens: 200 }
 *   );
 *   console.log(res.text, res.inputTokens, res.outputTokens);
 *
 *   for await (const chunk of streamGemini([{ role: "user", content: "Write a haiku" }])) {
 *     process.stdout.write(chunk);
 *   }
 */
import { DEFAULT_MODELS, getApiKey } from "./config";
import type { ChatOptions, ChatResult, Message } from "./types";
import { postJson, readSSE, tryParse } from "./utils";

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

const textOf = (data: any): string =>
  (data?.candidates?.[0]?.content?.parts ?? []).map((part: { text?: string }) => part.text ?? "").join("");

async function send(messages: Message[], options: ChatOptions, stream: boolean) {
  const model = options.model ?? DEFAULT_MODELS.gemini;
  const endpoint = stream ? "streamGenerateContent?alt=sse" : "generateContent";

  const res = await postJson(
    `${BASE_URL}/${model}:${endpoint}`,
    { "x-goog-api-key": getApiKey("gemini") },
    {
      contents: messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      systemInstruction: options.system ? { parts: [{ text: options.system }] } : undefined,
      generationConfig: { temperature: options.temperature, maxOutputTokens: options.maxTokens },
    },
    options.signal
  );
  return { res, model };
}

/** Send a conversation and get the full reply. */
export async function chatGemini(messages: Message[], options: ChatOptions = {}): Promise<ChatResult> {
  const { res, model } = await send(messages, options, false);
  const data = await res.json();

  return {
    text: textOf(data),
    model,
    inputTokens: data.usageMetadata?.promptTokenCount,
    outputTokens: data.usageMetadata?.candidatesTokenCount,
  };
}

/** Send a single prompt and get the reply text. */
export async function askGemini(prompt: string, options: ChatOptions = {}): Promise<string> {
  return (await chatGemini([{ role: "user", content: prompt }], options)).text;
}

/** Stream the reply as it is generated. */
export async function* streamGemini(messages: Message[], options: ChatOptions = {}): AsyncGenerator<string> {
  const { res } = await send(messages, options, true);

  for await (const data of readSSE(res)) {
    const text = textOf(tryParse(data));
    if (text) yield text;
  }
}
