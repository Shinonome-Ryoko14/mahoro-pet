import { describe, expect, it } from 'vitest';
import {
  clampScale,
  DESKTOP_SCALE_RANGE,
  parseStoredScale,
  readStoredScale,
  readStoredSkin,
  WEB_SCALE_RANGE,
  writeStoredScale,
  writeStoredSkin,
  type PreferenceStore,
} from '../src/lib/preferences.js';

function createStore(initial: Record<string, string> = {}): PreferenceStore & {
  entries: Map<string, string>;
} {
  const entries = new Map(Object.entries(initial));
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

const brokenStore: PreferenceStore = {
  getItem: () => {
    throw new Error('storage disabled');
  },
  setItem: () => {
    throw new Error('storage disabled');
  },
};

describe('scale preferences', () => {
  it('falls back to 1 for missing or invalid values', () => {
    expect(parseStoredScale(null)).toBe(1);
    expect(parseStoredScale('')).toBe(1);
    expect(parseStoredScale('not-a-number')).toBe(1);
    expect(readStoredScale(brokenStore)).toBe(1);
  });

  it('clamps to the active shell range', () => {
    expect(clampScale(0.2)).toBe(WEB_SCALE_RANGE.min);
    expect(clampScale(2)).toBe(WEB_SCALE_RANGE.max);
    expect(clampScale(1.6, DESKTOP_SCALE_RANGE)).toBe(DESKTOP_SCALE_RANGE.max);
    expect(clampScale(Number.NaN)).toBe(1);
  });

  it('round-trips a stored scale', () => {
    const store = createStore();
    writeStoredScale(store, 1.234);
    expect(store.entries.get('mahoro.scale')).toBe('1.23');
    expect(readStoredScale(store)).toBe(1.23);
  });

  it('ignores write failures', () => {
    expect(() => writeStoredScale(brokenStore, 1.2)).not.toThrow();
  });
});

describe('skin preferences', () => {
  it('stores skins per character and keeps the legacy key in sync', () => {
    const store = createStore();
    writeStoredSkin(store, 'mahoro', 'mahoro.casual_spring');
    expect(store.entries.get('mahoro.skin.mahoro')).toBe('mahoro.casual_spring');
    expect(store.entries.get('mahoro.skin')).toBe('mahoro.casual_spring');
    expect(readStoredSkin(store, 'mahoro')).toBe('mahoro.casual_spring');
  });

  it('migrates the legacy global skin when a character key is absent', () => {
    const store = createStore({ 'mahoro.skin': 'mahoro.school_winter' });
    expect(readStoredSkin(store, 'other')).toBe('mahoro.school_winter');
  });

  it('prefers the per-character key over the legacy key', () => {
    const store = createStore({
      'mahoro.skin': 'legacy',
      'mahoro.skin.mahoro': 'mahoro.child_casual_spring',
    });
    expect(readStoredSkin(store, 'mahoro')).toBe('mahoro.child_casual_spring');
  });

  it('returns null when storage is unavailable', () => {
    expect(readStoredSkin(brokenStore, 'mahoro')).toBeNull();
    expect(() => writeStoredSkin(brokenStore, 'mahoro', 'skin')).not.toThrow();
  });
});
