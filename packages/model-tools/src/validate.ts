import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { CharacterSchema, PackSchema, type Pack } from '@mahoro/protocol';
import { scanModelDir, type ModelScan } from './scan.js';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  file?: string;
}

export interface PackValidationResult {
  packPath: string;
  pack?: Pack;
  scan?: ModelScan;
  issues: ValidationIssue[];
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Validate one pack directory (a directory containing `pack.json`). */
export async function validatePackFile(packPath: string): Promise<PackValidationResult> {
  const issues: ValidationIssue[] = [];
  const absolutePackPath = resolve(packPath);
  const packDir = dirname(absolutePackPath);
  let pack: Pack;
  try {
    const raw = JSON.parse(await readFile(absolutePackPath, 'utf8')) as unknown;
    const parsed = PackSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push({
          severity: 'error',
          code: 'pack.schema',
          message: `${issue.path.join('.')}: ${issue.message}`,
          file: absolutePackPath,
        });
      }
      return { packPath: absolutePackPath, issues };
    }
    pack = parsed.data;
  } catch (error) {
    return {
      packPath: absolutePackPath,
      issues: [
        {
          severity: 'error',
          code: 'pack.json',
          message: `cannot read pack.json: ${(error as Error).message}`,
          file: absolutePackPath,
        },
      ],
    };
  }

  const modelPath = resolve(packDir, pack.model);
  if (!(await exists(modelPath))) {
    issues.push({
      severity: 'error',
      code: 'model.missing',
      message: `model file not found: ${pack.model}`,
      file: absolutePackPath,
    });
    return { packPath: absolutePackPath, pack, issues };
  }

  let scan: ModelScan;
  try {
    scan = await scanModelDir(dirname(modelPath));
  } catch (error) {
    issues.push({
      severity: 'error',
      code: 'model.invalid',
      message: `cannot scan model: ${(error as Error).message}`,
      file: absolutePackPath,
    });
    return { packPath: absolutePackPath, pack, issues };
  }

  if (scan.moc.version > 5 && scan.moc.version !== 6) {
    issues.push({
      severity: 'error',
      code: 'moc.version',
      message: `unsupported moc3 version ${scan.moc.version}`,
      file: absolutePackPath,
    });
  }

  const parameterIds = new Set(scan.moc.parameters.map((parameter) => parameter.id));
  for (const [slot, parameter] of Object.entries(pack.parameters)) {
    if (!parameterIds.has(parameter)) {
      issues.push({
        severity: 'error',
        code: 'parameter.missing',
        message: `parameter slot ${slot} -> ${parameter} does not exist in moc3`,
        file: absolutePackPath,
      });
    }
  }

  const motionGroups = new Set(scan.motionGroups.map((group) => group.name));
  for (const [slot, groups] of Object.entries(pack.actions)) {
    for (const group of groups) {
      if (!motionGroups.has(group)) {
        issues.push({
          severity: 'error',
          code: 'action.missing',
          message: `action ${slot} references unknown motion group ${group}`,
          file: absolutePackPath,
        });
      }
    }
  }

  for (const group of pack.ambientMotions) {
    if (!motionGroups.has(group)) {
      issues.push({
        severity: 'error',
        code: 'ambient.missing',
        message: `ambientMotions references unknown motion group ${group}`,
        file: absolutePackPath,
      });
    }
  }

  const expressionNames = new Set(scan.expressions.map((expression) => expression.name));
  for (const [emotion, names] of Object.entries(pack.expressions)) {
    for (const name of names) {
      if (!expressionNames.has(name)) {
        issues.push({
          severity: 'error',
          code: 'expression.missing',
          message: `emotion ${emotion} references unknown expression ${name}`,
          file: absolutePackPath,
        });
      }
    }
  }

  const canvasMatches =
    Math.abs(pack.canvas.width - scan.moc.canvas.width) < 0.5 &&
    Math.abs(pack.canvas.height - scan.moc.canvas.height) < 0.5;
  if (!canvasMatches) {
    issues.push({
      severity: 'warning',
      code: 'canvas.mismatch',
      message: `pack canvas ${pack.canvas.width}x${pack.canvas.height} differs from moc3 ${scan.moc.canvas.width}x${scan.moc.canvas.height}`,
      file: absolutePackPath,
    });
  }

  if (!pack.actions.idle) {
    issues.push({
      severity: 'warning',
      code: 'action.idle',
      message: 'no idle action; the runtime will use the first motion or a static pose',
      file: absolutePackPath,
    });
  }
  if (pack.expressions.neutral === undefined) {
    issues.push({
      severity: 'warning',
      code: 'expression.neutral',
      message: 'no neutral expression mapping',
      file: absolutePackPath,
    });
  }

  for (const warning of scan.warnings) {
    issues.push({
      severity: 'warning',
      code: warning.code,
      message: warning.message,
      file: absolutePackPath,
    });
  }

  // Capabilities are optional but recommended; check they are not stale if present.
  const capabilitiesPath = join(packDir, 'capabilities.json');
  if (await exists(capabilitiesPath)) {
    try {
      const capabilities = JSON.parse(await readFile(capabilitiesPath, 'utf8')) as {
        moc3Version?: number;
        parameters?: string[];
        generatedAt?: string;
      };
      if (capabilities.moc3Version !== undefined && capabilities.moc3Version !== scan.moc.version) {
        issues.push({
          severity: 'warning',
          code: 'capabilities.stale',
          message: `capabilities.json moc3Version=${capabilities.moc3Version} but model is ${scan.moc.version}`,
          file: capabilitiesPath,
        });
      }
      if (
        capabilities.parameters &&
        capabilities.parameters.length !== scan.moc.parameters.length
      ) {
        issues.push({
          severity: 'warning',
          code: 'capabilities.stale',
          message: 'capabilities.json parameter count is stale; regenerate it',
          file: capabilitiesPath,
        });
      }
    } catch (error) {
      issues.push({
        severity: 'error',
        code: 'capabilities.invalid',
        message: `cannot parse capabilities.json: ${(error as Error).message}`,
        file: capabilitiesPath,
      });
    }
  }

  return { packPath: absolutePackPath, pack, scan, issues };
}

