import { expect, it } from 'vitest';
import { BehaviorMachine, type PetEvent } from '../src/behavior/machine.js';
import { profiles, touchRegion, type Form } from '../src/behavior/profiles.js';
import { Variation } from '../src/behavior/face.js';
import { LookController } from '../src/behavior/look-controller.js';

function fixture(form: Form = 'adult') {
  const machine = new BehaviorMachine({
    form,
    random: () => 0,
    config: { idleExpressionChance: 0 },
  });
  return (now: number, ...events: PetEvent[]) =>
    machine.tick({ now, dtSeconds: 1 / 60, events, pointer: null });
}

it('moves the face and sleeve targets with visible height and ignores empty space', () => {
  expect(touchRegion(0, 0.16, 0.22, 0.98, 'child')).toBeNull();
  expect(touchRegion(0, 0.26, 0.22, 0.98, 'child')).toBe('head');
  expect(touchRegion(0.01, 0.34, 0.22, 0.98, 'child')).toBe('cheek');
  expect(touchRegion(0.13, 0.51, 0.22, 0.98, 'child')).toBe('hand');
  expect(touchRegion(0.01, 0.51, 0.22, 0.98, 'child')).toBe('body');
  expect(touchRegion(0, 0.18, 0.14, 0.98, 'adult')).toBe('head');
  expect(touchRegion(0.01, 0.25, 0.14, 0.98, 'adult')).toBe('cheek');
});
it('gives separate touch responses and returns to rest even without motion assets', () => {
  for (const area of ['head', 'cheek', 'hand', 'body'] as const) {
    const sample = fixture('child');
    const hit = sample(10, { type: 'tap', area });
    expect(hit.commands[0]).toMatchObject({
      slot: { head: 'tap_head', cheek: 'nod', hand: 'wave', body: 'tap_body' }[area],
    });
    const peak = sample(575);
    expect(Math.abs(peak.tilt) + Math.abs(peak.nod)).toBeGreaterThan(0.1);
    const settled = sample(1900);
    expect(settled.state).toBe('idle');
    expect(Math.abs(settled.tilt) + Math.abs(settled.nod)).toBe(0);
  }
});
it('gives children a faster gaze and breath, earlier bedtime and shorter hold', () => {
  const poses = (['adult', 'child'] as const).map((form) => {
    const p = profiles[form];
    const look = new LookController({ lambda: p.gaze, breathRate: p.breath });
    look.setPointer(1);
    look.update(0.08);
    return look.getPose();
  });
  expect(poses[1]!.eyeX).toBeGreaterThan(poses[0]!.eyeX);
  expect(poses[1]!.breath).toBeGreaterThan(poses[0]!.breath);
  expect(profiles.child.blink[0]).toBeLessThan(profiles.adult.blink[0]);
  expect(fixture('child')(230000).state).toBe('sleep');
  expect(fixture()(230000).state).toBe('idle');
  expect(profiles.child.afterTalkMs).toBeLessThan(profiles.adult.afterTalkMs);
});

it('retains a soft tone for a neutral follow-up without replaying a face, then expires it', () => {
  const tick = fixture();
  const happy = { type: 'control', emotion: 'happy', gesture: 'none', intensity: 0.85 } as const;
  const neutral = { ...happy, emotion: 'neutral' } as const;
  tick(0, happy);
  const repeated = tick(1000, happy);
  expect(repeated.commands.some((c) => c.type === 'expression')).toBe(false);
  tick(6500);
  const reply = tick(8000, neutral);
  expect(reply.commands).toContainEqual(expect.objectContaining({ emotion: 'happy' }));
  expect(reply.expressionWeight).toBeLessThan(0.4);
  tick(12000);
  expect(tick(50000, neutral).expressionWeight).toBe(1);
  tick(52000, happy);
  expect(tick(53000, { ...happy, emotion: 'sad' }).commands).toContainEqual(
    expect.objectContaining({ emotion: 'sad' }),
  );
});
it('cycles available variants before repeating and handles empty and singleton pools', () => {
  const pool = new Variation();
  expect(pool.pick([])).toBeUndefined();
  expect(Array.from({ length: 6 }, () => pool.pick(['a', 'b', 'c'], () => 0))).toEqual([
    'a',
    'b',
    'c',
    'a',
    'b',
    'c',
  ]);
  expect(pool.pick(['c'])).toBe('c');
});
it('runs both behavior profiles through a simulated day of touch, speech, sleep and waking', () => {
  for (const form of ['adult', 'child'] as const) {
    const m = new BehaviorMachine({ form, random: () => 0.2 });
    const look = new LookController({
      lambda: profiles[form].gaze,
      breathRate: profiles[form].breath,
    });
    const seen = new Set<string>();
    for (let now = 0; now < 86400000; now += 100) {
      const events: PetEvent[] = [];
      switch (now % 600000) {
        case 0:
          events.push({ type: 'tap', area: 'head' });
          break;
        case 4000:
          events.push(
            { type: 'control', emotion: 'happy', gesture: 'wave', intensity: 0.8 },
            { type: 'speechStart' },
          );
          break;
        case 9000:
          events.push({ type: 'speechEnd' });
          break;
      }
      const out = m.tick({
        now,
        dtSeconds: 0.1,
        hour: Math.floor(now / 3600000),
        pointer: null,
        events,
      });
      seen.add(out.state);
      look.setSleeping(out.state === 'sleep', out.drowsiness);
      look.setPointer(out.glance?.x ?? null, out.glance?.y);
      look.update(0.1);
      const pose = look.getPose();
      if (
        !Number.isFinite(
          pose.headY + pose.eyeX + pose.breath + out.tilt + out.nod + out.expressionWeight,
        ) ||
        out.expressionWeight < 0 ||
        out.expressionWeight > 1 ||
        out.commands.length > 8
      )
        throw Error(form + ' at ' + now);
    }
    expect(seen).toEqual(new Set(['idle', 'react', 'talk', 'sleep']));
  }
}, 20000);
