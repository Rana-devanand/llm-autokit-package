/**
 * Single entry point for your own edge functions:
 *   import { generate, chat, stream } from "../_shared/llm/index.ts";
 *
 * generate()  one-shot request, choose the format ("text" | "markdown" | "json")
 * chat()      multi-turn conversation
 * stream()    streaming reply
 * All three auto-switch to a fallback provider when one fails (see manager.ts).
 *
 * generateWith()  stay on ONE provider; switches between its models listed in models.ts
 * listModels()    the models you allowed for a provider (models.ts)
 *
 * Need a specific model with no switching at all? Use askClaude / askOpenAI / askGemini directly.
 */
export * from "./manager.ts";
export * from "./claude.ts";
export * from "./openai.ts";
export * from "./gemini.ts";
export * from "./config.ts";
export type * from "./types.ts";
