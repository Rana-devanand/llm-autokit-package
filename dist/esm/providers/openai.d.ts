import type { LLMConfig, Provider } from "../types.js";
export declare const OPENAI_DEFAULT_MODEL = "gpt-4o-mini";
export declare function openai(cfg: LLMConfig): Provider;
