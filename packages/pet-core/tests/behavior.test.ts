import { describe, expect, it } from 'vitest';
import { BehaviorMachine, DEFAULT_BEHAVIOR_CONFIG } from '../src/behavior/machine.js';
import { LookController } from '../src/behavior/look-controller.js';

function tick(
  machine: BehaviorMachine,
  now: number,
  events: Parameters<BehaviorMachine['tick']>[0]['events'] = [],
  pointer: { x: number; y: number } | null = null,
) {
  return machine.tick({ dtSeconds: 1 / 60, now, pointer, events });
}

describe('BehaviorMachine', () => {
  it('starts idle and emits an ambient expression after the delay', () => {
    const machine = new BehaviorMachine({
      now: 0,
      random: () => 0.5,
      config: { idleExpressionChance: 1 },
    });
    const first = tick(machine, 0);
    expect(first.state).toBe('idle');
    const later = tick(machine, 11_000);
    expect(later.commands.some((command) => command.type === 'expression')).toBe(true);
  });

  it('reacts to a head tap and applies the reaction cooldown', () => {
    const machine = new BehaviorMachine({ now: 0, random: () => 0.5 });
    const reaction = tick(machine, 1000, [{ type: 'tap', area: 'head' }]);
    expect(reaction.state).toBe('react');
    expect(
      reaction.commands.some(
        (command) =>
          command.type === 'motion' && command.slot === 'tap_head' && command.priority === 'force',
      ),
    ).toBe(true);
    expect(reaction.commands.some((command) => command.type === 'expression')).toBe(true);

    const repeat = tick(machine, 1200, [{ type: 'tap', area: 'head' }]);
    expect(repeat.commands.some((command) => command.type === 'motion')).toBe(false);
  });

  it('returns to a neutral expression after a reaction', () => {
    const machine = new BehaviorMachine({ now: 0, random: () => 0.5 });
    const reaction = tick(machine, 1000, [{ type: 'tap', area: 'head' }]);
    expect(reaction.commands.some((command) => command.type === 'expression')).toBe(true);
    tick(machine, 2500);
    const settled = tick(machine, 3200);
    expect(
      settled.commands.some(
        (command) => command.type === 'expression' && command.emotion === 'neutral',
      ),
    ).toBe(true);
  });

  it('enters drag state and holds it through the settle window', () => {
    const machine = new BehaviorMachine({ now: 0 });
    const dragged = tick(machine, 500, [{ type: 'dragStart' }]);
    expect(dragged.state).toBe('drag');
    expect(
      dragged.commands.some((command) => command.type === 'motion' && command.slot === 'drag'),
    ).toBe(true);
    const moved = tick(machine, 600, [{ type: 'dragMove' }]);
    expect(moved.state).toBe('drag');
    const released = tick(machine, 700, [{ type: 'dragEnd' }]);
    expect(released.state).toBe('drag');
    const settled = tick(machine, 1600);
    expect(settled.state).not.toBe('drag');
  });

  it('speaks until speechEnd arrives', () => {
    const machine = new BehaviorMachine({ now: 0 });
    const started = tick(machine, 500, [{ type: 'speechStart' }]);
    expect(started.state).toBe('talk');
    expect(
      started.commands.some((command) => command.type === 'motion' && command.slot === 'talk'),
    ).toBe(true);
    const stillTalking = tick(machine, 2000);
    expect(stillTalking.state).toBe('talk');
    const stopped = tick(machine, 2100, [{ type: 'speechEnd' }]);
    expect(stopped.state).not.toBe('talk');
  });

  it('falls asleep after five minutes of inactivity and wakes on activity', () => {
    const machine = new BehaviorMachine({ now: 0, random: () => 0.5 });
    tick(machine, 1000);
    const asleep = tick(machine, DEFAULT_BEHAVIOR_CONFIG.sleepAfterMs + 2000);
    expect(asleep.state).toBe('sleep');
    expect(
      asleep.commands.some((command) => command.type === 'motion' && command.slot === 'sleep'),
    ).toBe(true);
    expect(
      asleep.commands.some(
        (command) =>
          command.type === 'expression' && command.emotion === 'sleepy' && command.intensity === 1,
      ),
    ).toBe(true);

    const awake = tick(machine, DEFAULT_BEHAVIOR_CONFIG.sleepAfterMs + 3000, [
      { type: 'activity' },
    ]);
    expect(awake.state).not.toBe('sleep');
    expect(
      awake.commands.some((command) => command.type === 'motion' && command.slot === 'wake'),
    ).toBe(true);
    expect(
      awake.commands.some(
        (command) => command.type === 'expression' && command.emotion === 'neutral',
      ),
    ).toBe(true);
    expect(
      awake.commands.some(
        (command) => command.type === 'expression' && command.emotion === 'surprised',
      ),
    ).toBe(false);
  });

  it('does not stay awake forever when the pointer is stationary', () => {
    const machine = new BehaviorMachine({
      now: 0,
      random: () => 0.5,
      config: { sleepAfterMs: 10_000 },
    });
    const pointer = { x: 0.5, y: 0.5 };
    tick(machine, 100, [], pointer);
    const still = tick(machine, 5_000, [], pointer);
    expect(still.state).toBe('idle');
    expect(still.following).toBe(false);
    expect(machine.targetFps(5000)).toBe(30);
    const asleep = tick(machine, 12_000, [], pointer);
    expect(asleep.state).toBe('sleep');
  });

  it('budgets rendering from the last actual movement, even after a late mount', () => {
    const machine = new BehaviorMachine({ now: 400000 });
    expect(tick(machine, 400000).state).toBe('idle');
    const pointer = { x: 0.1, y: 0.1 };
    tick(machine, 400010, [], pointer);
    expect(machine.targetFps(400010)).toBe(60);
    tick(machine, 440000, [], pointer);
    expect(machine.targetFps(440000)).toBe(15);
    tick(machine, 750000, [], pointer);
    expect(machine.targetFps(750000)).toBe(10);
    expect(tick(machine, 750200, [], { x: 0.15, y: 0.1 }).state).toBe('follow');
  });

  it('follows the pointer without leaving idle behavior available', () => {
    const machine = new BehaviorMachine({ now: 0, random: () => 0.5 });
    const output = tick(machine, 100, [], { x: 0.8, y: 0.2 });
    expect(output.state).toBe('follow');
    expect(output.following).toBe(true);
  });
});

