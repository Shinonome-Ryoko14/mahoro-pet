/** Shared, dependency-free time helpers with a single injectable clock for tests. */
export type Clock = () => number;

export const systemClock: Clock = () => Date.now();

export interface Timer {
  now(): number;
  advance(ms: number): void;
}

/** Deterministic timer used in behavior tests. */
export function createManualTimer(start = 0): Timer {
  let current = start;
  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms;
    },
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Frame-rate independent exponential smoothing. */
export function damp(current: number, target: number, lambda: number, dtSeconds: number): number {
  const t = 1 - Math.exp(-lambda * dtSeconds);
  return current + (target - current) * t;
}
