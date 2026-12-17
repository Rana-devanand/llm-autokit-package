#!/usr/bin/env node
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const TEMPLATES = resolve(dirname(fileURLToPath(import.meta.url)), "../../templates");
const ENV_VARS = [
    ["ANTHROPIC_API_KEY", "Claude  — https://console.anthropic.com"],
    ["OPENAI_API_KEY", "ChatGPT — https://platform.openai.com/api-keys"],
    ["GEMINI_API_KEY", "Gemini  — https://aistudio.google.com/apikey"],
];
const args = process.argv.slice(2);
const command = args[0];
const force = args.includes("--force");
const dirFlag = args.indexOf("--dir");
const dirName = dirFlag >= 0 ? args[dirFlag + 1] : "llm";
function scaffold() {
    const target = resolve(process.cwd(), dirName);
    mkdirSync(target, { recursive: true });
    for (const file of readdirSync(TEMPLATES)) {
        const dest = join(target, file);
        if (existsSync(dest) && !force) {
            console.log(`  skip    ${dirName}/${file} (exists, use --force to overwrite)`);
            continue;
        }
        if (file === "config.ts") {
            // config.ts reads models.json from the folder name you chose
            const source = readFileSync(join(TEMPLATES, file), "utf8");
            writeFileSync(dest, source.replace('"llm/models.json"', JSON.stringify(`${dirName}/models.json`)));
        }
        else {
            copyFileSync(join(TEMPLATES, file), dest);
        }
        console.log(`  create  ${dirName}/${file}`);
    }
    writeEnvFiles();
    console.log(`
Done! Next steps:
  1. Put your API key(s) in .env
  2. Pick your models in ${dirName}/models.json
  3. Import:  import { generate, chat, stream } from "./${dirName}";
  4. Try it:  npx tsx ${dirName}/example.ts
  Remember to keep .env out of git.`);
}
/** Writes .env.example (always) and adds any missing keys to .env (never overwrites values). */
function writeEnvFiles() {
    const block = ENV_VARS.map(([key, hint]) => `# ${hint}\n${key}=`).join("\n\n") +
        "\n\n# Optional: order the manager tries providers in (first = default)\n# LLM_PROVIDER_ORDER=claude,openai,gemini\n";
    if (!existsSync(".env.example") || force) {
        writeFileSync(".env.example", block);
        console.log("  create  .env.example");
    }
    const current = existsSync(".env") ? readFileSync(".env", "utf8") : "";
    const missing = ENV_VARS.filter(([key]) => !new RegExp(`^${key}=`, "m").test(current));
    if (missing.length) {
        const prefix = current && !current.endsWith("\n") ? "\n" : "";
        appendFileSync(".env", prefix + missing.map(([key, hint]) => `# ${hint}\n${key}=`).join("\n\n") + "\n");
        console.log(`  update  .env (added ${missing.map(([key]) => key).join(", ")})`);
    }
}
if (command === "init")
    scaffold();
else
    console.log("Usage: llm-autokit init [--dir llm] [--force]\n  Creates an llm/ folder with ready-to-use functions and adds API key names to .env");
