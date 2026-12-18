"""
Configuration: API-key env variable names, provider order and the model list (models.json).
Add the keys to your .env file (see .env.example).
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Dict, List

from .schemas import Provider

TIMEOUT_SECONDS = 60
DEFAULT_MAX_TOKENS = 1024


def _load_env_file(path: Path = Path(".env")) -> None:
    """Load KEY=value lines from .env into os.environ. Variables that are already set win."""
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip("'\"")
        if key and key not in os.environ:
            os.environ[key] = value


_load_env_file()

# Env variable that holds each provider's API key.
ENV_KEYS: Dict[str, str] = {
    "claude": "ANTHROPIC_API_KEY",
    "openai": "OPENAI_API_KEY",
    "gemini": "GEMINI_API_KEY",
}

# Used when models.json is missing or incomplete.
_BUILT_IN_MODELS = {
    "claude": {"default": "claude-sonnet-5-5", "models": ["claude-sonnet-5-5"]},
    "openai": {"default": "gpt-4o-mini", "models": ["gpt-4o-mini"]},
    "gemini": {"default": "gemini-2.5-flash", "models": ["gemini-2.5-flash"]},
}


def _load_models() -> Dict[str, Dict]:
    """Read models.json (next to this file, or the path in LLM_MODELS_FILE)."""
    path = Path(os.environ["LLM_MODELS_FILE"]) if os.environ.get("LLM_MODELS_FILE") else Path(__file__).with_name("models.json")
    try:
        file = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return _BUILT_IN_MODELS
    except (OSError, ValueError) as e:
        print(f"[llm] Could not read {path}: {e}", file=sys.stderr)
        return _BUILT_IN_MODELS

    result: Dict[str, Dict] = {}
    for provider in ENV_KEYS:
        entry = file.get(provider) if isinstance(file, dict) else None
        entry = entry if isinstance(entry, dict) else {}
        listed = [m for m in entry.get("models", []) if isinstance(m, str) and m] if isinstance(entry.get("models"), list) else []
        default = entry.get("default")
        chosen = default if isinstance(default, str) and default else (listed[0] if listed else _BUILT_IN_MODELS[provider]["default"])
        # The default is always part of the list, and always first.
        result[provider] = {"default": chosen, "models": [chosen] + [m for m in listed if m != chosen]}
    return result


# Everything from models.json (read once at startup).
MODELS: Dict[str, Dict] = _load_models()

# Model used when you don't pass `model=` -- the "default" in models.json.
DEFAULT_MODELS: Dict[str, str] = {provider: MODELS[provider]["default"] for provider in ENV_KEYS}


def list_models(provider: Provider) -> List[str]:
    """Models you allowed for a provider in models.json -- handy for a model picker."""
    return list(MODELS[provider]["models"])


def get_provider_order() -> List[str]:
    """
    Order the manager tries providers in. The first one is the default; the rest are fallbacks.
    Override without code via .env:  LLM_PROVIDER_ORDER=openai,claude,gemini
    """
    names = [name.strip() for name in os.environ.get("LLM_PROVIDER_ORDER", "").split(",")]
    chosen = [name for name in names if name in ENV_KEYS]
    return chosen or ["claude", "openai", "gemini"]


def has_api_key(provider: Provider) -> bool:
    return bool(os.environ.get(ENV_KEYS[provider]))


def get_api_key(provider: Provider) -> str:
    key = os.environ.get(ENV_KEYS[provider])
    if not key:
        raise RuntimeError(f"Missing {ENV_KEYS[provider]}. Add it to your .env file.")
    return key
