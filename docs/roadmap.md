# Roadmap

Status as of **2026-10-28**. The project started from the outline in `docs/plan/项目大纲.md`.

## v0.1 — foundation (current)

- [x] pnpm monorepo, strict TS, ESLint/Prettier/Vitest, Python uv/ruff/mypy/pytest
- [x] protocol package: pack/character/capabilities schemas, chat control frames, SSE, desktop IPC
- [x] model-tools: MOC3 parser, pack/capability generator, validator CLI
- [x] Cubism 5 runtime wrapper (official framework + core), texture/physics/pose/expression/motion
- [x] pack-driven parameter mapping, hit boxes, idle looping, expression switching
- [x] behavior FSM: idle/follow/react/drag/talk/sleep, priorities, cooldowns, wake/sleep
- [x] React web preview: three skins, bubble, chat, settings, warnings, FPS/state badges
- [x] Electron shell: transparent window, tray, global shortcuts, click-through, position memory,
      single instance, `mahoro://` asset protocol
- [x] FastAPI AI service: DeepSeek/OpenAI/Ollama/mock providers, SSE, persona prompt, memory,
      SQLite FTS5 + hash-vector RAG, knowledge ingestion
- [x] local persona knowledge (original sample dialogue/world notes)
- [x] docs + CI + Playwright smoke screenshots

## v0.2 — Phase 1 UX / idle pass (implemented)

- [x] Small floating menu button; toolbar hidden until requested
- [x] Right-click menu for skins/chat/settings/window actions
- [x] Mouse-wheel skin cycling
- [x] Idle motion sequence with cross-fades; automatic return to idle
- [x] Eye blink during idle; closed-eye `neutral` expression removed
- [x] Ambient `look`/`check` motions from existing model data
- [x] Window scale resizes the BrowserWindow with display clamping + reset shortcut

## Phase 1.5 — reliability

- [x] Separate prior chat history from the current turn, include the outfit, flag mock fallback
- [x] Restore sessions on reload, retain durable facts, separate new/clear/delete controls
- [x] Filter context clicks, unify drag thresholds, handle capture loss and abort stale loads
- [x] Reuse the canvas and budget rendering according to activity
- [x] Windows Electron smoke test and working-set samples via `pnpm test:desktop` after `pnpm build:desktop`

## Phase 2 — interaction and animation

- [x] Layered eye/head/body tracking, timed glances, touch streaks, sleepy eyelids and wake-up
- [x] Overlap idle motions, vary their order, weight expressions and fade reactions
- [x] Preview loaded motion groups, expressions and parameter overrides in Settings → 动作实验室

## Phase 2.5 — character behavior and wardrobe

- [x] Adult and child presets for gaze, blinking, breathing, reaction timing and sleep
- [x] Gradual reaction recovery, short-lived conversational tone and varied motion selection
- [x] Head, cheek, hand and body interactions relative to visible model height
- [x] Local yukata, kimono, sleepwear and child maid outfit recipes
- [x] Simulated day for each profile and repeatable desktop soak checks
- [ ] Full 24-hour desktop soak on actual hardware

## Additional assets and platform work

> 2026-11-12: the code-only items (expression blending, persistence, sleep/wake) are done. The
> remaining items need new authored Cubism motions or TTS assets.

- [ ] Author/import new Cubism motions (crouch, sit, leg swing, stretch)
- [ ] Optional chair/prop layer and sitting pose
- [ ] Motion-pack import + preview UI
- [ ] Verify mouth sync with real TTS amplitude/viseme
- [x] Expression intensity blending instead of fade-only
- [ ] Multi-monitor/DPI test matrix
- [x] Persist window scale and skin per character
- [x] Better sleep animation and wake sequence
- [ ] Optional authored sleep poses for packs without them

## v0.3 — voice

- [ ] Edge-TTS fallback with sentence streaming and interrupt
- [ ] Lip sync from audio amplitude (`ParamMouthOpenY`)
- [ ] STT (faster-whisper / sherpa-onnx) + VAD + push-to-talk
- [ ] GPT-SoVITS character voice (personal use only)
- [ ] Barge-in: stop TTS/lip sync immediately

## v0.4 — RAG quality

- [ ] Real multilingual embeddings (`bge-m3` or OpenAI) behind the existing interface
- [ ] Reranker + query rewrite using the last 3 turns
- [ ] 30–50 question evaluation set + regression report
- [ ] Memory editing UI, profile (name/preferences) and relationship state
- [ ] Knowledge import UI (drag in `.md`/`.json`)

## v0.5 — platform

- [ ] Windows NSIS build + auto-start
- [ ] Linux AppImage/deb (X11 verified, Wayland degradation documented)
- [ ] macOS dmg (if hardware available)
- [ ] Tauri 2 spike: transparency, WebGL, global cursor, tray
- [ ] CI matrix for three OS builds

## Later

- [ ] Tool calls (time/weather/reminders) behind an allowlist + confirmation
- [ ] Multi-character scenes
- [ ] Character/skin store format and import wizard
- [ ] Prompt-injection regression suite
- [ ] Opt-in telemetry/metrics dashboard (off by default)

## Explicit non-goals for v1

3D/VRM, Cubism 2.1 legacy renderer, cloud accounts/social, model training platform, perfect
Wayland parity.
