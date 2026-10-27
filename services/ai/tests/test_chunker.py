from __future__ import annotations

import json
from pathlib import Path

from mahoro_ai.rag_chunker import chunk_text, load_knowledge_dir


def test_chunk_text_splits_long_text() -> None:
    text = "\n\n".join(f"第{i}段。" + "这是内容。" * 30 for i in range(10))
    chunks = chunk_text(text, source="test.md", title="Test", size=200, overlap=40)
    assert len(chunks) > 1
    assert all(len(chunk.text) <= 260 for chunk in chunks)
    assert len({chunk.chunk_id for chunk in chunks}) == len(chunks)


def test_dialogue_json_keeps_metadata(tmp_path: Path) -> None:
    dialogue = {
        "title": "Sample",
        "entries": [
            {"speaker": "Mahoro", "scene": "morning", "emotion": "happy", "text": "早上好。"},
            {"speaker": "Mahoro", "text": "晚安。"},
        ],
    }
    path = tmp_path / "dialogue.json"
    path.write_text(json.dumps(dialogue, ensure_ascii=False), encoding="utf-8")
    chunks = load_knowledge_dir(tmp_path)
    assert len(chunks) == 2
    assert chunks[0].metadata["speaker"] == "Mahoro"
    assert chunks[0].metadata["scene"] == "morning"
    assert "早上好。" in chunks[0].text
    assert chunks[0].title.startswith("Sample")
    assert "morning" in chunks[0].title


def test_markdown_title_and_chunks(tmp_path: Path) -> None:
    path = tmp_path / "persona.md"
    path.write_text("# Mahoro\n\n温柔的女仆。\n\n## Habits\n\n喜欢茶。", encoding="utf-8")
    chunks = load_knowledge_dir(tmp_path)
    assert chunks
    assert chunks[0].title == "Mahoro"
    assert chunks[0].source == "persona.md"
