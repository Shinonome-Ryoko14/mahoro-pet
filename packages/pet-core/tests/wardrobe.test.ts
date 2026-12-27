import { expect, it } from 'vitest';
import { attachWardrobe } from '../src/live2d/wardrobe.js';

// Synthetic anchors let us move just the waist without an exported model or GPU.
function rig(cloth: boolean, pivot = 0, options: Record<string, unknown> = {}) {
  const anchors = new Float32Array([-0.5, 0, 0.5, 0, 0, 0]);
  const model = {
    getDrawableCount: () => 1,
    getDrawableId: () => ({ getString: () => 'belt' }),
    getDrawableVertexCount: () => 3,
    getDrawableVertices: () => anchors,
    getDrawableDynamicFlagIsVisible: () => true,
  };
  let vertices = new Float32Array(0);
  const original = (index: number) => {
    expect(index).toBe(0);
  };
  const renderer = {
    drawDrawable: original,
    setIsCulling: () => {},
    drawMeshWebGL: (mesh: typeof model) => {
      vertices = new Float32Array(mesh.getDrawableVertices());
    },
  };
  const spec = {
    after: 'belt',
    left: ['belt', 0],
    right: ['belt', 1],
    center: ['belt', 2],
    texture: 2,
    width: 1,
    height: 2,
    pivot,
    parallax: 0.5,
    cloth,
    ...options,
  };
  type Args = Parameters<typeof attachWardrobe>;
  const wardrobe = attachWardrobe(
    model as unknown as Args[0],
    renderer as unknown as Args[1],
    [spec],
    new Set([2]),
  );
  const frame = (dt: number) => {
    wardrobe?.update(dt);
    renderer.drawDrawable(0);
    return { top: vertices[0]!, bottom: vertices.at(-2)! };
  };
  return { anchors, frame, wardrobe, renderer, original, positions: () => vertices };
}

it.each([15, 30, 60])('pins the waistband and lets the hem settle at %i FPS', (fps) => {
  const { anchors, frame } = rig(true);
  frame(1 / fps);
  for (let i = 0; i < anchors.length; i += 2) anchors[i] = anchors[i]! + 0.1;
  const turn = frame(1 / fps);
  expect(turn.top).toBeCloseTo(-0.4);
  expect(turn.bottom).toBeLessThan(0.55);
  let peak = turn.bottom;
  for (let i = 0; i < 2 * fps; i++) peak = Math.max(peak, frame(1 / fps).bottom);
  expect(peak).toBeGreaterThan(0.6);
  expect(frame(1 / fps).bottom).toBeCloseTo(0.6, 4);
});

it('preserves the rigid headpiece width and releases the draw hook', () => {
  const { anchors, frame, wardrobe, renderer, original } = rig(false);
  frame(1 / 30);
  anchors[0] = -0.32;
  anchors[1] = 0.3;
  anchors[2] = 0.32;
  anchors[3] = 0.3;
  const { top, bottom } = frame(1 / 30);
  expect(bottom - top).toBeCloseTo(1);
  wardrobe?.release();
  expect(renderer.drawDrawable).toBe(original);
});

it('ignores an invalid panel instead of changing the renderer', () => {
  const { renderer, original, wardrobe } = rig(true, 1);
  expect(wardrobe).toBeUndefined();
  expect(renderer.drawDrawable).toBe(original);
});

it('pins the ornament to the moving strand when only the temple turns', () => {
  const { anchors, frame, positions } = rig(false, 0.5, { fit: 'clip' });
  anchors.set([-0.32, 0, 0.32, 0, 0.12, 0.07]);
  frame(1 / 60);
  const v = positions();
  expect((v[0]! + v[6]!) / 2).toBeCloseTo(0.12);
  expect((v[1]! + v[7]!) / 2).toBeCloseTo(0.07);
  expect(v[2]! - v[0]!).toBeCloseTo(0.64);
});
it('binds the headband sides separately from the crown', () => {
  const { anchors, frame, positions } = rig(false, 0.5, {
    fit: 'band',
    front: [
      ['belt', 0],
      ['belt', 2],
      ['belt', 1],
    ],
  });
  anchors[4] = 0.13;
  frame(1 / 60);
  const v = positions();
  expect(v[0]).toBeCloseTo(-0.5);
  expect(v[28]).toBeCloseTo(0.13);
  expect(v[56]).toBeCloseTo(0.5);
});
it.each([10, 15, 30, 60])('keeps the sleeve hanging below a raised wrist at %i FPS', (fps) => {
  const { anchors, frame, positions } = rig(true, 0.1, { fit: 'sleeve' });
  for (let k = 0; k < fps * 3; k++) {
    const t = (k / fps) * Math.PI;
    anchors.set([
      -0.5 * Math.cos(t),
      0.5 * Math.sin(t),
      0.5 * Math.cos(t),
      -0.5 * Math.sin(t),
      1.5 * Math.sin(t),
      -1.5 * Math.cos(t),
    ]);
    frame(1 / fps);
    const v = positions();
    for (let j = 0; j < v.length; j += 2) {
      if (!Number.isFinite(v[j]! + v[j + 1]!)) throw Error('non-finite vertex');
      if (j % 34 && v[j]! <= v[j - 2]!) throw Error('inverted sleeve row');
    }
    expect(v.at(-17)).toBeLessThan(v[17]! - 1.7);
  }
});
it('skips broken hair and arm anchors', () => {
  expect(
    rig(false, 0, {
      fit: 'band',
      front: [
        ['belt', 0],
        ['belt', 1],
        ['missing', 2],
      ],
    }).wardrobe,
  ).toBeUndefined();
  expect(rig(true, 0, { fit: 'sleeve', behind: 'missing' }).wardrobe).toBeUndefined();
});
