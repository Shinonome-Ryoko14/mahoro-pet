// One baked layer. A fixed seed keeps the paper fibres stable across wardrobe rebuilds.
function washi(g) {
  let seed = 217;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  g.lineCap = 'round';
  for (const color of ['#83452817', '#fffde92b']) {
    g.strokeStyle = color;
    for (const fibre of [false, true]) {
      g.beginPath();
      g.lineWidth = fibre ? 0.24 : 0.51;
      const count = fibre ? 500 : 3800;
      for (let i = 0; i < count; i++) {
        const x = random() * 80 - 40,
          y = random() * 80 - 40;
        const length = fibre ? 4.5 : 0.6;
        g.moveTo(x, y);
        g.lineTo(x + length * (random() - 0.5), y + length * (random() - 0.5));
      }
      g.stroke();
    }
  }
}

export function foxMask(g, { at, shape, ellipse, grad }) {
  const ink = '#432b32',
    red = '#b53627',
    cinnabar = '#d75031',
    ochre = '#c78c42';
  // Silk knot, split tassel and antique brass bell at the outside temple.
  const cord = 'M74 43C99 28 100 49 89 51C77 53 89 35 99 42Q106 49 93 54L90 64';
  shape(cord, null, ink, 4);
  shape(cord, null, red, 2.8);
  shape(
    'M89 65C89 79 87 83 81 90L89 93L92 85L91 94L99 92Q94 81 93 64Z',
    grad(83, 15, '#832438', red, '#a02328', '#761d2a'),
    ink,
    1,
  );
  shape('M91 70Q90 84 85 90M93 71L96 91', null, '#ee8256', 0.8);
  ellipse(91, 65, 4, 2, ochre);
  ellipse(91, 59, 6, 6, ink);
  ellipse(91, 59, 5.3, 5.3, grad(86, 10, '#b77333', '#f1cd7e', '#bb7e3e'));
  shape('M86 58Q91 61 96 58M91 61V64', null, '#69402e', 1);
  ellipse(91, 61, 1.2, 1.2, ink);
  at(51, 47, 0.94, 0.3, () => {
    const mask =
      'M-34 -7Q-40 -19 -38 -37Q-27 -35 -15 -23Q0 -28 15 -23Q26 -34 38 -37Q40 -21 34 -7C42 17 22 19 11 33Q0 43 -11 33C-22 19 -42 17 -34 -7Z';
    // The dark paper rim sits below the painted face, with a narrow contact shadow.
    at(0.6, 4, 1, 0, () => shape(mask, '#20193166'));
    at(0, 1.6, 1, 0, () => shape(mask, '#865445', ink, 1.5));
    const paper = g.createLinearGradient(-16, -32, 13, 37);
    paper.addColorStop(0, '#f4e3c2');
    paper.addColorStop(0.42, '#fff4dc');
    paper.addColorStop(0.78, '#f2dfc6');
    paper.addColorStop(1, '#d5b39c');
    g.save();
    g.clip(shape(mask, paper, ink, 1.8));
    // Shallow folds along the cheekbones and the raised muzzle.
    shape('M-36 -10Q-30 11 -17 18Q-7 22 0 37L-38 26Z', '#a260452e');
    shape('M33 -17Q32 9 16 17Q3 29 -1 40L41 25Z', '#92523b3b');
    shape('M-11 23Q-4 12 0 0Q4 15 10 22Q0 20 -11 23', '#fff7dc');
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      shape('M16 -22Q27 -35 38 -37L35 -10Q27 -20 16 -22', '#914a3433');
      shape('M19 -21Q27 -29 35 -33Q36 -22 32 -12Q28 -18 19 -21Z', red);
      shape('M22 -21L33 -30Q30 -26 30 -17Z', cinnabar);
      shape('M25 -21L32 -27L29 -19Z', '#edb764');
      shape('M20 -18Q29 -14 31 -8Q25 -14 20 -14Z', ochre);
      // Swept eye openings, with broken brush tips and a fine gilt lower edge.
      shape('M5 6C12 -7 23 3 32 -11C29 -1 25 1 15 2L18 1Q9 2 5 6Z', red);
      shape('M5 7C12 1 23 6 30 -4C27 7 16 12 5 7Z', '#301f26');
      shape('M8 8Q21 12 29 2Q22 14 8 8', ochre);
      shape('M7 11C16 13 26 11 34 3Q32 9 29 11L31 9Q23 15 7 11', cinnabar);
      shape('M12 15Q22 15 30 12L25 17Q21 18 12 15M13 18L23 20L19 22Z', red);
      shape('M4 -5C8 -15 13 -16 18 -14Q17 -9 4 -5', red);
      shape('M6 -8Q9 -15 15 -16Q10 -16 6 -8', cinnabar);
      ellipse(9, -18, 1.3, 1.3, ochre);
      g.restore();
    }
    shape('M0 -25C1 -20 5 -19 5 -15Q4 -12 0 -3Q-2 -10 -5 -15Q-5 -18 0 -25Z', red);
    shape('M0 -21L2.1 -15L0 -9L-2.1 -15Z', '#eeb452');
    shape('M-5.5 21Q0 18 5.5 21Q3 25 0 25Q-3 25 -5.5 21', ink);
    shape('M0 23Q0 31 -9 26Q-5 31 0 28Q6 31 9 26Q0 31 0 23', ink);
    washi(g);
    g.restore();
  });
}
