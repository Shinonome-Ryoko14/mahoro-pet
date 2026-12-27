/** Blend a brief reaction back to a resting mouth even when the expression stays active. */
export function mouthEnvelope(seconds: number) {
  const t = Math.min(1, Math.max(0, (seconds - 0.32) / 0.58));
  return 1 - t * t * (3 - 2 * t);
}

/** Preserve expression eyelids (including winks) while a procedural blink closes both eyes. */
export function eyelid(open: number, blink: number, closure: number) {
  return open * blink * (closure > 0.99 ? 0 : 1 - closure);
}

/** Avoid jumping directly between opposing variants of a pose. */
export function idleChoices(pool: string[], current: string | null) {
  const center = pool.filter((name) => name.endsWith('_C'));
  if (center.length && !current) return center;
  if (center.length && current && /_[LR]$/.test(current)) {
    const match = current.slice(0, -1) + 'C';
    return center.includes(match) ? [match] : center;
  }
  const other = pool.filter((name) => name !== current);
  return other.length ? other : pool;
}

// Keep the three most recent selections, falling back to the oldest for small pools.
export class Variation {
  private recent: string[] = [];
  pick(choices: string[], random = Math.random) {
    const fresh = choices.filter((id) => !this.recent.includes(id));
    const value = fresh.length
      ? fresh[Math.floor(random() * fresh.length)]
      : this.recent.find((id) => choices.includes(id));
    if (value) this.recent = [...this.recent.filter((id) => id !== value), value].slice(-3);
    return value;
  }
}
