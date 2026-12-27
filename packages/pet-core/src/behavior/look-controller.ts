import { clamp, damp } from '@mahoro/protocol';

export interface LookPose {
  eyeX: number;
  eyeY: number;
  headX: number;
  headY: number;
  headZ: number;
  bodyX: number;
  bodyY: number;
  bodyZ: number;
  breath: number;
  mouthOpen: number;
  mouthForm: number;
}

export interface LookControllerOptions {
  /** Values below this magnitude are treated as centered. */
  deadzone?: number;
  /** Exponential smoothing rate; higher is snappier. */
  lambda?: number;
  breathRate?: number;
  /** Enable the subtle idle sway. */
  sway?: boolean;
}

/**
 * Turns a normalized pointer position into smoothed, normalized model parameters.
 * It deliberately knows nothing about Cubism parameter IDs or ranges; the runtime applies
 * `pack.parameters` and per-slot scales.
 */
export class LookController {
  private pointer: { x: number; y: number } | null = null;
  private current = { x: 0, y: 0 };
  private head = { x: 0, y: 0 };
  private body = { x: 0, y: 0 };
  private tired = 0;
  private droop = 0;
  private elapsed = 0;
  private breathPhase = 0;
  private sleeping = false;
  private sleepFactor = 0;
  private readonly deadzone: number;
  private readonly lambda: number;
  private readonly sway: boolean;

  private readonly breathRate: number;
  constructor(options: LookControllerOptions = {}) {
    this.breathRate = options.breathRate ?? 1.35;
    this.deadzone = options.deadzone ?? 0.035;
    this.lambda = options.lambda ?? 9;
    this.sway = options.sway ?? true;
  }

  setPointer(x: number | null, y = 0): void {
    if (x === null) {
      this.pointer = null;
      return;
    }
    this.pointer = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  setSleeping(sleeping: boolean, drowsiness = 0): void {
    this.sleeping = sleeping;
    this.tired = sleeping ? 1 : drowsiness;
  }

  update(dtSeconds: number): void {
    this.elapsed += dtSeconds;
    this.sleepFactor = damp(this.sleepFactor, this.sleeping ? 1 : 0, 4, dtSeconds);
    // Breathing slows gradually while asleep instead of jumping to a new phase.
    this.breathPhase += dtSeconds * (this.breathRate - (this.breathRate - 0.85) * this.sleepFactor);
    const target = this.sleeping ? null : this.pointer;
    this.droop = damp(this.droop, this.tired, this.sleeping ? 2.8 : 4, dtSeconds);
    const targetX = target ? applyDeadzone(target.x, this.deadzone) : 0;
    const targetY = target ? applyDeadzone(target.y, this.deadzone) : 0;
    const lambda = this.lambda * 1.8 * (1 - this.sleepFactor) + 2.5 * this.sleepFactor;
    this.current.x = damp(this.current.x, targetX, lambda, dtSeconds);
    this.current.y = damp(this.current.y, targetY, lambda, dtSeconds);
    for (const axis of ['x', 'y'] as const) {
      this.head[axis] = damp(this.head[axis], this.current[axis], this.lambda * 0.85, dtSeconds);
      this.body[axis] = damp(this.body[axis], this.head[axis], this.lambda * 0.45, dtSeconds);
    }
  }

  getPose(): LookPose {
    const x = this.current.x;
    const y = this.current.y;
    const t = this.elapsed;
    const sleepFactor = this.sleepFactor;
    const swayScale = 1 - 0.65 * sleepFactor;
    const swayZ = this.sway ? Math.sin(t * 0.45) * 0.035 * swayScale : 0;
    const swayX = this.sway ? Math.sin(t * 0.31 + 1.2) * 0.02 * swayScale : 0;
    const sleepDrop = -0.45 * this.droop;
    const sleepTilt = 0.12 * this.droop;

    return {
      eyeX: x,
      eyeY: y,
      headX: this.head.x * 0.55,
      headY: this.head.y * 0.55 + sleepDrop,
      // Do not roll the head with horizontal cursor movement; only the subtle idle sway and
      // sleep tilt should affect Z. This keeps mouse following readable instead of "歪头".
      headZ: swayZ + sleepTilt,
      bodyX: this.body.x * 0.25 + swayX,
      bodyY: this.body.y * 0.18,
      bodyZ: 0,
      breath: 0.5 + Math.sin(this.breathPhase) * 0.5,
      mouthOpen: 0,
      mouthForm: 0,
    };
  }
}

function applyDeadzone(value: number, deadzone: number): number {
  const magnitude = Math.abs(value);
  if (magnitude <= deadzone) return 0;
  const sign = value < 0 ? -1 : 1;
  return sign * ((magnitude - deadzone) / (1 - deadzone));
}
