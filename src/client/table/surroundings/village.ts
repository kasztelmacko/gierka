import type * as THREE from 'three';
import { mix } from '../../../net/palette.ts';
import { randomFrom } from '../arenas/scenery.ts';
import { BACK, bush, cover, FRONT, outside, patches, pine, railFence, road, Shade, shapes, Spot, Surroundings, tree, WIDE } from './kit.ts';

// Around the castle: a village behind the moat, with a market square, and a forest around it.

const { cyl, globe, prism } = shapes;

export function village(root: THREE.Group): void {
  const r = randomFrom(53);
  const s = new Surroundings();
  const shade = new Shade();
  const PINE = ['#3f7a4a', '#4a8853', '#54955b', '#62a465'];
  const LEAF = ['#5d9450', '#6ca45c', '#548a48'];
  const ROOFS = ['#b9573f', '#a94c38', '#c4674a', '#7a4b8c'];
  const BEAM = '#6b4a30';

  const house = (x: number, z: number, turn: number, k = 1, roof = r.pick(ROOFS)) => {
    const [w, h, d] = [190, 104, 130];
    shade.add(x, z, 150 * k, 120 * k, turn);
    const p = new Spot(s, x, z, turn, k);
    p.box(w + 8, 22, d + 8, 0, -4, 0, '#a89d8d').box(w, h, d, 0, 10, 0, '#f4e8cf');
    for (const v of [-1, 1]) {
      for (const u of [-92, -34, 34, 92]) p.box(9, h, 5, u, 14, v * 65, BEAM);
      for (const y of [58, 108]) p.box(w, 8, 5, 0, y, v * 65, BEAM);
      p.box(34, 50, 6, 0, 14, v * 65, '#7c5535');
      for (const u of [-63, 63]) p.box(26, 28, 6, u, 72, v * 65, '#ffd98a').box(3, 28, 8, u, 72, v * 65, BEAM);
    }
    for (const u of [-1, 1]) for (const v of [-62, 0, 62]) p.box(5, h, 9, u * 95, 14, v, BEAM);
    // Two sizes of the same roof look like rows of tiles.
    p.put(prism, roof, 0, 110, 0, [w + 34, 96, d + 42]).put(prism, mix(roof, '#2a1a1a', 0.18), 0, 106, 0, [w + 26, 92, d + 54]);
    p.box(24, 72, 24, 52, 150, -22, '#a89d8d').box(30, 8, 30, 52, 220, -22, '#8d8274');
  };
  house(-900, -850, 0.12);
  house(-560, -820, -0.05);
  house(-240, -840, 0.06, 0.95);
  house(760, -800, -0.22, 1.05);
  house(1130, -700, -0.6);
  house(-1100, -1240, 0.15);
  house(-700, -1230, 0);
  house(-310, -1250, -0.1, 1.05);
  house(520, -1260, 0.1);
  house(900, -1190, -0.25);
  house(1480, -330, -1.35);
  house(1520, 330, -1.8, 0.95);
  house(-1450, -330, 1.4);

  // The square, with a well and three stalls.
  const well = new Spot(s, 230, -930, 0.2);
  shade.add(230, -930, 70, 60);
  well.put(cyl, '#b9ae9c', 0, 20, 0, [44, 44, 44]).put(cyl, '#4a9fbd', 0, 43, 0, [34, 2, 34]).box(8, 100, 8, -40, 0, 0, BEAM).box(8, 100, 8, 40, 0, 0, BEAM).put(prism, ROOFS[0], 0, 98, 0, [120, 40, 90]);
  for (const [x, z, turn, color] of [[60, -790, 0.1, '#d9574a'], [420, -800, -0.15, '#3f7fb5'], [430, -1050, 0.1, '#e2a93b']] as const) {
    const p = new Spot(s, x, z, turn);
    shade.add(x, z, 90, 60, turn);
    p.box(120, 40, 50, 0, 0, 10, '#a9733f');
    for (const u of [-58, 58]) for (const v of [-34, 34]) p.box(6, 92, 6, u, 0, v, BEAM);
    for (let i = 0; i < 6; i++) p.box(23, 6, 92, (i - 2.5) * 23, 92, 0, i % 2 ? '#fff6e0' : color, 0, 0.18);
    for (let i = 0; i < 5; i++) p.put(globe, r.pick(['#e2483d', '#f0b83e', '#7cc25f']), (i - 2) * 22, 48, 10, [10, 9, 10]);
  }
  // A cart with hay.
  const cart = new Spot(s, 1290, -120, 1.2);
  shade.add(1290, -120, 90, 60, 1.2);
  cart.box(130, 10, 70, 0, 30, 0, '#8a5f3c').put(globe, '#ecc95e', 0, 48, 0, [58, 34, 32]).box(100, 5, 6, 110, 32, 24, BEAM).box(100, 5, 6, 110, 32, -24, BEAM);
  for (const v of [-42, 42]) cart.put(cyl, BEAM, 0, 28, v, [30, 8, 30], 0, Math.PI / 2);

  // The forest leaves the village, the roads and the fields free.
  const roadAt = (x: number, z: number) => Math.abs(z + 1040) < 120 || (Math.abs(z) < 150 && Math.abs(x) > 1000);
  for (let i = 0; i < 420; i++) {
    const [x, z] = [r.span(-WIDE, WIDE), r.span(-2500, 1200)];
    const near = Math.abs(x) < 1330 && z > -1420;
    const right = x > 1000 && x < 1720 && Math.abs(z) < 620;
    const field = x > 1230 && x < 2130 && z > -1420 && z < -820;
    if (near || right || field || roadAt(x, z) || (x < 0 && x > -1650 && Math.abs(z + 330) < 260)) continue;
    if (r.next() < 0.78) pine(s, shade, r, x, z, r.span(190, 290), PINE);
    else tree(s, shade, r, x, z, r.span(170, 230), LEAF);
  }
  for (const [x, z] of [[-1190, -640], [-720, -660], [560, -650], [1180, 640], [-1160, 560], [1200, -480]]) bush(s, shade, r, x, z, r.span(26, 40), LEAF);
  for (let i = 0; i < 9; i++) s.add(cyl, r.pick(['#e6c668', '#dcb956']), 1680, 0, -1390 + i * 66, { rz: Math.PI / 2, size: [34, 860, 24] });
  railFence(s, [1220, -800], [2140, -800], '#8a5f3c', 50);

  root.add(outside((g) => {
    cover(g, '#86b765');
    patches(g, r, 130, [-WIDE, WIDE, BACK, FRONT], ['160,205,120', '104,158,82'], 0.32);
    g.fillStyle = 'rgba(58,96,62,0.5)';
    for (const [x, z, w, d] of [[-2300, -900, 900, 1500], [2500, 300, 700, 1300], [0, -2150, 3000, 620]]) g.beginPath(), g.ellipse(x, z, w, d, 0, 0, 7), g.fill();
    const DIRT = '#cdb88e';
    road(g, [[-WIDE, -1100], [-1500, -1040], [-400, -1050], [500, -1040], [1200, -960], [1330, -520], [1300, 0], [1080, 0]], 120, DIRT, '#b7a47b');
    road(g, [[1100, 0], [1600, 0], [WIDE, 160]], 120, DIRT, '#b7a47b');
    road(g, [[-1080, 0], [-1700, 0], [-WIDE, 120]], 120, DIRT, '#b7a47b');
    g.fillStyle = DIRT;
    g.beginPath();
    g.ellipse(250, -930, 330, 190, 0, 0, 7);
    g.fill();
    for (let i = 0; i < 260; i++) {
      const a = r.span(0, 7);
      const k = Math.sqrt(r.next());
      g.fillStyle = r.pick(['#dccaa4', '#bfaa80', '#d5c199']);
      g.beginPath();
      g.ellipse(250 + 310 * k * Math.cos(a), -930 + 172 * k * Math.sin(a), 15, 10, a, 0, 7);
      g.fill();
    }
    shade.paint(g);
  }));
  s.into(root);
}
