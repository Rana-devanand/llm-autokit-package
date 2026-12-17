/**
 * Single entry point:  import { generate, chat, stream } from "./llm";
 *
 * generate()  one-shot request, choose the format ("text" | "markdown" | "json")
 * chat()      multi-turn conversation
 * stream()    streaming reply
 * All three auto-switch to a fallback provider when one fails (see manager.ts).
 *
 * generateWith()  stay on ONE provider; switches between its models listed in models.json
 * listModels()    the models you allowed for a provider (models.json)
 *
 * Need a specific model with no switching at all? Use askClaude / askOpenAI / askGemini directly.
 */
export * from "./manager";
export * from "./claude";
export * from "./openai";
export * from "./gemini";
export * from "./config";
export type * from "./types";
