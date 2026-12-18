"""Shared HTTP helpers used by every provider (standard library only)."""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any, Dict, Iterator, Optional

from .config import TIMEOUT_SECONDS


class LLMError(Exception):
    """A provider request failed (bad key, rate limit, outage, timeout...)."""


def _prune(value: Any) -> Any:
    """Drop None values, so unset options are left out of the request body."""
    if isinstance(value, dict):
        return {k: _prune(v) for k, v in value.items() if v is not None}
    if isinstance(value, list):
        return [_prune(v) for v in value]
    return value


def post_json(url: str, headers: Dict[str, str], body: Dict[str, Any], timeout: Optional[float] = None):
    """POST JSON and return the open response, raising LLMError with a readable message on failure."""
    request = urllib.request.Request(
        url,
        data=json.dumps(_prune(body)).encode("utf-8"),
        headers={"content-type": "application/json", **headers},
        method="POST",
    )
    try:
        return urllib.request.urlopen(request, timeout=timeout or TIMEOUT_SECONDS)
    except urllib.error.HTTPError as e:
        details = e.read().decode("utf-8", "replace")[:300]
        raise LLMError(f"LLM request failed ({e.code}): {details}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise LLMError(f"LLM request failed: {getattr(e, 'reason', e)}") from None


def read_json(response) -> Any:
    """Read a whole response body as JSON, closing the connection."""
    with response:
        return json.loads(response.read().decode("utf-8"))


def read_sse(response) -> Iterator[str]:
    """Yield the `data:` payload of every Server-Sent Event in a streaming response."""
    with response:
        for raw in response:
            line = raw.decode("utf-8", "replace").strip()
            if line.startswith("data:"):
                yield line[5:].strip()


def try_parse(text: str) -> Any:
    """Parse JSON, returning None instead of raising."""
    try:
        return json.loads(text)
    except (ValueError, TypeError):
        return None
