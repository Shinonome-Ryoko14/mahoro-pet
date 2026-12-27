import type { ActionSlot, Emotion, Gesture, Pack } from '@mahoro/protocol';
import { profiles } from './behavior/profiles.js';
import {
  BehaviorMachine,
  type BehaviorCommand,
  type BehaviorState,
  type PetEvent,
} from './behavior/machine';
import { LookController, type LookPose } from './behavior/look-controller';
import { Live2DModel, type Live2DLoadReport } from './live2d/live2d-model.js';

export interface PetControllerOptions {
  canvas: HTMLCanvasElement;
  pack: Pack;
  /** URL of the pack directory, with or without a trailing slash. */
  packBaseUrl: string;
  shaderPath: string;
  validateMoc3?: boolean;
  onStateChange?: (state: BehaviorState) => void;
  onLoadProgress?: (message: string, progress: number) => void;
  onVisibleTop?: (value: number) => void;
  onWarnings?: (warnings: string[]) => void;
  random?: () => number;
}

export interface PetFrameStats {
  fps: number;
  targetFps: number;
  state: BehaviorState;
}

/**
 * Owns the render/behavior loop. The UI calls the pointer/tap/drag/speech methods; everything
 * else (state machine, look smoothing, motion/expression selection) happens here.
 */
export class PetController {
  readonly model: Live2DModel;
  private readonly pack: Pack;
  private readonly machine: BehaviorMachine;
  private readonly look: LookController;
  private readonly options: PetControllerOptions;
  private rafId = 0;
  private lastFrameAt = 0;
  private accumulator = 0;
  private simulationDt = 0;
  private running = false;
  private state: BehaviorState = 'idle';
  private frames = 0;
  private fpsWindowStart = 0;
  private fps = 0;
  private lastStats: PetFrameStats = { fps: 0, targetFps: 30, state: 'idle' };
  private pointerDown: { dragging: boolean } | null = null;
  private pendingEvents: PetEvent[] = [];
  private sleeping = false;
  private pointerActive = false;
  private pointerNorm = { x: 0, y: 0 };
  private externalMouth = 0;

  constructor(options: PetControllerOptions) {
    this.options = options;
    this.pack = options.pack;
    this.model = new Live2DModel(options.canvas);
    const form = this.pack.behaviorProfile ?? 'adult';
    const profile = profiles[form];
    this.machine = new BehaviorMachine({
      form,
      now: performance.now(),
      random: options.random,
      config: {
        idleMinDelayMs: this.pack.idle.minDelayMs,
        idleMaxDelayMs: this.pack.idle.maxDelayMs,
        idleExpressionChance: this.pack.idle.expressionChance,
      },
    });
    this.look = new LookController({ lambda: profile.gaze, breathRate: profile.breath });
  }

  async load(): Promise<Live2DLoadReport> {
    const report = await this.model.load(this.pack, {
      baseUrl: this.options.packBaseUrl,
      shaderPath: this.options.shaderPath,
      ...(this.options.validateMoc3 !== undefined
        ? { validateMoc3: this.options.validateMoc3 }
        : {}),
      ...(this.options.onLoadProgress ? { onProgress: this.options.onLoadProgress } : {}),
    });
    this.options.onWarnings?.(report.warnings);
    return report;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrameAt = performance.now();
    this.fpsWindowStart = this.lastFrameAt;
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  destroy(): void {
    this.stop();
    this.model.destroy();
  }

  get currentState(): BehaviorState {
    return this.state;
  }

  get stats(): PetFrameStats {
    return this.lastStats;
  }

  /** Normalized pointer inside the canvas ([0,1] top-left) for hit testing. */
  handlePointerMove(clientX: number, clientY: number): void {
    const rect = this.options.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) {
      this.pointerActive = false;
      this.look.setPointer(null);
      return;
    }
    this.pointerActive = true;
    this.pointerNorm = { x: nx * 2 - 1, y: -(ny * 2 - 1) };
  }

  dragPointer(): void {
    if (this.pointerDown) {
      if (!this.pointerDown.dragging) {
        this.pointerDown.dragging = true;
        this.pendingEvents.push({ type: 'dragStart' });
      }
      this.pendingEvents.push({ type: 'dragMove' });
    }
  }

  handlePointerLeave(): void {
    this.pointerActive = false;
    this.look.setPointer(null);
  }

  /** Pointer direction from a global (screen) cursor, normalized to [-1, 1] around the pet. */
  setGlobalPointer(x: number, y: number): void {
    this.pointerActive = true;
    this.pointerNorm = {
      x: Math.max(-1, Math.min(1, x)),
      y: Math.max(-1, Math.min(1, y)),
    };
  }

  handlePointerDown(): void {
    this.pointerDown = { dragging: false };
  }

  cancelPointer(): void {
    if (this.pointerDown?.dragging) this.pendingEvents.push({ type: 'dragEnd' });
    this.pointerDown = null;
  }

