import { expect, it } from 'vitest';
import { attachWardrobe } from '../src/live2d/wardrobe.js';

// Synthetic anchors let us move just the waist without an exported model or GPU.
function rig(cloth: boolean, pivot = 0) {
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
  return { anchors, frame, wardrobe, renderer, original };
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
