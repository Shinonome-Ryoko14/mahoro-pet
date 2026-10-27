import { describe, expect, it } from 'vitest';
import { parseMoc3 } from '../src/moc3.js';
import { modelFolderToId, motionBaseName, motionVariant } from '../src/scan.js';

function buildMoc3(): ArrayBuffer {
  const size = 0x40 + 160 * 4 + 4096;
  const buffer = new ArrayBuffer(size);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  bytes.set([0x4d, 0x4f, 0x43, 0x33], 0); // MOC3
  bytes[4] = 5;
  bytes[5] = 0;
  const sot = 0x40;
  const countOffset = 0x800;
  const canvasOffset = 0x900;
  const paramIdsOffset = 0xa00;
  const paramMaxOffset = 0xb00;
  const paramMinOffset = 0xc00;
  const paramDefaultOffset = 0xd00;
  const setSot = (index: number, value: number) => view.setUint32(sot + index * 4, value, true);
  setSot(0, countOffset);
  setSot(1, canvasOffset);
  setSot(50, paramIdsOffset);
  setSot(51, paramMaxOffset);
  setSot(52, paramMinOffset);
  setSot(53, paramDefaultOffset);

  const counts = [2, 3, 0, 0, 4, 3];
  counts.forEach((value, index) => view.setInt32(countOffset + index * 4, value, true));
  view.setFloat32(canvasOffset + 12, 6000, true);
  view.setFloat32(canvasOffset + 16, 9000, true);

  const ids = ['ParamAngleX', 'ParamEyeBallX', 'ParamMouthOpenY'];
  ids.forEach((id, index) => {
    const target = new Uint8Array(buffer, paramIdsOffset + index * 64, 64);
    target.set(new TextEncoder().encode(id));
    view.setFloat32(paramMaxOffset + index * 4, 30 + index, true);
    view.setFloat32(paramMinOffset + index * 4, -30 - index, true);
    view.setFloat32(paramDefaultOffset + index * 4, index, true);
  });
  return buffer;
}

describe('parseMoc3', () => {
  it('reads version, canvas, counts and parameters', () => {
    const moc = parseMoc3(buildMoc3());
    expect(moc.version).toBe(5);
    expect(moc.versionLabel).toBe('5.0+');
    expect(moc.canvas).toEqual({ width: 6000, height: 9000 });
    expect(moc.counts).toEqual({ parts: 2, deformers: 3, artMeshes: 4, parameters: 3 });
    expect(moc.parameters.map((parameter) => parameter.id)).toEqual([
      'ParamAngleX',
      'ParamEyeBallX',
      'ParamMouthOpenY',
    ]);
    expect(moc.parameters[0]).toEqual({ id: 'ParamAngleX', min: -30, max: 30, default: 0 });
  });

  it('rejects a file with a bad magic', () => {
    const buffer = buildMoc3();
    new Uint8Array(buffer)[0] = 0;
    expect(() => parseMoc3(buffer)).toThrow(/magic/);
  });
});

describe('model naming helpers', () => {
  it('infers character and skin from a Cubism export folder', () => {
    expect(modelFolderToId('adv_live2d_mahoro_019_casual_spring_01')).toEqual({
      characterId: 'mahoro',
      skinId: 'casual_spring',
    });
  });

  it('strips variant suffixes', () => {
    expect(motionBaseName('mtn_idle01_C')).toBe('mtn_idle01');
    expect(motionBaseName('mtn_check01_R2')).toBe('mtn_check01');
    expect(motionVariant('mtn_idle01_L')).toBe('L');
    expect(motionVariant('mtn_nod01')).toBeUndefined();
  });
});
