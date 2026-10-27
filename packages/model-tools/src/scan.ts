import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, posix, resolve } from 'node:path';
import { parseMoc3, type MocInfo } from './moc3.js';
import {
  Expression3Schema,
  Model3Schema,
  Motion3Schema,
  Physics3Schema,
  type Model3,
} from './model3.js';

export interface TextureInfo {
  file: string;
  exists: boolean;
  bytes: number;
  format: 'png' | 'webp' | 'unknown';
  width?: number;
  height?: number;
}

export interface MotionGroupScan {
  name: string;
  files: string[];
  durations: number[];
  loops: boolean[];
}

export interface ScanWarning {
  code: string;
  message: string;
}

export interface ModelScan {
  modelDir: string;
  modelFile: string;
  model3: Model3;
  moc: MocInfo;
  textures: TextureInfo[];
  physics?: { file: string; groups: number };
  pose?: { file: string };
  motionGroups: MotionGroupScan[];
  expressions: { name: string; file: string }[];
  unknownMotionParameters: string[];
  warnings: ScanWarning[];
}

function imageMeta(buffer: Buffer): {
  format: TextureInfo['format'];
  width?: number;
  height?: number;
} {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return {
      format: 'png',
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }
  if (
    buffer.length >= 30 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    const chunk = buffer.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X') {
      return {
        format: 'webp',
        width: 1 + buffer.readUIntLE(24, 3),
        height: 1 + buffer.readUIntLE(27, 3),
      };
    }
    if (chunk === 'VP8 ') {
      return {
        format: 'webp',
        width: buffer.readUInt16LE(26) & 0x3fff,
        height: buffer.readUInt16LE(28) & 0x3fff,
      };
    }
    return { format: 'webp' };
  }
  return { format: 'unknown' };
}

async function fileSize(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch {
    return 0;
  }
}

async function findModel3File(dir: string): Promise<string> {
  const entries = await readdir(dir, { withFileTypes: true });
  const candidates = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.model3.json'))
    .map((entry) => entry.name);
  if (candidates.length === 0) {
    throw new Error(`no .model3.json found in ${dir}`);
  }
  if (candidates.length > 1) {
    throw new Error(`multiple .model3.json files found in ${dir}: ${candidates.join(', ')}`);
  }
  return candidates[0] as string;
}

/**
 * Read a Cubism model directory and collect everything needed for pack generation and validation.
 * Missing optional files are reported as warnings; missing required files throw.
 */
