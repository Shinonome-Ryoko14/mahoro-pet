// Moon Rabbit nightgown. Draw in the neutral pose so the trim bends with the cloth.
export function dollDress({ at, shape, ellipse, grad }) {
  const ink = '#985775',
    ivory = '#fffbed',
    lace = '#dbc2d2',
    rose = '#bd5179';
  const satin = (x, w) => grad(x, w, '#97416d', '#e37798', '#ffb4ba', '#d76793', '#913966');
  function rabbit(x, y, k) {
    at(x, y, k, 0, () => {
      for (const s of [-1, 1]) {
        ellipse(s * 6, -12, 4.7, 12, ivory, s * 0.22);
        ellipse(s * 6, -12, 2, 8, '#f9a6b1', s * 0.22);
      }
      ellipse(0, 0, 14, 11, ivory);
      for (const s of [-1, 1]) ellipse(s * 6, -0.5, 1.6, 2, ink);
      ellipse(0, 2, 1.4, 1.3, rose);
    });
  }
  function pearl(x, y, r) {
    ellipse(x, y, r + 1, r, '#b77a74');
    ellipse(x, y, r - 0.5, r - 0.5, '#ffcf89');
    ellipse(x, y - 0.5, r * 0.71, r * 0.71, ivory);
    ellipse(x - r * 0.3, y - r * 0.38, r * 0.3, r * 0.3, '#fff');
  }
  function ribbon(g, x, y, scale, angle = 0) {
    at(x, y, scale, angle, () => {
      for (const side of [-1, 1]) {
        g.save();
        g.scale(side, 1);
        shape('M3 3Q10 30 20 53L26 41L38 45Q21 18 14 0Z', satin(7, 28), ink, 1.7);
        shape(
          'M5 0C22 -15 39 -31 43 -16C52 20 39 25 4 9Z',
          grad(0, 46, '#9c3968', '#e67d9c', '#ffaeba', '#d86887'),
          ink,
          2,
        );
        shape('M7 3L32 -9L20 2L36 8Z', '#94275a80');
        shape('M16 -4Q42 -27 41 -12Q37 -19 16 -4', '#ffe1d7');
        shape('M10 8Q33 17 41 12M14 22L21 43', null, '#ffe4ca', 1.6);
        g.restore();
      }
      pearl(0, 3, 10);
    });
  }
  function hair(g) {
    // Tiny gathered lace cap peeking out behind the satin loops.
    at(52, 38, 0.96, 0.23, () => {
      shape('M-40 -6Q0 -46 40 -6L18 0H-18Z', ivory, ink);
      for (let i = -5; i <= 5; i++) {
        const y = -24 + i * i * 0.6;
        ellipse(i * 8, y, 8, 9, ink);
        ellipse(i * 8, y, 7, 8, ivory);
        ellipse(i * 8, y - 4, 2, 2, lace);
      }
      ribbon(g, 0, 0, 1);
      rabbit(0, 6, 0.91);
    });
  }
  function bodice(g) {
    g.fillStyle = grad(218, 364, '#c682a5', '#ffc6d0', '#ffe3de', '#ffc6d0', '#c682a5');
    g.fillRect(140, 370, 520, 630);
    for (let j = 0; j < 16; j++)
      for (let i = 0; i < 14; i++) {
        const x = 150 + i * 39 + (j % 2) * 19,
          y = 427 + j * 34;
        ellipse(x, y, 2.8, 2.8, ivory);
        if ((i + j * 2) % 4 === 0) {
          ellipse(x - 3, y - 1, 3.7, 2.5, rose, 0.54);
          ellipse(x + 3, y - 1, 3.7, 2.5, rose, -0.54);
          pearl(x, y, 2.4);
        }
      }
    // Pintucks, pearl buttons and two rounded collar leaves.
    shape('M362 413H438L454 497L433 657H367L346 497Z', ivory, ink);
    for (const side of [-1, 1]) {
      g.save();
      g.translate(400, 0);
      g.scale(side, 1);
      for (let n = 0; n < 11; n++) {
        const x = 50 - 1.6 * n,
          y = 515 + 13 * n;
        ellipse(x, y, 10, 9, lace);
        ellipse(x - 2, y, 10, 8, ivory);
        ellipse(x + 3, y, 2, 2, '#dc99ab');
      }
      for (const x of [14, 21, 28]) shape('M' + x + ' 505V650', null, lace, 1.6);
      shape('M0 481Q32 475 33 455L75 470Q58 543 7 516Z', '#c4789180');
      for (let n = 0; n <= 8; n++) {
        const a = n * 0.215;
        ellipse(12 + 53 * Math.cos(a), 469 + 50 * Math.sin(a), 10, 9, ink);
      }
      for (let n = 0; n <= 8; n++) {
        const a = n * 0.215;
        ellipse(12 + 53 * Math.cos(a), 469 + 50 * Math.sin(a), 9, 8, ivory);
      }
      shape(
        'M0 478Q25 470 32 451L67 467Q52 527 3 507Z',
        grad(0, 64, '#efcfda', ivory, '#fff3e9'),
        ink,
      );
      shape('M9 499Q42 512 60 468', null, '#efa9b9', 3);
      g.restore();
    }
    for (const y of [543, 578, 613]) pearl(400, y, 5.5);
    ribbon(g, 400, 490, 0.86);
  }

  // Each gathered band follows the same shallow arc as the hem above it.
  function flounce(y, w, count, h, pink) {
    const step = w / count;
    for (let i = -count / 2; i <= count / 2; i++) {
      const t = (2 * i) / count;
      at(400 + i * step, y - 33 * t * t, step / 20, -t * 0.31, () => {
        const drop = (h * 20) / step;
        const edge = 'M-10 0L-13 ' + drop + 'q11 9 26 0L10 0Z';
        shape(
          edge,
          pink
            ? grad(-12, 24, '#c37e9f', '#ffe1d9', '#f4acc0')
            : grad(-12, 24, '#c6acc5', ivory, '#ffede6'),
          ink,
          1.15,
        );
        shape('M-4 0L-7 ' + (drop - 4) + 'L0 3Z', '#ab709139');
        ellipse(1, drop - 2, 2.1, 2.1, pink ? ivory : '#d8afbd');
      });
    }
  }
  function skirt(g) {
    flounce(1155, 348, 18, 43, false);
    flounce(1116, 346, 16, 47, true);
    flounce(1088, 346, 20, 32, false);
    g.save();
    g.clip(
      shape(
        'M311 644C292 740 235 828 216 1067Q400 1135 584 1067C565 828 508 740 489 644Z',
        ivory,
        ink,
        4,
      ),
    );
    g.fillStyle = grad(
      215,
      370,
      '#b46b92',
      '#f8adc1',
      '#ffdae0',
      '#ffefe4',
      '#ffdae0',
      '#f8adc1',
      '#b46b92',
    );
    g.fillRect(210, 638, 380, 485);
    for (let i = -5; i <= 5; i++) {
      const t = i / 5;
      const x = 400 + 16 * i,
        end = 400 + 36 * i;
      shape(
        'M' + x + ' 657Q' + (x + 74 * t - 7) + ' 813 ' + (end - 15) + ' 1110h26Z',
        grad(end - 15, 26, '#a8548300', '#9a49733b', '#963c7200'),
      );
      shape('M' + x + ' 675Q' + (end + 18) + ' 968 ' + (end + 13) + ' 1105h12Z', '#fffbe94d');
    }
    for (const y of [980, 990, 1057, 1068]) {
      shape('M214 ' + y + 'q186 68 372 0', null, ivory, 4);
    }
    for (let i = -4; i <= 4; i++) {
      const x = 400 + i * 39,
        y = 1064 - i * i * 1.55;
      if (i % 2 === 0) rabbit(x, y, 0.86);
      else ribbon(g, x, y - 9, 0.32);
    }
    g.restore();
    // Scalloped overskirt with five festoons, tiny bows and pearl edging.
    const overskirt =
      'M311 648Q272 721 237 885Q251 944 293 913Q318 969 362 928Q400 980 438 928Q482 969 507 913Q549 944 563 885Q528 721 489 648Z';
    at(0, 24, 1, 0, () => {
      shape(overskirt, ivory, ink, 2);
    });
    shape(
      overskirt,
      grad(237, 326, '#b67097', '#fac0cb', '#ffd3d6', '#ffdfde', '#ffd3d6', '#fac0cb', '#b67097'),
      ink,
      2,
    );
    for (let n = -2; n <= 2; n++) {
      const x = 400 + 69 * n,
        y = 953 - 7.4 * n * n;
      at(x, y, 1 - Math.abs(n) * 0.092, -n * 0.14, () => {
        shape('M-38 -46Q0 4 38 -46M-38 -39Q0 11 38 -39', null, ivory, 3);
        for (let j = -3; j <= 3; j++) ellipse(10 * j, 13 - 1.7 * j * j, 3, 3, '#d998ac');
        for (let j = 0; j < 3; j++) ellipse(0, -68 - j * 33, 3, 3, ivory);
      });
    }
    for (const s of [-1, 1]) {
      g.save();
      g.translate(400, 0);
      g.scale(s, 1);
      shape('M25 655Q22 741 38 928Q43 739 38 661M62 654Q84 755 107 913Q98 743 75 660', '#9d477733');
      shape(
        'M41 659Q61 768 53 898Q72 776 41 659M75 656Q114 745 130 882Q129 748 75 656',
        '#fff7e86e',
      );
      ribbon(g, 38, 923, 0.39, -0.12);
      ribbon(g, 107, 906, 0.37, -0.26);
      g.restore();
    }
    shape('M307 619Q400 635 493 619L494 663Q400 685 306 663Z', satin(305, 190), ink, 2.5);
    shape('M310 626Q400 641 490 626M310 656Q400 676 490 656', null, ivory, 2);
    ribbon(g, 400, 646, 1.42);
  }
  return { bodice, skirt, hair };
}
