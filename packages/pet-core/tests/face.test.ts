import { it, expect } from 'vitest';
import { eyelid, idleChoices, mouthEnvelope } from '../src/behavior/face.js';

it('releases mouth pose independently from a sustained expression', () => {
  expect(mouthEnvelope(0)).toBe(1);
  expect(mouthEnvelope(0.61)).toBeCloseTo(0.5);
  expect(mouthEnvelope(0.91)).toBe(0);
  expect(mouthEnvelope(12)).toBe(0);
});
it('can close both eyelids on body-only clips without reopening an expression wink', () => {
  expect(eyelid(0.9, 0, 0)).toBe(0);
  expect(eyelid(0.9, 1, 0)).toBe(0.9);
  expect(eyelid(0, 1, 0)).toBe(0);
  expect(eyelid(1, 1, 0.999)).toBe(0);
});
it('returns through center before switching sides and accepts unlabelled motions', () => {
  const options = ['idle01_L', 'idle01_C', 'idle01_R', 'idle02_C'];
  expect(idleChoices(options, 'idle01_L')).toEqual(['idle01_C']);
  expect(idleChoices(options, null)).toEqual(['idle01_C', 'idle02_C']);
  expect(idleChoices(['still'], 'still')).toEqual(['still']);
});
