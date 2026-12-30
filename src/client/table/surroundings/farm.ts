import * as THREE from 'three';
import { randomFrom } from '../arenas/scenery.ts';
import { BACK, bush, cover, FRONT, outside, patches, railFence, road, Shade, shapes, Spot, Surroundings, tree, WIDE } from './kit.ts';

// Around the backyard: the lawn is part of a farm, with wheat, vegetables, an orchard, sheep and a windmill.

const { cyl, cone, globe, bead, cube } = shapes;
/** The upper part of a tuft of wheat. */
const tuft = new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.6);

export function farm(root: THREE.Group): void {
  const r = randomFrom(31);
  const s = new Surroundings();
  const shade = new Shade();
  const LEAF = ['#58a548', '#66b552', '#4c963f', '#73c05c'];
  const WOOD = '#f3e3bf';

  // A white fence around the lawn, open where the lane comes in.
  for (const [a, b] of [[[-1240, -700], [-130, -700]], [[150, -700], [1240, -700]], [[-1240, -700], [-1240, 1000]], [[1240, -700], [1240, 1000]], [[-1240, 1000], [1240, 1000]]]) railFence(s, a, b, WOOD);
  for (const x of [-130, 150]) s.box(22, 96, 22, x, 46, -700, "#fff3da");

  // Wheat on the left, vegetables in the middle and an orchard on the right.
  for (let z = -1050; z > -2100; z -= 74) {
    s.add(cyl, r.pick(['#e2b84a', '#dcae42']), -985, 4, z, { rz: Math.PI / 2, size: [34, 1850, 33] });
    // Ears of wheat in tufts along every row.
    for (let x = -1890; x < -70; x += 46) s.add(tuft, r.pick(['#f0cf69', '#e9c355', '#f5d97c']), x + r.span(-8, 8), 38 + r.span(-3, 5), z + r.span(-6, 6), { rz: r.span(-0.2, 0.2), size: [27, 24, 23] });
  }
  for (let i = 0; i < 9; i++) {
    const x = 190 + i * 100;
    s.add(cyl, '#8b5f3d', x, 0, -1500, { rx: Math.PI / 2, size: [30, 920, 16] });
    for (let z = -1070; z > -1950; z -= 74) {
      const kind = Math.floor(i / 3);
      if (kind === 0) s.add(bead, r.pick(['#8fd070', '#7cc25f']), x, 24, z, { size: [27, 22, 27] });
      else if (kind === 1) {
        s.add(bead, '#ee8a35', x + 6, 22, z, { size: [24, 18, 24] });
        s.add(bead, '#5aa246', x - 16, 20, z + 18, { size: [16, 9, 16] });
      } else s.add(cone, r.pick(['#5aa246', '#4c963f']), x, 34, z, { size: [20, 52, 20] });
    }
  }
  for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) tree(s, shade, r, 1460 + i * 250 + r.span(-16, 16), -1720 + k * 330 + r.span(-16, 16), r.span(170, 205), LEAF, '#e2483d');
  for (const [x, z] of [[-1500, -560], [-1720, -300], [-2150, -700], [-2400, -200], [-1480, 420], [-1900, 700], [-2300, 500]]) tree(s, shade, r, x, z, r.span(200, 260), LEAF);
  for (const [x, z] of [[-1330, -640], [-1420, 120], [1330, -330], [1340, 420], [-520, -760], [900, -640]]) bush(s, shade, r, x, z, r.span(28, 40), LEAF);

  // Sheep on the pasture.
  for (const [x, z, t] of [[-1500, -150, 0.4], [-1680, 60, 2.2], [-1420, -330, -0.8], [-1860, -120, 1.4], [-1600, 260, 3.4]]) {
    shade.add(x, z, 62, 44);
    const p = new Spot(s, x, z, t);
    for (const [u, y, v, k] of [[0, 40, 0, 30], [-20, 42, 6, 24], [20, 43, -4, 25], [0, 52, 0, 24]]) p.put(globe, '#fff8ea', u, y, v, [k, k * 0.86, k * 0.86]);
    p.put(globe, '#4b3a35', 47, 48, 0, [14, 15, 12]);
    for (const u of [-18, 18]) for (const v of [-11, 11]) p.put(cyl, '#4b3a35', u, 9, v, [4, 22, 4]);
  }

  // The tractor waits on the lane, with a trailer of hay.
  shade.add(560, -870, 150, 80);
  shade.add(810, -870, 130, 80);
  const t = new Spot(s, 560, -870, Math.PI);
  t.box(120, 42, 46, 34, 44, 0, '#d9483c').box(66, 34, 62, -42, 36, 0, '#c23d33').box(6, 58, 6, -14, 70, 26, '#3a2f2b').box(6, 58, 6, -14, 70, -26, '#3a2f2b')
    .box(6, 58, 6, -70, 70, 26, '#3a2f2b').box(6, 58, 6, -70, 70, -26, '#3a2f2b').box(74, 8, 68, -42, 126, 0, '#fff3da').box(8, 34, 38, 95, 46, 0, '#3a2f2b')
    .put(cyl, '#3a2f2b', 58, 104, 0, [4, 44, 4]);
  for (const v of [-42, 42]) {
    for (const [u, k] of [[-46, 44], [66, 27]]) t.put(cyl, '#3a2f2b', u, k, v, [k, 20, k], 0, Math.PI / 2).put(cyl, '#f2c84b', u, k, v, [k * 0.5, 23, k * 0.5], 0, Math.PI / 2);
  }
  const c = new Spot(s, 810, -870, 0);
  c.box(190, 10, 92, 0, 36, 0, '#a9733f').box(190, 22, 6, 0, 46, 44, '#c58d55').box(190, 22, 6, 0, 46, -44, '#c58d55').box(110, 6, 8, -140, 36, 0, '#5b4632');
  for (const [u, y] of [[-48, 46], [48, 46], [0, 94]]) c.box(88, 48, 76, u, y, 0, '#f0cc62').box(6, 50, 78, u, y, 0, '#b9853c');
  for (const v of [-50, 50]) c.put(cyl, '#3a2f2b', 0, 26, v, [26, 14, 26], 0, Math.PI / 2);

  // The windmill, in the corner behind the right farmhouse.
  const m = new Spot(s, 1040, -560, 0.35);
  shade.add(1040, -560, 90, 80);
  for (let i = 0; i < 5; i++) m.put(cyl, i % 2 ? '#fff3da' : '#f3e0ba', 0, 24 + i * 46, 0, [66 - i * 7, 48, 66 - i * 7]);
  m.put(cone, '#d9574a', 0, 262, 0, [50, 62, 50]).box(34, 62, 6, 0, 0, 62, '#a8392f').box(22, 26, 6, 0, 120, 50, '#5b8fb0').put(cyl, '#5b4632', 0, 222, 52, [6, 40, 6], 0, Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + 0.4;
    m.put(cube, '#7a5638', -Math.sin(a) * 66, 222 + Math.cos(a) * 66, 68, [7, 134, 5], 0, 0, a);
    m.put(cube, '#fff8ea', -Math.sin(a) * 78 + Math.cos(a) * 16, 222 + Math.cos(a) * 78 + Math.sin(a) * 16, 66, [28, 100, 3], 0, 0, a);
  }
  // A scarecrow in the wheat.
  const w = new Spot(s, -760, -1010, 0.2);
  w.box(8, 130, 8, 0, 0, 0, '#7a5638').box(120, 8, 8, 0, 92, 0, '#7a5638').box(54, 56, 20, 0, 56, 0, '#4f7fb0').box(108, 16, 18, 0, 88, 0, '#4f7fb0')
    .put(globe, '#f3d7a0', 0, 130, 0, [18, 19, 18]).put(cyl, '#b9853c', 0, 144, 0, [32, 4, 32]).put(cone, '#c9964a', 0, 160, 0, [18, 30, 18]);

  root.add(outside((g) => {
    cover(g, '#6fc256');
    patches(g, r, 130, [-WIDE, WIDE, BACK, FRONT], ['139,214,104', '86,170,70'], 0.32);
    g.fillStyle = '#d9b050';
    g.fillRect(-1970, -2140, 1950, 1130);
    g.fillStyle = '#a5754b';
    g.fillRect(130, -2010, 930, 990);
    road(g, [[-WIDE, -960], [-1500, -850], [-400, -880], [700, -870], [1500, -860], [WIDE, -1000]], 150, '#dcbd85', '#c9a870');
    road(g, [[10, -880], [10, -760], [10, -600]], 110, '#dcbd85', '#c9a870');
    shade.paint(g);
  }));
  s.into(root);
}
