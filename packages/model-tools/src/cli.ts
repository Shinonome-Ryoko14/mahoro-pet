#!/usr/bin/env node
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { generateCharacter, generatePack } from './generate.js';
import { modelFolderToId, scanModelDir } from './scan.js';
import {
  validateCharacterFile,
  validateCharactersDir,
  validatePackFile,
  type ValidationIssue,
} from './validate.js';

const USAGE = `mahoro-models <command> [options]

Commands:
  scan <modelDir> [--json]
      Analyse a Cubism model directory and print a summary.

  generate <modelDir> <outDir> [options]
      Generate pack.json + capabilities.json in <outDir>.
      --character <id>    character id (default: inferred from folder)
      --skin <id>         skin id (default: inferred from folder)
      --name <name>       display name (default: <character> - <skin>)
      --copy-runtime      copy the whole model directory into <outDir>/runtime
      --force             overwrite an existing runtime directory
      --source <text>     provenance note for pack.json
      --character-file    also generate character.json in the character root
                          (two levels above <outDir>: characters/<id>/character.json)

  validate <path> [--json]
      Validate a pack.json, a pack directory, or a characters directory.

  character <character.json> [--json]
      Validate a character manifest and its skin references.

Exit code is 1 when any error is found.
`;

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

function summarizeIssues(issues: ValidationIssue[]): void {
  for (const issue of issues) {
    const tag = issue.severity === 'error' ? 'ERROR' : 'WARN ';
    log(`${tag} ${issue.code}${issue.file ? ` [${issue.file}]` : ''}: ${issue.message}`);
  }
}

async function commandScan(modelDir: string, asJson: boolean): Promise<number> {
  const scan = await scanModelDir(modelDir);
  const summary = {
    modelDir: scan.modelDir,
    modelFile: scan.modelFile,
    moc3Version: scan.moc.version,
    moc3VersionLabel: scan.moc.versionLabel,
    canvas: scan.moc.canvas,
    counts: scan.moc.counts,
    parameterCount: scan.moc.parameters.length,
    textureCount: scan.textures.length,
    textures: scan.textures.map((texture) => ({
      file: texture.file,
      format: texture.format,
      width: texture.width,
      height: texture.height,
    })),
    motionGroups: scan.motionGroups.length,
    motionCount: scan.motionGroups.reduce((sum, group) => sum + group.files.length, 0),
    expressions: scan.expressions.length,
    physics: scan.physics,
    pose: scan.pose,
    warnings: scan.warnings,
  };
  if (asJson) {
    log(JSON.stringify(summary, null, 2));
  } else {
    log(`Model:        ${scan.modelFile}`);
    log(`MOC3:          v${scan.moc.version} (${scan.moc.versionLabel})`);
    log(`Canvas:        ${scan.moc.canvas.width}x${scan.moc.canvas.height}`);
    log(
      `Counts:        ${scan.moc.counts.parts} parts, ${scan.moc.counts.artMeshes} art meshes, ${scan.moc.counts.parameters} parameters`,
    );
    log(
      `Textures:      ${scan.textures.map((texture) => `${texture.file} (${texture.format} ${texture.width ?? '?'}x${texture.height ?? '?'})`).join(', ')}`,
    );
    log(`Motions:       ${scan.motionGroups.length} groups / ${summary.motionCount} files`);
    log(`Expressions:   ${scan.expressions.length}`);
    log(`Physics:       ${scan.physics ? `${scan.physics.groups} groups` : 'none'}`);
    for (const warning of scan.warnings) log(`WARN ${warning.code}: ${warning.message}`);
  }
  return 0;
}

