/// <reference types="vite/client" />

import type { DesktopBridge } from '@mahoro/protocol';

declare global {
  interface Window {
    mahoroDesktop?: DesktopBridge;
    __mahoroDebug?: () => unknown;
  }
}

interface ImportMetaEnv {
  readonly VITE_AI_BASE_URL?: string;
  readonly VITE_AI_SESSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

export {};
