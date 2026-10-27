import { describe, expect, it } from 'vitest';
import {
  ControlStreamParser,
  PackSchema,
  parseControlFrame,
  parseSseChunk,
  encodeSseEvent,
} from '../src/index.js';

const minimalPack = {
  schemaVersion: 1,
  id: 'mahoro.casual',
  characterId: 'mahoro',
  displayName: 'Mahoro Casual',
  model: 'runtime/model.model3.json',
  renderer: 'cubism5',
  canvas: { width: 6000, height: 9000 },
  scale: 1,
  anchor: [0.5, 1],
  actions: {
    idle: ['mtn_idle01_C'],
    tap_head: ['mtn_surprised01_C'],
  },
  expressions: {
    neutral: ['exp_idle01'],
    happy: ['exp_smile01'],
  },
  parameters: {
    eyeX: 'ParamEyeBallX',
    headX: 'ParamAngleX',
    mouthOpen: 'ParamMouthOpenY',
  },
  hitAreas: [],
  idle: { minDelayMs: 6000, maxDelayMs: 12000, expressionChance: 0.3 },
};

describe('PackSchema', () => {
  it('accepts a minimal pack and applies defaults', () => {
    const pack = PackSchema.parse(minimalPack);
    expect(pack.id).toBe('mahoro.casual');
    expect(pack.idle.minDelayMs).toBe(6000);
    expect(pack.actions.tap_head).toEqual(['mtn_surprised01_C']);
  });

  it('rejects a pack with no actions', () => {
    const result = PackSchema.safeParse({ ...minimalPack, actions: {} });
    expect(result.success).toBe(false);
  });

  it('rejects unknown parameter slots', () => {
    const result = PackSchema.safeParse({
      ...minimalPack,
      parameters: { tail: 'ParamTail' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects an inverted idle delay range', () => {
    const result = PackSchema.safeParse({
      ...minimalPack,
      idle: { minDelayMs: 10000, maxDelayMs: 1000, expressionChance: 0.5 },
    });
    expect(result.success).toBe(false);
  });
});

describe('control protocol', () => {
  it('parses leading control tags and strips them from visible text', () => {
    const parsed = parseControlFrame(
      '<emotion>happy</emotion><gesture>smile</gesture><intensity>0.8</intensity>今天也想和你一起工作呢。',
    );
    expect(parsed.text).toBe('今天也想和你一起工作呢。');
    expect(parsed.emotion).toBe('happy');
    expect(parsed.gesture).toBe('smile');
    expect(parsed.intensity).toBe(0.8);
  });

  it('supports the legacy <action> tag', () => {
    const parsed = parseControlFrame('<action>nod</action>好的。');
    expect(parsed.gesture).toBe('nod');
    expect(parsed.text).toBe('好的。');
  });

  it('drops malformed tags from the visible text', () => {
    const parsed = parseControlFrame('Hello <emotion>not-an-emotion</emotion>world');
    expect(parsed.text).toBe('Hello world');
  });

  it('handles control tags split across stream chunks', () => {
    const parser = new ControlStreamParser();
    expect(parser.push('<emo')).toBe('');
    expect(parser.push('tion>happy</emo')).toBe('');
    expect(parser.push('tion><gesture>smile</gesture>今天')).toBe('今天');
    expect(parser.push('也要加油。')).toBe('也要加油。');
    const final = parser.finish();
    expect(final.text).toContain('今天也要加油。');
    expect(final.emotion).toBe('happy');
    expect(final.gesture).toBe('smile');
  });

  it('round-trips SSE events', () => {
    const encoded = encodeSseEvent({ type: 'delta', text: 'hi' });
    const parsed = parseSseChunk(encoded);
    expect(parsed).toEqual([{ type: 'delta', text: 'hi' }]);
  });
});
