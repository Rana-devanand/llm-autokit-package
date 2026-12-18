#!/usr/bin/env node
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "../../templates");
/** Backends you can scaffold. `ready: false` shows up in the menu as "coming soon". */
const BACKENDS = [
    { id: "node", label: "Node.js", hint: "an llm/ folder you import in your server code", ready: true },
    { id: "supabase", label: "Supabase", hint: "an Edge Function (Deno) you deploy with the Supabase CLI", ready: true },
    { id: "python", label: "Python", hint: "an llm/ package (standard library only) you import in your Python code", ready: true },
];
const ENV_VARS = [
    ["ANTHROPIC_API_KEY", "Claude  — https://console.anthropic.com"],
    ["OPENAI_API_KEY", "ChatGPT — https://platform.openai.com/api-keys"],
    ["GEMINI_API_KEY", "Gemini  — https://aistudio.google.com/apikey"],
];
const USAGE = `Usage: llm-autokit init [--backend node|supabase|python] [--dir llm] [--force]
  Scaffolds ready-to-use LLM functions and adds API key names to your env file.

  --backend <name>  node | supabase | python. Asked interactively when omitted (node when not a terminal).
  --dir <name>      Folder name (default "llm"). For supabase it is also the edge function's name.
  --force           Overwrite files that already exist.`;
const args = process.argv.slice(2);
const command = args[0];
let force = args.includes("--force");
let dirName = flagValue("--dir") ?? "llm";
const DIR_PATTERN = /^[\w.-]+$/;
/** The Python folder becomes `from <dir> import ...`, so it must be a valid module name. */
const PYTHON_DIR_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const dirError = (backend, name) => backend === "python"
    ? PYTHON_DIR_PATTERN.test(name) ? undefined : "For Python, use letters, numbers and \"_\" only, starting with a letter or \"_\" (it becomes the import name)."
    : DIR_PATTERN.test(name) ? undefined : 'Use only letters, numbers, "-", "_" and ".".';
const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
function flagValue(flag) {
    const at = args.indexOf(flag);
    return at >= 0 ? args[at + 1] : undefined;
}
async function main() {
    if (command !== "init")
        return console.log(USAGE);
    if (!DIR_PATTERN.test(dirName))
        fail(`--dir "${dirName}" may only contain letters, numbers, "-", "_" and ".".`);
    const backend = await chooseBackend();
    const problem = dirError(backend, dirName);
    if (problem)
        fail(`--dir "${dirName}": ${problem}`);
    await handleExisting(backend);
    if (backend === "supabase")
        scaffoldSupabase();
    else if (backend === "python")
        scaffoldPython();
    else
        scaffoldNode();
}
/* ---------- choosing the backend ---------- */
async function chooseBackend() {
    const requested = flagValue("--backend");
    if (requested) {
        const match = BACKENDS.find((b) => b.id === requested.toLowerCase());
        if (!match)
            fail(`Unknown backend "${requested}". Choose one of: ${BACKENDS.filter((b) => b.ready).map((b) => b.id).join(", ")}.`);
        if (!match.ready)
            fail(`${match.label} is not available yet. Choose one of: ${BACKENDS.filter((b) => b.ready).map((b) => b.id).join(", ")}.`);
        return match.id;
    }
    // Scripts and CI have no one to ask; keep the original behaviour there.
    if (!interactive)
        return "node";
    return select("Which backend are you integrating with?", BACKENDS.map((b) => ({ value: b.id, label: b.label, hint: b.ready ? b.hint : "coming soon", disabled: !b.ready })));
}
/* ---------- folder already exists? ---------- */
/** Folders the chosen backend would write into. */
const targetsFor = (backend, dir) => backend === "supabase"
    ? [join("supabase/functions/_shared", dir), join("supabase/functions", dir)]
    : [dir];
/**
 * If the folder is already there, ask: overwrite, use a new folder name, or cancel.
 * Not asked with --force (you already chose overwrite) or without a terminal (existing files are skipped).
 */
