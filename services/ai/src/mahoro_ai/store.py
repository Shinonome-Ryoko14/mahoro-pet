from __future__ import annotations

import json
import math
import sqlite3
import threading
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from .embeddings import EmbeddingProvider, cosine
from .rag_chunker import KnowledgeChunk
from .schemas import MemoryFact, SearchResult


def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


@dataclass(slots=True)
class StoredChunk:
    id: int
    chunk_id: str
    character_id: str
    source: str
    title: str
    text: str
    embedding: list[float] | None


@dataclass(slots=True)
class ScoredChunk:
    chunk: StoredChunk
    score: float


class Store:
    """SQLite storage for RAG chunks, conversations and memory facts."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA foreign_keys=ON")
        self._fts_tokenizer = "trigram"
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock, self._conn:
            self._conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS chunks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    chunk_id TEXT NOT NULL UNIQUE,
                    character_id TEXT NOT NULL,
                    source TEXT NOT NULL,
                    title TEXT NOT NULL,
                    text TEXT NOT NULL,
                    metadata TEXT NOT NULL DEFAULT '{}',
                    embedding BLOB,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_chunks_character ON chunks(character_id);

                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    character_id TEXT NOT NULL,
                    session_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(character_id, session_id, id);

                CREATE TABLE IF NOT EXISTS memories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    character_id TEXT NOT NULL,
                    session_id TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    text TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_memories_session ON memories(character_id, session_id, id);
                """
            )
            try:
                self._conn.execute(
                    """
                    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                        text, title, source,
                        content='chunks', content_rowid='id',
                        tokenize='trigram'
                    );
                    """
                )
            except sqlite3.OperationalError:
                self._fts_tokenizer = "unicode61"
                self._conn.execute(
                    """
                    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                        text, title, source,
                        content='chunks', content_rowid='id',
                        tokenize='unicode61'
                    );
                    """
                )
            # If the FTS table was just created for an existing database, rebuild it once.
            chunks = self._conn.execute("SELECT COUNT(*) AS n FROM chunks").fetchone()
            fts = self._conn.execute("SELECT COUNT(*) AS n FROM chunks_fts").fetchone()
            if chunks and fts and int(chunks["n"]) > 0 and int(fts["n"]) == 0:
                self._conn.execute("INSERT INTO chunks_fts(chunks_fts) VALUES ('rebuild')")
            self._conn.executescript(
                """
                CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
                    INSERT INTO chunks_fts(rowid, text, title, source)
                    VALUES (new.id, new.text, new.title, new.source);
                END;
                CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
                    INSERT INTO chunks_fts(chunks_fts, rowid, text, title, source)
                    VALUES ('delete', old.id, old.text, old.title, old.source);
                END;
                CREATE TRIGGER IF NOT EXISTS chunks_au AFTER UPDATE ON chunks BEGIN
                    INSERT INTO chunks_fts(chunks_fts, rowid, text, title, source)
                    VALUES ('delete', old.id, old.text, old.title, old.source);
                    INSERT INTO chunks_fts(rowid, text, title, source)
                    VALUES (new.id, new.text, new.title, new.source);
                END;
                """
            )

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    # -- RAG -----------------------------------------------------------------

    async def replace_character_chunks(
        self,
        character_id: str,
        chunks: list[KnowledgeChunk],
        embedder: EmbeddingProvider,
    ) -> int:
        embeddings = await embedder.embed([chunk.text for chunk in chunks]) if chunks else []
        now = utc_now()
        with self._lock, self._conn:
            self._conn.execute("DELETE FROM chunks WHERE character_id = ?", (character_id,))
            for chunk, embedding in zip(chunks, embeddings, strict=False):
                self._conn.execute(
                    """
                    INSERT INTO chunks
                        (chunk_id, character_id, source, title, text, metadata, embedding, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        chunk.chunk_id,
                        character_id,
                        chunk.source,
                        chunk.title,
                        chunk.text,
                        json.dumps(chunk.metadata, ensure_ascii=False),
                        json.dumps(embedding) if embedding else None,
                        now,
                    ),
                )
        return len(chunks)

    def count_chunks(self, character_id: str | None = None) -> int:
        with self._lock:
            if character_id:
                row = self._conn.execute(
                    "SELECT COUNT(*) AS n FROM chunks WHERE character_id = ?", (character_id,)
                ).fetchone()
            else:
                row = self._conn.execute("SELECT COUNT(*) AS n FROM chunks").fetchone()
        return int(row["n"]) if row else 0

    def _keyword_search(self, query: str, character_id: str, limit: int) -> list[tuple[StoredChunk, float]]:
        safe = query.replace('"', '""').strip()
        if len(safe) < 3 or self._fts_tokenizer == "unicode61":
            pattern = f"%{query.strip()}%"
            rows = self._conn.execute(
                """
                SELECT * FROM chunks
                WHERE character_id = ? AND (text LIKE ? OR title LIKE ? OR source LIKE ?)
                LIMIT ?
                """,
                (character_id, pattern, pattern, pattern, limit),
            ).fetchall()
            return [(self._row_to_chunk(row), 0.5) for row in rows]

        try:
            rows = self._conn.execute(
                """
                SELECT chunks.*, bm25(chunks_fts) AS rank
                FROM chunks_fts
                JOIN chunks ON chunks.id = chunks_fts.rowid
                WHERE chunks_fts MATCH ? AND chunks.character_id = ?
                ORDER BY rank
                LIMIT ?
                """,
                (f'"{safe}"', character_id, limit),
            ).fetchall()
        except sqlite3.OperationalError:
            pattern = f"%{query.strip()}%"
            rows = self._conn.execute(
                "SELECT * FROM chunks WHERE character_id = ? AND text LIKE ? LIMIT ?",
                (character_id, pattern, limit),
            ).fetchall()
            return [(self._row_to_chunk(row), 0.5) for row in rows]

        results: list[tuple[StoredChunk, float]] = []
        for index, row in enumerate(rows):
            rank = float(row["rank"]) if row["rank"] is not None else 0.0
            # bm25 is negative; a smooth positive score preserves ordering.
            score = 1.0 / (1.0 + abs(rank)) if rank else 0.5
            score *= 1.0 - index * 0.02
            results.append((self._row_to_chunk(row), max(0.01, score)))
        return results

    async def search(
        self,
        query: str,
        character_id: str,
        embedder: EmbeddingProvider,
        *,
        top_k: int = 6,
    ) -> list[SearchResult]:
        if not query.strip():
            return []
        with self._lock:
            keyword = self._keyword_search(query, character_id, max(top_k * 4, 20))
            rows = self._conn.execute(
                "SELECT * FROM chunks WHERE character_id = ?", (character_id,)
            ).fetchall()
        vector: list[tuple[StoredChunk, float]] = []
        if rows:
            query_embedding = (await embedder.embed([query]))[0]
            for row in rows:
                chunk = self._row_to_chunk(row)
                if not chunk.embedding:
                    continue
                similarity = cosine(query_embedding, chunk.embedding)
                if similarity > 0:
                    vector.append((chunk, similarity))
            vector.sort(key=lambda item: item[1], reverse=True)
            vector = vector[: max(top_k * 4, 20)]

        fused: dict[int, tuple[StoredChunk, float]] = {}
        for rank, (chunk, score) in enumerate(keyword):
            fused[chunk.id] = (chunk, 0.6 * score + 0.4 / (rank + 1))
        for rank, (chunk, score) in enumerate(vector):
            previous = fused.get(chunk.id)
            vector_score = 0.45 * max(0.0, score) + 0.4 / (rank + 1)
            if previous:
                fused[chunk.id] = (chunk, previous[1] + vector_score)
            else:
                fused[chunk.id] = (chunk, vector_score)

        ordered = sorted(fused.values(), key=lambda item: item[1], reverse=True)[:top_k]
        return [
            SearchResult(
                chunkId=chunk.chunk_id,
                source=chunk.source,
                title=chunk.title,
                text=chunk.text,
                score=round(score, 4),
            )
            for chunk, score in ordered
        ]

    @staticmethod
    def _row_to_chunk(row: sqlite3.Row) -> StoredChunk:
        embedding = None
        if row["embedding"]:
            try:
                embedding = json.loads(row["embedding"])
            except (TypeError, ValueError):
                embedding = None
        return StoredChunk(
            id=int(row["id"]),
            chunk_id=str(row["chunk_id"]),
            character_id=str(row["character_id"]),
            source=str(row["source"]),
            title=str(row["title"]),
            text=str(row["text"]),
            embedding=embedding,
        )

    # -- memory / conversation ----------------------------------------------

    def add_message(
        self, character_id: str, session_id: str, role: str, content: str
    ) -> None:
        with self._lock, self._conn:
            self._conn.execute(
                "INSERT INTO messages (character_id, session_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
                (character_id, session_id, role, content, utc_now()),
            )

    def save_turn(
        self, character_id: str, session_id: str, question: str, reply: str, fact: str | None
    ) -> None:
        """Commit only complete turns. Durable facts belong to the character across sessions."""
        with self._lock, self._conn:
            self._conn.executemany(
                "INSERT INTO messages (character_id, session_id, role, content, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                [(character_id, session_id, role, text, utc_now())
                 for role, text in (("user", question), ("assistant", reply))],
            )
            if fact and fact.strip():
                self._conn.execute(
                    "INSERT INTO memories (character_id, session_id, kind, text, created_at) "
                    "VALUES (?, ?, 'durable', ?, ?)",
                    (character_id, session_id, fact.strip()[:500], utc_now()),
                )

    def clear_messages(self, character_id: str, session_id: str) -> int:
        with self._lock, self._conn:
            return self._conn.execute(
                "DELETE FROM messages WHERE character_id = ? AND session_id = ?",
                (character_id, session_id),
            ).rowcount

    def recent_messages(
        self, character_id: str, session_id: str, limit: int = 12
    ) -> list[dict[str, str]]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT role, content FROM messages
                WHERE character_id = ? AND session_id = ?
                ORDER BY id DESC LIMIT ?
                """,
                (character_id, session_id, limit),
            ).fetchall()
        return [{"role": str(row["role"]), "content": str(row["content"])} for row in reversed(rows)]

    def add_memory(
        self,
        character_id: str,
        session_id: str,
        text: str,
        kind: str = "fact",
    ) -> int:
        clean = text.strip()
        if not clean:
            return 0
        with self._lock, self._conn:
            cursor = self._conn.execute(
                "INSERT INTO memories (character_id, session_id, kind, text, created_at) VALUES (?, ?, ?, ?, ?)",
                (character_id, session_id, kind, clean[:500], utc_now()),
            )
            return int(cursor.lastrowid or 0)

    def recent_memories(
        self, character_id: str, session_id: str, limit: int = 8
    ) -> list[MemoryFact]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT * FROM memories
                WHERE character_id = ? AND (session_id = ? OR session_id = 'global' OR kind = 'durable')
                ORDER BY id DESC LIMIT ?
                """,
                (character_id, session_id, limit),
            ).fetchall()
        return [self._row_to_memory(row) for row in rows]

    def list_memories(self, character_id: str, session_id: str | None = None) -> list[MemoryFact]:
        with self._lock:
            if session_id:
                rows = self._conn.execute(
                    "SELECT * FROM memories WHERE character_id = ? AND session_id = ? ORDER BY id DESC",
                    (character_id, session_id),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM memories WHERE character_id = ? ORDER BY id DESC",
                    (character_id,),
                ).fetchall()
        return [self._row_to_memory(row) for row in rows]

    def delete_memory(self, memory_id: int) -> bool:
        with self._lock, self._conn:
            cursor = self._conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
            return cursor.rowcount > 0

    def count_memories(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COUNT(*) AS n FROM memories").fetchone()
        return int(row["n"]) if row else 0

    @staticmethod
    def _row_to_memory(row: sqlite3.Row) -> MemoryFact:
        return MemoryFact(
            id=int(row["id"]),
            characterId=str(row["character_id"]),
            sessionId=str(row["session_id"]),
            kind=str(row["kind"]),
            text=str(row["text"]),
            createdAt=str(row["created_at"]),
        )


def sqlite_version() -> str:
    return sqlite3.sqlite_version


def availability_score(values: list[float]) -> float:
    """Small helper kept for diagnostics/tests."""
    return math.sqrt(sum(value * value for value in values))
