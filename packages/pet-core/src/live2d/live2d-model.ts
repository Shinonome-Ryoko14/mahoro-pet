import type { ActionSlot, Emotion, Pack } from '@mahoro/protocol';
import { damp } from '@mahoro/protocol';
import { resolveExpressionWeight } from '../behavior/expression.js';
import { CubismFramework, LogLevel } from '../vendor/cubism-framework/live2dcubismframework';
import { CubismModelSettingJson } from '../vendor/cubism-framework/cubismmodelsettingjson';
import { CubismUserModel } from '../vendor/cubism-framework/model/cubismusermodel';
import type { CubismModel } from '../vendor/cubism-framework/model/cubismmodel';
import { CubismMatrix44 } from '../vendor/cubism-framework/math/cubismmatrix44';
import { CubismEyeBlink } from '../vendor/cubism-framework/effect/cubismeyeblink';
import { CubismEyeBlinkUpdater } from '../vendor/cubism-framework/motion/cubismeyeblinkupdater';
import { CubismExpressionUpdater } from '../vendor/cubism-framework/motion/cubismexpressionupdater';
import { CubismPhysicsUpdater } from '../vendor/cubism-framework/motion/cubismphysicsupdater';
import { CubismPoseUpdater } from '../vendor/cubism-framework/motion/cubismposeupdater';
import { CubismUpdateScheduler } from '../vendor/cubism-framework/motion/cubismupdatescheduler';
import { CubismShaderManager_WebGL } from '../vendor/cubism-framework/rendering/cubismshader_webgl';
import {
  ICubismUpdater,
  CubismUpdateOrder,
} from '../vendor/cubism-framework/motion/icubismupdater';
import { ACubismMotion as ACubismMotionClass } from '../vendor/cubism-framework/motion/acubismmotion';
import type { CubismMotion } from '../vendor/cubism-framework/motion/cubismmotion';
import type { CubismMotionManager } from '../vendor/cubism-framework/motion/cubismmotionmanager';
import type { CubismExpressionMotion } from '../vendor/cubism-framework/motion/cubismexpressionmotion';
import type { CubismExpressionMotionManager } from '../vendor/cubism-framework/motion/cubismexpressionmotionmanager';
import type { CubismPhysics } from '../vendor/cubism-framework/physics/cubismphysics';
import type { CubismPose } from '../vendor/cubism-framework/effect/cubismpose';
import type { CubismIdHandle } from '../vendor/cubism-framework/id/cubismid';
import type { ICubismModelSetting } from '../vendor/cubism-framework/icubismmodelsetting';
import type { LookPose } from '../behavior/look-controller';
import type { BehaviorState } from '../behavior/machine';

export const MOTION_PRIORITY = { idle: 1, normal: 2, force: 3 } as const;

export type MotionPriorityName = keyof typeof MOTION_PRIORITY;

export interface Live2DLoadOptions {
  /** Directory that contains the `.model3.json` (with trailing slash). */
  baseUrl: string;
  /** Directory containing the official WebGL shader files. */
  shaderPath: string;
  /** Validate moc3 consistency. Slower, useful in development. */
  validateMoc3?: boolean;
  onProgress?: (message: string, progress: number) => void;
}

export interface Live2DLoadReport {
  warnings: string[];
  parameters: string[];
  motionGroups: string[];
  expressions: string[];
}

const HEAD_HIT_FALLBACK = 0.32;

/** These reactions may keep the expression's open mouth; everything else is closed when idle. */
const EXPRESSIVE_MOUTH_EMOTIONS = new Set<Emotion>(['surprised', 'angry', 'cry', 'panic']);

interface UserModelInternals {
  _motionManager: CubismMotionManager;
  _expressionManager?: CubismExpressionMotionManager;
  _physics?: CubismPhysics;
  _pose?: CubismPose;
}

interface ShaderInternals {
  _isShaderLoaded?: boolean;
}

function internalsOf(model: CubismUserModel): UserModelInternals {
  return model as unknown as UserModelInternals;
}

