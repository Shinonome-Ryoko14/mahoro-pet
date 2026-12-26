// Rasterize UV triangles at texel centers. Interpolate the neutral pose to
// sample clothing in a shared 800 x 1600 design plane across mesh seams.
export function project(d, atlas, sheet, save, prefix, select) {
  for (const [index, im] of atlas.entries()) {
    const g = sheet(im.width, im.height),
      w = im.width,
      h = im.height;
    g.drawImage(im, 0, 0);
    const bm = g.getImageData(0, 0, w, h),
      pixels = bm.data,
      source = new Uint8ClampedArray(pixels);
    for (let i = 0; i < d.count; i++) {
      if (d.textureIndices[i] !== index) continue;
      const material = select(i);
      if (!material) continue;
      const uv = d.vertexUvs[i],
        v = d.vertexPositions[i],
        tri = d.indices[i];
      const a = (k) => uv[2 * k] * w - 0.5,
        b = (k) => (1 - uv[2 * k + 1]) * h - 0.5;
      for (let j = 0; j < tri.length; j += 3) {
        let p = tri[j],
          q = tri[j + 1],
          r = tri[j + 2];
        let ax = a(p),
          ay = b(p),
          bx = a(q),
          by = b(q),
          cx = a(r),
          cy = b(r);
        let div = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(div) < 1e-5) continue;
        let x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
          x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))),
          y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
          y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            let u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / div,
              z = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / div;
            if (u < -0.00001 || z < -0.00001 || u + z > 1.00001) continue;
            let k = 4 * (w * y + x),
              alpha = source[k + 3];
            if (!alpha) continue;
            if (material === true) {
              pixels[k + 3] = 0;
              continue;
            }
            let xx = 400 + 1066.66667 * (v[2 * p] * (1 - u - z) + v[2 * q] * u + v[2 * r] * z);
            let yy =
              800 - 1066.66667 * (v[2 * p + 1] * (1 - u - z) + v[2 * q + 1] * u + v[2 * r + 1] * z);
            const lum = source[k] * 0.3 + source[k + 1] * 0.59 + source[k + 2] * 0.11;
            material(pixels, source, k, alpha, xx, yy, lum);
          }
      }
    }
    g.putImageData(bm, 0, 0);
    save(prefix + index, g.canvas);
  }
}
