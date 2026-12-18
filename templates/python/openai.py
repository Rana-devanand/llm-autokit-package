"""
ChatGPT (OpenAI)  --  env: OPENAI_API_KEY

Examples:
    text = ask_openai("Explain closures in one line")

    res = chat_openai(
        [{"role": "user", "content": "Hi"}],
        system="Be brief", temperature=0.3, max_tokens=200, model="gpt-4o",
    )
    print(res.text, res.input_tokens, res.output_tokens)

    for chunk in stream_openai([{"role": "user", "content": "Write a haiku"}]):
        print(chunk, end="", flush=True)
"""
from __future__ import annotations

from typing import Iterator, List, Optional

from ._http import post_json, read_json, read_sse, try_parse
from .config import DEFAULT_MODELS, get_api_key
from .schemas import ChatResult, Message

URL = "https://api.openai.com/v1/chat/completions"


def _send(messages: List[Message], model, system, temperature, max_tokens, stream: bool):
    model = model or DEFAULT_MODELS["openai"]
    response = post_json(
        URL,
        {"authorization": f"Bearer {get_api_key('openai')}"},
        {
            "model": model,
            "stream": stream,
            "messages": ([{"role": "system", "content": system}] if system else []) + list(messages),
            "max_tokens": max_tokens,
            "temperature": temperature,
        },
    )
    return response, model


def chat_openai(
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
    choices = data.get("choices") or [{}]
    usage = data.get("usage") or {}
    return ChatResult(
        text=(choices[0].get("message") or {}).get("content") or "",
        model=data.get("model") or model,
        input_tokens=usage.get("prompt_tokens"),
        output_tokens=usage.get("completion_tokens"),
    )


def ask_openai(prompt: str, **options) -> str:
    """Send a single prompt and get the reply text."""
    return chat_openai([{"role": "user", "content": prompt}], **options).text


def stream_openai(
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
        if data == "[DONE]":
            return
        event = try_parse(data)
        choices = (event or {}).get("choices") if isinstance(event, dict) else None
        text = ((choices or [{}])[0].get("delta") or {}).get("content")
        if text:
            yield text