async function handleExisting(backend) {
    const taken = (dir) => targetsFor(backend, dir).filter((path) => existsSync(resolve(process.cwd(), path)));
    if (force || !interactive || !taken(dirName).length)
        return;
    console.log(`\n${taken(dirName).join(" and ")} already ${taken(dirName).length > 1 ? "exist" : "exists"}.\n`);
    const choice = await select("What do you want to do?", [
        { value: "new", label: "Create in a new folder", hint: "keeps your existing files untouched" },
        { value: "overwrite", label: "Overwrite", hint: "replace the existing files" },
        { value: "cancel", label: "Cancel", hint: "" },
    ]);
    if (choice === "cancel") {
        console.log("Cancelled. Nothing was changed.");
        process.exit(0);
    }
    if (choice === "overwrite") {
        force = true;
        return;
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on("SIGINT", () => process.exit(130));
    try {
        while (true) {
            const name = (await rl.question("New folder name: ")).trim();
            const problem = dirError(backend, name);
            if (problem)
                console.log(problem);
            else if (taken(name).length)
                console.log(`${taken(name).join(" and ")} already exists. Choose another name.`);
            else {
                dirName = name;
                console.log();
                return;
            }
        }
    }
    finally {
        rl.close();
    }
}
/** Arrow-key menu (like create-vite): up/down or j/k to move, 1-9 to jump, Enter to confirm, Ctrl+C to quit. */
function select(title, choices) {
    const dim = (t) => `\x1b[2m${t}\x1b[22m`;
    const cyan = (t) => `\x1b[36m${t}\x1b[39m`;
    const width = Math.max(...choices.map((c) => c.label.length));
    let index = 0;
    let note = "";
    const render = (first) => {
        if (!first)
            process.stdout.write(`\x1b[${choices.length + 2}A`); // back to the top of the menu
        const lines = choices.map((c, i) => {
            const label = c.label.padEnd(width);
            if (i === index)
                return `${cyan("❯")} ${cyan(label)} ${dim(c.hint)}`;
            return `  ${c.disabled ? dim(label) : label} ${dim(c.hint)}`;
        });
        const footer = note || dim("↑/↓ to move, Enter to select");
        process.stdout.write(`${[...lines, "", footer].map((l) => `\x1b[2K${l}`).join("\n")}\n`);
    };
    console.log(`${title}\n`);
    process.stdout.write("\x1b[?25l"); // hide cursor
    render(true);
    return new Promise((resolvePick) => {
        const stdin = process.stdin;
        emitKeypressEvents(stdin);
        stdin.setRawMode(true);
        stdin.resume();
        const finish = () => {
            stdin.off("keypress", onKey);
            stdin.setRawMode(false);
            stdin.pause();
            process.stdout.write("\x1b[?25h");
        };
        const onKey = (_, key) => {
            note = "";
            if (key.ctrl && key.name === "c") {
                finish();
                process.exit(130);
            }
            else if (key.name === "up" || key.name === "k")
                index = (index + choices.length - 1) % choices.length;
            else if (key.name === "down" || key.name === "j")
                index = (index + 1) % choices.length;
            else if (key.sequence && /^[1-9]$/.test(key.sequence) && choices[Number(key.sequence) - 1])
                index = Number(key.sequence) - 1;
            else if (key.name === "return") {
                const pick = choices[index];
                if (!pick.disabled) {
                    finish();
                    console.log(`\nSelected: ${pick.label}\n`);
                    return resolvePick(pick.value);
                }
                note = `${pick.label} is not available yet.`;
            }
            render(false);
        };
        stdin.on("keypress", onKey);
    });
}
/* ---------- Node.js ---------- */
function scaffoldNode() {
    const target = resolve(process.cwd(), dirName);
    copyFiles(join(TEMPLATES, "shared"), target, dirName);
    copyFiles(join(TEMPLATES, "node"), target, dirName, (file, source) => 
    // config.ts reads models.json from the folder name you chose
    file === "config.ts" ? source.replace('"llm/models.json"', JSON.stringify(`${dirName}/models.json`)) : source);
    writeEnvFiles(".env", ".env.example", "# Optional: order the manager tries providers in (first = default)\n# LLM_PROVIDER_ORDER=claude,openai,gemini\n");
    console.log(`
Done! Next steps:
  1. Put your API key(s) in .env
  2. Pick your models in ${dirName}/models.json
  3. Import:  import { generate, chat, stream } from "./${dirName}";
  4. Try it:  npx tsx ${dirName}/example.ts
  Remember to keep .env out of git.`);
}
/* ---------- Python ---------- */
/** A plain Python package (standard library only), imported as `from <dir> import generate`. */
function scaffoldPython() {
    copyFiles(join(TEMPLATES, "python"), resolve(process.cwd(), dirName), dirName);
    writeEnvFiles(".env", ".env.example", "# Optional: order the manager tries providers in (first = default)\n# LLM_PROVIDER_ORDER=claude,openai,gemini\n");
    console.log(`
Done! Next steps:
  1. Put your API key(s) in .env
  2. Pick your models in ${dirName}/models.json
  3. Import:  from ${dirName} import generate, chat, stream
  4. Try it:  python -m ${dirName}.example   (run from this folder)
  Needs Python 3.9+. No packages to install. Remember to keep .env out of git.`);
}
/* ---------- Supabase Edge Functions ---------- */
/**
 *   supabase/functions/_shared/<dir>/   the LLM library (same code as the Node scaffold, Deno-ready)
 *   supabase/functions/<dir>/index.ts   the edge function: HTTP in, generate/chat/stream/generateWith out
 *   supabase/functions/.env(.example)   API keys, loaded by `supabase functions serve`
 */
function scaffoldSupabase() {
    const functions = resolve(process.cwd(), "supabase/functions");
    const lib = join(functions, "_shared", dirName);
    const fn = join(functions, dirName);
    const shown = (path) => path.slice(process.cwd().length + 1);
    // Deno needs the file extension on every relative import; the shared code is written without it.
    copyFiles(join(TEMPLATES, "shared"), lib, shown(lib), (_file, source) => addTsExtensions(source));
    copyFiles(join(TEMPLATES, "supabase/lib"), lib, shown(lib));
    copyFiles(join(TEMPLATES, "supabase/function"), fn, shown(fn), (_file, source) => source.replaceAll("_shared/llm/", `_shared/${dirName}/`).replaceAll("deploy llm", `deploy ${dirName}`).replaceAll("serve llm", `serve ${dirName}`).replaceAll('invoke("llm"', `invoke("${dirName}"`));
    writeEnvFiles("supabase/functions/.env", "supabase/functions/.env.example", "# Optional: order the manager tries providers in (first = default)\n# LLM_PROVIDER_ORDER=claude,openai,gemini\n");
    console.log(`
Done! Next steps:
  1. Put your API key(s) in supabase/functions/.env
  2. Pick your models in ${shown(lib)}/models.ts
  3. Run locally:  supabase functions serve ${dirName}
  4. Deploy:       supabase secrets set --env-file supabase/functions/.env
                   supabase functions deploy ${dirName}
  5. Call it:      supabase.functions.invoke("${dirName}", { body: { action: "generate", prompt: "Hi" } })
  The function requires a valid Supabase JWT (Supabase's default). Keep it that way, and keep .env out of git.`);
}
/** `from "./x"` -> `from "./x.ts"` (Deno requires explicit extensions). */
const addTsExtensions = (source) => source.replace(/(from\s+")(\.\/[\w-]+)(")/g, "$1$2.ts$3");
/* ---------- shared helpers ---------- */
/** Copy every file in `from` into `to`. Existing files are skipped unless --force. `label` is only used for output. */
function copyFiles(from, to, label, transform = (_, s) => s) {
    mkdirSync(to, { recursive: true });
    for (const file of readdirSync(from)) {
        if (file === "__pycache__")
            continue;
        const dest = join(to, file);
        if (existsSync(dest) && !force) {
            console.log(`  skip    ${label}/${file} (exists, use --force to overwrite)`);
            continue;
        }
        writeFileSync(dest, transform(file, readFileSync(join(from, file), "utf8")));
        console.log(`  create  ${label}/${file}`);
    }
}
/** Writes the example env file and adds any missing keys to the real one (never overwrites values). */
function writeEnvFiles(envPath, examplePath, extra) {
    const keyBlock = (vars) => vars.map(([key, hint]) => `# ${hint}\n${key}=`).join("\n\n");
    if (!existsSync(examplePath) || force) {
        mkdirSync(dirname(resolve(examplePath)), { recursive: true });
        writeFileSync(examplePath, `${keyBlock(ENV_VARS)}\n\n${extra}`);
        console.log(`  create  ${examplePath}`);
    }
    const current = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
    const missing = ENV_VARS.filter(([key]) => !new RegExp(`^${key}=`, "m").test(current));
    if (missing.length) {
        mkdirSync(dirname(resolve(envPath)), { recursive: true });
        const prefix = current && !current.endsWith("\n") ? "\n" : "";
        appendFileSync(envPath, `${prefix}${keyBlock(missing)}\n`);
        console.log(`  update  ${envPath} (added ${missing.map(([key]) => key).join(", ")})`);
    }
}
function fail(message) {
    console.error(`Error: ${message}\n\n${USAGE}`);
    process.exit(1);
}
main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
