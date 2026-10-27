from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

_PARAGRAPH = re.compile(r"\n\s*\n")
_SENTENCE = re.compile(r"(?<=[。！？!?；;.!?])\s*")


@dataclass(slots=True)
class KnowledgeChunk:
    chunk_id: str
    text: str
    title: str
    source: str
    metadata: dict[str, Any] = field(default_factory=dict)


def _chunk_id(source: str, index: int, text: str) -> str:
    digest = hashlib.sha1(f"{source}:{index}:{text}".encode()).hexdigest()
    return digest[:16]


def _normalize(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _split_long(text: str, size: int, overlap: int) -> list[str]:
    if len(text) <= size:
        return [text] if text.strip() else []
    sentences = [part for part in _SENTENCE.split(text) if part.strip()]
    if len(sentences) <= 1:
        step = max(1, size - overlap)
        return [text[i : i + size] for i in range(0, len(text), step) if text[i : i + size].strip()]

    chunks: list[str] = []
    current = ""
    for sentence in sentences:
        if len(current) + len(sentence) <= size:
            current += sentence
            continue
        if current.strip():
            chunks.append(current.strip())
        tail = current[-overlap:] if overlap and current else ""
        current = tail + sentence
        while len(current) > size:
            chunks.append(current[:size].strip())
            current = current[size - overlap :] if size > overlap else current[size:]
    if current.strip():
        chunks.append(current.strip())
    return chunks


def chunk_text(
    text: str,
    *,
    source: str,
    title: str,
    size: int = 420,
    overlap: int = 80,
    metadata: dict[str, Any] | None = None,
) -> list[KnowledgeChunk]:
    normalized = _normalize(text)
    if not normalized:
        return []
    paragraphs = [part.strip() for part in _PARAGRAPH.split(normalized) if part.strip()]
    chunks: list[str] = []
    current = ""
    for paragraph in paragraphs:
        if len(paragraph) > size:
            if current:
                chunks.extend(_split_long(current, size, overlap))
                current = ""
            chunks.extend(_split_long(paragraph, size, overlap))
            continue
        if current and len(current) + len(paragraph) + 2 > size:
            chunks.extend(_split_long(current, size, overlap))
            current = paragraph
        else:
            current = f"{current}\n\n{paragraph}".strip() if current else paragraph
    if current:
        chunks.extend(_split_long(current, size, overlap))

    result: list[KnowledgeChunk] = []
    for index, chunk in enumerate(chunks):
        clean = chunk.strip()
        if len(clean) < 2:
            continue
        result.append(
            KnowledgeChunk(
                chunk_id=_chunk_id(source, index, clean),
                text=clean,
                title=title,
                source=source,
                metadata={**(metadata or {}), "index": index},
            )
        )
    return result


def _title_from_markdown(text: str, fallback: str) -> str:
    for line in text.splitlines():
        if line.startswith("#"):
            return line.lstrip("#").strip() or fallback
    return fallback


def _chunks_from_dialogue(data: dict[str, Any], source: str) -> list[KnowledgeChunk]:
    title = str(data.get("title") or Path(source).stem)
    entries = data.get("entries")
    if not isinstance(entries, list):
        return []
    chunks: list[KnowledgeChunk] = []
    for index, entry in enumerate(entries):
        if not isinstance(entry, dict):
            continue
        text = str(entry.get("text") or entry.get("content") or "").strip()
        if not text:
            continue
        speaker = entry.get("speaker")
        scene = entry.get("scene")
        emotion = entry.get("emotion")
        prefix_parts = [part for part in (speaker, scene, emotion) if part]
        decorated = f"[{' / '.join(prefix_parts)}] {text}" if prefix_parts else text
        label = " / ".join(str(part) for part in (scene, speaker) if part)
        chunks.append(
            KnowledgeChunk(
                chunk_id=_chunk_id(source, index, decorated),
                text=decorated,
                title=f"{title} · {label}" if label else f"{title} #{index + 1}",
                source=source,
                metadata={
                    "index": index,
                    "speaker": speaker,
                    "scene": scene,
                    "emotion": emotion,
                },
            )
        )
    return chunks


def load_knowledge_file(
    path: Path,
    *,
    root: Path,
    size: int = 420,
    overlap: int = 80,
) -> list[KnowledgeChunk]:
    suffix = path.suffix.lower()
    source = str(path.relative_to(root)).replace("\\", "/")
    raw = path.read_text(encoding="utf-8", errors="replace")
    if suffix == ".json":
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            return chunk_text(raw, source=source, title=path.stem, size=size, overlap=overlap)
        if isinstance(data, dict) and isinstance(data.get("entries"), list):
            return _chunks_from_dialogue(data, source)
        if isinstance(data, list):
            text = "\n\n".join(
                json.dumps(item, ensure_ascii=False, indent=2) if not isinstance(item, str) else item
                for item in data
            )
            return chunk_text(text, source=source, title=path.stem, size=size, overlap=overlap)
        text = raw
        return chunk_text(text, source=source, title=path.stem, size=size, overlap=overlap)

    title = _title_from_markdown(raw, path.stem) if suffix in {".md", ".markdown"} else path.stem
    return chunk_text(raw, source=source, title=title, size=size, overlap=overlap)


def load_knowledge_dir(
    directory: Path,
    *,
    size: int = 420,
    overlap: int = 80,
) -> list[KnowledgeChunk]:
    extensions = {".md", ".markdown", ".txt", ".json"}
    chunks: list[KnowledgeChunk] = []
    for path in sorted(directory.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in extensions:
            continue
        try:
            chunks.extend(load_knowledge_file(path, root=directory, size=size, overlap=overlap))
        except OSError:
            continue
    return chunks
