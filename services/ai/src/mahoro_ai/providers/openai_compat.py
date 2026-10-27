from __future__ import annotations

import json
from collections.abc import AsyncIterator

import httpx

from ..config import Settings
from ..http_utils import chat_completions_url
from .base import ProviderError


class OpenAICompatibleProvider:
    """DeepSeek / OpenAI / Ollama / vLLM via the OpenAI chat-completions protocol."""

    def __init__(
        self,
        settings: Settings,
        *,
        name: str,
        model: str,
        base_url: str,
        api_key: str | None,
    ) -> None:
        self.settings = settings
        self.name = name
        self.model = model
        self.base_url = base_url
        self.api_key = api_key
        self.is_mock = False

    async def stream_chat(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float,
        max_tokens: int,
    ) -> AsyncIterator[str]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": True,
        }
        url = chat_completions_url(self.base_url)
        try:
            async with (
                httpx.AsyncClient(timeout=self.settings.llm_timeout_seconds) as client,
                client.stream("POST", url, headers=headers, json=payload) as response,
            ):
                if response.status_code >= 400:
                    body = (await response.aread()).decode("utf-8", errors="replace")
                    raise ProviderError(
                        f"{self.name} returned {response.status_code}: {body[:300]}",
                        response.status_code,
                    )
                async for line in response.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if not data or data == "[DONE]":
                        continue
                    try:
                        chunk = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    choices = chunk.get("choices") or []
                    if not choices:
                        continue
                    delta = choices[0].get("delta") or {}
                    content = delta.get("content")
                    if isinstance(content, str) and content:
                        yield content
        except httpx.HTTPError as error:
            raise ProviderError(f"{self.name} request failed: {error}") from error
