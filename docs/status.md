# Status — 2026-10-28

## Verified

| Area             | Evidence                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript build | `pnpm typecheck` — 6 packages, clean                                                                                                                 |
| TypeScript tests | 27 Vitest tests (protocol 9, model-tools 8 incl. real models, pet-core 10)                                                                           |
| Python tests     | 12 pytest tests (control parser, chunking, RAG, API, memory)                                                                                         |
| Python static    | `ruff check` clean; `mypy --strict` clean (18 files)                                                                                                 |
| Lint / format    | ESLint clean; Prettier check clean                                                                                                                   |
| Model packs      | `pnpm validate:packs` — 3 packs, 0 errors, expected warnings only                                                                                    |
| Web preview      | Playwright: all three skins load and render; pointer follow moves parameters; head tap enters `react`; skin switch reuses the chat session           |
| AI integration   | Mock provider: SSE `meta`/`delta`/`done`; reply “主人，欢迎回来。今天也一起加油吧。”; RAG returns Chinese chunks; CORS works from the preview origin |
| Production web   | built `apps/web/dist` served over HTTP; full smoke + chat passes                                                                                     |
| Electron package | `electron-builder --linux dir` succeeds: `app.asar` 7.8 MB + `resources/characters` 29 MB                                                            |
| Repo             | 9 conventional commits, 207 tracked files, assets/data/venv/builds ignored                                                                           |

Screenshots (not committed because they contain the local models): `test-results/screenshots/`
(idle, follow, tap, chat, winter, child).

## Not verified in this environment

| Item                                            | Why / next step                                                                                                 |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Electron window visually                        | WSL2 has no X/Wayland display. Run `pnpm dev:desktop` on a desktop.                                             |
| Windows NSIS / macOS dmg                        | Cross-building unsupported here; add CI matrix or build on target OS.                                           |
| Real DeepSeek streaming                         | No API key provided. Set `DEEPSEEK_API_KEY` + `MAHORO_LLM_PROVIDER=deepseek`.                                   |
| Global cursor / click-through / tray on Wayland | Needs a compositor test matrix. Flags are reported; global mouse degrades to window-local.                      |
| TTS / STT / lip sync from audio                 | Not implemented (v0.3). Mouth animation currently uses a synthetic sine while streaming.                        |
| 24h stability / memory leak                     | Switch model 10× manually; textures and motions are released in `destroy()`, but long-run profiling is pending. |

## How to run

```bash
pnpm install
pnpm import:models
pnpm dev              # web preview
pnpm dev:ai           # AI service (mock by default)
pnpm dev:desktop      # Electron + Vite (desktop session only)
```

## Known limitations

- The default hash embedding is offline-friendly but semantically weak; use a real embedding
  provider or `bge-m3` for better recall.
- Expression `intensity` currently changes fade time, not blend weight.
- `child_casual_spring` only has idle motions, so tap/drag slots degrade to idle.
- The three models use lossy WebP textures and no `HitAreas`/`Pose`; pack boxes are used for taps.
- The desktop shell opens with the chat panel hidden; the top-bar 💬 button toggles it.
- Click-through makes the window ignore the mouse; use `Ctrl/Cmd+Shift+T` or the tray to turn it off.
