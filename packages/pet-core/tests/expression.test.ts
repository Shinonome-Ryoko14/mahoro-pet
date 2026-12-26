import { describe, expect, it } from 'vitest';
import { MIN_EXPRESSION_WEIGHT, resolveExpressionWeight } from '../src/behavior/expression.js';

describe('resolveExpressionWeight', () => {
  it('always clears with a full neutral expression', () => {
    expect(resolveExpressionWeight('neutral', 0)).toBe(1);
    expect(resolveExpressionWeight('neutral', 1)).toBe(1);
  });

  it('uses the requested intensity for reactions', () => {
    expect(resolveExpressionWeight('happy', 0.9)).toBeCloseTo(0.9);
    expect(resolveExpressionWeight('sad', 0.45)).toBeCloseTo(0.45);
  });

  it('keeps a minimum visible reaction and clamps the upper bound', () => {
    expect(resolveExpressionWeight('angry', 0)).toBe(MIN_EXPRESSION_WEIGHT);
    expect(resolveExpressionWeight('angry', -1)).toBe(MIN_EXPRESSION_WEIGHT);
    expect(resolveExpressionWeight('angry', 2)).toBe(1);
  });

  it('falls back to a sensible weight for invalid input', () => {
    expect(resolveExpressionWeight('shy', Number.NaN)).toBeCloseTo(0.7);
  });
});