  handlePointerUp(clientX: number, clientY: number): void {
    const rect = this.options.canvas.getBoundingClientRect();
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down) return;
    if (down.dragging) {
      this.pendingEvents.push({ type: 'dragEnd' });
      return;
    }
    if (rect.width === 0 || rect.height === 0) return;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
    const area = this.model.hitTest(nx, ny);
    if (area) this.pendingEvents.push({ type: 'tap', area });
  }

  startSpeaking(): void {
    this.pendingEvents.push({ type: 'speechStart' });
  }

  stopSpeaking(): void {
    this.pendingEvents.push({ type: 'speechEnd' });
    this.externalMouth = 0;
    this.model.setMouthOpen(0);
  }

  applyControl(emotion: Emotion, gesture: Gesture, intensity: number): void {
    this.pendingEvents.push({
      type: 'control',
      emotion,
      gesture,
      intensity,
    });
  }

  setMouthOpen(value: number): void {
    this.externalMouth = Math.max(0, Math.min(1, value));
  }

  /** Manually step the simulation; used by tests and by the screenshot script. */
  step(nowMs: number, dtSeconds: number): void {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    const output = this.machine.tick({
      dtSeconds,
      now: nowMs,
      hour: new Date().getHours(),
      pointer: this.pointerActive ? this.pointerNorm : null,
      events,
    });
    const gaze = output.following ? this.pointerNorm : output.glance;
    this.look.setPointer(gaze?.x ?? null, gaze?.y);
    this.look.setSleeping(output.state === 'sleep', output.drowsiness);
    this.look.update(dtSeconds);
    this.model.setMood(output.expressionWeight, output.drowsiness, output.state === 'talk');
    this.lookPose = this.look.getPose();
    this.lookPose.headZ += output.tilt;
    this.lookPose.headY += output.nod;
    this.model.setLook(this.lookPose);
    this.model.setMouthOpen(Math.max(output.mouthOpen, this.externalMouth));
    this.execute(output.commands);
    if (output.state !== this.state) {
      this.state = output.state;
      this.options.onStateChange?.(output.state);
    }
  }

  update(dtSeconds: number): void {
    const now = performance.now();
    this.step(now, dtSeconds);
    this.model.update(dtSeconds);
    this.model.maintainIdle(this.state);
  }

  render(): void {
    this.model.draw();
    if (this.model.visibleTop !== null) this.options.onVisibleTop?.(this.model.visibleTop);
  }

  resize(): void {
    this.model.resize();
  }

  private lookPose: LookPose = {
    eyeX: 0,
    eyeY: 0,
    headX: 0,
    headY: 0,
    headZ: 0,
    bodyX: 0,
    bodyY: 0,
    bodyZ: 0,
    breath: 0,
    mouthOpen: 0,
    mouthForm: 0,
  };

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.1, (now - this.lastFrameAt) / 1000);
    this.lastFrameAt = now;
    this.accumulator += dt;
    this.simulationDt += dt;

    const targetFps = this.machine.targetFps(now);
    const minFrameTime = 1 / targetFps - 0.002;
    if (this.accumulator >= minFrameTime) {
      const step = Math.min(0.1, this.simulationDt);
      this.simulationDt = 0;
      this.accumulator = Math.max(0, Math.min(1 / targetFps, this.accumulator - 1 / targetFps));
      this.step(now, step);
      this.model.update(step);
      this.model.maintainIdle(this.state);
      this.render();
      this.frames += 1;
    }

    if (now - this.fpsWindowStart >= 1000) {
      this.fps = (this.frames * 1000) / (now - this.fpsWindowStart);
      this.frames = 0;
      this.fpsWindowStart = now;
      this.lastStats = { fps: Math.round(this.fps), targetFps, state: this.state };
    }
    this.rafId = requestAnimationFrame(this.frame);
  };

  private execute(commands: BehaviorCommand[]): void {
    for (const command of commands) {
      switch (command.type) {
        case 'motion':
          void this.model.playAction(command.slot, command.priority);
          break;
        case 'expression':
          this.model.setExpression(command.emotion, command.intensity);
          break;
        case 'state':
          if (command.state === 'sleep') {
            this.sleeping = true;
          } else if (this.sleeping) {
            this.sleeping = false;
          }
          break;
      }
    }
  }

  /** Exposed for settings/debug panels. */
  get actionSlots(): ActionSlot[] {
    return this.model.getActionSlots();
  }

  getDebug() {
    return {
      state: this.state,
      expression: this.model.currentExpression,
      following: this.state === 'follow',
      targetFps: this.lastStats.targetFps,
      fps: this.lastStats.fps,
      look: this.lookPose,
      parameters: {
        headX: this.model.readParameter(this.pack.parameters.headX),
        eyeX: this.model.readParameter(this.pack.parameters.eyeX),
        bodyX: this.model.readParameter(this.pack.parameters.bodyX),
        mouthOpen: this.model.readParameter(this.pack.parameters.mouthOpen),
        mouthForm: this.model.readParameter(this.pack.parameters.mouthForm),
        eyeLOpen: this.model.readParameter('ParamEyeLOpen'),
        eyeROpen: this.model.readParameter('ParamEyeROpen'),
      },
      model: this.model.getDebugInfo(),
    };
  }
}
