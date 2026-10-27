from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    """Runtime configuration. All fields can be overridden with MAHORO_* env vars."""

    model_config = SettingsConfigDict(
        env_prefix="MAHORO_",
        env_file=(str(REPO_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    service_name: str = "mahoro-ai"
    host: str = "127.0.0.1"
    port: int = 8000

    llm_provider: Literal["auto", "mock", "deepseek", "openai", "ollama"] = "auto"
    llm_base_url: str = "https://api.deepseek.com"
    llm_model: str = "deepseek-chat"
    llm_api_key: str | None = None
    llm_temperature: float = 0.8
    llm_max_tokens: int = 1024
    llm_timeout_seconds: float = 45.0
    llm_fallback_to_mock: bool = True

    embedding_provider: Literal["hash", "openai"] = "hash"
    embedding_model: str = "text-embedding-3-small"
    embedding_dim: int = 256

    character_id: str = "mahoro"
    characters_dir: Path = REPO_ROOT / "characters"
    example_characters_dir: Path = REPO_ROOT / "characters.example"
    data_dir: Path = REPO_ROOT / "data"

    rag_top_k: int = 6
    rag_min_score: float = 0.02
    rag_chunk_size: int = 420
    rag_chunk_overlap: int = 80
    context_char_budget: int = 12_000
    history_turn_limit: int = 12

    mock_delay_ms: int = 18

    @property
    def database_path(self) -> Path:
        return self.data_dir / "mahoro.sqlite3"

    def resolved_api_key(self) -> str | None:
        return (
            self.llm_api_key
            or os.getenv("DEEPSEEK_API_KEY")
            or os.getenv("OPENAI_API_KEY")
            or None
        )

    def effective_provider(self) -> str:
        if self.llm_provider == "auto":
            return "deepseek" if self.resolved_api_key() else "mock"
        if self.llm_provider in {"deepseek", "openai"} and not self.resolved_api_key():
            if self.llm_fallback_to_mock:
                return "mock"
            raise RuntimeError(
                f"MAHORO_LLM_PROVIDER={self.llm_provider} requires an API key. "
                "Set DEEPSEEK_API_KEY or MAHORO_LLM_API_KEY."
            )
        return self.llm_provider

    def ensure_dirs(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_dirs()
    return settings
