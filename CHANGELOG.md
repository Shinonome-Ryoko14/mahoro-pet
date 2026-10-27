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

### Changed

- Imported the three Mahoro models into the pack format; all motion/expression names are mapped.

### Fixed

- Idle motions are looped by the runtime, so the `Loop: false` metadata in the original models no
  longer causes the character to freeze.
