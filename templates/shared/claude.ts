/**
 * Claude (Anthropic)  —  env: ANTHROPIC_API_KEY
 *
 * Examples:
 *   const text = await askClaude("Explain closures in one line");
 *
 *   const res = await chatClaude(
 *     [{ role: "user", content: "Hi" }],
 *     { system: "Be brief", temperature: 0.3, maxTokens: 200 }
 *   );
 *   console.log(res.text, res.inputTokens, res.outputTokens);
 *
 *   for await (const chunk of streamClaude([{ role: "user", content: "Write a haiku" }])) {
 *     process.stdout.write(chunk);
 *   }
 */
import { DEFAULT_MAX_TOKENS, DEFAULT_MODELS, getApiKey } from "./config";
import type { ChatOptions, ChatResult, Message } from "./types";
import { postJson, readSSE, tryParse } from "./utils";

const URL = "https://api.anthropic.com/v1/messages";

async function send(messages: Message[], options: ChatOptions, stream: boolean) {
  const model = options.model ?? DEFAULT_MODELS.claude;
  const res = await postJson(
    URL,
    { "x-api-key": getApiKey("claude"), "anthropic-version": "2023-06-01" },
    {
      model,
      messages,
      stream,
      max_tokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
      system: options.system,
      temperature: options.temperature,
    },
    options.signal
  );
  return { res, model };
}

/** Send a conversation and get the full reply. */
export async function chatClaude(messages: Message[], options: ChatOptions = {}): Promise<ChatResult> {
  const { res, model } = await send(messages, options, false);
  const data = await res.json();

  return {
    text: data.content.map((block: { text?: string }) => block.text ?? "").join(""),
    model: data.model ?? model,
    inputTokens: data.usage?.input_tokens,
    outputTokens: data.usage?.output_tokens,
  };
}

/** Send a single prompt and get the reply text. */
export async function askClaude(prompt: string, options: ChatOptions = {}): Promise<string> {
  return (await chatClaude([{ role: "user", content: prompt }], options)).text;
}

/** Stream the reply as it is generated. */
export async function* streamClaude(messages: Message[], options: ChatOptions = {}): AsyncGenerator<string> {
  const { res } = await send(messages, options, true);

  for await (const data of readSSE(res)) {
    const event = tryParse(data);
    if (event?.type === "content_block_delta" && event.delta?.text) yield event.delta.text;
  }
}
