# Tests

Unit and integration tests live next to the code they cover:

- `packages/protocol/tests/` — schemas, control-tag streaming, SSE
- `packages/model-tools/tests/` — MOC3 parser, pack generator, real-model integration (skipped when
  `assets/raw/` is absent)
- `packages/pet-core/tests/` — behavior FSM, look smoothing, priorities, sleep
- `services/ai/tests/` — control parser, chunking, FTS/vector retrieval, FastAPI + mock provider,
  memory persistence

Browser-level smoke checks (Playwright Chromium; need a running preview and local models):

- `pnpm screenshot` — three skins, pointer follow, tap reaction, context menu, wheel switching,
  chat.
- `pnpm test:ui:mock` — injects a mock Electron bridge and verifies the floating menu button,
  hidden toolbar, settings ×, scale IPC and skin switching.

Native Electron transparency/tray checks are listed in `docs/status.md`.
