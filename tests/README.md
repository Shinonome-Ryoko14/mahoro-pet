# Tests

Unit and integration tests live next to the code they cover:

- `packages/protocol/tests/` — schemas, control-tag streaming, SSE
- `packages/model-tools/tests/` — MOC3 parser, pack generator, real-model integration (skipped when
  `assets/raw/` is absent)
- `packages/pet-core/tests/` — behavior FSM, look smoothing, priorities, sleep
- `services/ai/tests/` — control parser, chunking, FTS/vector retrieval, FastAPI + mock provider,
  memory persistence

End-to-end visual smoke: `pnpm screenshot` (Playwright Chromium; needs a running preview and the
local models). Electron manual checks are listed in `docs/status.md`.