/** Applies our own look/mouth values after motions and expressions, before physics. */
class CustomUpdater extends ICubismUpdater {
  private readonly apply: (model: CubismModel, dt: number) => void;

  constructor(order: number, apply: (model: CubismModel, dt: number) => void) {
    super(order);
    this.apply = apply;
  }

  override onLateUpdate(model: CubismModel, deltaTimeSeconds: number): void {
    this.apply(model, deltaTimeSeconds);
  }
}

let frameworkStarted = false;

export function ensureCubismFramework(): void {
  if (frameworkStarted) return;
  const core = (globalThis as { Live2DCubismCore?: unknown }).Live2DCubismCore;
  if (!core) {
    throw new Error(
      'Live2DCubismCore is not loaded. Add <script src="vendor/live2dcubismcore.min.js"> before the app bundle.',
    );
  }
  CubismFramework.startUp({
    logFunction: (message: string) => {
      console.info(`[cubism] ${message}`);
    },
    loggingLevel: LogLevel.LogLevel_Warning,
  });
  CubismFramework.initialize();
  frameworkStarted = true;
}

/**
 * Thin wrapper around the official Cubism 5 Web Framework. It owns one model, one WebGL
 * renderer and one canvas. It is intentionally framework-agnostic: the app supplies a canvas
 * and a pack, and calls `update()`/`draw()` from its own loop.
 */
export class Live2DModel {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private pack: Pack | null = null;
  private setting: ICubismModelSetting | null = null;
  private modelRoot = '';
  private report: Live2DLoadReport = {
    warnings: [],
    parameters: [],
    motionGroups: [],
    expressions: [],
  };
  private readonly textures: WebGLTexture[] = [];
  private readonly motionCache = new Map<string, CubismMotion>();
  private readonly expressionCache = new Map<string, CubismExpressionMotion>();
  private readonly eyeBlinkIds: CubismIdHandle[] = [];
  private readonly lipSyncIds: CubismIdHandle[] = [];
  private scheduler: CubismUpdateScheduler | null = null;
  private motionUpdated = false;
  private currentPriority = 0;
  private currentMotionSlot: ActionSlot | null = null;
  private currentMotionGroup: string | null = null;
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
  private mouthOpen = 0;
  private currentEmotion: Emotion = 'neutral';
  private expressionParameterIds: CubismIdHandle[] = [];
  private readonly expressionBase = new Map<number, number>();
  private expressionTargetWeight = 0;
  private expressionAppliedWeight = 0;
  private loaded = false;
  private shaderReadyAt = 0;

  private userModel: CubismUserModel;
  private modelMatrix: ReturnType<CubismUserModel['getModelMatrix']> | null = null;

