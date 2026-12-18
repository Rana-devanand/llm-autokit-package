"""
Single entry point:  from llm import generate, chat, stream

generate()       one-shot request, choose the format ("text" | "markdown" | "json")
chat()           multi-turn conversation
stream()         streaming reply
All three auto-switch to a fallback provider when one fails (see manager.py).

generate_with()  stay on ONE provider; switches between its models listed in models.json
list_models()    the models you allowed for a provider (models.json)

Need a specific model with no switching at all? Use ask_claude / ask_openai / ask_gemini directly.
"""
from .manager import AllModelsFailedError, AllProvidersFailedError, chat, generate, generate_with, stream
from .claude import ask_claude, chat_claude, stream_claude
from .openai import ask_openai, chat_openai, stream_openai
from .gemini import ask_gemini, chat_gemini, stream_gemini
from .config import DEFAULT_MODELS, ENV_KEYS, MODELS, get_api_key, get_provider_order, has_api_key, list_models
from ._http import LLMError
from .schemas import ChatResult, Message, Provider, Result

__all__ = [
    "generate", "chat", "stream", "generate_with",
    "AllProvidersFailedError", "AllModelsFailedError", "LLMError",
    "ask_claude", "chat_claude", "stream_claude",
    "ask_openai", "chat_openai", "stream_openai",
    "ask_gemini", "chat_gemini", "stream_gemini",
    "list_models", "MODELS", "DEFAULT_MODELS", "ENV_KEYS",
    "get_provider_order", "has_api_key", "get_api_key",
    "Result", "ChatResult", "Message", "Provider",
]
