/* global Path2D */
// Pattern in the rest pose reference plane, projected through the model's real triangles.
export function textile(sheet, kind) {
  const g = sheet(1200, 3000);
  g.scale(2.5, 2.5);
  g.translate(-160, -300);
  const shape = (path, fill, line = '#4d414a', w = 1) => {
    let p = new Path2D(path);
    if (fill) {
      g.fillStyle = fill;
      g.fill(p);
    }
    if (line) {
      g.strokeStyle = line;
      g.lineWidth = w;
      g.stroke(p);
    }
  };
  const dot = (x, y, r, color, stroke) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = 0.9;
      g.stroke();
    }
  };
  const grad = (x, y, x1, y1, ...colors) => {
    let f = g.createLinearGradient(x, y, x1, y1);
    colors.forEach((c, i) => f.addColorStop(i / (colors.length - 1), c));
    return f;
  };
  const ivory = '#fffaf3';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const both = (fn) => {
    for (let s of [1, -1]) {
      g.save();
      g.translate(400, 0);
      g.scale(s, 1);
      fn();
      g.restore();
    }
  };

  const red = '#b63f56',
    berry = '#d64f60',
    cream = '#fff4dd',
    leaf = '#497d56';
  function strawberry(x, y, s, tilt = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(tilt);
    g.scale(s, s);
    let path =
      'M0 34C-9 34 -31 6 -31 -10 C-31 -25 -18 -30 0 -24 C18 -30 31 -25 31 -10 C31 6 9 34 0 34Z';
    shape(path, ivory, cream, 7);
    shape(path, grad(-24, -24, 23, 30, '#ff9a91', '#f4505f', '#c4304e'), '#a12d42', 1.6);
    shape('M-24 -7 Q-22 -18 -12 -17', null, '#ffb5a6', 2.3);
    for (let j = 0; j < 4; j++)
      for (let n = 0; n < 5 - j; n++) {
        let xx = (n - (4 - j) / 2) * 10.5,
          yy = -7 + 9 * j - Math.abs(xx) * 0.14;
        g.save();
        g.translate(xx, yy);
        g.rotate(-xx * 0.018);
        shape('M0 3Q-4 -3 0 -3Q4 -3 0 3Z', '#ffe6ad', '#bc4a4f', 0.6);
        g.restore();
      }
    shape(
      'M-1 -27Q-7 -36 -21 -31L-12 -26Q-22 -28 -28 -17Q-14 -17 -7 -22L-3 -14L4 -23Q9 -17 23 -18Q21 -24 12 -26L18 -33Q6 -34 1 -27Z',
      grad(0, -34, 0, -16, '#a6be70', '#4c8e58'),
      '#44623d',
      1.45,
    );
    shape('M0 -26 Q-1 -34 5 -37', null, '#537644', 3);
    shape('M-13 -22L-5 -25M5 -26L14 -22', null, '#d6d789', 1.1);
    g.restore();
  }
  function flower(x, y, s) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    for (let i = 0; i < 5; i++) {
      g.rotate((Math.PI * 2) / 5);
      shape('M0 0C-16 -13 14 -18 0 0', ivory, '#de927c', 0.85);
    }
    dot(0, 0, 4.4, '#edb64c', '#be733d');
    g.restore();
  }
  function heart(x, y, s, c) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    shape('M0 6Q-10 -1 -5 -5 Q-3 -7 0 -4 Q3 -7 5 -5Q10 -1 0 6', c, null);
    g.restore();
  }
  function stripes(x, y, num, delta) {
    for (let n = 0; n < num; n++) {
      g.save();
      g.translate(x + n * delta, y);
      shape('M0 -5.3L5 0L0 5.3L-5 0Z', cream, null);
      dot(0, 0, 1.8, berry);
      dot(delta * 0.5, 0, 1.4, ivory);
      g.restore();
    }
  }
  if (kind === 'clip') {
    g.save();
    g.translate(400, 454);
    g.rotate(-0.12);
    for (let m of [-1, 1]) {
      g.save();
      g.scale(m, 1);
      shape(
        'M0 -4Q21 -17 22 -9L22 6Q21 10 1 4Z',
        grad(0, -13, 0, 9, '#d34352', '#fa8a90', '#c32c4f'),
        '#773542',
        1,
      );
      shape('M14 -8 L15 6 M4 0L10 -1', null, cream, 1.4);
      shape('M3 2Q12 7 16 16L10 15L7 20L0 3Z', red, '#803345', 0.8);
      g.restore();
    }
    strawberry(0, 0, 0.32, 0.15);
    g.restore();
    const out = sheet(260, 230);
    out.drawImage(g.canvas, 535, 330, 130, 115, 0, 0, 260, 230);
    return out.canvas;
  }
  if (kind === 'skirt') {
    const F = grad(280, 840, 520, 840, '#9d364a', '#c8485c', '#c34b5c', '#b94458', '#972d47');
    g.fillStyle = F;
    g.fillRect(200, 716, 400, 475);
    for (let x = 236; x < 600; x += 55) {
      g.fillStyle = '#ffd3ac46';
      g.fillRect(x - 9, 710, 18, 430);
      g.fillStyle = '#ffd1aa9c';
      g.fillRect(x - 1, 710, 2, 430);
      g.fillStyle = '#68183161';
      g.fillRect(x + 17, 710, 13, 430);
      g.fillStyle = '#ffafb170';
      g.fillRect(x + 21, 710, 1.6, 440);
    }
    for (let y = 760; y < 1160; y += 54) {
      for (const [a, w, col] of [
        [0, 16, '#ffccb347'],
        [0, 1.7, '#ffe5bd9a'],
        [18, 11, '#6b233c55'],
        [18, 1.5, '#ffcbd490'],
      ]) {
        g.beginPath();
        g.moveTo(240, y + a - 9);
        g.quadraticCurveTo(400, y + a + 10, 560, y + a - 9);
        g.strokeStyle = col;
        g.lineWidth = w;
        g.stroke();
      }
    }
    g.fillStyle = grad(0, 783, 0, 824, '#58113280', '#7a203900');
    g.fillRect(265, 774, 284, 60);
    for (let x of [314, 345, 383, 417, 455, 486]) {
      g.save();
      g.translate(x, 770);
      g.rotate((400 - x) * 0.0023);
      g.fillStyle = grad(-12, 0, 14, 0, '#6e233800', '#6e203450', '#ffebcd26', '#ffebcd00');
      g.fillRect(-12, 0, 26, 402);
      g.restore();
    }
    shape('M400 777V1107', null, '#761c384a', 2);
    for (let y = 810; y < 1060; y += 59) {
      dot(400, y, 4.5, '#fad7bb', '#934856');
      dot(399, y, 1, '#af6763');
      dot(401, y, 1, '#af6763');
    }
    shape('M268 1061 Q397 1111 532 1061', null, '#882a42', 6);
    shape('M268 1060 Q397 1110 532 1060', null, cream, 2.6);
    shape('M268 1055 Q397 1105 532 1055', null, '#ffcca5', 1.3);
  } else if (kind === 'socks') {
    g.fillStyle = grad(300, 0, 500, 0, '#e2c4b8', ivory, '#f5decf', ivory, '#e2c4b8');
    g.fillRect(275, 1200, 250, 289);
    for (let x = 280; x < 525; x += 4.4) {
      g.fillStyle = '#b1827126';
      g.fillRect(x, 1260, 1, 177);
    }
    for (const x of [338, 462]) {
      for (const [y, w] of [
        [1273, 5],
        [1281, 2],
      ])
        shape('M' + (x - 35) + ' ' + y + ' q35 10 70 0', null, red, w);
      heart(x, 1300, 0.88, red);
    }
  } else {
    g.fillStyle = grad(294, 0, 508, 0, '#dc6c77', '#fa9399', '#ffa6a5', '#fb949a', '#dc737b');
    g.fillRect(175, 540, 450, 410);
    for (let x = 176; x <= 616; x += 4.8) {
      let p = new Path2D();
      for (let y = 571; y < 937; y += 5.8) {
        p.moveTo(x - 1.85, y);
        p.lineTo(x, y + 3.7);
        p.lineTo(x + 1.85, y);
      }
      g.lineWidth = 1.1;
      g.strokeStyle = '#a5485624';
      g.stroke(p);
      g.save();
      g.translate(0, -1.2);
      g.strokeStyle = '#ffe2cd44';
      g.stroke(p);
      g.restore();
    }
    both(() => {
      for (let y = 603; y < 762; y += 15) {
        g.save();
        g.translate(60, y);
        shape('M-6 -7 Q-7 1 5 7Q6 0 -6 -7M6 -7Q7 1 -5 7Q-6 0 6 -7', '#fa9ba0', '#c96472', 0.75);
        shape('M-5 -6 Q-4 -1 4 5', null, '#ffd9bb', 1.3);
        g.restore();
      }
      shape('M50 599V766M70 599V766', null, '#b24f6066', 1.2);
    });
    if (kind !== 'sleeve') {
      // Cream yoke and tie.
      shape('M332 562 Q400 577 468 562L457 586 Q400 679 343 586Z', '#c7586b', '#9f4b60', 1);
      shape(
        'M332 557 Q400 571 468 557L456 584Q400 670 344 584Z',
        grad(0, 564, 0, 632, '#dbc1af', ivory, '#fff8e8'),
        '#b9837d',
        1.3,
      );
      both(() => {
        shape('M0 588Q24 582 29 563L43 584Q35 613 9 602Z', '#fff9ed', '#c98987', 1.5);
        shape('M0 595 Q8 607 13 618L7 616L4 621Z', red, '#995052', 0.7);
        shape('M2 590Q20 580 20 589L17 603L1 596Z', '#cf4255', '#953348', 0.9);
        shape('M5 592L13 590', null, '#ff9b8b', 1.4);
      });
      dot(400, 593, 5.6, '#e36362', '#993744');
      dot(399, 592, 2.1, '#ffb893');
      both(() => {
        shape('M14 722Q46 710 45 680', null, leaf, 1.4);
        shape(
          'M31 713Q28 702 35 699Q38 705 31 713 M43 695Q49 690 52 693Q48 699 43 695 M20 720Q25 718 31 723Q24 727 20 720',
          '#7c9d62',
          '#517d52',
          0.75,
        );
        flower(44, 681, 0.81);
        flower(42, 709, 0.64);
        heart(29, 648, 0.67, cream);
        heart(45, 659, 0.48, ivory);
        dot(18, 633, 2, cream);
        dot(43, 640, 2, cream);
      });
      strawberry(400, 686, 1.03, -0.11);
      stripes(310, 743, 11, 18);
      for (let y of [732, 754]) shape('M300 ' + y + 'H500', null, '#ffe8cf', 1.75);
    }
    for (const x of [217, 499]) {
      g.save();
      g.translate(x + 42, 872);
      g.rotate(x < 300 ? 0.32 : -0.32);
      for (let y of [-11, 11]) shape('M-45 ' + y + 'H45', null, cream, 1.7);
      stripes(-40, 0, 6, 16);
      g.restore();
    }
  }
  return g.getImageData(0, 0, 1200, 3000).data;
}
