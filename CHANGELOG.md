# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project intends to follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Monorepo foundation (pnpm workspace, strict TypeScript, ESLint/Prettier, Vitest).
- Shared protocol package with zod schemas for model packs, characters and chat control frames.
- Model tools: MOC3/Model3 scanner, pack + capability generator, validator.
- Cubism 5 runtime wrapper with pack-driven parameter mapping, motions, expressions and hit areas.
- Behavior FSM: idle, follow, tap, drag, talk, sleep, with cooldowns and priorities.
- Browser preview with three skins, mouse following, click/drag reactions and chat bubble.
- FastAPI AI service with DeepSeek/OpenAI/Ollama/mock providers, SSE streaming, persona prompt,
  local memory and hybrid RAG skeleton.
- Window scale and the selected skin persist across restarts (skin is stored per character, with
  migration from the previous global key).
- Expression intensity now blends the expression's parameter weight instead of only changing the
  fade time; `neutral` always uses the full weight so reactions clear completely.
- Sleep now slows breathing and body sway, and waking returns quietly to neutral before idle.

### Changed

- Imported the three Mahoro models into the pack format; all motion/expression names are mapped.

### Fixed

- The settings slider no longer shows 1.00× after an Electron restart while the window kept its
  previous size.

- Idle motions are looped by the runtime, so the `Loop: false` metadata in the original models no
  longer causes the character to freeze.
- Electron window is genuinely transparent (transparent root paint + `setBackgroundColor`).
- Window scale resizes the BrowserWindow with bottom-center anchoring; bounds are clamped and a
  reset action/shortcut recovers off-screen windows.
- Settings close button works while overlapping the titlebar drag region.
- Speech bubble stays attached to the pet stage when the window is resized.
- Ambient expressions no longer leave a persistent open "O" mouth; reactions settle to neutral.
- Head follow no longer rolls/tilts the head unnaturally.
- `/health` alias returns 200 for simple health probes.
- Desktop toolbar is hidden behind a small floating button; right-click menu and mouse-wheel skin
  switching added.
- Idle motions are sequenced with cross-fades instead of restarting a looping motion; eye blink
  works during idle; `neutral` no longer selects the closed-eye `exp_idle02`.
- Unused existing motions (`look`, `check`) are exposed as `ambientMotions` idle variety.
