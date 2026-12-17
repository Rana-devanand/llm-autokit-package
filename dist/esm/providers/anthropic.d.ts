import type { LLMConfig, Provider } from "../types.js";
export declare const ANTHROPIC_DEFAULT_MODEL = "claude-sonnet-5-5";
export declare function anthropic(cfg: LLMConfig): Provider;
