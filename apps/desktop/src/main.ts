import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  protocol,
  screen,
  shell,
  Tray,
  type Rectangle,
} from 'electron';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { DesktopCommandSchema, type DesktopEvent } from '@mahoro/protocol';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mahoro',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

interface WindowState {
  bounds?: Rectangle;
  alwaysOnTop?: boolean;
  clickThrough?: boolean;
}

const isDev = Boolean(process.env.MAHORO_DEV_SERVER);
const devServer = process.env.MAHORO_DEV_SERVER;
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let clickThrough = false;
let alwaysOnTop = true;
let saveTimer: NodeJS.Timeout | null = null;
let clampTimer: NodeJS.Timeout | null = null;

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json');
}

function readState(): WindowState {
  try {
    return JSON.parse(readFileSync(settingsPath(), 'utf8')) as WindowState;
  } catch {
    return {};
  }
}

function writeState(patch: Partial<WindowState>): void {
  const next = { ...readState(), ...patch };
  try {
    writeFileSync(settingsPath(), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  } catch (error) {
    console.warn('[mahoro] failed to save settings', error);
  }
}

/** Clamp a remembered rectangle so it stays visible after monitor changes. */
function clampToDisplay(bounds: Rectangle): Rectangle {
  const display = screen.getDisplayMatching(bounds);
  const area = display.workArea;
  const width = Math.min(Math.max(bounds.width, 360), area.width);
  const height = Math.min(Math.max(bounds.height, 520), area.height);
  const x = Math.min(Math.max(bounds.x, area.x), area.x + area.width - width);
  const y = Math.min(Math.max(bounds.y, area.y), area.y + area.height - height);
  return { x, y, width, height };
}

function defaultBounds(display = screen.getPrimaryDisplay()): Rectangle {
  const area = display.workArea;
  const width = Math.min(460, area.width - 40);
  const height = Math.min(820, area.height - 40);
  return {
    x: area.x + area.width - width - 24,
    y: area.y + area.height - height - 24,
    width,
    height,
  };
}

function emit(event: DesktopEvent): void {
  mainWindow?.webContents.send('desktop:event', event);
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: mainWindow?.isVisible() ? 'Hide Mahoro' : 'Show Mahoro',
      click: () => toggleVisibility(),
    },
    {
      label: 'Click-through',
      type: 'checkbox',
      checked: clickThrough,
      click: (item) => setClickThrough(item.checked),
    },
    {
      label: 'Always on top',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: (item) => setAlwaysOnTop(item.checked),
    },
    { label: 'Reset window position', click: () => resetWindow() },
    { type: 'separator' },
    { label: 'Open settings…', click: () => emit({ type: 'tray.openSettings' }) },
    { label: 'Open chat', click: () => emit({ type: 'tray.toggleChat' }) },
    { label: 'Stop speaking', click: () => emit({ type: 'shortcut.stopSpeaking' }) },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip('Mahoro Pet');
}

function loadAppIcon(name: string): Electron.NativeImage {
  const iconPath = join(app.getAppPath(), 'assets', name);
  try {
    return existsSync(iconPath)
      ? nativeImage.createFromBuffer(readFileSync(iconPath))
      : nativeImage.createEmpty();
  } catch {
    return nativeImage.createEmpty();
  }
}

function createTray(): void {
  tray = new Tray(loadAppIcon('tray.png'));
  rebuildTrayMenu();
  tray.on('click', () => {
    if (process.platform === 'darwin') {
      tray?.popUpContextMenu();
    } else {
      toggleVisibility();
    }
  });
}

function setClickThrough(enabled: boolean): void {
  clickThrough = enabled;
  if (mainWindow) {
    mainWindow.setIgnoreMouseEvents(enabled, { forward: true });
    mainWindow.setFocusable(!enabled);
  }
  writeState({ clickThrough: enabled });
  rebuildTrayMenu();
  emit({ type: 'tray.clickThroughChanged', enabled });
}

function setAlwaysOnTop(enabled: boolean): void {
  alwaysOnTop = enabled;
  mainWindow?.setAlwaysOnTop(enabled, 'screen-saver');
  writeState({ alwaysOnTop: enabled });
  rebuildTrayMenu();
}

