from __future__ import annotations

import hashlib
import math
import re
from typing import Protocol

import httpx

from .config import Settings
from .http_utils import embeddings_url

_WORD = re.compile(r"[a-zA-Z0-9_]+")
_CJK = re.compile(r"[\u4e00-\u9fff\u3040-\u30ff]")


class EmbeddingProvider(Protocol):
    name: str
    dim: int

    async def embed(self, texts: list[str]) -> list[list[float]]: ...


def tokenize(text: str) -> list[str]:
    lowered = text.lower()
    tokens = _WORD.findall(lowered)
    cjk = _CJK.findall(lowered)
    tokens.extend(cjk)
    # CJK bigrams give the hash embedding a little word-order signal.
    tokens.extend(f"{cjk[i]}{cjk[i + 1]}" for i in range(len(cjk) - 1))
    return tokens


class HashEmbedding:
    """Deterministic offline embedding. Weak semantically, but stable and dependency-free."""

    name = "hash"

    def __init__(self, dim: int = 256) -> None:
        self.dim = max(64, dim)

    def _one(self, text: str) -> list[float]:
        vector = [0.0] * self.dim
        for token in tokenize(text):
            digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
            value = int.from_bytes(digest, "little")
            index = value % self.dim
            sign = 1.0 if (value >> 63) & 1 else -1.0
            vector[index] += sign
        norm = math.sqrt(sum(value * value for value in vector))
        if norm == 0:
            return vector
        return [value / norm for value in vector]

    async def embed(self, texts: list[str]) -> list[list[float]]:
        return [self._one(text) for text in texts]


class RemoteEmbedding:
    """OpenAI-compatible embeddings, with a deterministic fallback on failure."""

    name = "openai"

    def __init__(self, settings: Settings, api_key: str | None, dim: int) -> None:
        self.settings = settings
        self.api_key = api_key
        self.dim = dim
        self._fallback = HashEmbedding(dim)

    async def embed(self, texts: list[str]) -> list[list[float]]:
        if not self.api_key or not texts:
            return await self._fallback.embed(texts)
        headers = {"Authorization": f"Bearer {self.api_key}"}
        payload = {"model": self.settings.embedding_model, "input": texts}
        try:
            async with httpx.AsyncClient(timeout=self.settings.llm_timeout_seconds) as client:
                response = await client.post(
                    embeddings_url(self.settings.llm_base_url), headers=headers, json=payload
                )
                response.raise_for_status()
                data = response.json()
            vectors = [item["embedding"] for item in data["data"]]
            if len(vectors) != len(texts):
                raise ValueError("embedding count mismatch")
            return vectors
        except (httpx.HTTPError, KeyError, ValueError, TypeError):
            return await self._fallback.embed(texts)


def build_embedding(settings: Settings) -> EmbeddingProvider:
    if settings.embedding_provider == "openai":
        provider = RemoteEmbedding(settings, settings.resolved_api_key(), settings.embedding_dim)
        if provider.api_key:
            return provider
    return HashEmbedding(settings.embedding_dim)


def cosine(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=False))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)
