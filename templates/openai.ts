/**
 * ChatGPT (OpenAI)  —  env: OPENAI_API_KEY
 *
 * Examples:
 *   const text = await askOpenAI("Explain closures in one line");
 *
 *   const res = await chatOpenAI(
 *     [{ role: "user", content: "Hi" }],
 *     { system: "Be brief", temperature: 0.3, maxTokens: 200, model: "gpt-4o" }
 *   );
 *   console.log(res.text, res.inputTokens, res.outputTokens);
 *
 *   for await (const chunk of streamOpenAI([{ role: "user", content: "Write a haiku" }])) {
 *     process.stdout.write(chunk);
 *   }
 */
import { DEFAULT_MODELS, getApiKey } from "./config";
import type { ChatOptions, ChatResult, Message } from "./types";
import { postJson, readSSE, tryParse } from "./utils";

const URL = "https://api.openai.com/v1/chat/completions";

async function send(messages: Message[], options: ChatOptions, stream: boolean) {
  const model = options.model ?? DEFAULT_MODELS.openai;
  const res = await postJson(
    URL,
    { authorization: `Bearer ${getApiKey("openai")}` },
    {
      model,
      stream,
      messages: options.system ? [{ role: "system", content: options.system }, ...messages] : messages,
      max_tokens: options.maxTokens,
      temperature: options.temperature,
    },
    options.signal
  );
  return { res, model };
}

/** Send a conversation and get the full reply. */
export async function chatOpenAI(messages: Message[], options: ChatOptions = {}): Promise<ChatResult> {
  const { res, model } = await send(messages, options, false);
  const data = await res.json();

  return {
    text: data.choices?.[0]?.message?.content ?? "",
    model: data.model ?? model,
    inputTokens: data.usage?.prompt_tokens,
    outputTokens: data.usage?.completion_tokens,
  };
}

/** Send a single prompt and get the reply text. */
export async function askOpenAI(prompt: string, options: ChatOptions = {}): Promise<string> {
  return (await chatOpenAI([{ role: "user", content: prompt }], options)).text;
}

/** Stream the reply as it is generated. */
export async function* streamOpenAI(messages: Message[], options: ChatOptions = {}): AsyncGenerator<string> {
  const { res } = await send(messages, options, true);

  for await (const data of readSSE(res)) {
    if (data === "[DONE]") return;
    const text = tryParse(data)?.choices?.[0]?.delta?.content;
    if (text) yield text;
  }
}
