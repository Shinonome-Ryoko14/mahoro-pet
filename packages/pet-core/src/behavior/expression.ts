import type { Emotion } from '@mahoro/protocol';
import { clamp } from '@mahoro/protocol';

/** Expressions never fully disappear, otherwise a weak "happy" looks like no reaction at all. */
export const MIN_EXPRESSION_WEIGHT = 0.15;

/**
 * Map an emotion intensity onto the blend weight applied to the expression's parameters.
 * `neutral` always uses the full weight so a reaction can be fully cleared.
 */
export function resolveExpressionWeight(emotion: Emotion, intensity: number): number {
  if (emotion === 'neutral') return 1;
  const safe = Number.isFinite(intensity) ? intensity : 0.7;
  return clamp(safe, MIN_EXPRESSION_WEIGHT, 1);
}