function toggleVisibility(): void {
  if (!mainWindow) return;
  if (mainWindow.isVisible()) {
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.focus();
  }
  rebuildTrayMenu();
}

function resetWindow(): void {
  if (!mainWindow) return;
  // Recovery action: always make the window interactive again.
  setClickThrough(false);
  const display = screen.getDisplayMatching(mainWindow.getBounds());
  const bounds = clampToDisplay(defaultBounds(display));
  mainWindow.setBounds(bounds);
  mainWindow.show();
  mainWindow.focus();
  writeState({ bounds });
  rebuildTrayMenu();
  emit({ type: 'window.reset' });
}

function resizeWindow(
  width: number,
  height: number,
  anchor: 'top-left' | 'bottom-center' = 'top-left',
): void {
  if (!mainWindow) return;
  const current = mainWindow.getBounds();
  const targetWidth = Math.round(width);
  const targetHeight = Math.round(height);
  let x = current.x;
  let y = current.y;
  if (anchor === 'bottom-center') {
    x = current.x + Math.round((current.width - targetWidth) / 2);
    y = current.y + (current.height - targetHeight);
  }
  const next = clampToDisplay({
    x,
    y,
    width: targetWidth,
    height: targetHeight,
  });
  mainWindow.setBounds(next);
  writeState({ bounds: next });
}

function scheduleSaveBounds(): void {
  if (!mainWindow) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!mainWindow) return;
    writeState({ bounds: mainWindow.getBounds() });
  }, 350);
}

function scheduleClampBounds(): void {
  if (!mainWindow) return;
  if (clampTimer) clearTimeout(clampTimer);
  clampTimer = setTimeout(() => {
    if (!mainWindow) return;
    mainWindow.setBounds(clampToDisplay(mainWindow.getBounds()));
  }, 220);
}

async function loadRenderer(win: BrowserWindow): Promise<void> {
  if (devServer) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        await win.loadURL(devServer);
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    throw new Error(`could not reach Vite dev server at ${devServer}`);
  }
  const entry = join(__dirname, '..', 'webdist', 'index.html');
  if (!existsSync(entry)) {
    throw new Error(`web build not found at ${entry}; run pnpm build:desktop`);
  }
  await win.loadURL('mahoro://app/index.html');
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.moc3': 'application/octet-stream',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

/** Serve the built web app (and local characters) over a privileged custom scheme. */
function registerAppProtocol(): void {
  const webRoot = resolve(__dirname, '..', 'webdist');
  const resourcesRoot = resolve(process.resourcesPath, 'characters');
  protocol.handle('mahoro', (request) => {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const isCharacters = pathname === 'characters' || pathname.startsWith('characters/');
    const packaged = app.isPackaged;
    const root = isCharacters && packaged ? resolve(process.resourcesPath) : webRoot;
    const filePath = normalize(resolve(root, pathname || 'index.html'));
    const allowed = isCharacters && packaged ? resourcesRoot : webRoot;
    if (!filePath.startsWith(allowed) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      return new Response('not found', { status: 404 });
    }
    const extension = filePath.slice(filePath.lastIndexOf('.')).toLowerCase();
    const contentType =
      extension === '.json'
        ? 'application/json; charset=utf-8'
        : (MIME_TYPES[extension] ?? 'application/octet-stream');
    const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>;
    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
      },
    });
  });
}

function createWindow(): void {
  const state = readState();
  alwaysOnTop = state.alwaysOnTop ?? true;
  clickThrough = state.clickThrough ?? false;
  const bounds = clampToDisplay(state.bounds ?? defaultBounds());

  const win = new BrowserWindow({
    ...bounds,
    minWidth: 360,
    minHeight: 520,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: true,
    skipTaskbar: true,
    alwaysOnTop,
    backgroundColor: '#00000000',
    show: false,
    title: 'Mahoro Pet',
    icon: loadAppIcon('icon.png'),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });
  mainWindow = win;
  win.setMenu(null);
  win.setBackgroundColor('#00000000');
  win.setAlwaysOnTop(alwaysOnTop, 'screen-saver');
  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  if (clickThrough) win.setIgnoreMouseEvents(true, { forward: true });

  win.once('ready-to-show', () => {
    win.show();
    if (isDev && process.env.MAHORO_DEVTOOLS === '1')
      win.webContents.openDevTools({ mode: 'detach' });
  });

  win.on('moved', () => {
    scheduleSaveBounds();
    scheduleClampBounds();
  });
  win.on('resized', () => {
    scheduleSaveBounds();
    scheduleClampBounds();
  });
  win.on('hide', rebuildTrayMenu);
  win.on('show', rebuildTrayMenu);
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    mainWindow = null;
  });

  loadRenderer(win).catch((error: unknown) => {
    console.error('[mahoro] failed to load renderer', error);
  });

  // Keep the pet on-screen when monitors change.
  screen.on('display-metrics-changed', () => {
    if (!mainWindow) return;
    mainWindow.setBounds(clampToDisplay(mainWindow.getBounds()));
  });
}

