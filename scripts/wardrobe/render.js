/* global Live2DCubismCore, document, window, Image, URL, fetch */
import { sew } from './seasonal.js';
import { bake as maid } from './daisy.js';
import { bake as knit } from './strawberry.js';

function sheet(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}

window.render = async ({ id, base, count, firstMesh }) => {
  const root = new URL('../../characters/mahoro/skins/' + base + '/', window.location.href);
  const pack = await (await fetch(new URL('pack.json', root))).json();
  const url = new URL(pack.model, root);
  const { FileReferences: refs } = await (await fetch(url)).json();
  const data = await (await fetch(new URL(refs.Moc, url))).arrayBuffer();
  const moc = Live2DCubismCore.Moc.fromArrayBuffer(data);
  const model = Live2DCubismCore.Model.fromMoc(moc);
  try {
    const d = model.drawables;
    if (d.count !== count || d.ids[0] !== firstMesh || refs.Textures.length !== 2) {
      throw Error('Unsupported mesh layout for ' + base);
    }
    const atlas = await Promise.all(
      refs.Textures.map(async (file) => {
        const image = new Image();
        image.src = new URL(file, url).href;
        await image.decode();
        return image;
      }),
    );
    const images = {};
    const bake = { daisy_maid: maid, strawberry_knit: knit }[id] ?? sew(id);
    bake(d, atlas, sheet, (name, canvas) => {
      images[name] = canvas.toDataURL().split(',')[1];
    });
    return images;
  } finally {
    model.release();
    moc._release();
  }
};
