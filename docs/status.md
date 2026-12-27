# Desktop verification for Phase 1.5 and Phase 2

Run `pnpm build:desktop` followed by `pnpm test:desktop` from the repository root.
The test opens a real Electron window with a fresh profile under ignored `test-results/`.
It intercepts the chat requests, verifies history and session handling, checks animation
overlap, expression weighting and parameter release, then exercises right click, wheel
switches and a tap. The local preview is saved as `test-results/motion-lab.png`.

For longer samples, use PowerShell and leave the cursor still during the quiet period.

```powershell
$env:MAHORO_BENCH_SWITCHES = '40'
$env:MAHORO_BENCH_IDLE = '34'
pnpm test:desktop
```

The switch count excludes the first context-menu change. The output includes target and
measured FPS plus CPU percentages and working sets per process. GPU process working set
is system memory, not a measurement of VRAM.

- Phase 1.5 Windows stress sample, renderer working set in MiB at start and after 10,
  20, 30 and 40 wheel switches was 182, 350, 425, 411 and 407. A later sample was 377.
- Phase 2 Windows smoke sample with six skin changes measured 30 FPS after switching
  and 15 FPS after 34 seconds of quiet. Renderer working set was 198 MiB initially,
  312 after switching and 289 at the quiet sample.
- The behavior tests use injected timestamps for sleep, wake and night mode. The samples
  above do not cover 24-hour stability, mixed-DPI displays or live cloud providers.

## Phase 2.5 checks

- `pnpm test` simulates a day at 100 ms intervals for each behavior profile. The
  simulation exercises sleep, wake, speech, touch and gaze. It does not load WebGL.
- After building the desktop app, `node scripts/wardrobe/verify.mjs` checks real
  profile selection, model loading and head taps across the six wardrobe variants.
- For an extended desktop check, set `MAHORO_BENCH_SWITCHES=42` and
  `MAHORO_BENCH_SECONDS=310` in the environment before running `pnpm test:desktop`.
  The seconds apply after the switch test. The benchmark samples the renderer
  about every 30 seconds and checks that frames advance on a single canvas.
  A full day of desktop rendering would require 86400 seconds with the machine awake.

## Historical status through 2026-11-12

## Verified

| Area             | Evidence                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript build | `pnpm typecheck` — 6 packages, clean                                                                                                                 |
| TypeScript tests | 42 Vitest tests (protocol 9, model-tools 8, pet-core 17, web 8)                                                                                      |
| Python tests     | 12 pytest tests (control parser, chunking, RAG, API, memory)                                                                                         |
| Python static    | `ruff check` clean; `mypy --strict` clean (18 files)                                                                                                 |
| Lint / format    | ESLint clean; Prettier check clean                                                                                                                   |
| Model packs      | `pnpm validate:packs` — 3 packs, 0 errors, expected warnings only                                                                                    |
| Web preview      | Playwright: all three skins load and render; pointer follow moves parameters; head tap enters `react`; skin switch reuses the chat session           |
| AI integration   | Mock provider: SSE `meta`/`delta`/`done`; reply “主人，欢迎回来。今天也一起加油吧。”; RAG returns Chinese chunks; CORS works from the preview origin |
| Production web   | built `apps/web/dist` served over HTTP; full smoke + chat passes                                                                                     |
| Electron package | `electron-builder --linux dir` succeeds: `app.asar` 7.8 MB + `resources/characters` 29 MB                                                            |
| Repo             | 17 conventional commits, 210+ tracked files, assets/data/venv/builds ignored                                                                         |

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

## 2026-10-28 Windows feedback fixes

- Transparent window: root/body paint is now transparent before first render; Electron also forces
  `setBackgroundColor('#00000000')`.
- Window scale: in Electron the scale slider resizes the BrowserWindow (bottom-center anchored)
  instead of CSS-scaling outside the window; window bounds are clamped to the display, and
  `Ctrl/Cmd+Shift+R` / tray / settings can reset position and scale.
- Settings close button: overlays are `-webkit-app-region: no-drag`, so the titlebar drag region no
  longer swallows the × click.
- Speech bubble: it is now in normal flow directly above the pet stage, so resizing the window no
  longer detaches it from the character.
- Idle face: open-mouth expressions are suppressed outside strong reactions; reactions settle back
  to `neutral`; idle expression chance is pack-configured (0.22).
- Mouse follow: head roll no longer follows cursor X; head/body follow strength is reduced to avoid
  saturation against idle motions.
- AI service: `/health` is now an alias of `/api/health` (the 404s in the Windows log are gone).

## 2026-10-28 phase 1 UX / idle pass

- Desktop toolbar is hidden by default; a small floating ☰ button toggles it. Skins are also
  switchable via right-click menu or mouse wheel.
- Idle motions now play as a non-looping sequence with 0.55s cross-fades; actions return to idle
  automatically. Ambient `look`/`check` motions add variety without new assets.
- Eye blink is enabled during idle; `neutral` excludes the closed-eye `exp_idle02` expression.
- Ambient expressions reset to neutral after 6s instead of staying latched.
- `pnpm test:ui:mock` verifies floating button, hidden toolbar, settings ×, scale IPC, context
  menu and wheel switching with a mocked Electron bridge. Browser screenshot smoke also covers
  context menu/wheel, eye-open idle and the idle motion sequence.
- Full-body actions such as crouching or sitting on a chair are **phase 2**: they require new
  authored Cubism motions/art, not code-only parameter animation.

## 2026-11-12 phase 2 code-only pass

- Window scale persists in both shells (localStorage + Electron `settings.json`). Restoring the
  saved value updates the internal applied-scale ref first, so startup does not send a redundant
  `window.setSize` and the slider no longer disagrees with the window.
- The selected skin is stored per character (`mahoro.skin.<characterId>`) and migrates the previous
  global `mahoro.skin` key.
- Expression intensity now blends the expression parameters: the runtime snapshots the touched
  parameters before the expression updater and blends the result back by a smoothed weight. The
  `neutral` expression always uses full weight so reactions clear completely.
- Sleep slows breathing to roughly a 7.4 s cycle, reduces idle sway, and uses the full `sleepy`
  expression. Waking returns quietly to `neutral` instead of forcing a surprised face.
- Tests added: web preference parsing/persistence (8), expression weight mapping (4), sleep/wake
  look and behavior assertions (pet-core now 17 tests).
- The desktop toolbar/skin UI is unchanged; `pnpm test:ui:mock` still requires a running
  `pnpm dev` preview.

## Known limitations

- The default hash embedding is offline-friendly but semantically weak; use a real embedding
  provider or `bge-m3` for better recall.
- Expression intensity is applied as a post-process blend of the expression's final parameter
  values. The supplied models use Add/Multiply expressions, so this is smooth and intentional but
  not a mathematically exact per-blend-mode weight.
- `child_casual_spring` only has idle motions, so tap/drag slots degrade to idle.
- The three models use lossy WebP textures and no `HitAreas`/`Pose`; pack boxes are used for taps.
- The desktop shell opens with the chat panel hidden; the top-bar 💬 button toggles it.
- Click-through makes the window ignore the mouse; use `Ctrl/Cmd+Shift+T` or the tray to turn it off.
- Electron transparency/tray/native drag still need final visual verification on a real Windows
  desktop; this WSL environment has no display.
