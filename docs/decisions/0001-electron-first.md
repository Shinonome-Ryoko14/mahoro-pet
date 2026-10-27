# ADR 0001 — Electron is the v1 desktop shell

- Status: accepted
- Date: 2026-10-28

## Context

The pet needs a transparent, always-on-top, frameless window with tray, global shortcuts and
click-through. Live2D relies on WebGL2 and 2×2048² textures. The three target platforms have very
different WebView stacks, and the project is personal but should remain portable.

## Decision

Use **Electron** for v1. Keep the renderer (`apps/web`, `pet-ui`, `pet-core`) independent of the
shell so a Tauri host can be added after a spike.

## Consequences

Positive:

- identical Chromium/WebGL on Windows/macOS/Linux
- mature transparency/click-through/tray APIs
- fast iteration; Node main process is easy to debug

Negative:

- ~80–150 MB distribution, ~150–300 MB idle memory
- not the smallest possible footprint

Mitigations:

- 30fps idle / 60fps active, pause on hidden window
- lazy motion loading and texture cleanup on skin switch
- `pet-core` has no Electron imports; only `apps/desktop` does
- a Tauri spike is scheduled in v0.5; Rust stays limited to window/cursor/tray if adopted
