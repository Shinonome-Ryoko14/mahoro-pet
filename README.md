# Mahoro Pet

A local-first AI Live2D desktop companion. It lives on your desktop, follows your cursor, reacts
to touch, chats with an LLM, and keeps a persona grounded in a local character knowledge base.

> The desktop shell, text chat and Phase 2 behavior are available. See
> [the roadmap](docs/roadmap.md) and [desktop checks](docs/status.md).

## Quick start

```bash
# 1. Install toolchain (Node 22+, pnpm via corepack)
corepack enable
pnpm install

# 2. Import the three local Live2D models (they are not stored in git)
pnpm import:models

# 3. Start the browser preview (works without a GPU-capable desktop)
pnpm dev
#    open http://localhost:5173

# 4. Optional: start the AI service in mock mode
pnpm dev:ai
#    open http://localhost:8000/docs

# 5. Desktop shell: starts Vite + Electron together (requires a graphical session)
pnpm dev:desktop
```

To use a real LLM, copy `.env.example` to `.env` and set `DEEPSEEK_API_KEY` (or run Ollama and set
`MAHORO_LLM_PROVIDER=ollama`). Without a key the service runs in deterministic mock mode, so the UI
and streaming pipeline can be developed offline.

## Local wardrobe

After importing both spring models, run `node scripts/wardrobe/build.mjs` to add six
local variants. Rebuild the desktop app after generating the outfits. See the
[wardrobe guide](scripts/wardrobe/README.md) for verification and asset requirements.

## Desktop controls

Open Settings → 打开动作实验室 to play a motion group, select a face, adjust its
strength, or pin multiple model parameters. Release a single slider with 释放.
Closing the panel or switching skins clears the overrides. Nothing is written to the pack.

Settings → 会话与记忆 distinguishes three actions. New chat keeps saved messages
in SQLite and starts a fresh thread. Clear removes the active thread's messages from
the AI service and the local view after confirmation. Forget removes a selected fact,
leaving chat transcripts intact. The UI restores only the active thread. Durable facts
saved by this version follow the character between threads. Older session-scoped
facts retain their original scope and can still be inspected and removed.

## Repository layout

```text
apps/
  web/                 React + Vite preview (primary dev surface)
  desktop/             Electron shell: transparent window, tray, shortcuts
packages/
  protocol/            Shared types + zod schemas (pack, character, chat protocol)
  model-tools/         Model scanner, pack generator, validator CLI
  pet-core/            Cubism 5 runtime wrapper, parameter mapping, behavior FSM
  pet-ui/              Reusable React UI (pet stage, chat bubble, settings)
services/
  ai/                  FastAPI: LLM providers, persona RAG, memory, SSE chat
characters/            Local character packs (gitignored; import from assets/raw)
characters.example/    Committable example metadata (no model files)
assets/raw/            Original model zips/folders (gitignored archive)
docs/                  Architecture, model-pack spec, RAG, platform notes
scripts/               Import, validation, screenshot helpers
```

## Design rules

- **No hard-coded models.** All model names, motion groups, expression names and parameter IDs live
  in `pack.json`; code only knows standard slots (`idle`, `tap_head`, `happy`, `eyeX`, ...).
- **Degrade, never crash.** Missing parameters, motions, expressions or physics are detected and
  skipped with a visible warning.
- **Desktop-first UX.** A small floating menu button, right-click menu and wheel skin switching keep
  the desktop pet unobtrusive.
- **Renderer is host-agnostic.** `pet-core` does not import Electron or Tauri APIs.
- **Assets stay out of git.** Model files, generated audio and chat data are local-only.
- **Typed end to end.** TypeScript `strict`, zod at every boundary, Python typed with mypy/ruff.

## Commands

| Command               | Description                                                         |
| --------------------- | ------------------------------------------------------------------- |
| `pnpm dev`            | Web preview with hot reload                                         |
| `pnpm dev:desktop`    | Electron shell (loads the web dev server)                           |
| `pnpm dev:ai`         | FastAPI service with reload                                         |
| `pnpm import:models`  | Copy assets into `characters/` and generate pack metadata           |
| `pnpm validate:packs` | Validate every pack in `characters/`                                |
| `pnpm test`           | Unit tests for all packages                                         |
| `pnpm typecheck`      | Strict typecheck                                                    |
| `pnpm lint`           | ESLint                                                              |
| `pnpm test:desktop`   | Check the built Electron app with an isolated profile and mock chat |
| `pnpm screenshot`     | Headless render + screenshot (requires Playwright Chromium)         |

## Licensing

The Cubism Web Framework and Core are Live2D proprietary/open software components; see
`packages/pet-core/vendor/` and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The Mahoro model
files are fan-made assets for **personal use only** and are not distributed with this repository.
