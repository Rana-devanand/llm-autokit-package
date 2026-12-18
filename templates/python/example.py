"""
Try it, from your project root:  python -m llm.example
(Add at least one API key to .env first.)
"""
from . import chat, generate, generate_with, list_models, stream


def main() -> None:
    # 1. One function for everything one-shot -- pick the format you want
    text = generate("Say hello in 5 words")
    print(text.data, f"(answered by {text.provider})")

    person = generate(
        "Sam is 30 years old.",
        format="json",
        schema='{ "name": string, "age": number }',
    )
    print(person.data["name"], person.data["age"])

    # 2. Conversation
    reply = chat(
        [
            {"role": "user", "content": "My name is Sam."},
            {"role": "assistant", "content": "Nice to meet you, Sam!"},
            {"role": "user", "content": "What is my name?"},
        ],
        system="Answer briefly",
        temperature=0.2,
    )
    print(reply.text)

    # 3. Restrict to one provider and choose a model from models.json
    print("OpenAI models you allowed:", list_models("openai"))
    pinned = generate_with(
        "openai",
        "Say hi in 3 words",
        model="gpt-4o",  # must be listed in models.json; the others are tried if it fails
        on_switch=lambda failed, error: print(f"[{failed} failed: {error}] trying the next model..."),
    )
    print(pinned.data, f"({pinned.provider} / {pinned.model})")

    # 4. Streaming (log when the manager switches providers)
    for chunk in stream(
        "Write a haiku about code",
        on_fallback=lambda failed, error: print(f"\n[{failed} failed: {error}] switching...\n"),
    ):
        print(chunk, end="", flush=True)
    print()


if __name__ == "__main__":
    main()
