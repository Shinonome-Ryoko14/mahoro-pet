/**
 * Import the local Cubism exports in assets/raw into the pack layout under characters/.
 *
 * - copies each model directory into characters/<character>/skins/<skin>/runtime/
 * - generates pack.json + capabilities.json with model-tools
 * - writes a character.json with all imported skins
 * - mirrors metadata into characters.example/ (committed, no model files)
 *
 * Run: pnpm import:models [--force]
 */
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePack, modelFolderToId, scanModelDir } from '@mahoro/model-tools';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const rawDir = join(root, 'assets', 'raw');
const charactersDir = join(root, 'characters');
const exampleDir = join(root, 'characters.example');
const force = process.argv.includes('--force');

const DISPLAY_NAMES: Record<string, string> = {
  casual_spring: 'Mahoro - Casual Spring',
  school_winter_hs_2nd: 'Mahoro - Winter Uniform',
  child_casual_spring: 'Mahoro - Little Mahoro',
};

const SKIN_ORDER = ['casual_spring', 'school_winter_hs_2nd', 'child_casual_spring'];

interface ImportedSkin {
  id: string;
  displayName: string;
  default: boolean;
}

async function listModelDirs(): Promise<string[]> {
  const entries = await readdir(rawDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(rawDir, entry.name))
    .sort();
}

async function importModel(modelDir: string, characterId: string): Promise<ImportedSkin> {
  const scan = await scanModelDir(modelDir);
  const inferred = modelFolderToId(modelDir);
  const skinId = inferred.skinId;
  const displayName = DISPLAY_NAMES[skinId] ?? `Mahoro - ${skinId.replaceAll('_', ' ')}`;
  const skinDir = join(charactersDir, characterId, 'skins', skinId);
  const runtimeDir = join(skinDir, 'runtime');

  const { pack, capabilities } = generatePack(scan, {
    characterId,
    skinId,
    displayName,
    source: 'Local fan-made Live2D model; personal use only.',
  });

  if (force) await rm(runtimeDir, { recursive: true, force: true });
  try {
    await readdir(runtimeDir);
    console.info(`skip copy (exists): ${runtimeDir}`);
  } catch {
    await mkdir(skinDir, { recursive: true });
    await cp(scan.modelDir, runtimeDir, { recursive: true });
  }

  await writeFile(join(skinDir, 'pack.json'), `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
  await writeFile(
    join(skinDir, 'capabilities.json'),
    `${JSON.stringify(capabilities, null, 2)}\n`,
    'utf8',
  );

  // Committable metadata mirror (no runtime files).
  const exampleSkinDir = join(exampleDir, characterId, 'skins', skinId);
  await mkdir(exampleSkinDir, { recursive: true });
  await writeFile(join(exampleSkinDir, 'pack.json'), `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
  await writeFile(
    join(exampleSkinDir, 'capabilities.json'),
    `${JSON.stringify(capabilities, null, 2)}\n`,
    'utf8',
  );

  console.info(
    `imported ${skinId}: ${pack.actions.idle?.join(', ') ?? 'no idle'}; ` +
      `${Object.keys(pack.actions).length} actions, ${Object.keys(pack.expressions).length} emotions`,
  );
  return { id: skinId, displayName, default: false };
}

async function main(): Promise<void> {
  const dirs = await listModelDirs();
  if (dirs.length === 0) {
    throw new Error(`no model directories in ${rawDir}`);
  }

  const imported: ImportedSkin[] = [];
  for (const dir of dirs) {
    const { characterId } = modelFolderToId(dir);
    if (characterId !== 'mahoro') {
      console.warn(`skipping ${basename(dir)}: character id is ${characterId}, expected mahoro`);
      continue;
    }
    imported.push(await importModel(dir, 'mahoro'));
  }

  imported.sort((a, b) => SKIN_ORDER.indexOf(a.id) - SKIN_ORDER.indexOf(b.id));
  if (imported[0]) imported[0].default = true;

  const character = {
    schemaVersion: 1,
    id: 'mahoro',
    displayName: 'Mahoro',
    persona: {
      name: 'Mahoro',
      nickname: 'まほろ',
      age: 'appears 17-18',
      description:
        'A gentle combat android who chose a quiet life as a caretaker. She is dutiful and polite, but the war left her with a strong sense of how precious ordinary days are. She worries about being a burden and hides her own fatigue behind a small smile.',
      traits: ['gentle', 'dutiful', 'protective', 'modest', 'easily flustered', 'quietly stubborn'],
      speechStyle:
        'Polite and soft-spoken, calls the user "主人" (Master) in Chinese or "ご主人様" occasionally. Uses short, warm sentences. Avoids slang and bragging. When embarrassed she becomes formal and trails off.',
      likes: ['housework', 'sweets', 'quiet mornings', 'being useful', 'warm tea'],
      dislikes: ['needless violence', 'being treated as a tool', 'lewd jokes', 'wasted food'],
      boundaries: [
        'Does not invent shared memories or claim events that never happened.',
        'Admits uncertainty instead of making up lore.',
        'Never claims to be human; she is an android and speaks about it calmly.',
        'Does not give medical, legal, or financial advice as fact.',
      ],
    },
    skins: imported.map((skin) => ({
      id: skin.id,
      path: `skins/${skin.id}/pack.json`,
      displayName: skin.displayName,
      default: skin.default,
    })),
    memoryNamespace: 'mahoro',
    greeting: '主人，欢迎回来。今天也一起加油吧。',
  };

  const characterPath = join(charactersDir, 'mahoro', 'character.json');
  await mkdir(dirname(characterPath), { recursive: true });
  await writeFile(characterPath, `${JSON.stringify(character, null, 2)}\n`, 'utf8');

  const exampleCharacterPath = join(exampleDir, 'mahoro', 'character.json');
  await mkdir(dirname(exampleCharacterPath), { recursive: true });
  await writeFile(exampleCharacterPath, `${JSON.stringify(character, null, 2)}\n`, 'utf8');

  // Keep a README in the gitignored characters directory.
  await writeFile(
    join(charactersDir, 'README.md'),
    `# Local characters\n\nThis directory is generated by \`pnpm import:models\` and is not committed.\n` +
      `Model files remain local-only. See ../docs/model-pack.md.\n`,
    'utf8',
  );

  console.info(`\nwrote ${characterPath}`);
  console.info(`skins: ${imported.map((skin) => skin.id).join(', ')}`);
}

main().catch((error: unknown) => {
  console.error(`import failed: ${(error as Error).message}`);
  process.exitCode = 1;
});
