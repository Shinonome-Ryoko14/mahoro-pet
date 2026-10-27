# Documentation

| Document                                                             | Contents                                                               |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [architecture.md](architecture.md)                                   | layers, runtime/conversation loops, decisions, failure modes           |
| [model-pack.md](model-pack.md)                                       | pack/capabilities schema, slots, validation, adding models             |
| [rag.md](rag.md)                                                     | persona knowledge, chunking, hybrid retrieval, memory, prompt protocol |
| [platform.md](platform.md)                                           | capability matrix, Electron shell, Wayland, packaging, WSL notes       |
| [development.md](development.md)                                     | setup, environment isolation, commands, standards, troubleshooting     |
| [roadmap.md](roadmap.md)                                             | v0.1 status and next milestones                                        |
| [decisions/0001-electron-first.md](decisions/0001-electron-first.md) | why Electron is the v1 shell                                           |
| [plan/项目大纲.md](plan/项目大纲.md)                                 | original project outline (Chinese)                                     |
| [plan/项目介绍.md](plan/项目介绍.md)                                 | beginner-oriented project introduction (Chinese)                       |
| [plan/模型分析报告.md](plan/模型分析报告.md)                         | analysis of the three supplied models                                  |

## Quick facts

- Model runtime: Cubism 5 Web Framework 5-r.5 + Core 5.
- Assets: three Mahoro skins, MOC3 v5, 2×2048² WebP textures each, 6000×9000 canvas.
- Default LLM: DeepSeek via an OpenAI-compatible API; offline mock when no key is set.
- Storage: `data/mahoro.sqlite3` (gitignored).
- Target: Windows first, Linux X11 next, Wayland/macOS with documented degradation.
