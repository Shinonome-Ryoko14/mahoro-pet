from __future__ import annotations

from pathlib import Path

import pytest

from mahoro_ai.config import Settings
from mahoro_ai.embeddings import HashEmbedding, cosine
from mahoro_ai.store import Store


def make_settings(tmp_path: Path) -> Settings:
    example = Path(__file__).resolve().parents[3] / "characters.example"
    return Settings(
        llm_provider="mock",
        characters_dir=tmp_path / "characters",
        example_characters_dir=example,
        data_dir=tmp_path / "data",
        embedding_provider="hash",
        embedding_dim=128,
        mock_delay_ms=0,
        rag_min_score=0.0,
    )


@pytest.mark.asyncio
async def test_hash_embedding_is_deterministic() -> None:
    embedder = HashEmbedding(128)
    a = (await embedder.embed(["Mahoro likes tea"]))[0]
    b = (await embedder.embed(["Mahoro likes tea"]))[0]
    c = (await embedder.embed(["quantum physics"]))[0]
    assert a == b
    assert cosine(a, b) > 0.99
    assert cosine(a, c) < 0.9


@pytest.mark.asyncio
async def test_store_ingest_and_search(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    store = Store(tmp_path / "data" / "test.sqlite3")
    embedder = HashEmbedding(settings.embedding_dim)

    from mahoro_ai.rag_chunker import KnowledgeChunk

    chunks = [
        KnowledgeChunk(
            chunk_id="a",
            text="Mahoro likes warm tea and quiet mornings.",
            title="Persona",
            source="persona.md",
        ),
        KnowledgeChunk(
            chunk_id="b",
            text="The apartment has a small balcony and many plants.",
            title="World",
            source="world.md",
        ),
    ]
    try:
        assert await store.replace_character_chunks("mahoro", chunks, embedder) == 2
        assert store.count_chunks("mahoro") == 2
        results = await store.search("tea", "mahoro", embedder, top_k=2)
        assert results
        assert results[0].chunkId == "a"

        store.add_memory("mahoro", "session", "User likes warm tea.")
        assert store.list_memories("mahoro", "session")[0].text == "User likes warm tea."
        assert store.delete_memory(store.list_memories("mahoro")[0].id) is True
    finally:
        store.close()


@pytest.mark.asyncio
async def test_store_chinese_search(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    store = Store(tmp_path / "data" / "test.sqlite3")
    embedder = HashEmbedding(settings.embedding_dim)
    from mahoro_ai.rag_chunker import KnowledgeChunk

    try:
        await store.replace_character_chunks(
            "mahoro",
            [
                KnowledgeChunk(
                    chunk_id="tea",
                    text="主人，茶已经泡好了。今天也要好好吃早饭。",
                    title="Morning",
                    source="dialogue.json",
                )
            ],
            embedder,
        )
        results = await store.search("茶", "mahoro", embedder, top_k=3)
        assert results
        assert "茶" in results[0].text
    finally:
        store.close()
