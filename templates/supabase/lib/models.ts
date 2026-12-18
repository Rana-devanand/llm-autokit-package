/**
 * The models each provider may use. Edit this file to choose.
 *
 *   default  used whenever you don't pass `model`
 *   models   your allowed list; order = the order generateWith() switches in
 *
 * (The Node scaffold keeps this in models.json. Edge functions bundle TypeScript,
 * so it lives in a .ts file here.)
 */
export default {
  claude: {
    default: "claude-sonnet-5-5",
    models: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
  },
  openai: {
    default: "gpt-4o-mini",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"],
  },
  gemini: {
    default: "gemini-2.5-flash",
    models: ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro", "gemini-2.0-flash"],
  },
} as Record<string, { default: string; models: string[] }>;
