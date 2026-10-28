# Platform notes

## Capability matrix

| Capability          | Windows | macOS | Linux X11          | Linux Wayland        |
| ------------------- | ------- | ----- | ------------------ | -------------------- |
| Transparent window  | yes     | yes   | yes (compositor)   | compositor-dependent |
| Always on top       | yes     | yes   | yes                | compositor-dependent |
| Click-through       | yes     | yes   | yes                | compositor-dependent |
| Global cursor       | yes     | yes   | yes                | not reliably         |
| Multi-monitor / DPI | yes     | yes   | yes                | yes                  |
| Tray                | yes     | yes   | yes (appindicator) | yes (appindicator)   |

The preload bridge reports these flags to the renderer. On Wayland, `globalMouse` is false and the
UI only follows the pointer while it is over the pet canvas.

## Electron shell

- Frameless, transparent, always-on-top window; skips the taskbar.
- Position remembered in `userData/settings.json` and clamped to the nearest display.
- In Electron the scale slider resizes the window (bottom-center anchored) instead of CSS-scaling
  content outside the window; the window is clamped to the current display work area.
- The speech bubble is laid out directly above the pet stage, so it stays attached when the window
  is resized.
- Tray menu: show/hide, click-through, always-on-top, reset window, open settings/chat, stop
  speaking, quit.
- The top toolbar is hidden by default to keep the pet unobtrusive. A 28px floating ☰ button
  toggles it; right-clicking the character opens a menu; the mouse wheel over the character cycles
  skins.
- Global shortcuts:
  - `Ctrl/Cmd+Shift+M` show/hide
  - `Ctrl/Cmd+Shift+T` click-through
  - `Ctrl/Cmd+Shift+S` stop speaking
  - `Ctrl/Cmd+Shift+R` reset window position/scale
  - `Ctrl/Cmd+Shift+Q` quit
- Single instance; a second launch focuses the existing window.
- Closing the window hides it to the tray; quit from the tray/shortcut.

### Packaged asset loading

`file://` fetches for model JSON/moc3/textures are blocked by Chromium's CORS rules. The production
shell registers a privileged `mahoro://` scheme and serves `webdist/` through it. Relative URLs
(`./characters/...`, `./shaders/...`) resolve correctly, and path traversal is rejected.

In development the renderer loads the Vite dev server; Vite middleware serves `characters/` from the
repository root.

## Linux

- Prefer X11 for the full experience.
- Wayland:
  - window-internal pointer following only
  - click-through/transparency depend on the compositor
  - use the global shortcut or tray to disable click-through
- Tray support needs a StatusNotifier/appindicator host; GNOME may require an extension.

## WSL / headless development

This repository was developed in WSL2 without an X server. The web preview and Playwright smoke test
work headless (SwiftShader), but the Electron window cannot be visually verified there. On a real
desktop run:

```bash
pnpm dev:ai         # terminal 1: AI service
pnpm dev:desktop    # terminal 2: starts Vite + Electron (do not also run pnpm dev)
```

## Packaging

`pnpm build:desktop` produces `apps/desktop/dist` (main/preload) and `apps/desktop/webdist` (renderer

- local characters). electron-builder targets:

* Windows: NSIS
* Linux: AppImage + deb
* macOS: dmg

Build on the target OS (or a CI matrix); cross-building Electron apps is not supported reliably.
The model assets are local-only; do not publish builds containing them.
