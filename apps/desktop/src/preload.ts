import { contextBridge, ipcRenderer } from 'electron';
import type {
  DesktopBridge,
  DesktopCommand,
  DesktopEvent,
  PlatformCapabilities,
} from '@mahoro/protocol';

const platform: PlatformCapabilities['platform'] =
  process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux';

const sessionType: PlatformCapabilities['sessionType'] =
  process.platform !== 'linux'
    ? 'unknown'
    : process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY)
      ? 'wayland'
      : 'x11';

const capabilities: PlatformCapabilities = {
  platform,
  sessionType,
  transparentWindow: platform !== 'linux' || sessionType === 'x11',
  alwaysOnTop: true,
  clickThrough: platform !== 'linux' || sessionType === 'x11',
  globalMouse: platform !== 'linux' || sessionType === 'x11',
  tray: true,
  notes:
    sessionType === 'wayland'
      ? [
          'Wayland: global cursor tracking is unavailable; pointer following is limited to the window.',
          'Transparency and click-through depend on the compositor.',
        ]
      : [],
};

const bridge: DesktopBridge = {
  platform: capabilities,
  send(command: DesktopCommand) {
    ipcRenderer.send('desktop:command', command);
  },
  onEvent(listener: (event: DesktopEvent) => void) {
    const handler = (_event: Electron.IpcRendererEvent, payload: DesktopEvent) => listener(payload);
    ipcRenderer.on('desktop:event', handler);
    return () => {
      ipcRenderer.off('desktop:event', handler);
    };
  },
  async getGlobalMouse() {
    try {
      return (await ipcRenderer.invoke('desktop:get-mouse')) as { x: number; y: number };
    } catch {
      return null;
    }
  },
  async saveSetting(key: string, value: unknown) {
    await ipcRenderer.invoke('desktop:save-setting', key, value);
  },
  async loadSetting<T>(key: string) {
    return (await ipcRenderer.invoke('desktop:load-setting', key)) as T | null;
  },
};

contextBridge.exposeInMainWorld('mahoroDesktop', bridge);