async function commandGenerate(
  modelDir: string,
  outDir: string,
  options: {
    character?: string;
    skin?: string;
    name?: string;
    copyRuntime: boolean;
    force: boolean;
    source?: string;
    characterFile: boolean;
  },
): Promise<number> {
  const scan = await scanModelDir(modelDir);
  const inferred = modelFolderToId(scan.modelDir);
  const characterId = options.character ?? inferred.characterId;
  const skinId = options.skin ?? inferred.skinId;
  const displayName = options.name ?? `${characterId} - ${skinId.replaceAll('_', ' ')}`;
  const { pack, capabilities } = generatePack(scan, {
    characterId,
    skinId,
    displayName,
    ...(options.source ? { source: options.source } : {}),
  });

  const target = resolve(outDir);
  await mkdir(target, { recursive: true });
  await writeFile(join(target, 'pack.json'), `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
  await writeFile(
    join(target, 'capabilities.json'),
    `${JSON.stringify(capabilities, null, 2)}\n`,
    'utf8',
  );

  if (options.copyRuntime) {
    const runtimeTarget = join(target, 'runtime');
    if (options.force) await rm(runtimeTarget, { recursive: true, force: true });
    await cp(scan.modelDir, runtimeTarget, { recursive: true, force: true });
  }

  if (options.characterFile) {
    const characterRoot = resolve(target, '../..');
    const characterPath = join(characterRoot, 'character.json');
    try {
      const existing = (await readFile(characterPath, 'utf8')).trim();
      if (existing.length > 0) {
        log(`keep existing ${characterPath}`);
      }
    } catch {
      const character = generateCharacter(characterId, characterId, [
        { id: skinId, displayName, default: true },
      ]);
      await writeFile(characterPath, `${JSON.stringify(character, null, 2)}\n`, 'utf8');
      log(`wrote ${characterPath}`);
    }
  }

  log(`wrote ${join(target, 'pack.json')}`);
  log(`wrote ${join(target, 'capabilities.json')}`);
  if (options.copyRuntime) log(`copied runtime -> ${join(target, 'runtime')}`);
  for (const warning of capabilities.warnings) log(`WARN ${warning}`);
  return 0;
}

async function commandValidate(path: string, asJson: boolean): Promise<number> {
  const target = resolve(path);
  let results;
  const fileName = target.split('/').pop();
  if (fileName === 'character.json') {
    return commandCharacter(target, asJson);
  }
  if (fileName === 'pack.json' || fileName?.endsWith('.json')) {
    results = [await validatePackFile(target)];
  } else {
    try {
      const raw = JSON.parse(await readFile(target, 'utf8')) as { model?: unknown };
      results = raw.model ? [await validatePackFile(target)] : await validateCharactersDir(target);
    } catch {
      results = await validateCharactersDir(target);
    }
  }

  const issues = results.flatMap((result) => result.issues);
  const errors = issues.filter((issue) => issue.severity === 'error');
  if (asJson) {
    log(JSON.stringify({ results, errors: errors.length }, null, 2));
  } else {
    for (const result of results) {
      log(`\n${result.packPath}`);
      summarizeIssues(result.issues);
      if (result.issues.length === 0) log('  OK');
    }
    log(`\n${results.length} pack(s), ${errors.length} error(s)`);
  }
  return errors.length > 0 ? 1 : 0;
}

async function commandCharacter(characterPath: string, asJson: boolean): Promise<number> {
  const issues = await validateCharacterFile(characterPath);
  if (asJson) log(JSON.stringify(issues, null, 2));
  else summarizeIssues(issues);
  return issues.some((issue) => issue.severity === 'error') ? 1 : 0;
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    log(USAGE);
    return command ? 0 : 1;
  }

  if (command === 'scan') {
    const { values, positionals } = parseArgs({
      args: rest,
      options: { json: { type: 'boolean', default: false } },
      allowPositionals: true,
    });
    const dir = positionals[0];
    if (!dir) throw new Error('scan requires a model directory');
    return commandScan(dir, values.json);
  }

  if (command === 'generate') {
    const { values, positionals } = parseArgs({
      args: rest,
      options: {
        character: { type: 'string' },
        skin: { type: 'string' },
        name: { type: 'string' },
        source: { type: 'string' },
        'copy-runtime': { type: 'boolean', default: false },
        force: { type: 'boolean', default: false },
        'character-file': { type: 'boolean', default: false },
      },
      allowPositionals: true,
    });
    const [modelDir, outDir] = positionals;
    if (!modelDir || !outDir) throw new Error('generate requires <modelDir> <outDir>');
    return commandGenerate(modelDir, outDir, {
      ...(values.character ? { character: values.character } : {}),
      ...(values.skin ? { skin: values.skin } : {}),
      ...(values.name ? { name: values.name } : {}),
      ...(values.source ? { source: values.source } : {}),
      copyRuntime: values['copy-runtime'],
      force: values.force,
      characterFile: values['character-file'],
    });
  }

  if (command === 'validate') {
    const { values, positionals } = parseArgs({
      args: rest,
      options: { json: { type: 'boolean', default: false } },
      allowPositionals: true,
    });
    const target = positionals[0];
    if (!target) throw new Error('validate requires a path');
    return commandValidate(target, values.json);
  }

  if (command === 'character') {
    const { values, positionals } = parseArgs({
      args: rest,
      options: { json: { type: 'boolean', default: false } },
      allowPositionals: true,
    });
    const target = positionals[0];
    if (!target) throw new Error('character requires a character.json path');
    return commandCharacter(target, values.json);
  }

  log(USAGE);
  return 1;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(`fatal: ${(error as Error).message}`);
    process.exitCode = 1;
  });

export {};
