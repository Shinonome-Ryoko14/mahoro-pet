# Knowledge format

`characters/<character>/knowledge/` supports:

- `*.md` / `*.txt`: prose is chunked by paragraph, ~420 characters with 80-character overlap.
  The first Markdown heading becomes the chunk title.
- `*.json` with `{ "title": "...", "entries": [...] }`: each entry becomes one chunk. Keep
  `speaker`, `scene`, and `emotion` metadata where possible.
- Any other JSON is serialized and chunked as text.

Recommended sources:

1. `persona.md` — name, personality, speech style, boundaries (highest priority).
2. `world.md` — setting, places, timeline.
3. `dialogue.json` — original lines in the character's voice, with scene/emotion.
4. `faq.md` — answers to common questions and "what does she think about X".

Rules:

- Write **original** lines; do not copy long passages from copyrighted scripts.
- Keep each dialogue entry short (one or two sentences).
- Mark uncertain lore as uncertain. The character card in `character.json` always outranks
  retrieved knowledge.
- After editing, rebuild the index: `pnpm dev:ai` restarts automatically, or call
  `POST /api/rag/reindex`.
