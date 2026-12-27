/* global Path2D */
import { foxMask } from './fox-mask.js';
import { dollDress } from './doll.js';
import { project } from './project.js';
import { adultMeshes } from './daisy.js';
import { childMeshes } from './strawberry.js';

// All coordinates on the pattern plane use the same neutral pose as project.js.
// Cut the robe, apron and hair pieces separately so their pivots stay on the rig.
export const sew = (id) => (d, atlas, sheet, save) => {
  const child = id === 'child_maid',
    night = id === 'moon_pajamas',
    plum = id === 'plum_kimono';
  const [dark, base, light, accent, trim] = child
    ? ['#171e3e', '#323656', '#536492', '#7ccadb', '#abcaf1']
    : plum
      ? ['#661636', '#b12342', '#ed5761', '#203d50', '#ffd37d']
      : ['#17234e', '#244b84', '#438fc1', '#f35868', '#9ee8e2'];
  const paper = '#fffbef',
    ink = '#332039',
    gold = '#ffcf70';
  let g;
  function start(w, h, x = 0, y = 0, scale = 3) {
    g = sheet(w * scale, h * scale);
    g.scale(scale, scale);
    g.translate(-x, -y);
    g.lineJoin = 'round';
  }
  function shape(path, color, line = null, width = 1.35) {
    const p = new Path2D(path);
    if (color) {
      g.fillStyle = color;
      g.fill(p);
    }
    if (line) {
      g.strokeStyle = line;
      g.lineWidth = width;
      g.stroke(p);
    }
    return p;
  }
  function ellipse(x, y, w, h, c, tilt = 0) {
    g.beginPath();
    g.ellipse(x, y, w, h, tilt, 0, 2 * Math.PI);
    g.fillStyle = c;
    g.fill();
  }
  function grad(x, w, ...colors) {
    const f = g.createLinearGradient(x, 0, x + w, 0);
    colors.forEach((c, i) => f.addColorStop(i / (colors.length - 1), c));
    return f;
  }
  function at(x, y, k, angle, paint) {
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.rotate(angle);
    paint();
    g.restore();
  }
  function flower(x, y, k, color, angle = 0) {
    at(x, y, k, angle, () => {
      for (let n = 0; n < 5; n++) {
        g.rotate((2 * Math.PI) / 5);
        ellipse(0, -10, 7, 9, color);
        shape('M0 -2L-2 -13L2 -8Z', '#f2947a88');
      }
      ellipse(0, 0, 4, 4, gold);
      ellipse(1, -1, 1.6, 1.6, paper);
    });
  }
  function bow(x, y, k, color) {
    at(x, y, k, 0, () => {
      for (let s of [-1, 1]) {
        g.save();
        g.scale(s, 1);
        shape('M0 2L12 3L28 41L15 37L8 44Z', color, ink);
        shape('M0 0Q48 -41 36 10Q34 23 0 6Z', grad(0, 36, dark, color, color), ink);
        shape('M6 2L28 -6L17 2L25 6Z', '#48264465');
        g.restore();
      }
      ellipse(0, 2, 9, 9, ink);
      ellipse(0, 2, 8, 8, gold);
      ellipse(1, 0, 5, 5, paper);
    });
  }
  function pattern(x, y, w, h) {
    g.fillStyle = grad(x, w, dark, base, light, base, dark);
    g.fillRect(x, y, w, h);
    for (let j = 0; j < h / 78 + 1; j++)
      for (let i = 0; i < w / 78 + 1; i++) {
        const u = x + i * 78 + (j % 2) * 39,
          v = y + j * 78;
        if (!child) {
          if (plum) {
            at(u, v, 1, 0, () =>
              shape('M-38 39L0 -39L38 39Z M-38 39L19 0H-19L38 39 M0 39V-39', null, '#ffd19a4f', 1),
            );
          } else {
            for (const r of [12, 18, 24]) {
              g.beginPath();
              g.arc(u + 31, v + 35, r, Math.PI, Math.PI * 2);
              g.strokeStyle = '#b7f3ff65';
              g.lineWidth = 2;
              g.stroke();
            }
          }
          flower(u, v, (i + j * 3) % 3 === 0 ? 1.13 : 0.68, (i + j) % 2 ? trim : paper, i + j);
          ellipse(u + 21, v + 7, 4, 8, plum ? '#f5ac60' : '#8ee0b7', 1.05);
        }
      }
  }
  const drawing = { at, shape, grad, ellipse };
  const dress = night ? dollDress(drawing) : null;
  // Fitted top and sleeves.
  start(520, 630, 140, 370);
  if (!night) pattern(140, 370, 520, 630);
  if (child) {
    shape(
      'M346 590Q400 657 454 590L465 785H335Z',
      grad(330, 140, '#b2b7d0', paper, '#dae0ec'),
      ink,
    );
    for (const s of [-1, 1]) {
      g.save();
      g.translate(400, 0);
      g.scale(s, 1);
      for (let i = 0; i < 13; i++)
        ellipse(56 + i * 0.7, 596 + i * 13, 14, 10, i % 2 ? paper : '#e6eafa');
      shape('M38 568L54 579L65 773H45Z', paper, ink);
      shape('M0 600Q33 640 45 583L29 562Z', paper, ink);
      g.restore();
    }
    bow(400, 603, 0.93, accent);
    for (const y of [672, 707, 742]) ellipse(400, y, 4, 4, dark);
  } else if (night) {
    dress.bodice(g);
  } else {
    shape('M447 424L467 449L353 638H315Z', paper, ink);
    shape('M468 447L474 454L357 651H337Z', dark, trim, 3);
    shape('M336 439L351 430L486 603L472 631Z', paper, ink);
    shape('M324 447L339 438L479 625L456 638Z', base, trim, 4);
    shape('M344 457L465 624', null, gold, 2);
  }
  const swatch = g.getImageData(0, 0, 1560, 1890).data;
  const { hide } = child ? childMeshes : adultMeshes;
  project(d, atlas, sheet, save, 'cloth', (i) => {
    if (hide.includes(i)) return true;
    if (child) {
      if (i === 154 || i === 161)
        return (pixels, src, k, alpha, x, y, l) => {
          if (src[k] > src[k + 1] + 25) {
            pixels[k] = l * 0.26;
            pixels[k + 1] = l * 0.43;
            pixels[k + 2] = l * 0.68;
          }
        };
      if (childMeshes.cuff.includes(i)) return tint(paper);
      if ([153, 330, 331].includes(i)) return tint(accent);
      if (i === 188 || i === 189) return tint(base);
      // Preserve the original soft inner hem. A flat tint leaves a dark block below the lace.
      if (i === 192) return;
      if (i === 173) return tint(paper);
      if (!childMeshes.arm.includes(i) && !childMeshes.body.includes(i)) return;
    } else {
      // The original barrette has its own motion. Replace its paint, keeping its anchors.
      if ((i >= 135 && i <= 149) || i === 327) return true;
      if (i >= 73 && i <= 93 && i !== 82) {
        // Keep the shoe's original ink, lighting and sole.
        return (pixels, src, k, alpha, x, y, l) => {
          const center = x < 400 ? 348 : 452;
          const v = Math.min(1, l / 68);
          const shade = (y > 1535 ? 0.65 : 1) * v;
          const stripe = Math.abs(y - 1487 - Math.abs(x - center) * 0.47) < 7;
          const dye = night ? [252, 174, 199] : stripe ? [221, 69, 66] : [68, 42, 49];
          for (let n = 0; n < 3; n++) pixels[k + n] = dye[n] * shade + Math.max(0, l - 68) * 0.5;
        };
      }
      if (!adultMeshes.shirt.includes(i) && !adultMeshes.sleeves.includes(i)) return;
    }
    // The base turtleneck is much darker than the cotton sleeves.
    const lightCotton = night && adultMeshes.shirt.includes(i);
    return (pixels, src, k, alpha, x, y, l) => {
      const at = (Math.floor((y - 370) * 3) * 1560 + Math.floor((x - 140) * 3)) * 4;
      const shade = lightCotton
        ? 0.93 + 0.07 * Math.min(1, l / 210)
        : 0.62 + 0.38 * Math.min(1, l / (child ? 175 : 238));
      for (let n = 0; n < 3; n++) pixels[k + n] = (swatch[at + n] ?? src[k + n]) * shade;
    };
  });
  function tint(hex) {
    const rgb = hex.match(/\w\w/g).map((c) => parseInt(c, 16));
    return (pixels, src, k, alpha, x, y, l) => {
      for (let n = 0; n < 3; n++) pixels[k + n] = rgb[n] * (0.64 + (0.36 * l) / 207);
    };
  }
  if (child) {
    // A full, knee-length pinafore over the existing pleated school skirt.
    start(368, 408, 216, 725);
    shape(
      'M311 770Q295 840 239 1060Q400 1139 561 1060Q505 840 489 770Z',
      grad(242, 316, dark, base, light, base, dark),
      ink,
      3,
    );
    for (let n = -5; n <= 5; n++)
      shape('M' + (400 + 13 * n) + ' 790l' + (n * 13 - 8) + ' 284l20 1Z', '#11133665');
    for (let i = -11; i <= 11; i++) ellipse(400 + i * 14, 1097 - i * i * 0.264, 10, 11, paper);
    for (let i = -9; i <= 9; i++) ellipse(400 + i * 12, 1017 - i * i * 0.33, 10, 11, '#c3c7dd');
    shape(
      'M325 776Q303 833 281 984Q400 1055 519 984Q497 833 475 776Z',
      grad(281, 238, '#b0b7d3', paper, '#f7f7ff', '#b8c2e0'),
      ink,
    );
    shape('M289 973Q400 1033 511 973', null, accent, 5);
    shape('M311 757Q400 770 489 757L488 794Q400 806 312 794Z', paper, ink);
    bow(400, 781, 1.1, accent);
    for (let s of [-1, 1]) {
      ellipse(400 + s * 64, 927, 29, 27, '#cedcee');
      flower(400 + s * 64, 922, 0.88, base);
    }
  } else if (night) {
    start(400, 880, 200, 580, 2);
    dress.skirt(g);
  } else {
    start(400, 880, 200, 580, 2);
    g.save();
    const cut = 'M306 620Q269 777 258 1390Q400 1439 542 1390Q531 777 494 620Z';
    g.clip(shape(cut, dark, ink, 4));
    pattern(200, 600, 400, 840);
    for (let i = -3; i <= 3; i++) {
      const end = 400 + i * 36;
      shape(
        'M' + (400 + i * 22) + ' 669 L' + (end - 14) + ' 1430L' + (end + 9) + ' 1430Z',
        '#270d3c26',
      );
    }
    shape('M486 668Q475 1093 486 1410L462 1412Q475 1010 486 668', '#220b374d', trim);
    if (plum) {
      shape('M219 1299Q324 1158 440 1241T602 1121V1450H200Z', '#243752', gold, 5);
      for (let i = 0; i < 9; i++)
        flower(
          256 + 33 * i,
          1326 - 63 * Math.sin(i * 1.08),
          1.63 - (i % 3) * 0.29,
          i % 2 ? paper : '#ff7584',
          i,
        );
    }
    shape('M250 1358Q400 1403 550 1358M250 1370Q400 1415 550 1370', null, trim, 5);
    g.restore();
    shape(
      'M301 594Q400 609 499 594L495 711Q400 733 305 711Z',
      grad(300, 200, dark, accent, accent, dark),
      ink,
      3,
    );
    for (let k = 0; k < 4; k++)
      shape(
        'M304 ' + (606 + 29 * k) + 'Q400 ' + (623 + 29 * k) + ' 496 ' + (606 + 29 * k),
        null,
        k === 2 ? gold : trim,
        k === 2 ? 9 : 2,
      );
    for (let n = -3; n <= 3; n++) flower(400 + n * 26, 642 - 1.5 * n * n, 0.45, gold);
    flower(400, 672, 1.15, paper);
  }
  save('skirt', g.canvas);
  if (!child && !night) {
    start(148, 320);
    g.save();
    g.clip(shape('M37 14Q73 24 111 14Q139 125 145 298Q94 329 3 302Q15 126 37 14Z', base, ink, 4));
    pattern(0, 0, 148, 320);
    // Shadows under the cuff and at the two pressed folds.
    const shadow = g.createLinearGradient(0, 0, 0, 192);
    shadow.addColorStop(0, '#230f39a0');
    shadow.addColorStop(1, '#240d2e00');
    g.fillStyle = shadow;
    g.fillRect(0, 0, 148, 194);
    shape('M40 46Q34 196 40 293L56 296Z M96 30L106 297L125 292Z', '#1d142b33');
    shape('M60 72L57 262L72 279Z M102 53L128 273L140 266Z', '#ffe6de26');
    shape('M0 280Q75 310 148 280M0 292Q75 322 148 292', null, trim, 5);
    g.restore();
    save('sleeve', g.canvas);
  }
  // Headpieces follow the hair rather than the neck.
  if (child) start(220, 132);
  else if (plum) start(106, 96, 126, 38);
  else start(106, 96);
  if (child) {
    // Two tiers of gathered linen with a dark velvet rim along the temples.
    shape(
      'M15 121 Q26 16 110 17 Q194 16 205 121 L191 119 Q175 48 110 48 Q45 48 29 119Z',
      dark,
      ink,
      2,
    );
    for (let i = -8; i <= 8; i++) {
      const t = i / 8;
      at(110 + 84 * Math.sin(t * 1.32), 33 + 85 * (1 - Math.cos(t * 1.32)), 1, t * 1.26, () => {
        shape(
          'M-8 10L-14 -13Q-10 -24 -3 -20Q3 -27 13 -15L8 11Z',
          grad(-14, 28, '#c7bcd1', paper, '#fffef9', '#e3d8e0'),
          '#776a88',
          1.3,
        );
        shape('M-4 8L-8 -10M5 6L9 -7', null, '#c8bcd2', 1.4);
        ellipse(0, 5, 8, 5, '#ece2ee');
      });
    }
    shape('M25 115Q42 34 110 39Q178 34 195 115', null, base, 10);
    shape('M25 115Q42 34 110 39Q178 34 195 115', null, trim, 2.5);
    bow(182, 83, 0.8, accent);
  } else if (night) {
    dress.hair(g);
  } else if (id === 'iris_yukata') {
    foxMask(g, drawing);
  } else {
    for (const x of [170, 183, 196]) shape('M' + x + ' 86v39', null, gold, 3);
    flower(183, 84, 1.39, accent);
    flower(151, 71, 0.84, paper);
    flower(199, 61, 0.69, trim);
  }
  save('hair', g.canvas);
};
