import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generatePack } from '../src/generate.js';
import { modelFolderToId, scanModelDir } from '../src/scan.js';

const here = dirname(fileURLToPath(import.meta.url));
const rawDir = resolve(here, '../../../assets/raw');
const models = [
  'adv_live2d_mahoro_019_casual_spring_01',
  'adv_live2d_mahoro_019_school_winter_hs_2nd',
  'adv_live2d_mahoro_019_child_casual_spring_01',
];
const available = models.every((name) => existsSync(resolve(rawDir, name)));

describe.skipIf(!available)('real model integration', () => {
  for (const name of models) {
    it(`scans and generates a pack for ${name}`, async () => {
      const scan = await scanModelDir(resolve(rawDir, name));
      expect(scan.moc.version).toBe(5);
      expect(scan.moc.canvas).toEqual({ width: 6000, height: 9000 });
      expect(scan.moc.parameters.length).toBeGreaterThan(100);
      expect(scan.motionGroups.length).toBeGreaterThan(0);
      expect(scan.expressions.length).toBeGreaterThan(0);
      expect(scan.textures.every((texture) => texture.exists)).toBe(true);

      const inferred = modelFolderToId(scan.modelDir);
      const { pack, capabilities } = generatePack(scan, {
        characterId: inferred.characterId,
        skinId: inferred.skinId,
        displayName: name,
      });
      expect(pack.actions.idle?.length).toBeGreaterThan(0);
      expect(pack.expressions.happy?.length).toBeGreaterThan(0);
      expect(pack.expressions.neutral?.some((name) => name.includes('idle02'))).toBe(false);
      expect(pack.parameters.eyeX).toBe('ParamEyeBallX');
      expect(pack.parameters.headX).toBe('ParamAngleX');
      expect(capabilities.features.eyeFollow).toBe(true);
      expect(capabilities.moc3Version).toBe(5);
      if (name !== 'adv_live2d_mahoro_019_child_casual_spring_01') {
        expect(pack.ambientMotions.length).toBeGreaterThan(0);
      }
      expect(capabilities.warnings.some((warning) => warning.includes('idle.nonLooping'))).toBe(
        true,
      );
    });
  }

  it('reports the known Param10/11 issue on casual_spring', async () => {
    const scan = await scanModelDir(resolve(rawDir, models[0] as string));
    expect(scan.unknownMotionParameters).toEqual(expect.arrayContaining(['Param10', 'Param11']));
  });
});