  constructor(canvas: HTMLCanvasElement) {
    ensureCubismFramework();
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.userModel = new CubismUserModel();
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  get loadReport(): Live2DLoadReport {
    return this.report;
  }

  get currentExpression(): Emotion {
    return this.currentEmotion;
  }

  /** Load a model according to its pack. Throws with a user-facing message on failure. */
  async load(pack: Pack, options: Live2DLoadOptions): Promise<Live2DLoadReport> {
    if (this.loaded) this.destroy();
    this.pack = pack;
    this.shaderPath = options.shaderPath;
    this.report = {
      warnings: [],
      parameters: Object.values(pack.parameters),
      motionGroups: [],
      expressions: [],
    };
    const progress = options.onProgress ?? (() => undefined);

    const modelUrl = new URL(pack.model, normalizeBaseUrl(options.baseUrl));
    this.modelRoot = new URL('.', modelUrl).href;

    progress('reading model3.json', 0.05);
    const settingBuffer = await fetchArrayBuffer(modelUrl.href);
    this.setting = new CubismModelSettingJson(
      settingBuffer.buffer.slice(0) as ArrayBuffer,
      settingBuffer.byteLength,
    );

    progress('reading moc3', 0.15);
    const mocBuffer = await fetchArrayBuffer(
      new URL(this.setting.getModelFileName(), this.modelRoot).href,
    );
    this.userModel.loadModel(
      mocBuffer.buffer.slice(
        mocBuffer.byteOffset,
        mocBuffer.byteOffset + mocBuffer.byteLength,
      ) as ArrayBuffer,
      options.validateMoc3 ?? false,
    );
    const model = this.userModel.getModel();
    if (!model) throw new Error('Cubism model failed to initialize');

    this.modelMatrix = this.userModel.getModelMatrix();
    if (!this.modelMatrix) throw new Error('Cubism model matrix failed to initialize');

    progress('reading expressions', 0.3);
    await this.loadExpressions();

    progress('reading physics', 0.45);
    await this.loadPhysics();

    progress('reading pose', 0.5);
    await this.loadPose();

    progress('preparing eye blink', 0.55);
    this.setupEyeBlink();
    this.setupLipSync();
    this.setupScheduler();

    progress('reading textures', 0.65);
    this.createRenderer();
    await this.loadTextures();

    progress('loading motions', 0.85);
    await this.preloadMotionGroups();
    await this.waitForShaders(5000);

    this.loaded = true;
    this.shaderReadyAt = performance.now();
    progress('ready', 1);
    return this.report;
  }

  private async waitForShaders(timeoutMs: number): Promise<void> {
    const shader = CubismShaderManager_WebGL.getInstance().getShader(this.gl) as
      (ShaderInternals & { _isShaderLoading?: boolean }) | undefined;
    if (!shader) return;
    const start = performance.now();
    while (!shader._isShaderLoaded && performance.now() - start < timeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    if (!shader._isShaderLoaded) {
      this.report.warnings.push('shaders did not finish loading before timeout');
    }
  }

  private async loadExpressions(): Promise<void> {
    const setting = this.setting;
    if (!setting) return;
    const count = setting.getExpressionCount();
    for (let i = 0; i < count; i += 1) {
      const name = setting.getExpressionName(i);
      const file = setting.getExpressionFileName(i);
      try {
        const buffer = await fetchArrayBuffer(new URL(file, this.modelRoot).href);
        const expression = this.userModel.loadExpression(
          buffer.buffer.slice(
            buffer.byteOffset,
            buffer.byteOffset + buffer.byteLength,
          ) as ArrayBuffer,
          buffer.byteLength,
          name,
        );
        if (expression) {
          this.expressionCache.set(name, expression as CubismExpressionMotion);
          this.report.expressions.push(name);
        }
      } catch {
        this.report.warnings.push(`expression failed to load: ${file}`);
      }
    }
  }

  private async loadPhysics(): Promise<void> {
    const setting = this.setting;
    if (!setting || !setting.getPhysicsFileName()) return;
    try {
      const buffer = await fetchArrayBuffer(
        new URL(setting.getPhysicsFileName(), this.modelRoot).href,
      );
      this.userModel.loadPhysics(
        buffer.buffer.slice(
          buffer.byteOffset,
          buffer.byteOffset + buffer.byteLength,
        ) as ArrayBuffer,
        buffer.byteLength,
      );
    } catch {
      this.report.warnings.push(`physics failed to load: ${setting.getPhysicsFileName()}`);
    }
  }

  private async loadPose(): Promise<void> {
    const setting = this.setting;
    if (!setting || !setting.getPoseFileName()) return;
    try {
      const buffer = await fetchArrayBuffer(
        new URL(setting.getPoseFileName(), this.modelRoot).href,
      );
      this.userModel.loadPose(
        buffer.buffer.slice(
          buffer.byteOffset,
          buffer.byteOffset + buffer.byteLength,
        ) as ArrayBuffer,
        buffer.byteLength,
      );
    } catch {
      this.report.warnings.push(`pose failed to load: ${setting.getPoseFileName()}`);
    }
  }

  private setupEyeBlink(): void {
    const setting = this.setting;
    if (!setting) return;
    if (setting.getEyeBlinkParameterCount() === 0) return;
    const eyeBlink = CubismEyeBlink.create(setting);
    if (eyeBlink) {
      // CubismUserModel keeps protected state; we only need the scheduler entry.
      this.scheduler = this.scheduler ?? new CubismUpdateScheduler();
      this.scheduler.addUpdatableList(
        new CubismEyeBlinkUpdater(
          () => this.motionUpdated && this.currentMotionSlot !== 'idle',
          eyeBlink,
          CubismUpdateOrder.CubismUpdateOrder_Expression + 50,
        ),
      );
    }
    for (let i = 0; i < setting.getEyeBlinkParameterCount(); i += 1) {
      this.eyeBlinkIds.push(setting.getEyeBlinkParameterId(i));
    }
  }

  private setupLipSync(): void {
    const setting = this.setting;
    if (!setting) return;
    for (let i = 0; i < setting.getLipSyncParameterCount(); i += 1) {
      this.lipSyncIds.push(setting.getLipSyncParameterId(i));
    }
  }

  private setupScheduler(): void {
    const scheduler = this.scheduler ?? new CubismUpdateScheduler();
    this.scheduler = scheduler;
    const internals = internalsOf(this.userModel);

    if (internals._expressionManager) {
      scheduler.addUpdatableList(new CubismExpressionUpdater(internals._expressionManager));
    }
    if (internals._physics) {
      scheduler.addUpdatableList(new CubismPhysicsUpdater(internals._physics));
    }
    if (internals._pose) {
      scheduler.addUpdatableList(new CubismPoseUpdater(internals._pose));
    }

    // Expression intensity: capture the parameter values before the expression manager runs,
    // then blend the expression's result back towards that base by the requested weight. This
    // works for all three blend modes without patching the vendored Cubism framework.
    scheduler.addUpdatableList(
      new CustomUpdater(CubismUpdateOrder.CubismUpdateOrder_Expression - 1, (model) =>
        this.captureExpressionBase(model),
      ),
    );
    scheduler.addUpdatableList(
      new CustomUpdater(CubismUpdateOrder.CubismUpdateOrder_Expression + 1, (model, dt) =>
        this.blendExpression(model, dt),
      ),
    );

    // Look/mouth deltas are added after expressions and before physics, matching the sample's
    // drag (400) and lip-sync (700) orders. Look is additive so motion curves remain visible.
    scheduler.addUpdatableList(
      new CustomUpdater(CubismUpdateOrder.CubismUpdateOrder_Drag, (model) => this.applyLook(model)),
    );
    scheduler.addUpdatableList(
      new CustomUpdater(CubismUpdateOrder.CubismUpdateOrder_LipSync, (model) =>
        this.applyMouth(model),
      ),
    );
    scheduler.sortUpdatableList();
  }

  private createRenderer(): void {
    this.resize();
    this.userModel.createRenderer(this.canvas.width, this.canvas.height);
    const renderer = this.userModel.getRenderer();
    renderer.startUp(this.gl);
    renderer.setIsPremultipliedAlpha(true);
  }

  private async loadTextures(): Promise<void> {
    const setting = this.setting;
    if (!setting) return;
    const renderer = this.userModel.getRenderer();
    const count = setting.getTextureCount();
    const textures = await Promise.allSettled(
      Array.from({ length: count }, async (_, index) => {
        const file = setting.getTextureFileName(index);
        if (!file) return null;
        const url = new URL(file, this.modelRoot).href;
        const response = await fetch(url);
        if (!response.ok) throw new Error(`texture HTTP ${response.status}: ${url}`);
        const bitmap = await createImageBitmap(await response.blob());
        const texture = this.gl.createTexture();
        if (!texture) throw new Error('gl.createTexture failed');
        this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
        this.gl.pixelStorei(this.gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL as number, 1);
        this.gl.texParameteri(
          this.gl.TEXTURE_2D,
          this.gl.TEXTURE_MIN_FILTER,
          this.gl.LINEAR_MIPMAP_LINEAR,
        );
        this.gl.texParameteri(this.gl.TEXTURE_2D, this.gl.TEXTURE_MAG_FILTER, this.gl.LINEAR);
        this.gl.texParameteri(this.gl.TEXTURE_2D, this.gl.TEXTURE_WRAP_S, this.gl.CLAMP_TO_EDGE);
        this.gl.texParameteri(this.gl.TEXTURE_2D, this.gl.TEXTURE_WRAP_T, this.gl.CLAMP_TO_EDGE);
        this.gl.texImage2D(
          this.gl.TEXTURE_2D,
          0,
          this.gl.RGBA,
          this.gl.RGBA,
          this.gl.UNSIGNED_BYTE,
          bitmap,
        );
        this.gl.generateMipmap(this.gl.TEXTURE_2D);
        this.gl.bindTexture(this.gl.TEXTURE_2D, null);
        bitmap.close();
        this.textures.push(texture);
        return { index, texture };
      }),
    );
    for (const result of textures) {
      if (result.status === 'fulfilled' && result.value) {
        renderer.bindTexture(result.value.index, result.value.texture);
      } else if (result.status === 'rejected') {
        this.report.warnings.push(`texture failed to load: ${String(result.reason)}`);
      }
    }
    this.userModel.getRenderer().loadShaders(this.shaderPath ?? '/shaders/');
  }

  private shaderPath: string | null = null;

  private async preloadMotionGroups(): Promise<void> {
    const setting = this.setting;
    const pack = this.pack;
    if (!setting || !pack) return;
    const groups = new Set<string>();
    for (const list of Object.values(pack.actions)) {
      for (const group of list) groups.add(group);
    }
    for (const group of pack.ambientMotions) groups.add(group);
    // Idle and reaction motions are the most latency-sensitive; load them first.
    const ordered = [...groups].sort((a, b) => {
      const rank = (g: string) => (g.match(/idle|tap|talk/i) ? 0 : 1);
      return rank(a) - rank(b);
    });
    for (const group of ordered) {
      try {
        await this.ensureMotionGroup(group);
      } catch {
        this.report.warnings.push(`motion group failed to load: ${group}`);
      }
    }
    for (const group of motionGroupNames(setting)) {
      if (!this.report.motionGroups.includes(group)) this.report.motionGroups.push(group);
    }
  }

  private async ensureMotionGroup(group: string): Promise<CubismMotion | null> {
    const cached = this.motionCache.get(group);
    if (cached) return cached;
    const setting = this.setting;
    if (!setting) return null;
    const count = setting.getMotionCount(group);
    if (count === 0) return null;
    // Our packs reference groups with a single motion; use the first.
    const file = setting.getMotionFileName(group, 0);
    const url = new URL(file, this.modelRoot).href;
    const buffer = await fetchArrayBuffer(url);
    const motion = this.userModel.loadMotion(
      buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer,
      buffer.byteLength,
      group,
      undefined,
      undefined,
      setting,
      group,
      0,
    );
    if (!motion) return null;
    motion.setEffectIds(this.eyeBlinkIds, this.lipSyncIds);
    const isIdle = this.pack?.actions.idle?.includes(group) ?? false;
    const isAmbient = this.pack?.ambientMotions.includes(group) ?? false;
    const fade = isIdle || isAmbient ? 0.55 : 0.28;
    motion.setFadeInTime(fade);
    motion.setFadeOutTime(fade);
    motion.setLoop(false);
    this.motionCache.set(group, motion);
    return motion;
  }

  /** Start a motion for a standard action slot. Returns false when nothing was played. */
  async playAction(slot: ActionSlot, priority: MotionPriorityName = 'normal'): Promise<boolean> {
    const pack = this.pack;
    if (!pack || !this.loaded) return false;
    const groups = pack.actions[slot] ?? pack.actions.idle ?? [];
    if (groups.length === 0) return false;
    const numericPriority = MOTION_PRIORITY[priority];
    if (numericPriority < this.currentPriority && priority !== 'force') return false;

    const group = groups[Math.floor(Math.random() * groups.length)];
    if (!group) return false;
    let motion: CubismMotion | null = null;
    try {
      motion = await this.ensureMotionGroup(group);
    } catch {
      this.report.warnings.push(`motion failed to load: ${group}`);
    }
    if (!motion) return false;
    internalsOf(this.userModel)._motionManager.startMotionPriority(motion, false, numericPriority);
    this.currentPriority = numericPriority;
    this.currentMotionSlot = slot;
    this.currentMotionGroup = group;
    return true;
  }

  /** Apply a facial expression, blending its parameters by the requested intensity. */
  setExpression(emotion: Emotion, intensity = 0.7): boolean {
    const pack = this.pack;
    const manager = internalsOf(this.userModel)._expressionManager;
    if (!pack || !manager) return false;
    const names = pack.expressions[emotion] ?? pack.expressions.neutral ?? [];
    if (names.length === 0) return false;
    const name = names[Math.floor(Math.random() * names.length)];
    if (!name) return false;
    const motion = this.expressionCache.get(name);
    if (!motion) return false;
    this.expressionParameterIds = motion
      .getExpressionParameters()
      .map((parameter) => parameter.parameterId);
    this.expressionTargetWeight = resolveExpressionWeight(emotion, intensity);
    motion.setFadeInTime(0.12 + (1 - intensity) * 0.2);
    manager.startMotion(motion, false);
    this.currentEmotion = emotion;
    return true;
  }

  /** Snapshot the parameters touched by the current expression before it is applied. */
  private captureExpressionBase(model: CubismModel): void {
    this.expressionBase.clear();
    if (this.expressionParameterIds.length === 0) return;
    const count = model.getParameterCount();
    for (const id of this.expressionParameterIds) {
      const index = model.getParameterIndex(id);
      if (index < 0 || index >= count) continue;
      this.expressionBase.set(index, model.getParameterValueByIndex(index));
    }
  }

  /**
   * Pull the post-expression values back towards the captured base by the target intensity.
   * The weight is smoothed so changing intensity does not pop.
   */
  private blendExpression(model: CubismModel, dtSeconds: number): void {
    if (this.expressionBase.size === 0 || this.expressionTargetWeight <= 0) return;
    this.expressionAppliedWeight = damp(
      this.expressionAppliedWeight,
      this.expressionTargetWeight,
      14,
      dtSeconds,
    );
    if (this.expressionAppliedWeight >= 0.999) return;
    for (const [index, base] of this.expressionBase) {
      const current = model.getParameterValueByIndex(index);
      model.setParameterValueByIndex(index, base + (current - base) * this.expressionAppliedWeight);
    }
  }

  setLook(pose: LookPose): void {
    this.lookPose = pose;
  }

  setMouthOpen(value: number): void {
    this.mouthOpen = Math.max(0, Math.min(1, value));
  }

  update(dtSeconds: number): void {
    if (!this.loaded) return;
    const model = this.userModel.getModel();
    if (!model) return;
    const dt = Math.min(0.1, Math.max(0, dtSeconds));
    const motionManager = internalsOf(this.userModel)._motionManager;

    model.loadParameters();
    this.motionUpdated = false;
    if (!motionManager.isFinished()) {
      this.motionUpdated = motionManager.updateMotion(model, dt);
    } else if (this.currentPriority !== 0) {
      this.currentPriority = 0;
      this.currentMotionSlot = null;
      this.currentMotionGroup = null;
    }
    this.scheduler?.onLateUpdate(model, dt);
    model.saveParameters();
    model.update();
  }

  draw(): void {
    if (!this.loaded || !this.pack) return;
    const model = this.userModel.getModel();
    if (!model) return;
    const renderer = this.userModel.getRenderer();
    if (!renderer) return;
    const viewport = [0, 0, this.canvas.width, this.canvas.height];
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const projection = new CubismMatrix44();
    projection.scale(1 / aspect, 1);
    if (this.modelMatrix) projection.multiplyByMatrix(this.modelMatrix);

    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    renderer.setRenderState(null as unknown as WebGLFramebuffer, viewport);
    renderer.setMvpMatrix(projection);
    renderer.drawModel(this.shaderPath ?? '/shaders/');
  }

  /** Resize the drawing buffer; safe to call on every observer resize. */
  resize(): void {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.userModel.setRenderTargetSize(width, height);
    }
  }

  /** Normalized hit test using the pack's rectangles, with a head/body fallback. */
  hitTest(normalizedX: number, normalizedY: number): 'head' | 'body' | null {
    const pack = this.pack;
    if (!pack) return null;
    for (const area of pack.hitAreas) {
      const [x, y, w, h] = area.rect;
      if (normalizedX >= x && normalizedX <= x + w && normalizedY >= y && normalizedY <= y + h) {
        return area.id;
      }
    }
    if (normalizedY <= HEAD_HIT_FALLBACK) return 'head';
    return 'body';
  }

  getActionSlots(): ActionSlot[] {
    return this.pack ? (Object.keys(this.pack.actions) as ActionSlot[]) : [];
  }

  getCurrentMotionSlot(): ActionSlot | null {
    return this.currentMotionSlot;
  }

  destroy(): void {
    this.loaded = false;
    this.scheduler?.release();
    this.scheduler = null;
    for (const motion of this.motionCache.values()) ACubismMotionClass.delete(motion);
    this.motionCache.clear();
    for (const expression of this.expressionCache.values()) ACubismMotionClass.delete(expression);
    this.expressionCache.clear();
    this.expressionParameterIds = [];
    this.expressionBase.clear();
    this.expressionTargetWeight = 0;
    this.expressionAppliedWeight = 0;
    for (const texture of this.textures) this.gl.deleteTexture(texture);
    this.textures.length = 0;
    this.userModel.release();
    this.userModel = new CubismUserModel();
    this.idleIndex = 0;
    this.idleStarts = 0;
    this.idleStarting = false;
    this.idleRetryAt = 0;
    this.currentMotionGroup = null;
    this.report = { warnings: [], parameters: [], motionGroups: [], expressions: [] };
  }

  private lookCalls = 0;
  private idleIndex = 0;
  private idleStarts = 0;
  private idleStarting = false;
  private idleRetryAt = 0;

  /** Called by the controller each frame while the pet is idle. */
  maintainIdle(state: BehaviorState): void {
    if (state !== 'idle' && state !== 'follow') return;
    if (!this.loaded || !this.pack) return;
    const manager = internalsOf(this.userModel)._motionManager;
    if (!manager.isFinished()) return;
    if (this.currentPriority > MOTION_PRIORITY.idle) return;
    if (performance.now() < this.idleRetryAt) return;
    void this.startNextIdleMotion();
  }

  private async startNextIdleMotion(): Promise<void> {
    if (this.idleStarting || !this.pack) return;
    const idleGroups = this.pack.actions.idle ?? [];
    if (idleGroups.length === 0) return;
    this.idleStarting = true;
    try {
      this.idleStarts += 1;
      const useAmbient =
        this.idleStarts % 3 === 0 && this.pack.ambientMotions.length > 0 && Math.random() < 0.5;
      const pool = useAmbient ? this.pack.ambientMotions : idleGroups;
      const group = pool[this.idleIndex % pool.length];
      this.idleIndex += 1;
      if (!group) return;
      const motion = await this.ensureMotionGroup(group);
      if (!motion) return;
      // A reaction/talk may have started while the motion was loading.
      if (this.currentPriority > MOTION_PRIORITY.idle) return;
      motion.setFadeInTime(0.55);
      motion.setFadeOutTime(0.55);
      motion.setLoop(false);
      internalsOf(this.userModel)._motionManager.startMotionPriority(
        motion,
        false,
        MOTION_PRIORITY.idle,
      );
      this.currentPriority = MOTION_PRIORITY.idle;
      this.currentMotionSlot = 'idle';
      this.currentMotionGroup = group;
    } catch (error) {
      this.idleRetryAt = performance.now() + 5000;
      this.report.warnings.push(`idle motion failed to load: ${(error as Error).message}`);
    } finally {
      this.idleStarting = false;
    }
  }

  private applyLook(model: CubismModel): void {
    const pack = this.pack;
    if (!pack) return;
    this.lookCalls += 1;
    const pose = this.lookPose;
    this.addParameter(model, pack.parameters.eyeX, pose.eyeX, 1);
    this.addParameter(model, pack.parameters.eyeY, pose.eyeY, 1);
    this.addParameter(model, pack.parameters.headX, pose.headX, 30);
    this.addParameter(model, pack.parameters.headY, pose.headY, 30);
    this.addParameter(model, pack.parameters.headZ, pose.headZ, 30);
    this.addParameter(model, pack.parameters.bodyX, pose.bodyX, 10);
    this.addParameter(model, pack.parameters.bodyY, pose.bodyY, 10);
    this.addParameter(model, pack.parameters.bodyZ, pose.bodyZ, 10);
    this.addParameter(model, pack.parameters.breath, pose.breath, 1);
  }

  private applyMouth(model: CubismModel): void {
    const pack = this.pack;
    if (!pack) return;
    const id = pack.parameters.mouthOpen;
    if (!id) return;
    // Many of the supplied expressions set ParamMouthOpenY=1 (a wide "O" mouth). Keep that for
    // short, strong reactions, but close the mouth for ambient/idle expressions so the character
    // does not sit around with an unnatural open mouth. Speaking still overrides everything.
    const allowExpressionMouth = EXPRESSIVE_MOUTH_EMOTIONS.has(this.currentEmotion);
    if (this.mouthOpen <= 0.001 && allowExpressionMouth) return;
    const handle = CubismFramework.getIdManager().getId(id);
    if (model.getParameterIndex(handle) >= model.getParameterCount()) return;
    model.setParameterValueById(handle, this.mouthOpen);
  }

  private addParameter(
    model: CubismModel,
    id: string | undefined,
    value: number,
    scale: number,
  ): void {
    if (!id) return;
    const handle = CubismFramework.getIdManager().getId(id);
    if (model.getParameterIndex(handle) >= model.getParameterCount()) return;
    model.addParameterValueById(handle, value * scale);
  }

  /** Actual motion group names, for diagnostics. */
  getMotionGroupNames(): string[] {
    return this.setting ? motionGroupNames(this.setting) : [];
  }

  /** Read a raw Cubism parameter value by ID (for diagnostics/tests). */
  readParameter(id: string | undefined): number | null {
    const model = this.userModel.getModel();
    if (!model || !id) return null;
    const handle = CubismFramework.getIdManager().getId(id);
    const index = model.getParameterIndex(handle);
    if (index >= model.getParameterCount()) return null;
    return model.getParameterValueByIndex(index);
  }

  /** Seconds since load, used by tests to wait for shaders. */
  get timeSinceLoad(): number {
    return (performance.now() - this.shaderReadyAt) / 1000;
  }

  getDebugInfo() {
    const count = this.scheduler?.getUpdatableCount() ?? -1;
    const orders = Array.from({ length: Math.max(0, count) }, (_, index) =>
      this.scheduler?.getUpdatable(index)?.getExecutionOrder(),
    );
    return {
      schedulerCount: count,
      orders,
      lookCalls: this.lookCalls,
      idleStarts: this.idleStarts,
      motionSlot: this.currentMotionSlot,
      motionGroup: this.currentMotionGroup,
      currentPriority: this.currentPriority,
      loaded: this.loaded,
    };
  }

  setShaderPath(path: string): void {
    this.shaderPath = path;
  }
}

function motionGroupNames(setting: ICubismModelSetting): string[] {
  const names: string[] = [];
  for (let i = 0; i < setting.getMotionGroupCount(); i += 1) {
    names.push(setting.getMotionGroupName(i));
  }
  return names;
}

function normalizeBaseUrl(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

async function fetchArrayBuffer(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while loading ${url}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}