/** Recursively find and validate `pack.json` files under a characters directory. */
export async function validateCharactersDir(root: string): Promise<PackValidationResult[]> {
  const results: PackValidationResult[] = [];
  const absoluteRoot = resolve(root);

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 6) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((entry) => entry.isFile() && entry.name === 'pack.json')) {
      results.push(await validatePackFile(join(dir, 'pack.json')));
    }
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name !== 'runtime' && !entry.name.startsWith('.')) {
        await walk(join(dir, entry.name), depth + 1);
      }
    }
  }

  await walk(absoluteRoot, 0);
  return results;
}

/** Validate character.json files and their skin references. */
export async function validateCharacterFile(characterPath: string): Promise<ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  const absolute = resolve(characterPath);
  const dir = dirname(absolute);
  try {
    const character = CharacterSchema.parse(JSON.parse(await readFile(absolute, 'utf8')));
    for (const skin of character.skins) {
      const skinPath = resolve(dir, skin.path);
      if (!(await exists(skinPath))) {
        issues.push({
          severity: 'error',
          code: 'skin.missing',
          message: `skin "${skin.id}" not found at ${relative(dir, skinPath)}`,
          file: absolute,
        });
      }
    }
    if (!character.skins.some((skin) => skin.default)) {
      issues.push({
        severity: 'warning',
        code: 'skin.default',
        message: 'no skin is marked as default; the first skin will be used',
        file: absolute,
      });
    }
  } catch (error) {
    issues.push({
      severity: 'error',
      code: 'character.invalid',
      message: (error as Error).message,
      file: absolute,
    });
  }
  return issues;
}
