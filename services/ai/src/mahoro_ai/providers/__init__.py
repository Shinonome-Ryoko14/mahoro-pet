from __future__ import annotations

import logging

from ..config import Settings
from .base import LLMProvider
from .mock import MockProvider
from .openai_compat import OpenAICompatibleProvider

log = logging.getLogger(__name__)


def build_provider(settings: Settings) -> LLMProvider:
    provider = settings.effective_provider()
    if provider == "mock":
        return MockProvider(settings.mock_delay_ms)
    if provider == "deepseek":
        return OpenAICompatibleProvider(
            settings,
            name="deepseek",
            model=settings.llm_model if settings.llm_model != "mock-persona-v1" else "deepseek-chat",
            base_url=settings.llm_base_url or "https://api.deepseek.com",
            api_key=settings.resolved_api_key(),
        )
    if provider == "openai":
        base = settings.llm_base_url
        if "deepseek" in base:
            base = "https://api.openai.com/v1"
        return OpenAICompatibleProvider(
            settings,
            name="openai",
            model=settings.llm_model if settings.llm_model != "mock-persona-v1" else "gpt-4o-mini",
            base_url=base,
            api_key=settings.resolved_api_key(),
        )
    if provider == "ollama":
        base = settings.llm_base_url
        if "deepseek" in base:
            base = "http://127.0.0.1:11434"
        return OpenAICompatibleProvider(
            settings,
            name="ollama",
            model=settings.llm_model if settings.llm_model != "mock-persona-v1" else "llama3.1",
            base_url=base,
            api_key=None,
        )
    log.warning("unknown provider %s, falling back to mock", provider)
    return MockProvider(settings.mock_delay_ms)
