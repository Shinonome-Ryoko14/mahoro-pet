import type { ActionSlot, Emotion, Gesture } from '@mahoro/protocol';

export type BehaviorState = 'idle' | 'follow' | 'react' | 'drag' | 'talk' | 'sleep';

export type PetEvent =
  | { type: 'tap'; area: 'head' | 'body' }
  | { type: 'dragStart' }
  | { type: 'dragMove' }
  | { type: 'dragEnd' }
  | { type: 'speechStart' }
  | { type: 'speechEnd' }
  | { type: 'activity' }
  | { type: 'wake' }
  | { type: 'control'; emotion: Emotion; gesture: Gesture; intensity: number };

export type MotionPriority = 'idle' | 'normal' | 'force';

export type BehaviorCommand =
  | { type: 'motion'; slot: ActionSlot; priority: MotionPriority }
  | { type: 'expression'; emotion: Emotion; intensity: number }
  | { type: 'state'; state: BehaviorState };

export interface BehaviorInput {
  dtSeconds: number;
  now: number;
  /** Pointer position normalized inside the pet canvas, or null when outside. */
  pointer: { x: number; y: number } | null;
  events: PetEvent[];
}

export interface BehaviorOutput {
  state: BehaviorState;
  following: boolean;
  commands: BehaviorCommand[];
  /** 0..1, driven by TTS amplitude when available; 0 when silent. */
  mouthOpen: number;
}

export interface BehaviorConfig {
  sleepAfterMs: number;
  reactDurationMs: number;
  dragSettleMs: number;
  /** Minimum gap between two automatic idle motions. */
  idleMotionCooldownMs: number;
  idleMinDelayMs: number;
  idleMaxDelayMs: number;
  idleExpressionChance: number;
  /** Per-slot cooldown. */
  actionCooldownMs: Partial<Record<ActionSlot, number>>;
  ambientEmotions: Emotion[];
  /** Scale applied to emotion intensity from control frames. */
  intensityScale: number;
}

export const DEFAULT_BEHAVIOR_CONFIG: BehaviorConfig = {
  sleepAfterMs: 5 * 60_000,
  reactDurationMs: 1400,
  dragSettleMs: 500,
  idleMotionCooldownMs: 2500,
  idleMinDelayMs: 6000,
  idleMaxDelayMs: 15000,
  idleExpressionChance: 0.22,
  actionCooldownMs: {
    tap_head: 1500,
    tap_body: 1500,
    drag: 800,
    sleep: 60_000,
    wake: 4000,
    greet: 20_000,
  },
  ambientEmotions: ['neutral', 'happy', 'thinking', 'shy'],
  intensityScale: 1,
};

export type RandomSource = () => number;

const GESTURE_TO_SLOT: Partial<Record<Gesture, ActionSlot>> = {
  smile: 'comfort',
  nod: 'nod',
  shake_head: 'shake_head',
  think: 'think',
  look_around: 'idle',
  comfort: 'comfort',
  wave: 'wave',
  shy: 'tap_head',
  surprised: 'tap_head',
  angry: 'shake_head',
  cry: 'tap_head',
  laugh: 'laugh',
};

/**
 * Pure behavior state machine. It decides *what* should happen; the renderer adapter decides
 * *which concrete motion/expression* to play from the active pack.
 *
 * Priority: drag > speech > reaction > idle > sleep.
 */
export class BehaviorMachine {
  private config: BehaviorConfig;
  private readonly random: RandomSource;
  private state: BehaviorState = 'idle';
  private lastActivityAt = 0;
  private sleepingSince: number | null = null;
  private reactUntil = 0;
  private dragUntil = 0;
  private speaking = false;
  private dragging = false;
  private nextIdleAt = 0;
  private lastIdleMotionAt = -Infinity;
  private readonly lastActionAt = new Map<ActionSlot, number>();
  private mouthOpen = 0;
  private lastPointer: { x: number; y: number } | null = null;
  private expressionResetAt = Infinity;

  constructor(
    options: { config?: Partial<BehaviorConfig>; random?: RandomSource; now?: number } = {},
  ) {
    this.config = {
      ...DEFAULT_BEHAVIOR_CONFIG,
      ...options.config,
      actionCooldownMs: {
        ...DEFAULT_BEHAVIOR_CONFIG.actionCooldownMs,
        ...options.config?.actionCooldownMs,
      },
    };
    this.random = options.random ?? Math.random;
    const now = options.now ?? 0;
    this.lastActivityAt = now;
    this.nextIdleAt = now + this.randomIdleDelay();
  }

  getState(): BehaviorState {
    return this.state;
  }

  isSleeping(): boolean {
    return this.sleepingSince !== null;
  }

  setMouthOpen(value: number): void {
    this.mouthOpen = Math.max(0, Math.min(1, value));
  }

