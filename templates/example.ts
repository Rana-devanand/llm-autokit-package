/**
 * Try it:  npx tsx llm/example.ts
 * (Add at least one API key to .env first.)
 */
import { chat, generate, generateWith, listModels, stream } from "./index";

async function main() {
  // 1. One function for everything one-shot — pick the format you want
  const text = await generate("Say hello in 5 words");
  console.log(text.data, `(answered by ${text.provider})`);

  const person = await generate<{ name: string; age: number }>("Sam is 30 years old.", {
    format: "json",
    schema: '{ "name": string, "age": number }',
  });
  console.log(person.data.name, person.data.age);

  // 2. Conversation
  const reply = await chat(
    [
      { role: "user", content: "My name is Sam." },
      { role: "assistant", content: "Nice to meet you, Sam!" },
      { role: "user", content: "What is my name?" },
    ],
    { system: "Answer briefly", temperature: 0.2 }
  );
  console.log(reply.text);

  // 3. Restrict to one provider and choose a model from models.json
  console.log("OpenAI models you allowed:", listModels("openai"));
  const pinned = await generateWith("openai", "Say hi in 3 words", {
    model: "gpt-4o", // must be listed in models.json; the others are tried if it fails
    onSwitch: (failed, error) => console.warn(`[${failed} failed: ${error.message}] trying the next model...`),
  });
  console.log(pinned.data, `(${pinned.provider} / ${pinned.model})`);

  // 4. Streaming (log when the manager switches providers)
  for await (const chunk of stream("Write a haiku about code", {
    onFallback: (failed, error) => console.warn(`\n[${failed} failed: ${error.message}] switching...\n`),
  })) {
    process.stdout.write(chunk);
  }
  console.log();
}

main().catch(console.error);
