# llm-autokit

Scaffolds a ready-to-use `llm/` folder into your project for **Claude**, **ChatGPT** and **Gemini** — plain, readable TypeScript with no runtime dependencies. You own the code and can edit it.

```bash
npm i -D llm-autokit
npx llm-autokit init            # asks which backend you use, then scaffolds it
```

`init` asks which backend you are integrating with:

| Backend | What you get |
|---|---|
| **Node.js** | An `llm/` folder you import in your server code, plus `.env.example` and the keys added to `.env` |
| **Supabase** | An Edge Function (Deno) plus the same LLM library, ready for `supabase functions deploy` |
| **Python** | An `llm/` package (standard library only) you import in your Python code, plus `.env.example` and the keys added to `.env` |

Options: `--backend node|supabase|python` (skips the question; without a terminal it defaults to `node`), `--dir <name>` (default `llm`; for Supabase it is also the function's name; for Python it is the import name, so letters, numbers and `_` only), `--force` (overwrite existing files).

If the target folder already exists, `init` asks whether to **create a new folder** (you type the name), **overwrite**, or **cancel**. Without a terminal it skips existing files; with `--force` it overwrites without asking.

## Python

```bash
npx llm-autokit init --backend python
```

Creates an `llm/` package with the same four functions in snake_case. It uses only the standard library, so there is nothing to `pip install`. Needs Python 3.9+.

```python
from llm import generate, chat, stream, generate_with

result = generate("Capital of France?")
print(result.data, result.provider)

person = generate("Sam is 30", format="json", schema='{ "name": string, "age": number }')
print(person.data["name"])

for chunk in stream("Write a haiku"):
    print(chunk, end="", flush=True)

pinned = generate_with("claude", "Hi", model="claude-opus-5-5")   # one provider, switches between its models
```

- Results have `data`, `text`, `provider`, `model`, `input_tokens`, `output_tokens`.
- Options are snake_case: `provider`, `fallback`, `model`, `system`, `temperature`, `max_tokens`, `format`, `schema`, `on_fallback`, and for `generate_with` `switch_models`, `on_switch`.
- Errors: `AllProvidersFailedError`, `AllModelsFailedError` (both with `.attempts`), `ValueError` for a model not in `models.json`, `LLMError` from the direct `ask_*` / `chat_*` / `stream_*` functions.
- Keys come from `.env` in the folder you run Python in (already-set environment variables win). Models are chosen in `llm/models.json`.
- Run the demo from your project root with `python -m llm.example`. The functions are synchronous; in an `async def` route use `await asyncio.to_thread(generate, prompt)`.

## Supabase Edge Functions

```bash
npx llm-autokit init --backend supabase
```

```
supabase/functions/
  _shared/llm/    the library: manager, claude, openai, gemini, config, models.ts, types, utils
  llm/index.ts    the edge function: HTTP in, generate / chat / stream / generateWith out
  .env            your API keys (loaded by `supabase functions serve`)
  .env.example
```

```bash
supabase functions serve llm                              # run locally
supabase secrets set --env-file supabase/functions/.env   # upload the keys
supabase functions deploy llm
```

Call it from your app with `supabase-js`:

```ts
const { data } = await supabase.functions.invoke("llm", {
  body: { action: "generate", prompt: "Capital of France?" },
});

// JSON output, chat, and one provider with model switching
await supabase.functions.invoke("llm", { body: { action: "generate", prompt: "Sam is 30", options: { format: "json", schema: '{ "name": string }' } } });
await supabase.functions.invoke("llm", { body: { action: "chat", messages: [{ role: "user", content: "Hi" }] } });
await supabase.functions.invoke("llm", { body: { action: "generateWith", provider: "claude", prompt: "Hi", options: { model: "claude-opus-5-5" } } });
```

`action: "stream"` replies with Server-Sent Events (`data: {"text":"..."}` per chunk, then `data: "[DONE]"`); read it with `fetch`.

- Accepted `options`: `provider`, `fallback`, `switchModels`, `model`, `system`, `temperature`, `maxTokens` (capped at 4096), `format`, `schema`.
- Errors: `400` bad request or a model not in `models.ts`, `502` every provider/model failed (with `attempts`), `500` no API keys set.
- Models are chosen in `_shared/llm/models.ts` (the Node scaffold uses `models.json`).
- Keep Supabase's default **JWT verification** on. Without it anyone could call the function and spend your API credits.
- Use the library from your own functions too: `import { generate } from "../_shared/llm/index.ts"`.

## What you get (Node.js)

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
