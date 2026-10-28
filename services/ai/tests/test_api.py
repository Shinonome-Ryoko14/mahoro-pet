from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from mahoro_ai.config import Settings
from mahoro_ai.main import create_app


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


def parse_sse(text: str) -> list[dict[str, object]]:
    events = []
    for line in text.splitlines():
        if line.startswith("data:"):
            events.append(json.loads(line[5:].strip()))
    return events


def test_health_and_chat_stream(tmp_path: Path) -> None:
    app = create_app(make_settings(tmp_path))
    with TestClient(app) as client:
        health = client.get("/api/health").json()
        assert health["status"] == "ok"
        assert client.get("/health").json()["status"] == "ok"
        assert health["provider"] == "mock"
        assert health["rag_chunks"] > 0

        with client.stream(
            "POST",
            "/api/chat/stream",
            json={
                "characterId": "mahoro",
                "sessionId": "test-session",
                "message": "你好",
                "history": [],
            },
        ) as response:
            assert response.status_code == 200
            body = "".join(response.iter_text())
        events = parse_sse(body)
        types = [event["type"] for event in events]
        assert types[0] == "meta"
        assert "delta" in types
        assert types[-1] == "done"
        meta = events[0]
        assert meta["emotion"] == "happy"
        assert meta["gesture"] == "wave"
        assert any(event["type"] == "delta" for event in events)
        done = events[-1]
        assert "欢迎回来" in str(done["text"])

        memories = client.get("/api/memories", params={"characterId": "mahoro"}).json()
        assert isinstance(memories, list)

        search = client.get(
            "/api/rag/search", params={"q": "茶", "characterId": "mahoro", "topK": 3}
        ).json()
        assert isinstance(search, list)
        assert search