function registerIpc(): void {
  ipcMain.on('desktop:command', (_event, raw: unknown) => {
    const parsed = DesktopCommandSchema.safeParse(raw);
    if (!parsed.success) {
      console.warn('[mahoro] rejected desktop command', parsed.error.flatten());
      return;
    }
    const command = parsed.data;
    switch (command.type) {
      case 'window.show':
        mainWindow?.show();
        mainWindow?.focus();
        break;
      case 'window.hide':
        mainWindow?.hide();
        break;
      case 'window.setClickThrough':
        setClickThrough(command.enabled);
        writeState({ clickThrough: command.enabled });
        break;
      case 'window.setIgnoreMouseEvents':
        setClickThrough(command.enabled);
        writeState({ clickThrough: command.enabled });
        break;
      case 'window.setAlwaysOnTop':
        setAlwaysOnTop(command.enabled);
        break;
      case 'window.setSize':
        resizeWindow(command.width, command.height, command.anchor ?? 'top-left');
        break;
      case 'window.reset':
        resetWindow();
        break;
      case 'window.dragBy': {
        if (!mainWindow) break;
        const bounds = mainWindow.getBounds();
        const next = clampToDisplay({
          ...bounds,
          x: Math.round(bounds.x + command.dx),
          y: Math.round(bounds.y + command.dy),
        });
        mainWindow.setPosition(next.x, next.y);
        break;
      }
      case 'app.openDataDir':
        void shell.openPath(app.getPath('userData'));
        break;
      case 'app.quit':
        isQuitting = true;
        app.quit();
        break;
    }
  });

  ipcMain.handle('desktop:get-mouse', () => screen.getCursorScreenPoint());

  ipcMain.handle('desktop:save-setting', (_event, key: unknown, value: unknown) => {
    if (typeof key !== 'string' || !/^[a-z0-9._-]{1,64}$/i.test(key)) return false;
    writeState({ [key]: value } as Partial<WindowState>);
    return true;
  });

  ipcMain.handle('desktop:load-setting', (_event, key: unknown) => {
    if (typeof key !== 'string') return null;
    const state = readState() as Record<string, unknown>;
    return state[key] ?? null;
  });
}

function registerShortcuts(): void {
  const shortcuts: { accelerator: string; action: () => void }[] = [
    { accelerator: 'CommandOrControl+Shift+M', action: toggleVisibility },
    {
      accelerator: 'CommandOrControl+Shift+T',
      action: () => setClickThrough(!clickThrough),
    },
    {
      accelerator: 'CommandOrControl+Shift+S',
      action: () => emit({ type: 'shortcut.stopSpeaking' }),
    },
    {
      accelerator: 'CommandOrControl+Shift+Q',
      action: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ];
  for (const shortcut of shortcuts) {
    const ok = globalShortcut.register(shortcut.accelerator, shortcut.action);
    if (!ok) console.warn(`[mahoro] global shortcut unavailable: ${shortcut.accelerator}`);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    mainWindow.show();
    mainWindow.focus();
  });

  app.setAppUserModelId('dev.mahoro.pet');
  app.whenReady().then(() => {
    registerIpc();
    registerAppProtocol();
    createWindow();
    createTray();
    registerShortcuts();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else mainWindow?.show();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (saveTimer) clearTimeout(saveTimer);
    if (clampTimer) clearTimeout(clampTimer);
    if (mainWindow) writeState({ bounds: mainWindow.getBounds() });
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });
}