export async function scanModelDir(modelDir: string): Promise<ModelScan> {
  const root = resolve(modelDir);
  const modelFileName = await findModel3File(root);
  const model3Path = join(root, modelFileName);
  const model3Raw = JSON.parse(await readFile(model3Path, 'utf8')) as unknown;
  const model3 = Model3Schema.parse(model3Raw);
  const warnings: ScanWarning[] = [];

  const mocPath = join(root, model3.FileReferences.Moc);
  let moc: MocInfo;
  try {
    const mocBuffer = await readFile(mocPath);
    const arrayBuffer = mocBuffer.buffer.slice(
      mocBuffer.byteOffset,
      mocBuffer.byteOffset + mocBuffer.byteLength,
    ) as ArrayBuffer;
    moc = parseMoc3(arrayBuffer);
  } catch (error) {
    throw new Error(
      `failed to read moc3 ${model3.FileReferences.Moc}: ${(error as Error).message}`,
    );
  }

  const parameterIds = new Set(moc.parameters.map((param) => param.id));
  const textures: TextureInfo[] = [];
  for (const relative of model3.FileReferences.Textures) {
    const file = join(root, relative);
    const size = await fileSize(file);
    if (size === 0) {
      textures.push({ file: relative, exists: false, bytes: 0, format: 'unknown' });
      warnings.push({ code: 'texture.missing', message: `texture not found: ${relative}` });
      continue;
    }
    const buffer = await readFile(file);
    textures.push({ file: relative, exists: true, bytes: size, ...imageMeta(buffer) });
  }

  let physics: ModelScan['physics'];
  if (model3.FileReferences.Physics) {
    const file = join(root, model3.FileReferences.Physics);
    try {
      const parsed = Physics3Schema.parse(JSON.parse(await readFile(file, 'utf8')));
      physics = { file: model3.FileReferences.Physics, groups: parsed.PhysicsSettings.length };
    } catch {
      warnings.push({
        code: 'physics.invalid',
        message: `physics file missing or invalid: ${model3.FileReferences.Physics}`,
      });
    }
  } else {
    warnings.push({ code: 'physics.absent', message: 'model has no physics3.json' });
  }

  let pose: ModelScan['pose'];
  if (model3.FileReferences.Pose) {
    const file = join(root, model3.FileReferences.Pose);
    if ((await fileSize(file)) > 0) {
      pose = { file: model3.FileReferences.Pose };
    } else {
      warnings.push({
        code: 'pose.missing',
        message: `pose file not found: ${model3.FileReferences.Pose}`,
      });
    }
  }

  const motionGroups: MotionGroupScan[] = [];
  const unknownParameters = new Set<string>();
  for (const [name, entries] of Object.entries(model3.FileReferences.Motions)) {
    const files: string[] = [];
    const durations: number[] = [];
    const loops: boolean[] = [];
    for (const entry of entries) {
      const file = join(root, entry.File);
      if ((await fileSize(file)) === 0) {
        warnings.push({ code: 'motion.missing', message: `motion not found: ${entry.File}` });
        continue;
      }
      files.push(entry.File);
      try {
        const motion = Motion3Schema.parse(JSON.parse(await readFile(file, 'utf8')));
        durations.push(motion.Meta.Duration);
        loops.push(motion.Meta.Loop);
        for (const curve of motion.Curves) {
          if (curve.Target === 'Parameter' && !parameterIds.has(curve.Id)) {
            unknownParameters.add(curve.Id);
          }
        }
      } catch {
        warnings.push({ code: 'motion.invalid', message: `motion JSON is invalid: ${entry.File}` });
      }
    }
    motionGroups.push({ name, files, durations, loops });
  }

  if (motionGroups.length === 0) {
    warnings.push({ code: 'motions.absent', message: 'model has no motion groups' });
  }
  if (motionGroups.some((group) => group.name.toLowerCase().includes('idle'))) {
    const idleLoops = motionGroups
      .filter((group) => group.name.toLowerCase().includes('idle'))
      .flatMap((group) => group.loops);
    if (idleLoops.length > 0 && idleLoops.every((loop) => !loop)) {
      warnings.push({
        code: 'idle.nonLooping',
        message: 'idle motions have Meta.Loop=false; the runtime will loop them explicitly',
      });
    }
  }

  if (unknownParameters.size > 0) {
    warnings.push({
      code: 'motion.unknownParameter',
      message: `motion curves reference parameters missing from moc3: ${[...unknownParameters].join(', ')}`,
    });
  }

  const expressions: { name: string; file: string }[] = [];
  for (const entry of model3.FileReferences.Expressions) {
    const file = join(root, entry.File);
    if ((await fileSize(file)) === 0) {
      warnings.push({ code: 'expression.missing', message: `expression not found: ${entry.File}` });
      continue;
    }
    try {
      Expression3Schema.parse(JSON.parse(await readFile(file, 'utf8')));
      expressions.push({ name: entry.Name, file: entry.File });
    } catch {
      warnings.push({
        code: 'expression.invalid',
        message: `expression JSON is invalid: ${entry.File}`,
      });
    }
  }

  if (model3.HitAreas.length === 0) {
    warnings.push({
      code: 'hitAreas.absent',
      message: 'model3.json has no HitAreas; pack hit boxes will be used',
    });
  }
  if (textures.some((texture) => texture.format === 'webp')) {
    warnings.push({
      code: 'texture.webp',
      message:
        'WebP textures are used; browsers and Electron are fine, native/Unity exporters need PNG',
    });
  }

  return {
    modelDir: root,
    modelFile: posix.join(
      posix.dirname(modelFileName).replaceAll('\\', '/'),
      posix.basename(modelFileName),
    ),
    model3,
    moc,
    textures,
    ...(physics ? { physics } : {}),
    ...(pose ? { pose } : {}),
    motionGroups,
    expressions,
    unknownMotionParameters: [...unknownParameters],
    warnings,
  };
}

/** Groups a motion name without the `_C/_L/_R` suffix, for pack generation heuristics. */
export function motionBaseName(group: string): string {
  return group.replace(/_[CLR]\d?$/, '');
}

export function motionVariant(group: string): 'C' | 'L' | 'R' | undefined {
  const match = /_([CLR])\d?$/.exec(group);
  return match?.[1] as 'C' | 'L' | 'R' | undefined;
}

export function modelFolderToId(dirName: string): { characterId: string; skinId: string } {
  // adv_live2d_mahoro_019_casual_spring_01 -> { mahoro, casual_spring }
  const match = /^(?:adv_)?live2d_([a-z0-9]+)_\d+_(.+?)(?:_\d+)?$/i.exec(basename(dirName));
  if (match?.[1] && match[2]) {
    return {
      characterId: match[1].toLowerCase(),
      skinId: match[2].toLowerCase().replaceAll('-', '_'),
    };
  }
  const base = basename(dirName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return { characterId: 'character', skinId: base || 'default' };
}
