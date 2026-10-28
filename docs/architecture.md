# Architecture

Mahoro Pet is split into replaceable layers so that models, AI providers and desktop shells can
change without rewriting the core.

```text
┌──────────────────────────────────────────────────────────────┐
│ apps/desktop — Electron shell                                │
│ transparent window · tray · global shortcuts · click-through │
│ custom `mahoro://` protocol for packaged assets              │
└───────────────────────────┬──────────────────────────────────┘
                            │ preload IPC bridge
┌───────────────────────────▼──────────────────────────────────┐
│ apps/web + packages/pet-ui — React renderer                  │
│ pet stage · speech bubble · chat panel · settings            │
└───────────────────────────┬──────────────────────────────────┘
                            │ imports
┌───────────────────────────▼──────────────────────────────────┐
│ packages/pet-core — renderer-agnostic pet core               │
│ Cubism 5 wrapper · pack binding · behavior FSM · look control │
│ idle/follow/react/drag/talk/sleep · frame pacing              │
└───────────────────────────┬──────────────────────────────────┘
                            │ HTTP + SSE
┌───────────────────────────▼──────────────────────────────────┐
│ services/ai — FastAPI                                        │
│ providers (DeepSeek/OpenAI/Ollama/mock) · persona prompt      │
│ SQLite FTS5 + vector RAG · memory · streaming control tags    │
└──────────────────────────────────────────────────────────────┘
```

## Runtime loop

1. `PetController` receives pointer/tap/drag/speech events from React.
2. `BehaviorMachine` decides a state (`idle`, `follow`, `react`, `drag`, `talk`, `sleep`) and emits
   semantic commands (`motion: tap_head`, `expression: surprised`).
3. `Live2DModel` resolves commands through the active `pack.json` and drives the official Cubism
   Web Framework 5. It also applies the smoothed look pose and lip sync.
4. The app renders at 30fps when idle and 60fps when interacting/speaking.
5. `Live2DModel` owns the idle choreography: non-looping idle motions cross-fade into each other,
   with an ambient motion (`look`/`check`/…) every few cycles. This avoids restarting a looping
   motion mid-pose, which looks like a twitch.

The renderer never hard-codes model names, motion groups or parameter IDs.

## Conversation loop

1. The UI sends `POST /api/chat/stream` with the character, session, message and recent history.
2. The AI service retrieves persona knowledge (FTS5 + vector) and recent memory facts.
3. The prompt puts the character card first, retrieved material inside `<reference>` data blocks,
   then history and the user message.
4. The provider streams text. The server parses leading control tags, emits a `meta` event and
   streams only visible `delta` text.
5. The UI forwards the emotion/gesture to `PetController`; the model plays the mapped expression
   and motion. The final `done` event contains the full reply.
6. Durable facts emitted as `<memory>…</memory>` are stored in SQLite.

## Key decisions

- **Electron first.** It gives a consistent Chromium/WebGL baseline on all three platforms. The
  `pet-core` contract stays host-agnostic, so a Tauri host can be added later.
- **Desktop shell UX.** The Electron window keeps a small floating menu button; the full toolbar
  is hidden until requested. Right-click opens a menu for skins/actions, and the mouse wheel over
  the character cycles skins.
- **Official Cubism 5 Web Framework.** The models are MOC3 v5; the official runtime is the safest
  path. Vendored sources carry `@ts-nocheck` because the upstream code is not written for our
  strict compiler settings.
- **SQLite only.** FTS5 + JSON embeddings keep the service a single file with no external vector
  database. Real embeddings (`bge-m3`/OpenAI) can be added without changing the retrieval API.
- **Offline-first.** Mock provider + hash embeddings mean the whole app works without keys or
  network. DeepSeek is the default real provider.
- **Assets out of git.** Models, audio and chat data are local-only. `characters.example/` carries
  committable metadata and persona knowledge.

## Failure and degradation

| Failure             | Behavior                                                            |
| ------------------- | ------------------------------------------------------------------- |
| Missing motion slot | Fall back to `idle`, then the first motion, then static             |
| Missing expression  | Fall back to `neutral`, then no expression                          |
| Missing parameter   | Skip that look/mouth channel; log once                              |
| Physics missing     | Renderer still runs; no secondary motion                            |
| AI service offline  | UI shows `AI offline`; chat reports a clear error                   |
| Provider error      | Optional automatic fallback to the mock provider                    |
| Skin load failure   | Error panel; the previous skin is not destroyed until load succeeds |

## Security boundaries

- Electron runs with `contextIsolation: true`, `nodeIntegration: false`; the renderer only sees the
  typed preload bridge.
- IPC commands are validated with zod in the main process.
- The AI service binds `127.0.0.1` by default and only accepts CORS requests from the local
  preview origins (`localhost:5173/4173`, `file://`, `mahoro://app`). API keys live in the
  environment, not the database.
- Retrieved content is treated as untrusted data and cannot override the character card.
- File access through `mahoro://` is path-checked against `webdist/`.
