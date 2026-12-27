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
  behind?: string;
  fit?: 'clip' | 'band' | 'sleeve';
  front?: [Point, Point, Point];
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
  const cols = layer.fit === 'band' ? 28 : layer.cloth ? 16 : 1;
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

type Anchor = (axis: number) => number;
const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

// Suspend the panel between the elbow seam and the cuff. The upper edge follows
// the forearm, while the lower rows hang in world space, even when the arm folds.
function hangSleeve(
  layer: Layer,
  panelMesh: ReturnType<typeof panel>,
  left: Anchor,
  right: Anchor,
  cuff: Anchor,
  span: number,
) {
  const { vertices, uv } = panelMesh;
  const sway = new ClothSpring(),
    lift = new ClothSpring();
  return (dt: number) => {
    const elbowX = (left(0) + right(0)) / 2,
      elbowY = (left(1) + right(1)) / 2;
    const dx = clamp(cuff(0) - elbowX, -2 * span, 2 * span);
    const dy = clamp(cuff(1) - elbowY, -2 * span, 2 * span);
    const x = elbowX + 0.34 * dx,
      y = elbowY + 0.4 * dy;
    const reach = Math.abs(dx) / span;
    // No atan2 or mirrored basis at a vertical forearm. Keep the panel right side up.
    const slope = clamp((dx * dy) / (dx * dx + span * span * 0.8), -0.67, 0.67);
    const width = span * layer.width;
    const depth = span * layer.height;
    const lag = sway.follow(x, dt, span * 0.24);
    const bounce = lift.follow(y, dt, span * 0.065);
    for (let j = 0; j < vertices.length; j += 2) {
      const u = uv[j]! - 0.5,
        v = 1 - uv[j + 1]!;
      const fall = v * v * (3 - 2 * v);
      const across = u * width * (0.86 + reach * (0.52 - 0.36 * fall));
      vertices[j] = x + across + lag * fall;
      vertices[j + 1] =
        y -
        (v - layer.pivot) * depth +
        across * slope * (1 - fall) +
        fall * (bounce + lag * u * 0.22);
    }
  };
}

// Fit a curved band between both temples and the hair part. The rear silhouette
// stays almost fixed during yaw while the fringe moves with the forehead.
function fitBand(
  layer: Layer,
  mesh: ReturnType<typeof panel>,
  back: Anchor[],
  front: Anchor[],
  span: number,
) {
  const { vertices, uv } = mesh;
  const pins = back.map(
    (p, i) => (axis: number) => p(axis) + (front[i]!(axis) - p(axis)) * layer.parallax,
  );
  return () => {
    const cx = pins[1]!(0),
      cy = pins[1]!(1);
    const lx = pins[0]!(0),
      ly = pins[0]!(1);
    const rx = pins[2]!(0),
      ry = pins[2]!(1);
    for (let j = 0; j < vertices.length; j += 2) {
      const u = (uv[j]! - 0.5) * layer.width * 2;
      const x = u < 0 ? cx + u * (cx - lx) : cx + u * (rx - cx);
      const bend = u * u * ((ly + ry) * 0.5 - cy + span * 0.27);
      const y = cy + u * (ry - ly) * 0.5 + bend;
      vertices[j] = x;
      vertices[j + 1] = y - (1 - uv[j + 1]! - layer.pivot) * span * layer.height;
    }
  };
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
  const underlays = new Map<number, number[]>();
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
    const mesh = panel(model, layer);
    const { vertices, uv, overlay } = mesh;
    if (layer.fit === 'band') {
      if (!Array.isArray(layer.front) || layer.front.length !== 3) continue;
      const front = layer.front.map(readAnchor);
      if (!front.every((p): p is Anchor => !!p)) continue;
      overlays.set(index, overlay);
      updates.push(fitBand(layer, mesh, [left, center, right], front, restWidth));
      continue;
    }
    overlays.set(index, overlay);
    if (layer.fit === 'sleeve') {
      const depth = layer.behind ? ids.get(layer.behind) : index;
      if (depth === undefined) {
        overlays.delete(index);
        continue;
      }
      underlays.set(depth, [...(underlays.get(depth) ?? []), index]);
      updates.push(hangSleeve(layer, mesh, left, right, center, restWidth));
      continue;
    }
    if (layer.fit === 'clip') {
      // Position the pin on the moving temple strand, never on the back of the head.
      updates.push(() => {
        const dx = right(0) - left(0),
          dy = right(1) - left(1);
        const span = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const scale = clamp(span / restWidth, 0.62, 1.06);
        for (let j = 0; j < vertices.length; j += 2) {
          const x = (uv[j]! - 0.5) * layer.width * restWidth * scale;
          const y = (uv[j + 1]! - 1 + layer.pivot) * layer.height * restWidth;
          vertices[j] = center(0) + x * Math.cos(angle) - y * Math.sin(angle);
          vertices[j + 1] = center(1) + x * Math.sin(angle) + y * Math.cos(angle);
        }
      });
      continue;
    }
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
  const paint = (index: number) => {
    const mesh = overlays.get(index);
    if (mesh && model.getDrawableDynamicFlagIsVisible(index)) {
      renderer.setIsCulling(false);
      renderer.drawMeshWebGL(mesh, index);
    }
  };
  // Some motions reorder the hands relative to the elbows. Put the hanging
  // cloth behind both, using the original upper arm for its opacity.
  const suspended = new Set([...underlays.values()].flat());
  renderer.drawDrawable = function (index, fbo) {
    const behind = underlays.get(index);
    if (behind) for (const sleeve of behind) paint(sleeve);
    draw.call(this, index, fbo);
    if (!suspended.has(index)) paint(index);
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
