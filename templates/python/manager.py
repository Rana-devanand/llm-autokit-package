"""
LLM manager -- the only file most apps need.

You never pick a provider yourself. Calls go to the default provider first
(see get_provider_order in config.py); if it fails (bad key, rate limit, outage,
invalid JSON...) the manager automatically switches to the next one.
Providers without an API key in .env are skipped.

1) generate -- one-shot request, you choose the response format
     result = generate("Capital of France?")
     print(result.data, result.provider)
     result = generate("Summarize this: ...", format="markdown")
     result = generate("Extract: Sam is 30", format="json", schema='{ "name": string, "age": number }')
     print(result.data["name"])

2) chat -- multi-turn conversation
     result = chat([
         {"role": "user", "content": "My name is Sam."},
         {"role": "assistant", "content": "Hi Sam!"},
         {"role": "user", "content": "What's my name?"},
     ])
     print(result.text, result.provider)

3) stream -- tokens as they arrive
     for chunk in stream("Write a haiku"):
         print(chunk, end="", flush=True)

4) generate_with -- stay on ONE provider and switch between its models (listed in models.json)
     result = generate_with("claude", "Explain closures", model="claude-opus-5-5")
     # claude-opus-5-5 fails? the next Claude model in models.json is tried. Never another provider.

Common options: provider, fallback, model, system, temperature, max_tokens, on_fallback
  provider  -- try this one first (e.g. "openai")
  fallback  -- set False to disable switching
  model     -- applies to the first provider tried (model names differ per provider)
"""
from __future__ import annotations

import json
import re
from typing import Any, Callable, Dict, Iterator, List, Optional, Tuple, Union

from .claude import chat_claude, stream_claude
from .config import ENV_KEYS, MODELS, get_provider_order, has_api_key
from .gemini import chat_gemini, stream_gemini
from .openai import chat_openai, stream_openai
from .schemas import FallbackHook, Format, Message, Provider, Result, SwitchHook

_ADAPTERS = {
    "claude": (chat_claude, stream_claude),
    "openai": (chat_openai, stream_openai),
    "gemini": (chat_gemini, stream_gemini),
}


class AllProvidersFailedError(Exception):
    """Raised when every provider failed. `attempts` is a list of (provider, error)."""

    def __init__(self, attempts: List[Tuple[str, Exception]]):
        self.attempts = attempts
        super().__init__("All providers failed:\n" + "\n".join(f"  - {p}: {e}" for p, e in attempts))


class AllModelsFailedError(Exception):
    """Raised by generate_with() when every model of the chosen provider failed. `attempts` is a list of (model, error)."""

    def __init__(self, provider: str, attempts: List[Tuple[str, Exception]]):
        self.provider = provider
        self.attempts = attempts
        super().__init__(f"All {provider} models failed:\n" + "\n".join(f"  - {m}: {e}" for m, e in attempts))


# ---------- public API ----------


def generate(
    prompt: str,
    *,
    format: Optional[Format] = None,
    schema: Union[str, dict, None] = None,
    provider: Optional[Provider] = None,
    fallback: bool = True,
    model: Optional[str] = None,
    system: Optional[str] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
    on_fallback: Optional[FallbackHook] = None,
) -> Result:
    """One-shot request. Choose the answer shape with `format` ("text" | "markdown" | "json")."""
    call = dict(model=model, system=_build_system(system, format, schema), temperature=temperature, max_tokens=max_tokens)

    def attempt(name: str, options: Dict[str, Any]) -> Result:
        reply = _ADAPTERS[name][0]([{"role": "user", "content": prompt}], **options)
        # Parsing inside the attempt means invalid JSON also triggers a fallback.
        return _result(reply, name, _read_data(reply.text, format))

    return _with_fallback(provider, fallback, on_fallback, call, attempt)


def generate_with(
    provider: Provider,
    prompt: str,
    *,
    model: Optional[str] = None,
    switch_models: bool = True,
    on_switch: Optional[SwitchHook] = None,
    format: Optional[Format] = None,
    schema: Union[str, dict, None] = None,
    system: Optional[str] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
) -> Result:
    """
    One-shot request restricted to a single provider. Other providers are never used.

    The model comes from `model`, or the provider's "default" in models.json. It must be listed in
    models.json. If it fails, the other models listed for that provider are tried in order
    (turn that off with switch_models=False).

        generate_with("openai", "Hi")                          # default OpenAI model
        generate_with("openai", "Hi", model="gpt-4o")          # pick one from models.json
        generate_with("gemini", "Hi", switch_models=False)     # exactly one model, no switching
    """
    system = _build_system(system, format, schema)
    order = _model_order(provider, model, switch_models)
    attempts: List[Tuple[str, Exception]] = []

    for index, name in enumerate(order):
        try:
            reply = _ADAPTERS[provider][0](
                [{"role": "user", "content": prompt}],
                model=name, system=system, temperature=temperature, max_tokens=max_tokens,
            )
            return _result(reply, provider, _read_data(reply.text, format))
        except Exception as e:  # noqa: BLE001 - any failure moves on to the next model
            attempts.append((name, e))
            if index + 1 < len(order) and on_switch:
                on_switch(name, e)
    raise AllModelsFailedError(provider, attempts)


