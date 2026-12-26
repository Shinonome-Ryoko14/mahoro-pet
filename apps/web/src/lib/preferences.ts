/**
 * Small, dependency-free preference helpers so the React shell does not repeat storage parsing
 * and clamping. They accept a `Storage`-like object, which keeps them testable outside a browser.
 */
export interface PreferenceStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ScaleRange {
  min: number;
  max: number;
}

export const WEB_SCALE_RANGE: ScaleRange = { min: 0.6, max: 1.6 };
export const DESKTOP_SCALE_RANGE: ScaleRange = { min: 0.8, max: 1.4 };
export const DEFAULT_SCALE = 1;

const SCALE_KEY = 'mahoro.scale';
const SKIN_KEY_PREFIX = 'mahoro.skin.';
const LEGACY_SKIN_KEY = 'mahoro.skin';

/** Clamp a scale to the active shell's slider range; invalid values fall back to 1. */
export function clampScale(value: number, range: ScaleRange = WEB_SCALE_RANGE): number {
  if (!Number.isFinite(value)) return DEFAULT_SCALE;
  return Math.min(range.max, Math.max(range.min, value));
}

export function parseStoredScale(raw: string | null, range: ScaleRange = WEB_SCALE_RANGE): number {
  if (raw === null || raw.trim() === '') return DEFAULT_SCALE;
  const value = Number(raw);
  return clampScale(value, range);
}

export function readStoredScale(
  store: PreferenceStore,
  range: ScaleRange = WEB_SCALE_RANGE,
): number {
  try {
    return parseStoredScale(store.getItem(SCALE_KEY), range);
  } catch {
    return DEFAULT_SCALE;
  }
}

export function writeStoredScale(
  store: PreferenceStore,
  value: number,
  range: ScaleRange = WEB_SCALE_RANGE,
): void {
  try {
    store.setItem(SCALE_KEY, clampScale(value, range).toFixed(2));
  } catch {
    // Storage can be disabled (private mode); preferences simply do not persist.
  }
}

export function skinStorageKey(characterId: string): string {
  return `${SKIN_KEY_PREFIX}${characterId}`;
}

/** Read the last skin for a character, migrating the previous global key when needed. */
export function readStoredSkin(store: PreferenceStore, characterId: string): string | null {
  try {
    return store.getItem(skinStorageKey(characterId)) ?? store.getItem(LEGACY_SKIN_KEY);
  } catch {
    return null;
  }
}

export function writeStoredSkin(store: PreferenceStore, characterId: string, skinId: string): void {
  try {
    store.setItem(skinStorageKey(characterId), skinId);
    // Keep the legacy key in sync so older builds and the web preview still restore a skin.
    store.setItem(LEGACY_SKIN_KEY, skinId);
  } catch {
    // Ignore storage failures.
  }
}
