import { project } from './project.js';
import { textile } from './strawberry-fabric.js';
export function bake(d, atlas, sheet, save) {
  const sleevePattern = textile(sheet, 'sleeve'),
    knit = textile(sheet, 'knit'),
    skirt = textile(sheet, 'skirt'),
    socks = textile(sheet, 'socks');
  save('clip', textile(sheet, 'clip'));
  const { hide, cuff, arm, body } = childMeshes;
  project(d, atlas, sheet, save, 'knit', (i) => {
    const hidden = hide.includes(i),
      sleeve = arm.includes(i),
      bodice = body.includes(i);
    const dress = i === 188 || i === 189,
      sock = i === 155 || i === 162,
      rib = cuff.includes(i) || i === 173;
    if (!hidden && !sleeve && !bodice && !dress && !rib && !sock && ![330, 331, 153].includes(i))
      return;

    if (hidden) return true;
    return (pixels, _source, k, _alpha, xx, yy, lum) => {
      let col;
      if ([330, 331, 153].includes(i)) {
        col = [224, 65, 87].map((v) => v * (0.5 + (0.5 * lum) / 245));
      } else if (rib) {
        let z =
          i === 173
            ? yy - 766
            : yy - 890 + (xx < 400 ? -1 : 1) * (xx < 400 ? xx - 250 : xx - 550) * 0.29;
        let shadow = i === 173 ? 0.32 + (0.68 * lum) / 178 : 0.77 + (0.23 * lum) / 224;
        let cord = 0.94 + 0.06 * Math.cos((i === 173 ? xx : xx + yy * 0.24) * 1.46);
        col = ((z > 5 && z < 9) || (z > 13 && z < 15) ? [255, 235, 206] : [209, 65, 83]).map(
          (w) => w * shadow * cord,
        );
      } else {
        const pattern = dress ? skirt : sock ? socks : sleeve ? sleevePattern : knit;
        const sample = (Math.floor((yy - 300) * 2.5) * 1200 + Math.floor((xx - 160) * 2.5)) * 4;
        if (!pattern[sample + 3]) return;
        let shade = 1;
        if (sock) shade = 0.63 + 0.37 * Math.min(1.05, lum / 59);
        else if (dress) shade = 0.88 + 0.13 * Math.min(1, lum / 195);
        else if (sleeve || i === 187 || i === 183 || i === 184 || i === 193)
          shade = 0.63 + 0.38 * Math.min(1, lum / 198);
        else shade = 0.35 + 0.65 * Math.min(1, lum / 190);
        if (i === 193) shade = 0.97;
        if (sleeve) {
          const axis = 315 - (yy - 640) * 0.255;
          const mid = xx < 400 ? axis : 800 - axis;
          shade *= 0.99 - 0.16 * Math.min(1, ((xx - mid) / 29) ** 2);
          if (lum < 70) shade *= 0.74;
        }
        if (bodice && lum < 90) shade *= 0.82;
        col = [0, 1, 2].map((n) => pattern[sample + n] * shade);
      }
      for (let t = 0; t < 3; t++) pixels[k + t] = col[t];
    };
  });
}

const hide = [
  169, 170, 171, 172, 174, 175, 177, 179, 181, 182, 185, 186, 190, 191, 199, 205, 343, 344, 345,
  196, 211, 215, 203,
];
const cuff = [197, 204, 208, 209, 212, 213, 216, 217],
  arm = [194, 195, 198, 201, 202, 207, 210, 214];
const body = [176, 178, 180, 183, 184, 187, 193];
export const childMeshes = { hide, cuff, arm, body };