def chat(
    messages: List[Message],
    *,
    provider: Optional[Provider] = None,
    fallback: bool = True,
    model: Optional[str] = None,
    system: Optional[str] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
    on_fallback: Optional[FallbackHook] = None,
) -> Result:
    """Multi-turn conversation."""
    call = dict(model=model, system=system, temperature=temperature, max_tokens=max_tokens)

    def attempt(name: str, options: Dict[str, Any]) -> Result:
        reply = _ADAPTERS[name][0](messages, **options)
        return _result(reply, name, reply.text)

    return _with_fallback(provider, fallback, on_fallback, call, attempt)


def stream(
    input: Union[str, List[Message]],
    *,
    provider: Optional[Provider] = None,
    fallback: bool = True,
    model: Optional[str] = None,
    system: Optional[str] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
    on_fallback: Optional[FallbackHook] = None,
) -> Iterator[str]:
    """
    Stream the reply chunk by chunk. Falls back only if a provider fails before
    sending anything -- once text has started flowing, errors are raised as-is.
    """
    messages: List[Message] = [{"role": "user", "content": input}] if isinstance(input, str) else input
    call = dict(model=model, system=system, temperature=temperature, max_tokens=max_tokens)
    providers = _pick_providers(provider, fallback)
    attempts: List[Tuple[str, Exception]] = []

    for index, name in enumerate(providers):
        started = False
        try:
            for chunk in _ADAPTERS[name][1](messages, **_options_for(call, index)):
                started = True
                yield chunk
            return
        except Exception as e:  # noqa: BLE001
            if started:
                raise
            _record_failure(attempts, name, e, providers[index + 1] if index + 1 < len(providers) else None, on_fallback)
    raise AllProvidersFailedError(attempts)


# ---------- internals ----------


def _with_fallback(provider, fallback, on_fallback, call, attempt: Callable[[str, Dict[str, Any]], Result]) -> Result:
    """Run `attempt` against each provider in order until one succeeds."""
    providers = _pick_providers(provider, fallback)
    attempts: List[Tuple[str, Exception]] = []

    for index, name in enumerate(providers):
        try:
            return attempt(name, _options_for(call, index))
        except Exception as e:  # noqa: BLE001
            _record_failure(attempts, name, e, providers[index + 1] if index + 1 < len(providers) else None, on_fallback)
    raise AllProvidersFailedError(attempts)


def _pick_providers(provider: Optional[str], fallback: bool) -> List[str]:
    """Providers to try, in order: preferred first, then the configured order, skipping those without keys."""
    # Forced provider without fallback: let its own "missing key" error surface.
    if provider and not fallback:
        return [provider]

    order = get_provider_order()
    ranked = [provider] + [p for p in order if p != provider] if provider else order
    available = [p for p in ranked if has_api_key(p)]

    if not available:
        raise RuntimeError(f"No API keys found. Add at least one to .env: {', '.join(ENV_KEYS.values())}")
    return available if fallback else available[:1]


def _options_for(call: Dict[str, Any], index: int) -> Dict[str, Any]:
    """`model` is provider-specific, so only the first provider gets it."""
    return call if index == 0 else {**call, "model": None}


def _record_failure(attempts, provider: str, error: Exception, next_provider: Optional[str], on_fallback: Optional[FallbackHook]):
    attempts.append((provider, error))
    if next_provider and on_fallback:
        on_fallback(provider, error)


def _model_order(provider: str, requested: Optional[str], switch_models: bool) -> List[str]:
    """Models to try for one provider: the chosen one first, then the rest of the list (if switching is on)."""
    models = MODELS[provider]["models"]
    first = requested or MODELS[provider]["default"]
    if first not in models:
        raise ValueError(f'Model "{first}" is not listed for {provider} in models.json. Add it there, or choose one of: {", ".join(models)}')
    return [first] + [m for m in models if m != first] if switch_models else [first]


def _result(reply, provider: str, data: Any) -> Result:
    return Result(
        text=reply.text, model=reply.model, provider=provider, data=data,
        input_tokens=reply.input_tokens, output_tokens=reply.output_tokens,
    )


def _build_system(system: Optional[str], format: Optional[Format], schema: Union[str, dict, None]) -> Optional[str]:
    return "\n\n".join(part for part in (system, _format_instruction(format, schema)) if part) or None


def _read_data(text: str, format: Optional[Format]) -> Any:
    return _parse_json(text) if format == "json" else text


def _format_instruction(format: Optional[Format], schema: Union[str, dict, None]) -> Optional[str]:
    if format == "text":
        return "Reply in plain text only. Do not use Markdown."
    if format == "markdown":
        return "Format the reply in Markdown."
    if format == "json":
        shape = ""
        if schema:
            shape = f" matching this shape: {schema if isinstance(schema, str) else json.dumps(schema)}"
        return f"Reply with valid JSON only{shape}. No prose, no code fences."
    return None


def _parse_json(text: str) -> Any:
    """Parse JSON from a model reply, tolerating code fences or surrounding text."""
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", text).strip()
    try:
        return json.loads(cleaned)
    except ValueError:
        starts = [i for i in (cleaned.find("{"), cleaned.find("[")) if i >= 0]
        end = max(cleaned.rfind("}"), cleaned.rfind("]"))
        if starts and end > min(starts):
            try:
                return json.loads(cleaned[min(starts): end + 1])
            except ValueError:
                pass
        raise ValueError("Model did not return valid JSON") from None