  /** Frame update. Returns commands emitted during this tick. */
  tick(input: BehaviorInput): BehaviorOutput {
    const commands: BehaviorCommand[] = [];
    const now = input.now;
    let activity = false;

    for (const event of input.events) {
      switch (event.type) {
        case 'tap': {
          activity = true;
          this.wake(now, commands);
          this.playAction(event.area === 'head' ? 'tap_head' : 'tap_body', 'force', now, commands);
          this.emitExpression(
            event.area === 'head' ? this.pickHeadEmotion() : this.pickBodyEmotion(),
            0.8,
            commands,
          );
          this.reactUntil = now + this.config.reactDurationMs;
          this.expressionResetAt = this.reactUntil + 700;
          break;
        }
        case 'dragStart': {
          activity = true;
          this.wake(now, commands);
          this.dragging = true;
          this.playAction('drag', 'force', now, commands);
          this.emitExpression('surprised', 0.9, commands);
          this.expressionResetAt = now + this.config.dragSettleMs + 1200;
          break;
        }
        case 'dragMove': {
          activity = true;
          this.dragging = true;
          this.dragUntil = now + this.config.dragSettleMs;
          break;
        }
        case 'dragEnd': {
          activity = true;
          this.dragging = false;
          this.dragUntil = now + this.config.dragSettleMs;
          this.expressionResetAt = this.dragUntil + 1200;
          break;
        }
        case 'speechStart': {
          activity = true;
          this.wake(now, commands);
          this.speaking = true;
          this.playAction('talk', 'normal', now, commands);
          break;
        }
        case 'speechEnd': {
          this.speaking = false;
          break;
        }
        case 'activity': {
          activity = true;
          this.wake(now, commands);
          break;
        }
        case 'wake': {
          activity = true;
          this.wake(now, commands);
          break;
        }
        case 'control': {
          activity = true;
          this.wake(now, commands);
          this.emitExpression(
            event.emotion,
            event.intensity * this.config.intensityScale,
            commands,
          );
          this.expressionResetAt = now + 4000;
          const slot = GESTURE_TO_SLOT[event.gesture];
          if (slot) this.playAction(slot, 'normal', now, commands);
          break;
        }
      }
    }

    if (input.pointer) {
      const moved =
        this.lastPointer === null ||
        Math.abs(input.pointer.x - this.lastPointer.x) > 0.005 ||
        Math.abs(input.pointer.y - this.lastPointer.y) > 0.005;
      if (moved) activity = true;
    }
    this.lastPointer = input.pointer ? { x: input.pointer.x, y: input.pointer.y } : null;
    if (activity) this.lastActivityAt = now;
    this.following = input.pointer !== null;

    // Wake up automatically when the pointer comes back.
    if (this.sleepingSince !== null && activity) this.wake(now, commands);

    const nextState = this.computeState(now);
    if (nextState !== this.state) {
      this.state = nextState;
      commands.push({ type: 'state', state: nextState });
    }

    if (now >= this.expressionResetAt && this.state !== 'react' && this.state !== 'talk') {
      this.emitExpression('neutral', 0.5, commands);
      this.expressionResetAt = Infinity;
    }

    if (this.state === 'sleep' && this.sleepingSince === null) {
      this.sleepingSince = now;
      this.playAction('sleep', 'normal', now, commands);
      this.emitExpression('sleepy', 0.7, commands);
    }

    if (this.state === 'idle' || this.state === 'follow') {
      if (
        now >= this.nextIdleAt &&
        now - this.lastIdleMotionAt >= this.config.idleMotionCooldownMs
      ) {
        this.playAction('idle', 'idle', now, commands);
        this.lastIdleMotionAt = now;
        this.nextIdleAt = now + this.randomIdleDelay();
        if (this.random() < this.config.idleExpressionChance) {
          const emotion = this.pickAmbientEmotion();
          this.emitExpression(emotion, 0.45, commands);
        }
      }
    }

    this.mouthOpen *= 0.92;

    return {
      state: this.state,
      following: input.pointer !== null && this.state !== 'sleep',
      commands,
      mouthOpen: this.mouthOpen,
    };
  }

  private computeState(now: number): BehaviorState {
    if (this.dragging || now < this.dragUntil) return 'drag';
    if (this.speaking) return 'talk';
    if (now < this.reactUntil) return 'react';
    if (now - this.lastActivityAt >= this.config.sleepAfterMs) return 'sleep';
    return this.following ? 'follow' : 'idle';
  }

  private following = false;

  setFollowing(following: boolean): void {
    this.following = following;
  }

  private wake(now: number, commands: BehaviorCommand[]): void {
    if (this.sleepingSince === null) return;
    this.sleepingSince = null;
    this.lastActivityAt = now;
    this.playAction('wake', 'normal', now, commands);
    this.emitExpression('surprised', 0.5, commands);
    this.expressionResetAt = now + 2000;
  }

  private playAction(
    slot: ActionSlot,
    priority: MotionPriority,
    now: number,
    commands: BehaviorCommand[],
  ): void {
    const cooldown = this.config.actionCooldownMs[slot] ?? 0;
    const last = this.lastActionAt.get(slot) ?? -Infinity;
    if (now - last < cooldown) return;
    this.lastActionAt.set(slot, now);
    commands.push({ type: 'motion', slot, priority });
  }

  private emitExpression(emotion: Emotion, intensity: number, commands: BehaviorCommand[]): void {
    commands.push({
      type: 'expression',
      emotion,
      intensity: Math.max(0, Math.min(1, intensity)),
    });
  }

  private pickHeadEmotion(): Emotion {
    const options: Emotion[] = ['surprised', 'shy', 'happy'];
    return options[Math.floor(this.random() * options.length)] ?? 'surprised';
  }

  private pickBodyEmotion(): Emotion {
    const options: Emotion[] = ['happy', 'angry', 'surprised'];
    return options[Math.floor(this.random() * options.length)] ?? 'happy';
  }

  private pickAmbientEmotion(): Emotion {
    const index = Math.floor(this.random() * this.config.ambientEmotions.length);
    return this.config.ambientEmotions[index] ?? 'neutral';
  }

  private randomIdleDelay(): number {
    const { idleMinDelayMs, idleMaxDelayMs } = this.config;
    return idleMinDelayMs + this.random() * Math.max(0, idleMaxDelayMs - idleMinDelayMs);
  }
}