describe('LookController', () => {
  it('applies a deadzone and smooths towards the target', () => {
    const look = new LookController({ deadzone: 0.1, lambda: 20, sway: false });
    look.setPointer(0.05, 0);
    look.update(1 / 60);
    expect(look.getPose().eyeX).toBe(0);

    look.setPointer(1, 0);
    look.update(1 / 60);
    const first = look.getPose().eyeX;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.99);
    for (let i = 0; i < 60; i += 1) look.update(1 / 60);
    expect(look.getPose().eyeX).toBeGreaterThan(0.95);
    expect(look.getPose().headX).toBeGreaterThan(0.5);
  });

  it('recenters when the pointer leaves', () => {
    const look = new LookController({ lambda: 20, sway: false });
    look.setPointer(1, 1);
    for (let i = 0; i < 60; i += 1) look.update(1 / 60);
    look.setPointer(null);
    for (let i = 0; i < 120; i += 1) look.update(1 / 60);
    expect(Math.abs(look.getPose().eyeX)).toBeLessThan(0.02);
    expect(Math.abs(look.getPose().eyeY)).toBeLessThan(0.02);
  });

  it('does not roll the head with horizontal pointer movement', () => {
    const look = new LookController({ sway: false, lambda: 30 });
    look.setPointer(1, 0);
    for (let i = 0; i < 60; i += 1) look.update(1 / 60);
    expect(Math.abs(look.getPose().headZ)).toBeLessThan(0.001);
    expect(look.getPose().headX).toBeGreaterThan(0.5);
  });

  it('droops the head and slows down while sleeping', () => {
    const look = new LookController({ sway: false });
    look.setSleeping(true);
    look.update(1 / 60);
    expect(look.getPose().headY).toBeGreaterThan(-0.1);
    for (let i = 0; i < 90; i += 1) look.update(1 / 60);
    const pose = look.getPose();
    expect(pose.headY).toBeLessThan(-0.4);
    expect(pose.headZ).toBeGreaterThan(0.1);
    expect(pose.breath).toBeGreaterThanOrEqual(0);
    expect(pose.breath).toBeLessThanOrEqual(1);
  });

  it('lifts the head again after waking', () => {
    const look = new LookController({ sway: false });
    look.setSleeping(true);
    for (let i = 0; i < 90; i += 1) look.update(1 / 60);
    look.setSleeping(false);
    for (let i = 0; i < 90; i += 1) look.update(1 / 60);
    expect(Math.abs(look.getPose().headY)).toBeLessThan(0.02);
    expect(Math.abs(look.getPose().headZ)).toBeLessThan(0.01);
  });
});

describe('Companion timing', () => {
  it('moves eyes, head and trunk at different speeds', () => {
    const look = new LookController({ sway: false });
    look.setPointer(1, 0);
    look.update(0.05);
    const pose = look.getPose();
    expect(pose.eyeX).toBeGreaterThan(pose.headX / 0.55);
    expect(pose.headX / 0.55).toBeGreaterThan(pose.bodyX / 0.25);
  });
  it('responds to touch streaks, then recovers after a pause', () => {
    const m = new BehaviorMachine({ random: () => 0 });
    const pet = (now: number) =>
      tick(m, now, [{ type: 'tap', area: 'head' }]).commands.find((c) => c.type === 'expression');
    expect(pet(1)).toMatchObject({ emotion: 'surprised' });
    expect(pet(501)).toMatchObject({ emotion: 'shy' });
    pet(1001);
    expect(pet(1501)).toMatchObject({ emotion: 'upset' });
    expect(pet(6001)).toMatchObject({ emotion: 'surprised' });
  });
  it('preserves a gesture through speech, then fades its expression', () => {
    const m = new BehaviorMachine();
    const output = tick(m, 1, [
      { type: 'control', emotion: 'happy', gesture: 'wave', intensity: 0.8 },
      { type: 'speechStart' },
    ]);
    expect(output.commands.filter((c) => c.type === 'motion')).toEqual([
      { type: 'motion', slot: 'wave', priority: 'normal' },
    ]);
    expect(tick(m, 7000).expressionWeight).toBeCloseTo(0.8);
    tick(m, 7100, [{ type: 'speechEnd' }]);
    expect(tick(m, 9400).expressionWeight).toBeLessThan(0.4);
    expect(tick(m, 9800).commands).toContainEqual(expect.objectContaining({ emotion: 'neutral' }));
  });
  it('glances away, gets sleepy earlier at night and wakes only on activity', () => {
    const m = new BehaviorMachine({ random: () => 0.2 });
    const sample = (now: number, hour: number) =>
      m.tick({ now, hour, dtSeconds: 0.05, events: [], pointer: null });
    expect(sample(18000, 23).glance).not.toBeNull();
    expect(sample(160000, 23).drowsiness).toBeGreaterThan(0.4);
    expect(sample(181000, 1).state).toBe('sleep');
    expect(sample(182000, 6).state).toBe('sleep');
    expect(tick(m, 183000, [{ type: 'wake' }]).state).toBe('idle');
  });
});
