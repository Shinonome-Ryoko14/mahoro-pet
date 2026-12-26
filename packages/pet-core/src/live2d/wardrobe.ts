import type { CubismModel } from '../vendor/cubism-framework/model/cubismmodel';
import type { CubismRenderer_WebGL } from '../vendor/cubism-framework/rendering/cubismrenderer_webgl';

type Point = [string, number];
// Optional MahoroLayers in a local .model3.json. Points are (ArtMesh ID, vertex).
// Width/height are relative to the neutral anchor span. Pivot is the vertical
// texture coordinate pinned to the line between left and right.
interface Layer {
  after: string;
  texture: number;
  left: Point;
  right: Point;
  center: Point;
  width: number;
  height: number;
  pivot: number;
  parallax: number;
  cloth?: boolean;
}

// A damped mass follows a moving support. Finite substeps keep the same response
// during idle rendering and high refresh rate pointer tracking.
class ClothSpring {
  private position: number | undefined;
  private velocity = 0;

  follow(target: number, dt: number, limit: number) {
    this.position ??= target;
    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += (86 * (target - this.position) - 10.5 * this.velocity) * h;
      this.position += this.velocity * h;
    }
    const lag = this.position - target;
    if (Math.abs(lag) > limit) {
      this.position = target + Math.sign(lag) * limit;
      this.velocity *= 0.5;
    }
    return this.position - target;
  }
}

// Use the same shader, opacity and draw order as the specified ArtMesh, but
// never write into the vertex arrays owned by the Cubism Core.
function panel(model: CubismModel, layer: Layer) {
  const cols = layer.cloth ? 16 : 1;
  const rows = layer.cloth ? 28 : 1;
  const vertices = new Float32Array((cols + 1) * (rows + 1) * 2);
  const uv = new Float32Array(vertices.length);
  const triangles: number[] = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= cols; x++) {
      const a = y * (cols + 1) + x;
      const b = a + cols + 1;
      uv[2 * a] = x / cols;
      uv[2 * a + 1] = 1 - y / rows;
      if (x < cols && y < rows) triangles.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const indices = new Uint16Array(triangles);
  const overlay: CubismModel = Object.create(model);
  overlay.getDrawableVertices = () => vertices;
  overlay.getDrawableVertexUvs = () => uv;
  overlay.getDrawableVertexIndices = () => indices;
  overlay.getDrawableVertexIndexCount = () => indices.length;
  overlay.getDrawableTextureIndex = () => layer.texture;
  return { overlay, vertices, uv };
}

export function attachWardrobe(
  model: CubismModel,
  renderer: CubismRenderer_WebGL,
  specs: unknown,
  textures: Set<number>,
) {
  if (!Array.isArray(specs) || !specs.length) return;
  const ids = new Map<string, number>();
  for (let i = 0; i < model.getDrawableCount(); i++) ids.set(model.getDrawableId(i).getString(), i);
  function readAnchor(point: Point) {
    if (!Array.isArray(point)) return;
    const [name, offset] = point;
    const id = ids.get(name);
    if (
      id === undefined ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset >= model.getDrawableVertexCount(id)
    )
      return;
    return (axis: number) => model.getDrawableVertices(id)[offset * 2 + axis]!;
  }
  const updates: ((dt: number) => void)[] = [];
  const overlays = new Map<number, CubismModel>();
  for (const layer of specs as Layer[]) {
    if (!layer || !textures.has(layer.texture)) continue;
    const index = ids.get(layer.after);
    const left = readAnchor(layer.left),
      right = readAnchor(layer.right),
      center = readAnchor(layer.center);
    if (index === undefined || !left || !right || !center || overlays.has(index)) continue;
    if (
      ![layer.width, layer.height, layer.pivot, layer.parallax].every(Number.isFinite) ||
      layer.width <= 0 ||
      layer.height <= 0 ||
      layer.width > 8 ||
      layer.height > 8 ||
      Math.abs(layer.parallax) > 1 ||
      layer.pivot < 0 ||
      layer.pivot >= 1
    )
      continue;
    const restWidth = Math.hypot(right(0) - left(0), right(1) - left(1));
    if (restWidth < 1e-6) continue;
    const { vertices, uv, overlay } = panel(model, layer);
    overlays.set(index, overlay);
    const xSpring = new ClothSpring(),
      ySpring = new ClothSpring();
    updates.push((dt) => {
      const dx = right(0) - left(0),
        dy = right(1) - left(1);
      const width = Math.max(1e-6, Math.hypot(dx, dy));
      const cos = dx / width,
        sin = dy / width;
      const span = layer.cloth
        ? restWidth * Math.max(0.9, Math.min(1.08, width / restWidth))
        : restWidth;
      const midX = (left(0) + right(0)) / 2,
        midY = (left(1) + right(1)) / 2;
      const offset = (center(0) - midX) * cos + (center(1) - midY) * sin;
      const shift = Math.max(-0.12, Math.min(0.12, offset / restWidth)) * layer.parallax;
      const drop = restWidth * layer.height;
      const start = layer.pivot;
      const free = layer.cloth ? (1 - start) * drop : 0;
      const sway = layer.cloth
        ? xSpring.follow(midX + shift * span + sin * free, dt, restWidth * 0.126)
        : 0;
      const lift = layer.cloth ? ySpring.follow(midY - cos * free, dt, restWidth * 0.045) : 0;
      for (let j = 0; j < vertices.length; j += 2) {
        const u = uv[j]! - 0.5,
          v = 1 - uv[j + 1]!;
        const t = Math.max(0, (v - start) / (1 - start));
        const fall = t * t * (1.7 - 0.7 * t);
        // Keep belt edges aligned with the hips as the buckle turns with the torso.
        const turn = layer.cloth ? Math.min(1, t * 6 + Math.max(0, 1 - Math.abs(u) * 3.4)) : 1;
        const x = (u * layer.width + shift * turn) * span;
        const angle = sin * (layer.cloth ? 1 - 0.74 * fall : 1);
        const y = (v - start) * drop;
        vertices[j] = midX + x * cos + y * angle + sway * fall;
        vertices[j + 1] =
          midY + x * angle - y * cos + fall * (lift + Math.abs(sway) * 0.15 + sway * u * 0.46);
      }
    });
  }
  if (!updates.length) return;
  const draw = renderer.drawDrawable;
  renderer.drawDrawable = function (index, fbo) {
    draw.call(this, index, fbo);
    const mesh = overlays.get(index);
    if (mesh && model.getDrawableDynamicFlagIsVisible(index)) {
      this.setIsCulling(false);
      this.drawMeshWebGL(mesh, index);
    }
  };
  return {
    update(dt: number) {
      for (const update of updates) update(dt);
    },
    release() {
      renderer.drawDrawable = draw;
    },
  };
}
