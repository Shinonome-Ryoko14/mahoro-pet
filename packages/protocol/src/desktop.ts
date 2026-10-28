import { z } from 'zod';

/** Commands sent from the renderer to the Electron main process. */
export const DesktopCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('window.show') }),
  z.object({ type: z.literal('window.hide') }),
  z.object({ type: z.literal('window.setClickThrough'), enabled: z.boolean() }),
  z.object({ type: z.literal('window.setAlwaysOnTop'), enabled: z.boolean() }),
  z.object({ type: z.literal('window.setIgnoreMouseEvents'), enabled: z.boolean() }),
  z.object({
    type: z.literal('window.setSize'),
    width: z.number().positive(),
    height: z.number().positive(),
    /** Keep the bottom-center (the pet's feet) fixed while resizing. */
    anchor: z.enum(['top-left', 'bottom-center']).optional(),
  }),
  z.object({ type: z.literal('window.reset') }),
  z.object({ type: z.literal('window.dragBy'), dx: z.number(), dy: z.number() }),
  z.object({ type: z.literal('app.quit') }),
  z.object({ type: z.literal('app.openDataDir') }),
]);

export type DesktopCommand = z.infer<typeof DesktopCommandSchema>;

/** Events pushed from the main process to the renderer. */
export const DesktopEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('tray.toggleVisibility') }),
  z.object({ type: z.literal('tray.clickThroughChanged'), enabled: z.boolean() }),
  z.object({ type: z.literal('tray.openSettings') }),
  z.object({ type: z.literal('tray.toggleChat') }),
  z.object({ type: z.literal('shortcut.stopSpeaking') }),
  z.object({ type: z.literal('window.reset') }),
  z.object({ type: z.literal('window.moved'), x: z.number(), y: z.number() }),
  z.object({ type: z.literal('app.willQuit') }),
]);

export type DesktopEvent = z.infer<typeof DesktopEventSchema>;

export interface PlatformCapabilities {
  platform: 'win32' | 'darwin' | 'linux' | 'web';
  sessionType: 'x11' | 'wayland' | 'unknown';
  transparentWindow: boolean;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  globalMouse: boolean;
  tray: boolean;
  notes: string[];
}

export const PlatformCapabilitiesSchema = z
  .object({
    platform: z.enum(['win32', 'darwin', 'linux', 'web']),
    sessionType: z.enum(['x11', 'wayland', 'unknown']),
    transparentWindow: z.boolean(),
    alwaysOnTop: z.boolean(),
    clickThrough: z.boolean(),
    globalMouse: z.boolean(),
    tray: z.boolean(),
    notes: z.array(z.string()),
  })
  .strict();

/** Minimal surface exposed by `preload.ts` on `window.mahoroDesktop`. */
export interface DesktopBridge {
  platform: PlatformCapabilities;
  send(command: DesktopCommand): void;
  onEvent(listener: (event: DesktopEvent) => void): () => void;
  getGlobalMouse(): Promise<{ x: number; y: number } | null>;
  saveSetting(key: string, value: unknown): Promise<void>;
  loadSetting<T>(key: string): Promise<T | null>;
}
