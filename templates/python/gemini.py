"""
Gemini (Google)  --  env: GEMINI_API_KEY

Examples:
    text = ask_gemini("Explain closures in one line")

    res = chat_gemini(
        [{"role": "user", "content": "Hi"}],
        system="Be brief", temperature=0.3, max_tokens=200,
    )
    print(res.text, res.input_tokens, res.output_tokens)

    for chunk in stream_gemini([{"role": "user", "content": "Write a haiku"}]):
        print(chunk, end="", flush=True)
"""
from __future__ import annotations

from typing import Any, Iterator, List, Optional

from ._http import post_json, read_json, read_sse, try_parse
from .config import DEFAULT_MODELS, get_api_key
from .schemas import ChatResult, Message

BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"


def _text_of(data: Any) -> str:
    if not isinstance(data, dict):
        return ""
    candidates = data.get("candidates") or [{}]
    parts = (candidates[0].get("content") or {}).get("parts") or []
    return "".join(part.get("text", "") for part in parts)


def _send(messages: List[Message], model, system, temperature, max_tokens, stream: bool):
    model = model or DEFAULT_MODELS["gemini"]
    endpoint = "streamGenerateContent?alt=sse" if stream else "generateContent"
    response = post_json(
        f"{BASE_URL}/{model}:{endpoint}",
        {"x-goog-api-key": get_api_key("gemini")},
        {
            "contents": [
                {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
                for m in messages
            ],
            "systemInstruction": {"parts": [{"text": system}]} if system else None,
            "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
        },
    )
    return response, model


def chat_gemini(
    messages: List[Message],
    *,
    model: Optional[str] = None,
    system: Optional[str] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
) -> ChatResult:
    """Send a conversation and get the full reply."""
    response, model = _send(messages, model, system, temperature, max_tokens, False)
    data = read_json(response)
    usage = data.get("usageMetadata") or {}
    return ChatResult(
        text=_text_of(data),
        model=model,
        input_tokens=usage.get("promptTokenCount"),
        output_tokens=usage.get("candidatesTokenCount"),
    )


def ask_gemini(prompt: str, **options) -> str:
    """Send a single prompt and get the reply text."""
    return chat_gemini([{"role": "user", "content": prompt}], **options).text


def stream_gemini(
    messages: List[Message],
    *,
    model: Optional[str] = None,
    system: Optional[str] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
) -> Iterator[str]:
    """Stream the reply as it is generated."""
    response, _ = _send(messages, model, system, temperature, max_tokens, True)
    for data in read_sse(response):
        text = _text_of(try_parse(data))
        if text:
            yield text
