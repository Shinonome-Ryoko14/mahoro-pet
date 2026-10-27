from __future__ import annotations

from urllib.parse import urlparse


def _strip(base_url: str) -> str:
    return base_url.strip().rstrip("/")


def chat_completions_url(base_url: str) -> str:
    base = _strip(base_url)
    if base.endswith("/chat/completions"):
        return base
    host = urlparse(base).hostname or ""
    if base.endswith("/v1"):
        return f"{base}/chat/completions"
    if host in {"api.deepseek.com", "api.openai.com"}:
        suffix = "/chat/completions" if host == "api.deepseek.com" else "/v1/chat/completions"
        return f"{base}{suffix}"
    if host in {"localhost", "127.0.0.1"} and urlparse(base).port == 11434:
        return f"{base}/v1/chat/completions"
    return f"{base}/v1/chat/completions"


def embeddings_url(base_url: str) -> str:
    base = _strip(base_url)
    if base.endswith("/embeddings"):
        return base
    if base.endswith("/v1"):
        return f"{base}/embeddings"
    return f"{base}/v1/embeddings"
