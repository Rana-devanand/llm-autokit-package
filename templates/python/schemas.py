"""Shared types. (Named schemas.py, not types.py, so it never shadows Python's own `types` module.)"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Dict, Literal, Optional

Provider = Literal["claude", "openai", "gemini"]

# One chat message:  {"role": "user" | "assistant", "content": "..."}
Message = Dict[str, str]

# How you want the answer: plain text, Markdown, or parsed JSON.
Format = Literal["text", "markdown", "json"]

# Called when a provider fails and the manager moves on:  on_fallback(failed_provider, error)
FallbackHook = Callable[[str, Exception], None]

# Called when a model fails and the next model is about to be tried:  on_switch(failed_model, error)
SwitchHook = Callable[[str, Exception], None]


@dataclass
class ChatResult:
    """What a single provider adapter returns."""

    text: str
    model: str
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None


@dataclass
class Result:
    """A reply plus the provider that actually produced it."""

    text: str
    model: str
    provider: str
    # The answer: a string, or parsed JSON (dict / list) when format="json".
    data: Any = None
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None
