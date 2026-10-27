from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Protocol


class ProviderError(RuntimeError):
    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


class LLMProvider(Protocol):
    name: str
    model: str
    is_mock: bool

    def stream_chat(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float,
        max_tokens: int,
    ) -> AsyncIterator[str]: ...
