/* global Path2D */
// Pattern in the rest pose reference plane, projected through the model's real triangles.
export function textile(sheet, part = 'dress') {
  const g = sheet(1600, 4400);
  g.scale(4, 4);
  g.translate(-200, -200);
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
  const ivory = '#fffaf3',
    ash = '#baaaa8',
    ink = '#3a3644';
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
  function flower(x, y, k = 1) {
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    for (let i = 0; i < 9; i++) {
      g.rotate((Math.PI * 2) / 9);
      shape('M0 -2 C-8 -13 6 -17 0 -2Z', '#fffef7', '#bda983', 0.7);
    }
    dot(0, 0, 4.2, '#e6b45b', '#b07f3a');
    dot(-1, -1, 1.5, '#ffeba2');
    g.restore();
  }
  if (part === 'crown') {
    g.save();
    g.translate(400, 326);
    for (let i = -10; i <= 10; i++) {
      g.save();
      g.rotate(i * 0.123);
      const t = Math.abs(i / 10);
      g.scale(1, 1 - t * t * 0.08);
      shape(
        'M-5 -72 L-7 -92 Q-7 -97 -3 -97 Q1 -101 5 -97Q8 -97 7 -91L5 -72Z',
        grad(-7, 0, 7, 0, '#af9ea4', '#f4ece8', '#fffdf4', '#dacac6'),
        '#756978',
        1,
      );
      shape('M-3 -75L-4 -88M3 -74L3 -84', null, '#cbb8b3', 1);
      shape('M-6 -91 Q0 -88 6 -91', null, '#c5ad85', 0.9);
      g.restore();
    }
    for (const [r, color, line] of [
      [74, '#514956', 9],
      [74, '#fff3e5', 7],
      [74, '#587765', 4],
      [74, '#ffd98c', 1],
    ]) {
      g.beginPath();
      g.ellipse(0, 0, r, 74, 0, Math.PI * 1.085, Math.PI * 1.915);
      g.lineWidth = line;
      g.strokeStyle = color;
      g.stroke();
    }
    for (const s of [-1, 1]) {
      g.save();
      g.scale(s, 1);
      g.translate(72, -23);
      g.rotate(0.08);
      shape(
        'M0 1Q-15 -10 -6 -16 Q6 -16 0 1M0 1 Q6 -18 15 -11Q14 4 0 1M0 1L12 21L5 18L2 24L-3 2',
        '#547762',
        '#354639',
        0.85,
      );
      flower(0, 0, 0.85);
      g.restore();
    }
    g.restore();
  } else if (part === 'apron') {
    const apron = 'M327 682 Q283 849 279 1069 Q400 1137 521 1069 Q517 849 473 682Z';
    shape(
      apron,
      grad(272, 0, 528, 0, '#d7c8c7', '#f6ebe4', '#fffaf2', '#faf1ea', '#ede2dd', '#d7cac9'),
      ash,
    );
    g.save();
    g.clip(new Path2D(apron));
    both(() => {
      for (const x of [8, 31, 51, 68]) {
        shape(
          'M' + x + ' 693 q-3 87 ' + x * 0.72 + ' 417 l-14 0Z',
          grad(0, 680, 0, 1100, '#a48a885f', '#c4afaf33', '#bda5ab50'),
          null,
        );
        shape('M' + x + ' 700 q-3 87 ' + (x * 0.72 - 13) + ' 417', null, '#fffdfa95', 3);
      }
    });
    g.restore();
    for (let n = 0; n < 21; n++) {
      let x = (n - 10) * 11.86,
        y = 1102 - x * x * 0.00228;
      g.save();
      g.translate(x + 400, y);
      g.rotate(-0.00456 * x);
      shape(
        'M-6.7 -2 L-9 13 Q-7 19 -2 18 Q7 18 9 14 L6 -2Z',
        grad(-9, 0, 8, 0, '#baaaa8', '#f0e6df', '#fffbf5', '#e0d1ce'),
        ash,
        0.8,
      );
      shape('M-3 0L-4 10M4 0L5 6', null, '#cfc2bd', 0.65);
      g.restore();
    }
    shape('M279 1069 Q400 1137 521 1069', null, ash, 1.6);
    shape('M279 1064 Q400 1132 521 1064', null, '#cdbbb7', 0.9);
    g.save();
    g.translate(461, 847);
    g.rotate(-0.08);
    shape(
      'M-24 -5H24V37Q21 51 0 51Q-22 51 -24 37Z',
      grad(-22, 0, 22, 0, '#e9ded7', ivory, '#eadeD8'),
      ash,
    );
    shape('M-24 0H24M-24 3H24', null, ash, 0.8);
    shape('M0 43Q5 35 -1 22', null, '#6d896d', 1.8);
    shape('M0 39Q-11 40 -14 29Q-2 30 0 39M1 35Q5 25 14 26Q10 35 1 35', '#83987a', '#738769', 0.75);
    for (let i = 0; i < 10; i++) {
      g.save();
      g.translate(0, 19);
      g.rotate((i * Math.PI) / 5);
      shape('M0 0C-9 -16 9 -16 0 0', 'white', '#bdaf9f', 0.7);
      g.restore();
    }
    dot(0, 19, 4.8, '#eebf58', '#aa8256');
    dot(-1, 18, 1.6, '#ffe5a1');
    g.restore();

    // Apron in a single piece, including its belt. Shadow, hemstitching and vines.
    shape('M280 1053Q400 1122 520 1053', null, '#73927b', 2.4);
    shape('M280 1048Q400 1117 520 1048', null, '#cdaf7b', 1);
    both(() => {
      shape('M5 1084 Q25 1068 44 1076Q61 1078 86 1060', null, '#81a084', 1);
      for (const [x, y] of [
        [21, 1076],
        [37, 1074],
        [57, 1074],
        [70, 1069],
      ]) {
        g.save();
        g.translate(x, y);
        g.rotate(-0.2);
        shape('M0 0Q-9 -1 -10 -8Q-1 -7 0 0M0 0Q2 -10 9 -12Q8 -5 0 0', '#8da688', null);
        g.restore();
      }
      flower(26, 1072, 0.55);
      flower(81, 1060, 0.6);
    });
    flower(400, 1079, 0.84);
    shape('M316 693Q400 723 484 693L478 707Q400 728 322 707Z', '#75544628', null);
    shape(
      'M305 647Q400 668 495 647 Q490 675 478 703 Q400 711 322 703Q310 675 305 647Z',
      grad(302, 0, 498, 0, '#b6a5a7', '#f0dfd7', ivory, '#eee0d8', '#ae9ea3'),
      '#937f82',
      1.2,
    );
    shape('M307 652Q400 673 493 652 M321 697 Q400 705 479 697', null, '#bd9863', 1.4);
    shape(
      'M310 664Q400 688 490 664L485 678 Q400 698 315 678Z',
      grad(307, 0, 490, 0, '#38594d', '#739c80', '#60866b', '#8cae90', '#456256'),
      '#425b4e',
      0.9,
    );
    shape('M312 668Q400 690 488 668', null, '#c4d6b1', 1);
    both(() => {
      shape(
        'M3 681 Q14 693 24 710L17 708L15 716 L3 689',
        grad(0, 682, 19, 711, '#2f4b42', '#719d84', '#406b58'),
        '#3a5648',
        0.8,
      );
      shape(
        'M0 682 Q23 661 25 668 L25 689 Q24 698 0 684Z',
        grad(0, 667, 0, 694, '#30594a', '#8eb39a', '#3f6956'),
        '#385747',
        1,
      );
      shape('M0 683Q7 680 19 679', null, '#355848', 1.5);
    });
    dot(400, 683, 11, '#435c4e', '#c2a468');
    flower(400, 683, 0.95);
  } else {
    g.fillStyle = grad(280, 550, 520, 550, '#2c2936', '#47444f', '#393642', '#454350', '#2c2936');
    g.fillRect(200, 410, 400, 890);
    // Flared skirt, pintucks, scalloped edge.
    both(() => {
      for (let i = 0; i < 6; i++) {
        const x = 13 + i * 22;
        shape(
          'M' + x / 2 + ' 690 Q' + x + ' 940 ' + x * 1.32 + ' 1270 l-10 0 Z',
          '#15142348',
          null,
        );
        shape(
          'M' + x / 2 + ' 690 Q' + (x - 2) + ' 940 ' + (x * 1.32 - 10) + ' 1270',
          null,
          '#76728455',
          1.7,
        );
      }
      shape('M0 1226 Q106 1224 180 1184 M0 1231 Q106 1229 180 1189', null, '#cfb895', 1.2);
    });
    // Bib, frills and waistband.
    both(() => {
      shape(
        'M0 525 L45 520 Q50 575 66 673 L64 700H-1V525Z',
        grad(0, 0, 68, 0, ivory, '#f6ece5', '#dfd2cd'),
        null,
      );
      shape('M30 532Q33 590 46 661 L34 669Z', '#d8c8c655', null);
      shape('M43 530Q55 623 66 665', null, ash, 0.85);
      for (let i = 0; i < 15; i++) {
        let y = 469 + i * 13.5,
          x = 57 - 8 * Math.sin(i * 0.25) + 0.6 * i;
        g.save();
        g.translate(x, y);
        g.rotate(-0.14);
        shape(
          'M-1 -3L14 -4 Q24 2 17 7 Q24 14 15 17L0 16Z',
          grad(0, -2, 0, 17, '#d7c1ba', '#f6eae7', ivory, '#decfc9'),
          ash,
          0.8,
        );
        shape('M0 2L10 1M1 12L12 14', null, '#bfaaa8', 0.8);
        g.restore();
      }
      shape(
        'M41 452 Q31 557 50 667 L67 668 Q52 564 60 457Z',
        grad(32, 0, 67, 0, '#e0cfcc', '#fffaf3', '#e9ddd8'),
        ash,
      );
    });
    shape('M350 523Q400 530 450 523', null, ash, 1);
    shape('M351 528Q400 535 449 528', null, '#cbbaaf', 1);
    both(() => {
      shape('M45 479Q37 560 54 657', null, '#d8ba8a', 1.4);
      for (let j = 0; j < 9; j++) {
        const y = 537 + j * 13;
        dot(400 - 400 + 41 - 1 + j * 0.8, y, 1.5, '#faf5e3', '#c5b090');
      }
    });
    shape('M322 638Q400 655 478 638L482 700H318Z', ivory, null);
    for (let i = 0; i < 3; i++) {
      const y = 561 + i * 31;
      dot(400, y, 3.6, '#e0b66f', '#9e7555');
      dot(399, y - 1, 1.8, ivory);
    }
    // Rounded collar and green bow.
    both(() => {
      shape(
        'M0 469Q23 460 30 442Q51 448 51 470Q36 500 0 475Z',
        grad(10, 446, 10, 493, '#c7b9b9', ivory, '#f6efe7'),
        ink,
        1.2,
      );
      shape(
        'M5 476L15 475L24 535L14 528L7 535Z',
        grad(0, 480, 27, 533, '#2d514a', '#84af94', '#477463'),
        ink,
      );
      shape(
        'M1 477Q15 482 33 491L27 513Q13 506 0 484Z',
        grad(0, 478, 15, 510, '#404c3e', '#83aa8b', '#52634e'),
        ink,
      );
      shape('M5 482L24 496L10 490Z', '#40523d', null);
    });
    dot(400, 480, 8, '#d6a64f', '#524331');
    dot(400, 480, 6, '#f1cb7a', '#ffedb9');
    dot(398, 478, 2, '#ffffdd');
    return g.getImageData(0, 0, 1600, 4400).data;
  }
  const b = part === 'apron' ? [250, 640, 300, 500] : [290, 212, 220, 132],
    out = sheet(b[2] * 4, b[3] * 4);
  out.drawImage(g.canvas, -(b[0] - 200) * 4, -(b[1] - 200) * 4);
  return out.canvas;
}
