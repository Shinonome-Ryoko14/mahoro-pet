import { project } from './project.js';
import { textile } from './daisy-fabric.js';
export function bake(d, atlas, sheet, save) {
  const swatch = textile(sheet);
  save('apron', textile(sheet, 'apron'));
  save('crown', textile(sheet, 'crown'));
  const { hide, sleeves, shirt } = adultMeshes;
  project(d, atlas, sheet, save, 'dress', (i) => {
    const hidden = hide.includes(i),
      sleeve = sleeves.includes(i),
      bodice = shirt.includes(i),
      skirt = i >= 133 && i <= 149;
    if (!hidden && !sleeve && !bodice && !skirt) return;

    if (hidden) return true;
    return (pixels, source, k, alpha, xx, yy, lum) => {
      let sample = (Math.floor(4 * (yy - 200)) * 1600 + Math.floor(4 * (xx - 200))) * 4;
      if (sleeve) {
        const base = 21 + Math.pow(lum / 255, 6) * 46;
        pixels[k] = base;
        pixels[k + 1] = base - 1;
        pixels[k + 2] = base + 10;
        return;
      }
      if (
        (i === 105 || i === 108 || i === 112 || i === 113 || i === 164 || i === 165) &&
        yy > 687
      ) {
        pixels[k + 3] = 0;
        return;
      }
      if ((i === 105 || i === 108) && yy > 658) {
        const edge = 92 - 0.26 * (yy - 658) - 0.008 * (yy - 658) ** 2;
        const vis = Math.min(1, Math.max(0, edge - Math.abs(xx - 400) + 3));
        pixels[k + 3] = alpha * vis;
      }
      if (!swatch[sample + 3]) return;
      if (skirt && yy < 704) {
        pixels[k] = 53;
        pixels[k + 1] = 50;
        pixels[k + 2] = 63;
        return;
      }
      let shadow = 1;
      if (skirt) {
        if (i >= 135 && i <= 144) {
          pixels[k + 3] = Math.min(255, alpha * 3.9);
          shadow = 0.94 + 0.06 * Math.min(1, lum / 212);
        } else shadow = 0.83 + 0.18 * Math.min(1, lum / 215);
      }
      if (bodice && i !== 111 && i !== 94 && i !== 95) shadow = 0.91 + 0.09 * (lum / 255) ** 2;
      if ((i === 112 || i === 113) && yy > 500) {
        pixels[k + 3] = 0;
        return;
      }
      let mix = swatch[sample + 3] / 255;
      for (let t = 0; t < 3; t++)
        pixels[k + t] = source[k + t] * (1 - mix) + swatch[sample + t] * shadow * mix;
    };
  });
}

const hide = [
  45, 46, 96, 97, 98, 99, 100, 101, 102, 103, 104, 106, 107, 109, 110, 115, 116, 117, 118, 120, 121,
  127, 128, 130, 131, 132, 151, 152, 153, 154,
];
const sleeves = [114, 119, 123, 124, 125, 155, 156, 157, 160, 161];
const shirt = [94, 95, 105, 108, 111, 112, 113, 162, 163, 164, 165];
export const adultMeshes = { hide, sleeves, shirt };
