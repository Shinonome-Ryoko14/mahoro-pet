import type { ActionSlot, Emotion, Pack } from '@mahoro/protocol';
import { damp } from '@mahoro/protocol';
import { resolveExpressionWeight } from '../behavior/expression.js';
import { CubismFramework, LogLevel } from '../vendor/cubism-framework/live2dcubismframework';
import { CubismModelSettingJson } from '../vendor/cubism-framework/cubismmodelsettingjson';
import { CubismUserModel } from '../vendor/cubism-framework/model/cubismusermodel';
import type { CubismModel } from '../vendor/cubism-framework/model/cubismmodel';
import { CubismMatrix44 } from '../vendor/cubism-framework/math/cubismmatrix44';
import { CubismEyeBlink } from '../vendor/cubism-framework/effect/cubismeyeblink';
import { profiles, touchRegion, type Touch } from '../behavior/profiles.js';
import { eyelid, idleChoices, mouthEnvelope, Variation } from '../behavior/face';
import { CubismExpressionUpdater } from '../vendor/cubism-framework/motion/cubismexpressionupdater';
import { CubismPhysicsUpdater } from '../vendor/cubism-framework/motion/cubismphysicsupdater';
import { CubismPoseUpdater } from '../vendor/cubism-framework/motion/cubismposeupdater';
import { CubismUpdateScheduler } from '../vendor/cubism-framework/motion/cubismupdatescheduler';
import { CubismShaderManager_WebGL } from '../vendor/cubism-framework/rendering/cubismshader_webgl';
import {
  ICubismUpdater,
  CubismUpdateOrder,
} from '../vendor/cubism-framework/motion/icubismupdater';
import type { ACubismMotion } from '../vendor/cubism-framework/motion/acubismmotion';
import { ACubismMotion as ACubismMotionClass } from '../vendor/cubism-framework/motion/acubismmotion';
import type { CubismMotion } from '../vendor/cubism-framework/motion/cubismmotion';
import type { CubismMotionManager } from '../vendor/cubism-framework/motion/cubismmotionmanager';
import type { CubismExpressionMotionManager } from '../vendor/cubism-framework/motion/cubismexpressionmotionmanager';
import type { CubismPhysics } from '../vendor/cubism-framework/physics/cubismphysics';
import type { CubismPose } from '../vendor/cubism-framework/effect/cubismpose';
import type { CubismIdHandle } from '../vendor/cubism-framework/id/cubismid';
import type { ICubismModelSetting } from '../vendor/cubism-framework/icubismmodelsetting';
import type { LookPose } from '../behavior/look-controller';
import type { BehaviorState } from '../behavior/machine';
import { attachWardrobe } from './wardrobe.js';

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
  private readonly lifetime = new AbortController();
  private get signal() {
    return this.lifetime.signal;
  }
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
  private readonly expressionCache = new Map<string, ACubismMotion>();
  private readonly eyeBlinkIds: CubismIdHandle[] = [];
  private readonly lipSyncIds: CubismIdHandle[] = [];
  private scheduler: CubismUpdateScheduler | null = null;
  private blink: CubismEyeBlink | null = null;
  private readonly authoredEyes = new Set<string>();
  private expressionAge = 0;
  private topSampleAt = -Infinity;
  private headTop: number | null = null;
  private foot = 1;
  private readonly clips = new Variation();
  private readonly faces = new Variation();
  private readonly restMouth = new Map<number, number>();
  private talking = false;
  private performanceTime = 0;
  private moodWeight = 1;
  private expressionAppliedWeight = 1;
  private lidDrop = 0;
  private tired = 0;
  private expressionBase = new Float32Array(0);
  private idleRemaining = 0;
  private overlapCount = 0;
  private actionVersion = 0;
  private previewFace = '';
  private previewWeight: number | null = null;
  private readonly overrides = new Map<number, number>();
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
  private loaded = false;
  private shaderReadyAt = 0;

  private userModel: CubismUserModel;
  private wardrobe: ReturnType<typeof attachWardrobe>;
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
    this.signal.throwIfAborted();
    if (this.pack) throw new Error('Create a new model for each load');
    try {
      return await this.loadAssets(pack, options);
    } catch (error) {
      this.destroy();
      throw error;
    }
  }

  private async loadAssets(pack: Pack, options: Live2DLoadOptions): Promise<Live2DLoadReport> {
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
    const settingBuffer = await fetchArrayBuffer(this.signal, modelUrl.href);
    this.signal.throwIfAborted();
    this.setting = new CubismModelSettingJson(
      settingBuffer.buffer.slice(0) as ArrayBuffer,
      settingBuffer.byteLength,
    );

    progress('reading moc3', 0.15);
    const mocBuffer = await fetchArrayBuffer(
      this.signal,
      new URL(this.setting.getModelFileName(), this.modelRoot).href,
    );
    this.signal.throwIfAborted();
    this.userModel.loadModel(
      mocBuffer.buffer.slice(
        mocBuffer.byteOffset,
        mocBuffer.byteOffset + mocBuffer.byteLength,
      ) as ArrayBuffer,
      options.validateMoc3 ?? false,
    );
    const model = this.userModel.getModel();
    if (!model) throw new Error('Cubism model failed to initialize');

    for (let i = 0; i < model.getParameterCount(); i++) {
      const id = model.getParameterId(i).getString();
      if (id === pack.parameters.mouthForm || /^ParamMouth(side|updawn|Strength)$/i.test(id))
        this.restMouth.set(i, model.getParameterDefaultValue(i));
    }
    this.modelMatrix = this.userModel.getModelMatrix();
    if (!this.modelMatrix) throw new Error('Cubism model matrix failed to initialize');

    progress('reading expressions', 0.3);
    await this.loadExpressions();
    this.signal.throwIfAborted();

    progress('reading physics', 0.45);
    await this.loadPhysics();
    this.signal.throwIfAborted();

    progress('reading pose', 0.5);
    await this.loadPose();
    this.signal.throwIfAborted();

    progress('preparing eye blink', 0.55);
    this.setupEyeBlink();
    this.setupLipSync();
    this.setupScheduler();

    progress('reading textures', 0.65);
    this.createRenderer();
    const layers: unknown = JSON.parse(new TextDecoder().decode(settingBuffer)).MahoroLayers;
    await this.loadTextures(layers);
    this.signal.throwIfAborted();

    progress('loading motions', 0.85);
    await this.preloadMotionGroups();
    this.signal.throwIfAborted();
    await this.waitForShaders(5000);
    this.signal.throwIfAborted();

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
      this.signal.throwIfAborted();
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
        const buffer = await fetchArrayBuffer(this.signal, new URL(file, this.modelRoot).href);
        this.signal.throwIfAborted();
        const expression = this.userModel.loadExpression(
          buffer.buffer.slice(
            buffer.byteOffset,
            buffer.byteOffset + buffer.byteLength,
          ) as ArrayBuffer,
          buffer.byteLength,
          name,
        );
        if (expression) {
          this.expressionCache.set(name, expression);
          this.report.expressions.push(name);
        }
      } catch {
        this.signal.throwIfAborted();
        this.report.warnings.push(`expression failed to load: ${file}`);
      }
    }
  }

  private async loadPhysics(): Promise<void> {
    const setting = this.setting;
    if (!setting || !setting.getPhysicsFileName()) return;
    try {
      const buffer = await fetchArrayBuffer(
        this.signal,
        new URL(setting.getPhysicsFileName(), this.modelRoot).href,
      );
      this.signal.throwIfAborted();
      this.userModel.loadPhysics(
        buffer.buffer.slice(
          buffer.byteOffset,
          buffer.byteOffset + buffer.byteLength,
        ) as ArrayBuffer,
        buffer.byteLength,
      );
    } catch {
      this.signal.throwIfAborted();
      this.report.warnings.push(`physics failed to load: ${setting.getPhysicsFileName()}`);
    }
  }

  private async loadPose(): Promise<void> {
    const setting = this.setting;
    if (!setting || !setting.getPoseFileName()) return;
    try {
      const buffer = await fetchArrayBuffer(
        this.signal,
        new URL(setting.getPoseFileName(), this.modelRoot).href,
      );
      this.signal.throwIfAborted();
      this.userModel.loadPose(
        buffer.buffer.slice(
          buffer.byteOffset,
          buffer.byteOffset + buffer.byteLength,
        ) as ArrayBuffer,
        buffer.byteLength,
      );
    } catch {
      this.signal.throwIfAborted();
      this.report.warnings.push(`pose failed to load: ${setting.getPoseFileName()}`);
    }
  }

  private setupEyeBlink(): void {
    const setting = this.setting;
    if (!setting) return;
    if (setting.getEyeBlinkParameterCount() === 0) return;
    const eyeBlink = CubismEyeBlink.create(setting);
    if (eyeBlink) {
      const [interval, closing, closed, opening] =
        profiles[this.pack?.behaviorProfile ?? 'adult'].blink;
      eyeBlink.setBlinkingInterval(interval);
      eyeBlink.setBlinkingSetting(closing, closed, opening);
      this.blink = eyeBlink;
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
      const updater = new CubismExpressionUpdater(internals._expressionManager);
      scheduler.addUpdatableList(
        new CustomUpdater(CubismUpdateOrder.CubismUpdateOrder_Expression, (model, dt) => {
          const count = model.getParameterCount();
          if (this.expressionBase.length !== count) this.expressionBase = new Float32Array(count);
          this.expressionAppliedWeight = damp(
            this.expressionAppliedWeight,
            this.moodWeight,
            14,
            dt,
          );
          const weight = this.previewWeight ?? this.expressionAppliedWeight;
          if (weight < 1)
            for (let i = 0; i < count; i++)
              this.expressionBase[i] = model.getParameterValueByIndex(i);
          updater.onLateUpdate(model, dt);
          if (weight < 1)
            for (let i = 0; i < count; i++) {
              const base = this.expressionBase[i]!;
              if (model.getParameterValueByIndex(i) !== base)
                model.setParameterValueByIndex(i, base, 1 - weight);
            }
        }),
      );
    }
    if (internals._physics) {
      scheduler.addUpdatableList(new CubismPhysicsUpdater(internals._physics));
    }
    if (internals._pose) {
      scheduler.addUpdatableList(new CubismPoseUpdater(internals._pose));
    }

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

  private async loadTextures(layers: unknown): Promise<void> {
    const setting = this.setting;
    if (!setting) return;
    const renderer = this.userModel.getRenderer();
    const count = setting.getTextureCount();
    const textures = await Promise.allSettled(
      Array.from({ length: count }, async (_, index) => {
        const file = setting.getTextureFileName(index);
        if (!file) return null;
        const url = new URL(file, this.modelRoot).href;
        const response = await fetch(url, { signal: this.signal });
        if (!response.ok) throw new Error(`texture HTTP ${response.status}: ${url}`);
        const bitmap = await createImageBitmap(await response.blob());
        try {
          this.signal.throwIfAborted();
          const texture = this.gl.createTexture();
          if (!texture) throw new Error('gl.createTexture failed');
          this.textures.push(texture);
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
          return { index, texture };
        } finally {
          bitmap.close();
        }
      }),
    );
    this.signal.throwIfAborted();
    const bound = new Set<number>();
    for (const result of textures) {
      if (result.status === 'fulfilled' && result.value) {
        bound.add(result.value.index);
        renderer.bindTexture(result.value.index, result.value.texture);
      } else if (result.status === 'rejected') {
        this.report.warnings.push(`texture failed to load: ${String(result.reason)}`);
      }
    }
    this.wardrobe = attachWardrobe(this.userModel.getModel(), renderer, layers, bound);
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
        this.signal.throwIfAborted();
      } catch {
        this.signal.throwIfAborted();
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
    const buffer = await fetchArrayBuffer(this.signal, url);
    this.signal.throwIfAborted();
    const curves =
      (
        JSON.parse(new TextDecoder().decode(buffer)) as {
          Curves?: { Id: string; Segments: number[] }[];
        }
      ).Curves ?? [];
    if (
      curves.some(
        (curve) =>
          (curve.Id === 'EyeBlink' || this.eyeBlinkIds.some((id) => id.getString() === curve.Id)) &&
          curve.Segments.length > 5,
      )
    )
      this.authoredEyes.add(group);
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
    const groups = pack.actions[slot] ?? [];
    if (groups.length === 0) return false;
    const numericPriority = MOTION_PRIORITY[priority];
    if (numericPriority < this.currentPriority && priority !== 'force') return false;

    const group = this.clips.pick(groups);
    if (!group) return false;
    return this.startGroup(group, slot, numericPriority);
  }

  private async startGroup(
    group: string,
    slot: ActionSlot,
    numericPriority: number,
  ): Promise<boolean> {
    const version = ++this.actionVersion;
    let motion: CubismMotion | null = null;
    try {
      motion = await this.ensureMotionGroup(group);
      this.signal.throwIfAborted();
    } catch {
      if (this.signal.aborted) return false;
      this.report.warnings.push(`motion failed to load: ${group}`);
    }
    if (!motion || version !== this.actionVersion) return false;
    this.idleRemaining = 0;
    internalsOf(this.userModel)._motionManager.startMotionPriority(motion, false, numericPriority);
    this.currentPriority = numericPriority;
    this.currentMotionSlot = slot;
    this.currentMotionGroup = group;
    return true;
  }

  setMood(weight: number, tired: number, talking: boolean): void {
    this.talking = talking;
    this.moodWeight = weight;
    this.tired = tired;
  }

  previewOptions() {
    if (!this.loaded) return null;
    const model = this.userModel.getModel();
    return {
      motions: this.getMotionGroupNames(),
      expressions: [...this.expressionCache.keys()],
      parameters: Array.from({ length: model.getParameterCount() }, (_, index) => ({
        id: model.getParameterId(index).getString(),
        min: model.getParameterMinimumValue(index),
        max: model.getParameterMaximumValue(index),
        value: model.getParameterValueByIndex(index),
      })),
    };
  }

  previewMotion(group: string) {
    if (!this.loaded || !this.getMotionGroupNames().includes(group)) return Promise.resolve(false);
    return this.startGroup(group, 'idle', MOTION_PRIORITY.force);
  }

  previewExpression(name: string, weight: number) {
    const motion = this.expressionCache.get(name);
    if (!motion || !this.loaded) return;
    this.previewWeight = weight;
    if (name === this.previewFace) return;
    this.previewFace = name;
    internalsOf(this.userModel)._expressionManager?.startMotion(motion, false);
  }

  previewParameter(id: string, value: number | null) {
    if (!this.loaded) return;
    const model = this.userModel.getModel();
    const index = model.getParameterIndex(CubismFramework.getIdManager().getId(id));
    if (index >= model.getParameterCount()) return;
    if (value === null) this.overrides.delete(index);
    else if (Number.isFinite(value)) this.overrides.set(index, value);
  }

  endPreview() {
    this.overrides.clear();
    this.previewWeight = null;
    this.previewFace = '';
    if (!this.loaded) return;
    this.setExpression('neutral');
    this.actionVersion++;
    this.currentPriority = 0;
    this.idleRemaining = 0;
    void this.startNextIdleMotion();
  }

  /** Expression opacity is blended by the scheduler independently of fade time. */
  setExpression(emotion: Emotion, intensity = 0.7): boolean {
    const pack = this.pack;
    const manager = internalsOf(this.userModel)._expressionManager;
    if (!pack || !manager) return false;
    if (this.previewWeight !== null) return false;
    const names = pack.expressions[emotion] ?? pack.expressions.neutral ?? [];
    if (names.length === 0) return false;
    const name = this.faces.pick(names);
    if (!name) return false;
    const motion = this.expressionCache.get(name);
    if (!motion) return false;
    this.moodWeight = resolveExpressionWeight(emotion, intensity);
    motion.setFadeInTime(0.12 + (1 - this.moodWeight) * 0.35);
    manager.startMotion(motion, false);
    this.expressionAge = 0;
    this.currentEmotion = emotion;
    return true;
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
    this.expressionAge += dt;
    if (!motionManager.isFinished()) {
      motionManager.updateMotion(model, dt);
    } else if (this.currentPriority !== 0) {
      this.currentPriority = 0;
      this.currentMotionSlot = null;
      this.currentMotionGroup = null;
    }
    // Save only the motion layer. Procedural offsets must not accumulate each frame.
    model.saveParameters();
    this.idleRemaining -= dt;
    this.performanceTime += dt;
    this.scheduler?.onLateUpdate(model, dt);
    this.lidDrop += (this.tired - this.lidDrop) * (1 - Math.exp(-dt * 4));
    const squint =
      this.currentEmotion === 'happy' || this.currentEmotion === 'shy' ? this.moodWeight * 0.18 : 0;
    if (this.previewWeight === null && this.eyeBlinkIds.length) {
      // Only body-only clips need an extra blink. Multiply after expression mixing so
      // a blink never forces an authored closed eye open, or vice versa.
      const auto = this.blink && !this.authoredEyes.has(this.currentMotionGroup ?? '');
      const open = this.eyeBlinkIds.map((id) => model.getParameterValueById(id));
      if (auto) this.blink?.updateParameters(model, dt);
      this.eyeBlinkIds.forEach((id, i) => {
        const blink = auto ? model.getParameterValueById(id) : 1;
        model.setParameterValueById(
          id,
          eyelid(open[i] ?? 1, blink, Math.max(squint, this.lidDrop)),
        );
      });
    }
    for (const [index, value] of this.overrides) model.setParameterValueByIndex(index, value);
    model.update();
    this.wardrobe?.update(dt);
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
    // Use the same projection as the draw call. No GPU pixel readback.
    if (this.performanceTime - this.topSampleAt >= 0.12) {
      this.topSampleAt = this.performanceTime;
      let high = -Infinity,
        low = Infinity;
      for (let i = 0; i < model.getDrawableCount(); i++) {
        if (!model.getDrawableDynamicFlagIsVisible(i) || model.getDrawableOpacity(i) < 0.15)
          continue;
        const vertices = model.getDrawableVertices(i);
        for (let j = 1; j < vertices.length; j += 2) {
          high = Math.max(high, vertices[j]!);
          low = Math.min(low, vertices[j]!);
        }
      }
      if (Number.isFinite(high)) {
        this.foot = (1 - projection.transformY(low)) / 2;
        const top = Math.max(0, Math.min(0.9, (1 - projection.transformY(high)) / 2));
        if (this.headTop === null || Math.abs(top - this.headTop) > 0.003) this.headTop = top;
      }
    }
  }

  get visibleTop() {
    return this.headTop;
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
  hitTest(normalizedX: number, normalizedY: number): Touch | null {
    const pack = this.pack;
    if (!pack) return null;
    if (pack.behaviorProfile && this.headTop !== null) {
      return touchRegion(
        ((normalizedX - 0.5) * this.canvas.width) / this.canvas.height,
        normalizedY,
        this.headTop,
        this.foot,
        pack.behaviorProfile,
      );
    }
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
    if (this.signal.aborted) return;
    this.lifetime.abort();
    this.loaded = false;
    this.wardrobe?.release();
    this.wardrobe = undefined;
    this.scheduler?.release();
    this.scheduler = null;
    for (const motion of this.motionCache.values()) ACubismMotionClass.delete(motion);
    this.motionCache.clear();
    for (const expression of this.expressionCache.values()) ACubismMotionClass.delete(expression);
    this.expressionCache.clear();
    for (const texture of this.textures) this.gl.deleteTexture(texture);
    this.textures.length = 0;
    this.userModel.release();
    this.setting = null;
    this.pack = null;
    this.modelMatrix = null;
    this.eyeBlinkIds.length = 0;
    this.lipSyncIds.length = 0;
    this.idleStarts = 0;
    this.idleStarting = false;
    this.idleRetryAt = 0;
    this.currentMotionGroup = null;
    this.report = { warnings: [], parameters: [], motionGroups: [], expressions: [] };
  }

  private lookCalls = 0;
  private idleStarts = 0;
  private idleStarting = false;
  private idleRetryAt = 0;

  /** Called by the controller each frame while the pet is idle. */
  maintainIdle(state: BehaviorState): void {
    if (state !== 'idle' && state !== 'follow') return;
    if (!this.loaded || !this.pack) return;
    const manager = internalsOf(this.userModel)._motionManager;
    if (!manager.isFinished() && (this.currentMotionSlot !== 'idle' || this.idleRemaining > 0.55))
      return;
    if (this.currentPriority > MOTION_PRIORITY.idle) return;
    if (performance.now() < this.idleRetryAt) return;
    void this.startNextIdleMotion();
  }

  private async startNextIdleMotion(): Promise<void> {
    if (this.idleStarting || !this.pack) return;
    const idleGroups = this.pack.actions.idle ?? [];
    if (idleGroups.length === 0) return;
    this.idleStarting = true;
    const version = this.actionVersion;
    try {
      this.idleStarts += 1;
      const useAmbient =
        this.idleStarts % 3 === 0 && this.pack.ambientMotions.length > 0 && Math.random() < 0.5;
      const pool = useAmbient ? this.pack.ambientMotions : idleGroups;
      // Avoid a fixed C/L/R cycle and immediate repetitions.
      const choices = idleChoices(pool, this.currentMotionGroup);
      const group = this.clips.pick(choices);
      if (!group) return;
      const motion = await this.ensureMotionGroup(group);
      this.signal.throwIfAborted();
      if (!motion) return;
      // A reaction/talk may have started while the motion was loading.
      if (version !== this.actionVersion || this.currentPriority > MOTION_PRIORITY.idle) return;
      if (!internalsOf(this.userModel)._motionManager.isFinished()) this.overlapCount++;
      this.idleRemaining = Math.max(1.1, motion.getDuration());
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
      if (this.signal.aborted) return;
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
    const nod = this.talking ? Math.sin(this.performanceTime * 4.8) * 0.045 : 0;
    this.addParameter(model, pack.parameters.headY, pose.headY + nod, 30);
    this.addParameter(model, pack.parameters.headZ, pose.headZ, 30);
    this.addParameter(model, pack.parameters.bodyX, pose.bodyX, 10);
    this.addParameter(model, pack.parameters.bodyY, pose.bodyY, 10);
    this.addParameter(model, pack.parameters.bodyZ, pose.bodyZ, 10);
    this.addParameter(model, pack.parameters.breath, pose.breath, 1);
  }

  private applyMouth(model: CubismModel): void {
    const pack = this.pack;
    if (!pack) return;
    if (this.previewWeight !== null) return;
    const id = pack.parameters.mouthOpen;
    if (!id) return;
    const envelope = mouthEnvelope(this.expressionAge);
    for (const [index, rest] of this.restMouth)
      model.setParameterValueByIndex(index, rest, 1 - envelope);
    const handle = CubismFramework.getIdManager().getId(id);
    if (model.getParameterIndex(handle) >= model.getParameterCount()) return;
    const reaction =
      !this.talking && EXPRESSIVE_MOUTH_EMOTIONS.has(this.currentEmotion)
        ? model.getParameterValueById(handle) * envelope
        : 0;
    model.setParameterValueById(handle, Math.max(reaction, this.mouthOpen));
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
      headTop: this.headTop,
      form: this.pack?.behaviorProfile ?? 'adult',
      idleStarts: this.idleStarts,
      overlapCount: this.overlapCount,
      moodWeight: this.previewWeight ?? this.moodWeight,
      lidDrop: this.lidDrop,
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

async function fetchArrayBuffer(signal: AbortSignal, url: string): Promise<Uint8Array> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while loading ${url}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}
