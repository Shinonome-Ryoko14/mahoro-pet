# characters.example

Committable metadata for a fresh clone. It contains:

- `mahoro/character.json` — persona, skin list, memory namespace
- `mahoro/skins/*/pack.json` and `capabilities.json` — generated from the local models
- `mahoro/knowledge/` — original persona notes and sample dialogue used by RAG

The actual Live2D runtimes are **not** included. Run `pnpm import:models` with the model zips in
`assets/raw/` to create `characters/mahoro/` with the real `runtime/` folders.

Because the runtime paths are intentionally absent here, `pack.json` validation of
`characters.example/` will report missing model files. Validate `characters/` instead.
