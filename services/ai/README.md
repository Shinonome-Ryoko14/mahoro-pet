# Mahoro AI service

FastAPI backend for persona-grounded chat, local memory and hybrid RAG.

## Quick start

```bash
cd services/ai
uv venv .venv
uv pip install -e ".[dev]"
. .venv/bin/activate
python -m mahoro_ai            # http://127.0.0.1:8000/docs
```

From the repository root, `pnpm dev:ai` does the same with the project venv.

Without an API key the service runs the deterministic **mock** provider, so the UI and streaming
pipeline work fully offline. To use DeepSeek:

```bash
export MAHORO_LLM_PROVIDER=deepseek
export DEEPSEEK_API_KEY=sk-...
```

Or set `MAHORO_LLM_PROVIDER=ollama` and `MAHORO_LLM_BASE_URL=http://127.0.0.1:11434` for a local
OpenAI-compatible server.

## API

| Method | Path                   | Purpose                                   |
| ------ | ---------------------- | ----------------------------------------- |
| GET    | `/api/health`          | provider/model/mock flag, RAG chunk count |
| GET    | `/api/characters`      | characters with a `character.json`        |
| GET    | `/api/characters/{id}` | persona card                              |
| POST   | `/api/chat/stream`     | SSE chat (`meta`/`delta`/`done`/`error`)  |
| GET    | `/api/rag/search?q=`   | inspect retrieval                         |
| POST   | `/api/rag/reindex`     | rebuild the FTS/vector index              |
| GET    | `/api/memories`        | list memory facts                         |
| DELETE | `/api/memories/{id}`   | delete a memory fact                      |

Streaming events:

```text
data: {"type":"meta","emotion":"happy","gesture":"wave","intensity":0.7,"turnId":"...","citations":["..."]}
data: {"type":"delta","text":"主人，欢迎回来。"}
data: {"type":"done","text":"主人，欢迎回来。","emotion":"happy","gesture":"wave","intensity":0.7}
```

## RAG design

- Knowledge lives in `characters/<id>/knowledge/` (`.md`, `.txt`, `.json`); the committable
  `characters.example/<id>/knowledge/` is used as a fallback.
- Text is chunked to ~420 characters with 80-character overlap; dialogue JSON keeps
  `speaker`/`scene`/`emotion` metadata.
- Retrieval fuses SQLite FTS5 (trigram) with cosine similarity. The default embedding is a
  deterministic offline hash; set `MAHORO_EMBEDDING_PROVIDER=openai` (and an API key) for real
  embeddings, or plug in `bge-m3` later.
- Retrieved text is injected inside `<reference>` blocks and explicitly marked as data, never
  instructions.
- The character card is always in the system prompt and outranks retrieved material.

## Storage

`data/mahoro.sqlite3` (gitignored): chunks, messages and memory facts. Delete it to reset.
API keys are read from the environment, never written to the database.
