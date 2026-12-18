# llm-autokit: package structure

A complete map of the `package/` folder: what each file does, how the pieces connect, what ships to npm, and what a user's project looks like after running `npx llm-autokit init`.

- [1. What the package is](#1-what-the-package-is)
- [2. Folder tree](#2-folder-tree)
- [3. How the pieces connect](#3-how-the-pieces-connect)
- [4. The CLI (`src/cli.ts`)](#4-the-cli-srcclits)
- [5. The scaffold (`templates/`)](#5-the-scaffold-templates)
- [6. What the user gets after `init`](#6-what-the-user-gets-after-init)
- [7. Scaffold API reference](#7-scaffold-api-reference)
- [8. Configuration: `.env` and `models.json`](#8-configuration-env-and-modelsjson)
- [9. The programmatic library (`src/`)](#9-the-programmatic-library-src)
- [10. Build and publish pipeline](#10-build-and-publish-pipeline)
- [11. `package.json` fields explained](#11-packagejson-fields-explained)
- [12. Design rules](#12-design-rules)
- [13. Common changes: where to edit](#13-common-changes-where-to-edit)
- [14. Roadmap](#14-roadmap)

---

## 1. What the package is

`llm-autokit` has **two surfaces** in one npm package:

| Surface | Entry | Purpose |
|---|---|---|
| **CLI + scaffold** (primary) | `npx llm-autokit init` | Asks for a backend (Node.js, Supabase or Python) and copies small, readable TypeScript into the user's project. The user owns and edits that code. |
| **Programmatic library** (original API) | `import … from "llm-autokit"` | A compiled dual ESM/CJS library: `createLLM`, `ask`, `askStream`, and config helpers. |

The README and the website describe the scaffold. The library is the first version of the package and still ships.

Core ideas, in both surfaces:

- **Zero runtime dependencies.** Only the built-in `fetch`.
- **Three providers:** Claude (Anthropic), ChatGPT (OpenAI), Gemini (Google).
- **Keys live in `.env`.** One variable per provider; providers without a key are skipped.
- **Models are chosen in a JSON file** (`models.json`, scaffold only).

---

## 2. Folder tree

```
package/
├── LICENSE                     MIT, copyright rana-devanand
├── README.md                   User-facing docs (ships to npm)
├── STRUCTURE.md                This file (repo only, not published)
├── package.json                Name, exports, bin, scripts, files whitelist
├── package-lock.json
├── tsconfig.json               ESM build (module NodeNext → dist/esm)
├── tsconfig.cjs.json           CJS build (extends the above → dist/cjs, skips cli.ts)
│
├── src/                        TypeScript source of the compiled part
│   ├── cli.ts                  `llm-autokit init`: copies templates, writes .env files
│   ├── index.ts                Public exports of the programmatic library
│   ├── client.ts               createLLM, autoConfigure, ask, askStream, DEFAULT_MODELS
│   ├── config.ts               Env detection and .env read/write helpers
│   ├── errors.ts               LLMError
│   ├── http.ts                 fetch wrapper (JSON POST, timeout, abort signal, LLMError)
│   ├── types.ts                Shared types for the library
│   └── providers/
│       ├── anthropic.ts        Claude REST adapter
│       ├── openai.ts           ChatGPT REST adapter
│       └── gemini.ts           Gemini REST adapter
│
├── templates/                  Source of the scaffolds, one folder per backend
│   ├── shared/                 Runtime-independent code, copied into EVERY backend
│   │   ├── manager.ts          generate, chat, stream, generateWith + fallback logic
│   │   ├── claude.ts           askClaude / chatClaude / streamClaude
│   │   ├── openai.ts           askOpenAI / chatOpenAI / streamOpenAI
│   │   ├── gemini.ts           askGemini / chatGemini / streamGemini
│   │   ├── types.ts            Provider, Message, options and result types
│   │   └── utils.ts            postJson, readSSE (stream parser), tryParse
│   ├── node/                   Node.js only
│   │   ├── index.ts            Single entry point: re-exports everything
│   │   ├── config.ts           Env key names, provider order, models.json loader (process.env, fs)
│   │   ├── models.json         The models each provider may use (user edits this)
│   │   └── example.ts          Runnable demo of every function
│   ├── python/                 Python only (standard library, Python 3.9+): copied as-is into <dir>/
│   │   ├── __init__.py         Entry point: from llm import generate, chat, stream, generate_with
│   │   ├── manager.py          Same four functions and fallback logic, in snake_case
│   │   ├── claude.py openai.py gemini.py   ask_* / chat_* / stream_* per provider (urllib)
│   │   ├── config.py           Env key names, order, models.json loader, tiny .env loader
│   │   ├── models.json         Same shape as the Node one (read from next to config.py)
│   │   ├── schemas.py          Result / ChatResult / Message (not types.py: avoids shadowing stdlib)
│   │   ├── _http.py            post_json, read_sse, LLMError (not http.py: avoids shadowing stdlib)
│   │   └── example.py          Run with: python -m llm.example
│   └── supabase/               Supabase Edge Functions only (Deno)
│       ├── lib/                Goes to supabase/functions/_shared/<dir>/
│       │   ├── index.ts        Entry point (imports carry .ts extensions)
│       │   ├── config.ts       Same API as the Node config, reads Deno.env
│       │   └── models.ts       The models each provider may use (a .ts file, no fs in edge functions)
│       └── function/
│           └── index.ts        Goes to supabase/functions/<dir>/index.ts: the HTTP handler
│
├── dist/                       Build output (generated, ships to npm, git-ignored)
│   ├── esm/                    ESM build + cli.js (the `bin`)  → {"type":"module"}
│   └── cjs/                    CommonJS build (no cli)         → {"type":"commonjs"}
│
├── bin/                        Empty folder (unused; safe to delete)
└── node_modules/               Dev dependencies (not published)
```

**Ships to npm** (`files` whitelist, plus `LICENSE` and `package.json` which npm always adds): `dist/`, `templates/`, `README.md`.
**Does not ship:** `src/`, `tsconfig*.json`, `STRUCTURE.md`, `node_modules/`.

---

## 3. How the pieces connect

### Install and scaffold flow (Node.js; the Supabase flow is in section 5b)

```
npm i -D llm-autokit
        │
        ▼
npx llm-autokit init [--dir llm] [--force]
        │   (dist/esm/cli.js, built from src/cli.ts)
        │
        ├── copies   templates/*            →  <your-project>/llm/*
        │            config.ts gets its models.json path rewritten to match --dir
        ├── writes   .env.example           (if missing, or with --force)
        └── appends  missing key names      →  .env   (never overwrites values)
```

### Runtime call flow inside the scaffold

```
your app
   │  import { generate, chat, stream, generateWith } from "./llm"
   ▼
index.ts ──► manager.ts
                │  picks providers      config.ts  (LLM_PROVIDER_ORDER, hasApiKey)
                │  picks models         config.ts  (reads models.json)
                ▼
        claude.ts / openai.ts / gemini.ts      (one adapter per provider)
                │  builds the request, parses the reply
                ▼
            utils.ts  postJson / readSSE       (fetch + streaming)
                ▼
        provider REST API
```

### Template dependency graph

```
types.ts ◄── config.ts ◄── claude.ts ──┐
   ▲            ▲        ◄── openai.ts ─┼──► manager.ts ──► index.ts
   │            └─────── ◄── gemini.ts ─┘        ▲
   └─────────────────────── utils.ts ─────────────┘ (used by the adapters)
```

---

## 4. The CLI (`src/cli.ts`)

```
Usage: llm-autokit init [--backend node|supabase|python] [--dir llm] [--force]
```

| Flag | Default | Effect |
|---|---|---|
| `--backend <name>` | asked | `node`, `supabase` or `python`. When omitted in a terminal, `init` shows a menu. Without a terminal it defaults to `node`, so scripts keep working. |
| `--dir <name>` | `llm` | Folder to create in the current directory. Also rewrites the `models.json` path inside the copied `config.ts`. |
| `--force` | off | Overwrite files that already exist. Without it, existing files are skipped and reported. |

Steps, in order:

1. Pick the backend (flag, menu, or the `node` default).
1b. If the target folder already exists (and no `--force`, and a terminal is attached), ask: new folder (prompts for a name, rejects names that are taken), overwrite, or cancel. Without a terminal, existing files are skipped as before.
2. Copy `templates/shared/` plus that backend's folder (Supabase also rewrites relative imports to end in `.ts`, which Deno requires). Existing files are skipped unless `--force`. For Node, `config.ts` is rewritten so `"llm/models.json"` becomes `"<dir>/models.json"`.
3. Write `.env.example` (only if missing or with `--force`).
4. Append any missing `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` lines to `.env`, with empty values and a comment saying where to get each key. Existing values are never touched.
5. Print next steps.

The CLI is ESM-only (it uses `import.meta.url`), which is why it is excluded from the CJS build.

---

## 5. The scaffold (`templates/`)

| File | Responsibility |
|---|---|
| `index.ts` | One import path for users: `import { … } from "./llm"`. Re-exports the manager, all three provider modules, config and types. |
| `manager.ts` | The four public functions plus the fallback engine (details below). |
| `claude.ts`, `openai.ts`, `gemini.ts` | One adapter each. Every adapter exports `ask*` (prompt in, result out), `chat*` (messages in) and `stream*` (async generator of text chunks). Each file starts with usage examples. |
| `config.ts` | API-key env names, provider order, `models.json` loader, defaults (`DEFAULT_MAX_TOKENS = 1024`, `TIMEOUT_MS = 60_000`), `hasApiKey`, `getApiKey`. Loads `.env` automatically on Node 20.6+. |
| `models.json` | Allowed models per provider and each provider's default. |
| `types.ts` | `Provider`, `Message`, `ChatOptions`, `ChatResult`, `Format`, `ManagerOptions`, `GenerateOptions`, `GenerateWithOptions`, `ManagedResult`, `GenerateResult<T>`. |
| `utils.ts` | `postJson` (POST with timeout and readable errors), `readSSE` (server-sent-events parser for streaming), `tryParse`. |
| `example.ts` | Runnable demo: `npx tsx llm/example.ts`. |

### How `manager.ts` behaves

| Function | Behaviour |
|---|---|
| `generate(prompt, options)` | One-shot request. `format`: `"text"`, `"markdown"` or `"json"` (parsed object in `data`). Tries providers in order; any failure moves to the next. Unparseable JSON counts as a failure. |
| `chat(messages, options)` | Multi-turn conversation with the same fallback rules. |
| `stream(input, options)` | Async generator of text chunks. Falls back only **before the first chunk**; once text is flowing, errors are thrown. |
| `generateWith(provider, prompt, options)` | Restricted to **one provider**. Uses `options.model` (or the provider's `default`), which must be listed in `models.json`; if it fails, tries the provider's other listed models in file order. `switchModels: false` disables that. |

Shared rules:

- **Provider order:** `LLM_PROVIDER_ORDER` in `.env`, else `claude, openai, gemini`. A provider passed as `options.provider` goes first.
- **Skipped providers:** those without an API key are never tried.
- **Aborts:** if `signal` is aborted, the error is thrown immediately and nothing falls back.
- **`model` option:** applies only to the first provider tried, because model names differ per provider.
- **Errors:** `AllProvidersFailedError` (`.attempts: { provider, error }[]`) and `AllModelsFailedError` (`.provider`, `.attempts: { model, error }[]`).
- **Callbacks:** `onFallback(failedProvider, error)` for `generate`/`chat`/`stream`; `onSwitch(failedModel, error)` for `generateWith`.

---

### 5a. The Python scaffold

`npx llm-autokit init --backend python` copies `templates/python/` into `<dir>/` (default `llm/`) and writes the same `.env` files as Node. Notes:

- It is a hand-written port, not generated from `shared/`: same behaviour and error types, Python naming (`generate_with`, `max_tokens`, `on_fallback`), dataclass results with attribute access, synchronous calls and generators for `stream`.
- File names avoid the standard library: `schemas.py` (not `types.py`) and `_http.py` (not `http.py`), so running a script from inside the folder never shadows `types`/`http`.
- `--dir` must be a valid module name (`^[A-Za-z_][A-Za-z0-9_]*$`); the CLI rejects anything else, including in the "new folder" prompt.
- `models.json` is found relative to `config.py`, so the CLI does not rewrite any path.
- There is no abort signal; a caller stops a stream by closing the generator.
- Keep behaviour in step with `shared/manager.ts` when you change fallback rules.

### 5b. The Supabase scaffold

`npx llm-autokit init --backend supabase` writes, relative to the project root:

```
supabase/functions/
├── _shared/<dir>/       the library (shared/ + supabase/lib/); import from your own functions
├── <dir>/index.ts       the edge function
├── .env                 key names added (empty values); loaded by `supabase functions serve`
└── .env.example
```

`<dir>/index.ts` is a `Deno.serve` handler. `POST` with `{ action, prompt | messages, provider?, options? }`:

| `action` | Calls | Response |
|---|---|---|
| `generate` | `generate()` | JSON result |
| `chat` | `chat()` | JSON result |
| `generateWith` | `generateWith(provider, ...)` | JSON result |
| `stream` | `stream()` | Server-Sent Events: `data: {"text":"..."}` per chunk, then `data: "[DONE]"` |

Safety rules in the handler: only whitelisted `options` pass through (no callbacks), `maxTokens` is capped at 4096, the request's abort signal cancels the LLM call, and Supabase JWT verification is left on (the default). Errors map to `400` (bad request / unlisted model), `502` (all providers or models failed, with `attempts`) and `500`. Streams that fail before the first chunk return a real error status instead of an empty `200`.

Keys are Supabase secrets read with `Deno.env.get`. Locally they come from `supabase/functions/.env`; for a deployed function use `supabase secrets set --env-file supabase/functions/.env`.

## 6. What the user gets after `init` (Node.js)

```
your-project/
├── .env                 ← key names added (empty values); keep out of git
├── .env.example         ← template to commit
└── llm/
    ├── index.ts         ← import from here
    ├── manager.ts
    ├── claude.ts
    ├── openai.ts
    ├── gemini.ts
    ├── config.ts
    ├── models.json      ← choose your models here
    ├── types.ts
    ├── utils.ts
    └── example.ts
```

Requirements on the user's side: Node 18+ (Node 20.6+ to auto-load `.env`), and a TypeScript runner or setup that handles extensionless imports (`tsx`, `ts-node`, Vite, esbuild, or `tsc` with `moduleResolution: "bundler"`). No `resolveJsonModule` is needed because `models.json` is read at runtime with `fs`.

---

## 7. Scaffold API reference

```ts
import {
  generate, chat, stream, generateWith,          // manager.ts
  listModels, MODELS, DEFAULT_MODELS,            // config.ts
  getProviderOrder, hasApiKey, getApiKey, ENV_KEYS,
  askClaude, chatClaude, streamClaude,           // direct, no fallback
  askOpenAI, chatOpenAI, streamOpenAI,
  askGemini, chatGemini, streamGemini,
  AllProvidersFailedError, AllModelsFailedError,
} from "./llm";
```

**Options common to `generate`, `chat`, `stream`:** `provider`, `fallback` (default `true`), `model`, `system`, `temperature`, `maxTokens`, `signal`, `onFallback`.
**`generate` only:** `format`, `schema`.
**`generateWith` only:** `model`, `switchModels` (default `true`), `onSwitch`, plus `format`, `schema`, `system`, `temperature`, `maxTokens`, `signal`.

**Results:** `generate` and `generateWith` return `{ data, text, provider, model, inputTokens?, outputTokens? }`; `chat` returns the same without `data`; `stream` yields strings.

Full parameter tables live on the website docs pages.

---

## 8. Configuration: `.env` and `models.json`

### `.env`

| Variable | Required | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | one of three | Claude key |
| `OPENAI_API_KEY` | one of three | ChatGPT key |
| `GEMINI_API_KEY` | one of three | Gemini key |
| `LLM_PROVIDER_ORDER` | no | Comma-separated order, e.g. `openai,claude,gemini` |
| `LLM_MODELS_FILE` | no | Path to `models.json` if it is not at `<dir>/models.json` |

### `models.json`

```json
{
  "claude": { "default": "claude-sonnet-5-5", "models": ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"] },
  "openai": { "default": "gpt-4o-mini",       "models": ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"] },
  "gemini": { "default": "gemini-2.5-flash",  "models": ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro", "gemini-2.0-flash"] }
}
```

- `default`: used whenever `model` is not passed, in every function. It is always placed first in the list.
- `models`: the allowed list for `generateWith`; its order is the switching order.
- Read **once at startup**, relative to the folder the app runs from.
- Missing file → one built-in model per provider. Unreadable or invalid JSON → a console warning, then the built-in defaults.
- Model names change over time; check them against what your API keys can access.

---

## 9. The programmatic library (`src/`)

Compiled to `dist/` and importable as `llm-autokit`.

```ts
import { createLLM, ask, askStream, autoConfigure, LLMError } from "llm-autokit";
```

| Export | From | Role |
|---|---|---|
| `createLLM`, `autoConfigure`, `ask`, `askStream`, `DEFAULT_MODELS` | `client.ts` | `createLLM` builds a client for one provider; `autoConfigure` builds one from the keys it finds (optionally `prefer`, `model`); `ask` / `askStream` are one-call shortcuts |
| `detectProviders`, `getApiKey`, `loadEnv`, `writeEnv`, `ENV_KEYS`, `PROVIDERS` | `config.ts` | Find which keys exist; read/write `.env` |
| `LLMError` | `errors.ts` | Error with `status`, `provider` and the parsed response `body` |
| types | `types.ts` | `ChatOptions`, `ChatResponse`, `LLMClient`, `LLMConfig`, `Message`, `Provider`, `ProviderName`, `Usage` |

`http.ts` is the shared fetch wrapper (POST with a timeout, merges an abort signal, turns failures into `LLMError`); `providers/*.ts` hold the three REST adapters.

> This library does **not** include `generate`, `chat`, `stream` or `generateWith`. Those exist only in the scaffolded `llm/` folder.

---

## 10. Build and publish pipeline

```bash
npm run build       # rm -rf dist && tsc && tsc -p tsconfig.cjs.json
                    #   && write dist/cjs/package.json {"type":"commonjs"}
                    #   && write dist/esm/package.json {"type":"module"}
                    #   && chmod +x dist/esm/cli.js
npm run dev         # tsc --watch (ESM output)
npm pack --dry-run  # preview exactly what would be uploaded
npm publish         # prepublishOnly runs the build first
```

Why two builds: Node resolves `import` and `require` through the `exports` map. The two tiny `package.json` markers inside `dist/esm` and `dist/cjs` make Node treat each folder as the right module type.

Release checklist:

1. Bump `version` in `package.json` (a version number can never be reused).
2. `npm run build` and `npm pack --dry-run`; confirm no secrets and the expected 50-ish files.
3. Test the tarball: `npm pack`, install it in an empty folder, run `npx llm-autokit init`.
4. `npm publish` (needs `npm login` and a 2FA code).
5. In a clean folder: `npm i llm-autokit && npx llm-autokit init`.

---

## 11. `package.json` fields explained

| Field | Value | Why |
|---|---|---|
| `name` | `llm-autokit` | Unscoped public name |
| `version` | `0.1.0` | 0.x signals an early release |
| `type` | `module` | Source is ESM; `dist/*/package.json` override per build |
| `main` | `./dist/cjs/index.js` | Fallback for tools that ignore `exports` |
| `types` | `./dist/esm/index.d.ts` | Type declarations |
| `exports["."]` | `import` → ESM, `require` → CJS (each with its own types) | Dual-format support |
| `bin` | `llm-autokit` → `./dist/esm/cli.js` | The `npx llm-autokit` command |
| `files` | `dist`, `templates`, `README.md` | Whitelist of what ships |
| `engines.node` | `>=18` | Needs built-in `fetch` |
| `publishConfig.access` | `public` | Makes `npm publish` public by default |
| `license` / `author` | `MIT` / `rana-devanand` | Matches `LICENSE` |
| `repository`, `homepage`, `bugs` | not set | To add once a repository URL exists |

---

## 12. Design rules

1. **No runtime dependencies.** Anything that needs a dependency does not belong here.
2. **Scaffold files are the product.** They must read like hand-written code: short, commented at the top with a usage example, consistently formatted.
3. **Never overwrite user data.** `init` skips existing files and never changes an existing `.env` value.
4. **Providers are interchangeable.** All adapters expose the same three functions with the same options.
5. **Fail soft, report loudly.** Fall back automatically, but always say who answered and why others failed (`provider`, `attempts`, `onFallback`, `onSwitch`).
6. **Honour cancellation.** An aborted request never triggers a fallback.
7. **Secrets stay in `.env`.** Nothing in the package contains a real key.

---

## 13. Common changes: where to edit

| I want to… | Edit |
|---|---|
| Change default or allowed models | `templates/node/models.json` and `templates/supabase/lib/models.ts` |
| Add a model name for everyone | the same two files (and bump the version) |
| Add a provider | New `templates/shared/<name>.ts` (copy `openai.ts`) **and** `templates/python/<name>.py`, add it to `Provider` in `shared/types.ts`, `ENV_KEYS` in **both** `node/config.ts` and `supabase/lib/config.ts`, `adapters` in `shared/manager.ts`, both `index.ts` exports, `PROVIDERS` in `supabase/function/index.ts`, the key list in `src/cli.ts`, and the models in `node/models.json` and `supabase/lib/models.ts` |
| Add a backend | New `templates/<backend>/` folder, an entry in `BACKENDS` and a `scaffold<Backend>()` function in `src/cli.ts` |
| Change the Supabase HTTP API | `templates/supabase/function/index.ts` |
| Change fallback behaviour (all backends) | `templates/shared/manager.ts` (`withFallback`, `pickProviders`, `generateWith`) |
| Change the files `init` creates | Add or remove files in the matching `templates/` folder (the CLI copies each whole folder) |
| Change the `.env` text `init` writes | `ENV_VARS` and `writeEnvFiles` in `src/cli.ts` |
| Change CLI flags | `src/cli.ts` |
| Change the compiled library | `src/*` then `npm run build` |

After editing `templates/`, refresh a test project with `npx llm-autokit init --force` and run its `example.ts`.

---

## 14. Roadmap

- **Node.js**: available now (this package).
- **Supabase**: available now (Edge Function scaffold, same functions, models in `models.ts`).
- **Python**: available now (standard library only, same functions in snake_case, same `models.json`).

More technologies will be announced as they launch. When a new runtime is added, keep the same function names (`generate`, `chat`, `stream`, `generateWith`) and the same `models.json` shape so projects behave the same everywhere.
