from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path

import pytest

from mahoro_ai.config import Settings
from mahoro_ai.schemas import ChatRequest
from mahoro_ai.service import ChatService


class MemoryProvider:
    name = "fake"
    model = "fake"
    is_mock = True

    async def stream_chat(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float,
        max_tokens: int,
    ) -> AsyncIterator[str]:
        del messages, temperature, max_tokens
        yield "<emotion>happy</emotion>"
        yield "<gesture>nod</gesture><intensity>0.7</intensity>"
        yield "<memory>User likes warm tea.</memory>"
        yield "好的，我记住了。"


def make_settings(tmp_path: Path) -> Settings:
    example = Path(__file__).resolve().parents[3] / "characters.example"
    return Settings(
        llm_provider="mock",
        characters_dir=tmp_path / "characters",
        example_characters_dir=example,
        data_dir=tmp_path / "data",
        embedding_provider="hash",
        embedding_dim=64,
        mock_delay_ms=0,
        rag_min_score=0.0,
    )


@pytest.mark.asyncio
async def test_memory_tag_is_persisted(tmp_path: Path) -> None:
    service = ChatService(make_settings(tmp_path))
    service.provider = MemoryProvider()  # type: ignore[assignment]
    try:
        events = [
            event
            async for event in service.chat_stream(
                ChatRequest(
                    characterId="mahoro",
                    sessionId="memory-test",
                    message="我喜欢喝茶",
                    history=[],
                )
            )
        ]
        assert events[0].type == "meta"
        assert events[-1].type == "done"
        memories = service.store.list_memories("mahoro", "memory-test")
        assert any("warm tea" in memory.text for memory in memories)
        messages = service.store.recent_messages("mahoro", "memory-test")
        assert messages[-1]["role"] == "assistant"
    finally:
        service.close()
