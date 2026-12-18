"""
Claude (Anthropic)  --  env: ANTHROPIC_API_KEY

Examples:
    text = ask_claude("Explain closures in one line")

    res = chat_claude(
        [{"role": "user", "content": "Hi"}],
        system="Be brief", temperature=0.3, max_tokens=200,
    )
    print(res.text, res.input_tokens, res.output_tokens)

    for chunk in stream_claude([{"role": "user", "content": "Write a haiku"}]):
        print(chunk, end="", flush=True)
"""
from __future__ import annotations

from typing import Iterator, List, Optional

from ._http import post_json, read_json, read_sse, try_parse
from .config import DEFAULT_MAX_TOKENS, DEFAULT_MODELS, get_api_key
from .schemas import ChatResult, Message

URL = "https://api.anthropic.com/v1/messages"


def _send(messages: List[Message], model, system, temperature, max_tokens, stream: bool):
    model = model or DEFAULT_MODELS["claude"]
    response = post_json(
        URL,
        {"x-api-key": get_api_key("claude"), "anthropic-version": "2023-06-01"},
        {
            "model": model,
            "messages": messages,
            "stream": stream,
            "max_tokens": max_tokens or DEFAULT_MAX_TOKENS,
            "system": system,
            "temperature": temperature,
        },
    )
    return response, model


def chat_claude(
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
    usage = data.get("usage") or {}
    return ChatResult(
        text="".join(block.get("text", "") for block in data.get("content", [])),
        model=data.get("model") or model,
        input_tokens=usage.get("input_tokens"),
        output_tokens=usage.get("output_tokens"),
    )


def ask_claude(prompt: str, **options) -> str:
    """Send a single prompt and get the reply text."""
    return chat_claude([{"role": "user", "content": prompt}], **options).text


def stream_claude(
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
        event = try_parse(data)
        if isinstance(event, dict) and event.get("type") == "content_block_delta":
            text = (event.get("delta") or {}).get("text")
            if text:
                yield text
