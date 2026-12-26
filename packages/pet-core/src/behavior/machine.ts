import { resolveExpressionWeight } from './expression.js';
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
  /** Local hour supplied by the host; deterministic daytime by default. */
  hour?: number;
  /** Pointer position normalized inside the pet canvas, or null when outside. */
  pointer: { x: number; y: number } | null;
  events: PetEvent[];
}

export interface BehaviorOutput {
  state: BehaviorState;
  following: boolean;
  expressionWeight: number;
  drowsiness: number;
  glance: { x: number; y: number } | null;
  commands: BehaviorCommand[];
  /** 0..1, driven by TTS amplitude when available; 0 when silent. */
  mouthOpen: number;
}

export interface BehaviorConfig {
  sleepAfterMs: number;
  reactDurationMs: number;
  dragSettleMs: number;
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
  private readonly lastActionAt = new Map<ActionSlot, number>();
  private mouthOpen = 0;
  private lastPointer: { x: number; y: number } | null = null;
  private gestureUntil = 0;
  private tapCount = 0;
  private lastTap = -Infinity;
  private lastArea = '';
  private expressionWeight = 1;
  private glance: { x: number; y: number } | null = null;
  private glanceUntil = 0;
  private followUntil = 0;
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
    const night = input.hour !== undefined && (input.hour >= 23 || input.hour < 6);
    const sleepDelay = this.config.sleepAfterMs * (night ? 0.6 : 1);
    let activity = false;

    for (const event of input.events) {
      switch (event.type) {
        case 'tap': {
          activity = true;
          this.wake(now, commands);
          this.playAction(event.area === 'head' ? 'tap_head' : 'tap_body', 'force', now, commands);
          this.tapCount =
            event.area === this.lastArea && now - this.lastTap < 3500 ? this.tapCount + 1 : 1;
          this.lastTap = now;
          this.lastArea = event.area;
          const first = event.area === 'head' ? this.pickHeadEmotion() : this.pickBodyEmotion();
          this.emitExpression(
            this.tapCount >= 4
              ? 'upset'
              : this.tapCount >= 2
                ? event.area === 'head'
                  ? 'shy'
                  : 'surprised'
                : first,
            Math.min(1, 0.7 + 0.08 * this.tapCount),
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
          // A gesture from the same stream takes precedence over the generic talking motion.
          if (now >= this.gestureUntil) this.playAction('talk', 'normal', now, commands);
          break;
        }
        case 'speechEnd': {
          if (!this.speaking) break;
          activity = true;
          this.speaking = false;
          if (Number.isFinite(this.expressionResetAt)) this.expressionResetAt = now + 2600;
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
          if (slot) {
            this.gestureUntil = now + 2200;
            this.playAction(slot, 'normal', now, commands);
          }
          break;
        }
      }
    }

    if (input.pointer) {
      const moved =
        this.lastPointer === null ||
        Math.abs(input.pointer.x - this.lastPointer.x) > 0.005 ||
        Math.abs(input.pointer.y - this.lastPointer.y) > 0.005;
      if (moved) {
        activity = true;
        this.followUntil = now + 1200;
        this.lastPointer = { ...input.pointer };
      }
    } else {
      this.lastPointer = null;
    }
    if (activity) {
      this.lastActivityAt = now;
      this.glance = null;
    }
    this.following = input.pointer !== null && now < this.followUntil;

    // Wake up automatically when the pointer comes back.
    if (this.sleepingSince !== null && activity) this.wake(now, commands);

    const nextState = this.computeState(now, sleepDelay);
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
      this.expressionResetAt = Infinity;
      this.playAction('sleep', 'normal', now, commands);
      this.emitExpression('sleepy', 1, commands);
    }

    if (
      this.state === 'idle' &&
      !activity &&
      this.expressionResetAt === Infinity &&
      now - this.lastActivityAt > 2000
    ) {
      if (now >= this.nextIdleAt) {
        this.nextIdleAt = now + this.randomIdleDelay() * (night ? 1.55 : 1);
        this.glance = {
          x: (this.random() - 0.5) * 0.85,
          y: night ? -0.28 : this.random() * 0.45 - 0.2,
        };
        this.glanceUntil = now + 700 + this.random() * 1400;
        if (this.random() < this.config.idleExpressionChance) {
          const emotion = this.pickAmbientEmotion();
          this.emitExpression(emotion, 0.45, commands);
          this.expressionResetAt = now + 6000;
        }
      }
    }

    if (now >= this.glanceUntil) this.glance = null;
    // Fade expressions toward the motion's base pose before returning to neutral.
    const decay = this.speaking
      ? 1
      : Math.min(1, Math.max(0, (this.expressionResetAt - now) / 850));
    const quiet = (now - this.lastActivityAt) / sleepDelay;
    this.mouthOpen *= Math.pow(0.92, input.dtSeconds * 60);

    return {
      state: this.state,
      following: this.following && this.state !== 'sleep',
      commands,
      expressionWeight: this.expressionWeight * decay,
      drowsiness:
        this.state === 'sleep'
          ? 1
          : this.state === 'idle'
            ? Math.max(0, Math.min(0.72, (quiet - 0.65) * 2))
            : 0,
      glance: this.glance,
      mouthOpen: this.mouthOpen,
    };
  }

  targetFps(now: number): number {
    if (this.state === 'sleep') return 10;
    if (this.state === 'idle') return now - this.lastActivityAt > 30000 ? 15 : 30;
    return 60;
  }

  private computeState(now: number, sleepDelay: number): BehaviorState {
    if (this.dragging || now < this.dragUntil) return 'drag';
    if (this.speaking) return 'talk';
    if (now < this.reactUntil) return 'react';
    if (this.sleepingSince !== null || now - this.lastActivityAt >= sleepDelay) return 'sleep';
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
    // Wake up quietly: tap/drag/speech events that triggered the wake emit their own expression
    // immediately after this, so do not force a surprised face here.
    this.emitExpression('neutral', 1, commands);
    this.expressionResetAt = now + 1200;
    this.nextIdleAt = now + this.randomIdleDelay();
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
    this.expressionWeight = resolveExpressionWeight(emotion, intensity);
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
