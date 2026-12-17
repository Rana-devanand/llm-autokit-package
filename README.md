# llm-autokit

Scaffolds a ready-to-use `llm/` folder into your project for **Claude**, **ChatGPT** and **Gemini** — plain, readable TypeScript with no runtime dependencies. You own the code and can edit it.

```bash
npm i -D llm-autokit
npx llm-autokit init            # creates ./llm, .env.example and adds the keys to .env
```

Options: `--dir <name>` (default `llm`), `--force` (overwrite existing files).

## What you get

```
llm/
  manager.ts   generate(), chat(), stream() — with automatic provider fallback; generateWith() — one provider, model switching
  models.json  the models you allow for each provider (edit this to choose)
  claude.ts    askClaude, chatClaude, streamClaude   (direct, no fallback)
  openai.ts    askOpenAI, chatOpenAI, streamOpenAI
  gemini.ts    askGemini, chatGemini, streamGemini
  config.ts    env key names, default models, provider order
  types.ts / utils.ts / example.ts
.env.example
```

## .env

```
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
GEMINI_API_KEY=

# Optional: the order providers are tried in (first = default)
LLM_PROVIDER_ORDER=claude,openai,gemini
```

Providers without a key are skipped automatically.

## The manager

You never pick a provider. Requests go to the default one; if it fails (bad key, rate limit, outage, invalid JSON) the manager switches to the next.

```ts
import { generate, chat, stream } from "./llm";

// 1. generate — one-shot, you choose the format: "text" | "markdown" | "json"
const { data } = await generate("Capital of France?");
const { data: md } = await generate("Explain closures", { format: "markdown" });
const { data: user } = await generate<{ name: string; age: number }>("Sam is 30", {
  format: "json",
  schema: '{ "name": string, "age": number }',
});

// 2. chat — conversations
const { text, provider } = await chat([
  { role: "user", content: "My name is Sam." },
  { role: "assistant", content: "Hi Sam!" },
  { role: "user", content: "What's my name?" },
]);

// 3. stream
for await (const chunk of stream("Write a haiku")) process.stdout.write(chunk);
```

Options for all three: `provider` (try first), `fallback` (default `true`), `model` (applies to the first provider tried), `system`, `temperature`, `maxTokens`, `signal`, `onFallback(failed, error)`.
Results include `provider` (who answered). If everyone fails you get `AllProvidersFailedError` with `.attempts`.
`stream` falls back only before the first chunk arrives.

## Choosing models: `models.json`

`llm/models.json` lists the models you allow for each provider. Edit it to choose what your app may use.

```json
{
  "openai": {
    "default": "gpt-4o-mini",
    "models": ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"]
  }
}
```

- `default` is used whenever you don't pass `model`. Change it to change the model for the whole app.
- `models` is your allowed list. Order matters for `generateWith` (below). Remove models you never want used.
- The file is read once at startup from `llm/models.json` relative to where you run your app. Set `LLM_MODELS_FILE` in `.env` to point somewhere else. If it is missing, built-in defaults are used.
- `listModels("openai")` returns the list, handy for a model picker.

## `generateWith` — one provider, switch between its models

`generate` moves across providers. `generateWith` does the opposite: it **stays on the provider you name** and only moves between that provider's models from `models.json`.

```ts
import { generateWith } from "./llm";

await generateWith("openai", "Hi");                                   // the default OpenAI model
await generateWith("openai", "Hi", { model: "gpt-4o" });              // a model from models.json
await generateWith("gemini", "Hi", { switchModels: false });          // exactly one model, no switching

const { data, provider, model } = await generateWith<{ name: string }>("claude", "Sam is 30", {
  model: "claude-opus-5-5",
  format: "json",
  schema: '{ "name": string }',
  onSwitch: (failedModel, error) => console.warn(`${failedModel} failed, trying the next`),
});
```

If `claude-opus-5-5` fails, the other Claude models in `models.json` are tried in order. Other providers are never used. If all fail you get `AllModelsFailedError` with `.provider` and `.attempts` (`{ model, error }[]`). A `model` that isn't in `models.json` throws straight away, before any request, and lists the allowed ones.
It takes the same options as `generate` (`format`, `schema`, `system`, `temperature`, `maxTokens`, `signal`) plus `model`, `switchModels` (default `true`) and `onSwitch`.

Need one specific model with no switching at all? Use `askClaude`, `chatOpenAI`, `streamGemini`, etc.
Run the demo with `npx tsx llm/example.ts`. Requires Node 18+ (Node 20.6+ auto-loads `.env`).
