# Development guide

## Requirements

- Node.js 22+ (24 LTS recommended)
- pnpm 10 via corepack (`corepack enable`)
- Python 3.11+ and [uv](https://docs.astral.sh/uv/)
- Git
- A GPU-capable desktop session for the Electron shell; the web preview works headless

Rust is **not** required for v0.1. It will only be introduced for the optional Tauri host.

## Environment isolation

| Tool               | Isolation                                                                   |
| ------------------ | --------------------------------------------------------------------------- |
| Node packages      | pnpm workspace (`node_modules/` per package, store outside the repo)        |
| Python             | `services/ai/.venv` created by `uv venv`; never installs into system Python |
| Electron           | local npm package; binary in `node_modules`                                 |
| Browser tests      | Playwright Chromium in `~/.cache/ms-playwright`                             |
| Models / chat data | `characters/`, `assets/raw/`, `data/` are gitignored                        |

No global npm/Python installs are needed beyond corepack and uv.

## First run

```bash
corepack enable
pnpm install
pnpm import:models
pnpm dev                 # http://localhost:5173
pnpm dev:ai              # http://127.0.0.1:8000/docs
```

`import:models` reads `assets/raw/*`, copies the runtime into `characters/mahoro/skins/*`, generates
`pack.json`/`capabilities.json`, and writes `character.json`.

## Commands

| Command                              | What it does                                         |
| ------------------------------------ | ---------------------------------------------------- |
| `pnpm dev`                           | Vite web preview                                     |
| `pnpm dev:ai`                        | FastAPI with the project venv                        |
| `pnpm dev:desktop`                   | Vite + Electron in parallel                          |
| `pnpm build:web`                     | typecheck + production web build (copies characters) |
| `pnpm build:desktop`                 | main/preload + web build + stage `webdist`           |
| `pnpm typecheck`                     | all TypeScript packages                              |
| `pnpm lint` / `pnpm format`          | ESLint / Prettier                                    |
| `pnpm test`                          | Vitest suites                                        |
| `pnpm test:ai`                       | pytest                                               |
| `pnpm lint:ai` / `pnpm typecheck:ai` | Ruff / mypy                                          |
| `pnpm validate:packs`                | pack validation (errors exit non-zero)               |
| `pnpm screenshot`                    | headless Playwright screenshots                      |

## AI configuration

Copy `.env.example` to `.env`:

```dotenv
# real DeepSeek
MAHORO_LLM_PROVIDER=deepseek
DEEPSEEK_API_KEY=sk-...

# or offline mock (default when no key)
MAHORO_LLM_PROVIDER=mock
```

Other providers: `openai`, `ollama` (set `MAHORO_LLM_BASE_URL=http://127.0.0.1:11434`). The service
never writes keys to SQLite.

## Coding standards

- TypeScript strict, `noUncheckedIndexedAccess`, no `any` without a written reason.
- Standard slots only; never hard-code model/motion/parameter names in app code.
- zod at every untrusted boundary (packs, IPC, chat events).
- Python: Ruff + mypy strict; async for I/O, short synchronous SQLite transactions.
- One behavior change = one focused commit. Conventional Commits (`feat:`, `fix:`, `docs:`,
  `refactor:`, `test:`, `chore:`).
- Do not commit models, API keys, chat logs, generated audio or `data/`.

## Testing strategy

- Unit: behavior FSM, look smoothing, pack schemas, control-tag streaming, chunking, retrieval.
- Integration: FastAPI + mock provider + temporary SQLite; Playwright loads all three skins and
  captures idle/follow/tap.
- Manual: Electron transparent window, tray, shortcuts, multi-monitor/DPI.
- Model validation runs in CI and before adding a skin.

## Troubleshooting

| Symptom                                | Fix                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `Failed to construct 'URL'`            | character base URL must be absolute; check `apps/web/src/lib/character.ts`                              |
| Model invisible / cropped              | do not call `setHeight`/`setCenterPosition` after `loadModel`; the framework matrix is already centered |
| WebGL unavailable                      | run Chromium with `--use-angle=swiftshader --enable-unsafe-swiftshader` (headless)                      |
| `AI offline`                           | start `pnpm dev:ai`; check `http://127.0.0.1:8000/api/health`                                           |
| `characters/` missing                  | `pnpm import:models`                                                                                    |
| Textures fail in Unity/native          | convert WebP → PNG and update `model3.json`                                                             |
| Electron exits with `Missing X server` | expected in WSL/headless; use a desktop session                                                         |

## Adding a skin

1. Put the Cubism export in `assets/raw/<name>/`.
2. Run `pnpm import:models --force` (or `generate` into a custom directory).
3. Inspect `pack.json` actions/expressions; adjust mappings if the heuristic missed a motion.
4. Run `pnpm validate:packs` and open the skin in the preview.
5. Add the skin to `character.json` if importing outside the script.

## Adding a character

1. Create `characters/<id>/character.json` (copy the example and edit persona).
2. Add skins under `characters/<id>/skins/`.
3. Add knowledge under `characters/<id>/knowledge/`.
4. Restart the AI service; it indexes on startup when the chunk count is zero. Use
   `POST /api/rag/reindex` after edits.
