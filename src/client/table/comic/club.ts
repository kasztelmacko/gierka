import * as THREE from 'three';
import {
  FIELD_HALF_X, FIELD_HALF_Y, GOAL_DEPTH, GOAL_HALF_Y, RAIL_TOP, RAIL_WIDTH, ROD_HEIGHT, RODS, ROOM_FLOOR, TABLE_BOTTOM, TABLE_HALF_X, TABLE_HALF_Y,
} from '../../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, randomFrom, surface, Swarm } from './scenery.ts';
import { drawn, flat, INK, InkScenery } from './ink-scenery.ts';
import { ball, bead, cone, cube, cyl, type G, LEAF, paper, plate, PUFFS, wide } from './pieces.ts';

// The standard arena as a comic drawing: a well-used foosball table of honey-coloured wood with metal fittings, in
// a club room with a sofa, pinball machines, a pool table and a bar. The table is as large as in src/core.

const [HONEY, AMBER, WALNUT, CREAM] = ['#f8c988', '#e39a4e', '#8a4636', '#fff0cf'];
const [STEEL, STEEL_DARK, RUBBER] = ['#dbe3f5', '#8f9ac4', '#39345c'];
const [RED, YELLOW, TEAL, BLUE, VIOLET, PINK] = ['#e9504a', '#ffc83d', '#2ba39c', '#4a78d8', '#8a63d0', '#f58fb0'];
const [WALL, PANEL] = ['#58b3aa', '#c57a52'];
const PLANTS = ['#4fc97c', '#38b48a', '#7fe389'];

const line = (g: G, w: number, c: string, pts: number[][]) => {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.stroke();
};
const disc = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const star = (r: number, sharp = 0.45): [number, number][] => Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 + Math.PI / 2, q = i % 2 ? r * sharp : r; return [q * Math.cos(a), q * Math.sin(a)]; });
/** A football, drawn flat. */
function football(g: G, x: number, y: number, r: number): void {
  disc(g, x, y, r, '#fff7e4');
  g.fillStyle = g.strokeStyle = INK;
  g.lineWidth = r * 0.09;
  g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.clip();
  g.beginPath(); for (let i = 0; i < 5; i++) { const a = i * 1.257 - 1.571; g.lineTo(x + r * 0.36 * Math.cos(a), y + r * 0.36 * Math.sin(a)); } g.fill();
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 - 1.571, [c, s] = [Math.cos(a), Math.sin(a)];
    line(g, r * 0.09, INK, [[x + r * 0.36 * c, y + r * 0.36 * s], [x + r * 0.72 * c, y + r * 0.72 * s]]);
    g.beginPath(); for (let j = 0; j < 5; j++) { const b = a + Math.PI + j * 1.257; g.lineTo(x + r * (1.02 * c + 0.33 * Math.cos(b)), y + r * (1.02 * s + 0.33 * Math.sin(b))); } g.fill();
  }
  g.restore();
}

/** Wood with a long grain, some knots, and pale spots where hands have rubbed it for years. */
function grain(seed: number, worn: boolean): THREE.Material {
  const r = randomFrom(seed);
  return drawn(512, 1024, (g) => {
    for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#ffe6c4' : '#f7d7c0'; g.fillRect(r.span(0, 480), 0, r.span(20, 60), 1024); }
    for (let i = 0; i < 25; i++) {
      const x = 10 + i * 20.5 + r.span(-7, 7), y = r.span(0, 1024), l = r.span(160, 520), bend = r.span(-9, 9);
      g.strokeStyle = i % 4 ? '#c07a64' : '#9a5060'; g.lineWidth = i % 4 ? 4 : 5;
      for (const turn of [0, -1024]) { g.beginPath(); g.moveTo(x, y + turn); g.quadraticCurveTo(x + bend, y + turn + l / 2, x, y + turn + l); g.stroke(); }
    }
    for (const [x, y] of [[120, 300], [380, 760]]) {
      g.fillStyle = '#f7d7c0'; g.beginPath(); g.ellipse(x, y, 34, 84, 0, 0, 7); g.fill();
      g.strokeStyle = '#9a5060'; g.lineWidth = 5;
      for (const [a, b] of [[8, 20], [20, 48], [34, 84]]) { g.beginPath(); g.ellipse(x, y, a, b, 0, 0.3, 6.1); g.stroke(); }
    }
    if (worn) for (let i = 0; i < 9; i++) { const [x, y] = [r.span(30, 480), r.span(30, 990)]; line(g, 6, '#fff4dc', [[x, y], [x + r.span(-26, 26), y + r.span(30, 90)]]); }
  });
}

function pictures() {
  const r = randomFrom(26);
  // The painted side of the table, 1400 by 116 mm: stripes, stars and a winged ball.
  const side = drawn(2048, 170, (g) => {
    g.fillStyle = '#1f8a94'; g.fillRect(0, 0, 2048, 170);
    const wave = (off: number, w: number, c: string) => line(g, w, c, Array.from({ length: 65 }, (_, i) => [i * 32, 85 + off + (Math.abs(i - 32) < 9 ? 0 : 20 * Math.sin((Math.abs(i - 32) - 9) * 0.2)) ]));
    wave(34, 26, '#e9504a'); wave(8, 26, '#ffc83d'); wave(-18, 26, '#fff0cf');
    for (const [x, y, q] of [[150, 128, 20], [480, 28, 17], [660, 140, 15], [1400, 30, 16], [1590, 138, 20], [1900, 30, 18]]) { g.fillStyle = '#fff0cf'; g.beginPath(); for (const [u, v] of star(q)) g.lineTo(x + u, y - v); g.fill(); }
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#fff0cf' : '#ffc83d'; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(1024 + s * 40, 50 + i * 24); g.lineTo(1024 + s * (270 - i * 42), 28 + i * 26); g.lineTo(1024 + s * (226 - i * 36), 58 + i * 24); g.lineTo(1024 + s * 40, 76 + i * 20); g.closePath(); g.fill(); g.stroke(); }
    football(g, 1024, 85, 72);
    // The paint has come off in places.
    for (let i = 0; i < 26; i++) { const [x, y] = [r.span(0, 2048), r.next() < 0.5 ? r.span(0, 16) : r.span(152, 170)]; g.fillStyle = '#f0b878'; g.beginPath(); g.ellipse(x, y, r.span(10, 34), r.span(5, 11), r.span(-0.3, 0.3), 0, 7); g.fill(); }
  });
  // Marquetry: a dark strip with pale diamonds, let into the rails.
  const inlay = drawn(256, 64, (g) => {
    g.fillStyle = '#7a3a34'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#ffe2a8'; g.fillRect(0, 0, 256, 7); g.fillRect(0, 57, 256, 7);
    for (const [x, c] of [[64, '#ffe2a8'], [192, '#3fb0a8']] as const) { g.fillStyle = c; g.beginPath(); for (const [u, v] of [[-44, 0], [0, -20], [44, 0], [0, 20]]) g.lineTo(x + u, 32 + v); g.fill(); }
  });
  const boards = drawn(512, 512, (g) => { for (let x = 0; x < 512; x += 128) { g.fillStyle = r.pick(['#fff', '#ffe9da', '#f3d9d4']); g.fillRect(x, 0, 128, 512); line(g, 8, '#8a4a56', [[x, 0], [x, 512]]); line(g, 5, '#c08a80', [[x + 50, r.span(0, 200)], [x + 54, r.span(260, 500)]]); } });
  const leather = drawn(256, 256, (g) => { g.fillStyle = '#ffd9dc'; g.beginPath(); g.ellipse(80, 60, 60, 24, 0.2, 0, 7); g.fill(); for (const [x, y] of [[180, 150], [60, 200]]) line(g, 6, '#a86a7a', [[x, y], [x + 40, y + 10], [x + 60, y + 4]]); });
  const poster = (kind: number) => drawn(300, 380, (g) => {
    g.fillStyle = ['#e9504a', '#2b5f9c', '#ffc83d'][kind]; g.fillRect(0, 0, 300, 380);
    if (kind === 0) { for (let i = 0; i < 12; i++) { const a = i * 0.524; g.fillStyle = '#f58a3c'; g.beginPath(); g.moveTo(150, 190); g.lineTo(150 + 330 * Math.cos(a), 190 + 330 * Math.sin(a)); g.lineTo(150 + 330 * Math.cos(a + 0.26), 190 + 330 * Math.sin(a + 0.26)); g.fill(); } football(g, 150, 190, 84); }
    if (kind === 1) { g.fillStyle = '#ffc83d'; g.strokeStyle = INK; g.lineWidth = 9; g.beginPath(); g.moveTo(84, 80); g.lineTo(216, 80); g.quadraticCurveTo(212, 206, 164, 222); g.lineTo(166, 270); g.lineTo(204, 300); g.lineTo(96, 300); g.lineTo(134, 270); g.lineTo(136, 222); g.quadraticCurveTo(88, 206, 84, 80); g.fill(); g.stroke(); for (const s of [1, -1]) { g.beginPath(); g.arc(150 + s * 78, 122, 28, s > 0 ? -1.6 : 1.4, s > 0 ? 1.8 : 4.8); g.stroke(); } g.fillStyle = '#fff0cf'; g.beginPath(); for (const [u, v] of star(30)) g.lineTo(150 + u, 140 - v); g.fill(); }
    if (kind === 2) { for (const [x, c] of [[90, '#2b5f9c'], [210, '#e9504a']] as const) { line(g, 12, '#8f9ac4', [[0, 176], [300, 176]]); g.strokeStyle = INK; g.lineWidth = 9; g.fillStyle = c; g.beginPath(); g.roundRect(x - 32, 130, 64, 110, 12); g.fill(); g.stroke(); g.beginPath(); g.moveTo(x - 22, 240); g.lineTo(x - 28, 320); g.lineTo(x + 28, 320); g.lineTo(x + 22, 240); g.fill(); g.stroke(); g.beginPath(); g.arc(x, 96, 32, 0, 7); g.fill(); g.stroke(); } }
    g.strokeStyle = '#fff0cf'; g.lineWidth = 16; g.strokeRect(12, 12, 276, 356);
  });
  /** The field of a pinball machine, between its bumpers. */
  const pinball = (a: string, b: string) => drawn(256, 512, (g) => {
    g.fillStyle = a; g.fillRect(0, 0, 256, 512);
    g.fillStyle = b; g.beginPath(); g.moveTo(0, 340); g.quadraticCurveTo(128, 190, 256, 340); g.lineTo(256, 420); g.quadraticCurveTo(128, 270, 0, 420); g.fill();
    for (const [x, y, q] of [[40, 60, 18], [214, 90, 16], [128, 330, 26], [60, 220, 14], [200, 230, 14]]) { g.fillStyle = '#fff0cf'; g.beginPath(); for (const [u, v] of star(q)) g.lineTo(x + u, y - v); g.fill(); }
    for (let i = 0; i < 6; i++) disc(g, 78 + i * 20, 440 - 22 * Math.sin((i / 5) * Math.PI), 6, '#ffc83d');
  });
  const lamps = [RED, YELLOW, TEAL].map(() => { const m = flat(); m.userData.glow = true; return m as THREE.MeshLambertMaterial; });
  return {
    wood: grain(5, true), dark: grain(9, false), side, inlay, boards, leather, plain: flat(), lamps,
    posters: [0, 1, 2].map(poster), fields: [pinball('#a8406e', '#e9504a'), pinball('#2a5f9e', '#2ba39c'), pinball('#c26a2c', '#ffc83d')],
  };
}
type Kit = ReturnType<typeof pictures>;

// ---- The table.
function table(s: InkScenery, k: Kit): void {
  const high = RAIL_TOP - TABLE_BOTTOM, mid = (RAIL_TOP + TABLE_BOTTOM) / 2, back = FIELD_HALF_X + GOAL_DEPTH;
  const rail = FIELD_HALF_Y + RAIL_WIDTH / 2;
  s.thing();
  for (const q of [1, -1]) {
    s.box(k.wood, TABLE_HALF_X * 2, high, RAIL_WIDTH, 0, mid, q * rail, HONEY, {}, 420, 4);
    for (const e of [1, -1]) s.box(k.wood, TABLE_HALF_X - FIELD_HALF_X, high, FIELD_HALF_Y - GOAL_HALF_Y, e * (TABLE_HALF_X + FIELD_HALF_X) / 2, mid, q * (FIELD_HALF_Y + GOAL_HALF_Y) / 2, AMBER, {}, 420, 2);
  }
  for (const e of [1, -1]) s.box(k.wood, TABLE_HALF_X - back, high, GOAL_HALF_Y * 2, e * (TABLE_HALF_X + back) / 2, mid, 0, AMBER, {}, 420, 2);

  for (const q of [1, -1]) {
    // The strip is on the outer half, because the numbers of the rows are on the inner one.
    s.loose().add(k.inlay, new THREE.PlaneGeometry(1412, 19).rotateX(-Math.PI / 2), '#ffffff', 0, RAIL_TOP + 1, q * (rail + 14), [1, 1, 1], {}, [18, 1]);
    // The inside is lined with pale wood, and the outside is painted.
    s.loose().box(k.wood, FIELD_HALF_X * 2, 30, 2, 0, 17, q * FIELD_HALF_Y, '#ffd596', {}, 200, 0.4);
    s.thing().box(k.plain, 1414, 130, 4, 0, -50, q * TABLE_HALF_Y, WALNUT, {}, 200, 1).add(k.side, cube, '#ffffff', 0, -50, q * (TABLE_HALF_Y + 2.5), [1396, 114, 3], { ry: q > 0 ? 0 : Math.PI });
    s.thing().box(k.dark, TABLE_HALF_X * 2 + 12, 20, 12, 0, TABLE_BOTTOM + 8, q * TABLE_HALF_Y, WALNUT, {}, 260, 3);
    // Bearings, with a rubber ring where a row goes through.
    for (const { x } of RODS) for (const v of [1, -1]) {
      const z = q * (rail + v * (RAIL_WIDTH / 2 + 1));
      s.thing().add(k.plain, wide, STEEL, x, ROD_HEIGHT, z, [21, 5, 21], { rx: Math.PI / 2 }).add(k.plain, wide, RUBBER, x, ROD_HEIGHT, z + q * v, [12.5, 7, 12.5], { rx: Math.PI / 2 });
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.52; s.add(k.plain, bead, STEEL_DARK, x + 16.6 * Math.cos(a), ROD_HEIGHT + 16.6 * Math.sin(a), z + q * v * 2.5, [2.6, 2.6, 2]); }
    }
    for (const e of [1, -1]) {
      // Steel on the corners, held by screws.
      const [x, z] = [e * (TABLE_HALF_X - 24), q * (TABLE_HALF_Y - 24)];
      s.thing().box(k.plain, 56, 66, 56, e * (TABLE_HALF_X - 25), RAIL_TOP - 30, q * (TABLE_HALF_Y - 25), STEEL, {}, 200, 9);
      for (const [u, v] of [[-10, -10], [12, 8]]) s.add(k.plain, cyl, STEEL_DARK, x + u, RAIL_TOP + 3.4, z + v, [4.6, 2, 4.6]);
      for (const y of [58, 88]) s.add(k.plain, cyl, STEEL_DARK, x, y, q * (TABLE_HALF_Y + 3), [4.6, 2, 4.6], { rx: Math.PI / 2 });
      s.thing().box(k.plain, 40, 34, 40, e * (TABLE_HALF_X - 17), TABLE_BOTTOM + 14, q * (TABLE_HALF_Y - 17), STEEL, {}, 200, 7);
    }
  }
  for (const e of [1, -1]) {
    s.loose().add(k.inlay, new THREE.PlaneGeometry(612, 19).rotateX(-Math.PI / 2), '#ffffff', e * (TABLE_HALF_X - 15), RAIL_TOP + 1, 0, [1, 1, 1], { ry: Math.PI / 2 }, [8, 1]);
    // The goal: a steel frame, and red felt inside.
    s.thing(); for (const q of [1, -1]) s.box(k.plain, 10, 92, 9, e * FIELD_HALF_X, 46, q * (GOAL_HALF_Y + 4), STEEL, {}, 200, 2); s.box(k.plain, 10, 9, GOAL_HALF_Y * 2 + 17, e * FIELD_HALF_X, RAIL_TOP - 14, 0, STEEL, {}, 200, 2);
    s.loose(); for (const q of [1, -1]) s.box(k.leather, GOAL_DEPTH - 6, 96, 3, e * (FIELD_HALF_X + GOAL_DEPTH / 2 + 3), 50, q * (GOAL_HALF_Y - 0.5), RED, {}, 160, 0.5);
    s.box(k.leather, 3, 96, GOAL_HALF_Y * 2, e * (back - 0.5), 50, 0, RED, {}, 160, 0.5);
    s.thing().box(k.plain, 5, 130, 640, e * TABLE_HALF_X, -50, 0, WALNUT, {}, 200, 1).box(k.plain, 5, 112, 620, e * (TABLE_HALF_X + 2), -50, 0, '#1f8a94', {}, 200, 1).box(k.plain, 5, 18, 622, e * (TABLE_HALF_X + 3), -62, 0, RED).box(k.plain, 5, 18, 622, e * (TABLE_HALF_X + 3), -42, 0, YELLOW);
  }
  // A slot for coins, and the cup where the balls come back.
  const front = TABLE_HALF_Y + 4;
  s.thing().box(k.plain, 74, 92, 12, -560, -48, front + 4, STEEL, {}, 200, 4).box(k.plain, 6, 34, 3, -574, -36, front + 11, INK).add(k.plain, wide, RED, -544, -34, front + 12, [10, 8, 10], { rx: Math.PI / 2 }).box(k.plain, 42, 18, 3, -560, -76, front + 11, RUBBER);
  s.thing().box(k.dark, 150, 12, 46, 520, -98, front + 22, WALNUT, {}, 160, 3).box(k.dark, 150, 40, 8, 520, -78, front + 44, WALNUT, {}, 160, 3); for (const u of [-72, 72]) s.box(k.dark, 8, 44, 46, 520 + u, -78, front + 22, WALNUT, {}, 160, 3);
  s.box(k.plain, 120, 58, 3, 520, -52, front + 1, INK);
  for (const u of [-36, 4]) s.loose().add(k.plain, ball, CREAM, 520 + u, -72, front + 22, [19, 19, 19]);
  // Heavy legs that lean out, on steel feet.
  const long = TABLE_BOTTOM - ROOM_FLOOR;
  for (const e of [1, -1]) {
    for (const q of [1, -1]) {
      s.thing().box(k.wood, 96, long - 30, 96, e * 580, TABLE_BOTTOM - long / 2 + 14, q * 318, AMBER, { rz: e * 0.07, rx: -q * 0.05 }, 420, 6).box(k.plain, 116, 44, 116, e * 604, ROOM_FLOOR + 50, q * 334, STEEL, {}, 200, 8);
      s.thing().add(k.plain, wide, RUBBER, e * 606, ROOM_FLOOR + 14, q * 336, [40, 28, 40]);
    }
    s.thing().box(k.wood, 60, 70, 600, e * 588, -430, 0, HONEY, {}, 420, 5);
  }
  s.thing().box(k.wood, 1130, 60, 50, 0, -430, 0, HONEY, {}, 420, 5).loose();
}

// ---- The room. Everything stands on its floor.
const here = (s: InkScenery, x: number, z: number, turn = 0, size = 1) => s.at(x, ROOM_FLOOR, z, turn, size);

function sofa(s: InkScenery, k: Kit): void {
  here(s, -820, -1740, 0.03).thing().box(k.leather, 1520, 210, 500, 0, 150, 0, '#c43f5c', {}, 420, 40).box(k.leather, 1520, 330, 170, 0, 400, -210, '#c43f5c', { rx: -0.08 }, 420, 60);
  for (const u of [-740, 740]) s.thing().box(k.leather, 190, 380, 560, u, 220, 10, '#a83250', {}, 420, 70);
  for (const u of [-430, 0, 430]) s.thing().box(k.leather, 420, 120, 430, u, 300, 40, '#e0607a', {}, 420, 44).add(k.plain, bead, '#8a2446', u, 361, 40, [14, 8, 14]);
  for (const u of [-690, 690]) for (const v of [-190, 200]) s.thing().add(k.plain, cyl, WALNUT, u, 24, v, [30, 60, 30]);
  s.thing().box(k.plain, 270, 250, 90, -500, 470, -80, YELLOW, { rx: -0.3, rz: 0.24 }, 160, 38);
  s.thing().box(k.plain, 270, 250, 90, 520, 470, -80, TEAL, { rx: -0.3, rz: -0.2 }, 160, 38);
  // The cat of the club sleeps through every match.
  const fur = '#8f86c8', stripe = '#5b4f9c';
  s.thing().add(k.plain, ball, fur, 40, 430, 60, [150, 84, 112]).add(k.plain, ball, fur, -92, 432, 118, [72, 62, 60]);
  for (const q of [1, -1]) s.add(k.plain, cone, fur, -92 + q * 40, 494, 112, [24, 50, 20], { rz: -q * 0.3 });
  s.add(k.plain, new THREE.TorusGeometry(130, 22, 10, 26, 2.6), fur, 30, 380, 80, [1, 1, 1], { rx: Math.PI / 2, rz: 0.4 });
  for (const u of [10, 60, 110]) s.add(k.plain, ball, stripe, u, 446, 58, [13, 76, 98 - Math.abs(u - 40) * 0.3]);
  s.loose(); for (const q of [1, -1]) s.box(k.plain, 26, 6, 6, -92 + q * 28, 436, 176, INK, { rz: q * 0.2 }); s.add(k.plain, bead, PINK, -92, 420, 179, [9, 7, 6]);
  s.home();
}

function lowTable(s: InkScenery, k: Kit): void {
  here(s, -820, -1130, -0.05).thing().box(k.dark, 860, 50, 420, 0, 285, 0, '#c9744a', {}, 300, 12); for (const u of [-360, 360]) for (const v of [-150, 150]) s.box(k.dark, 54, 270, 54, u, 135, v, WALNUT);
  s.thing().add(k.plain, new THREE.CylinderGeometry(46, 36, 110, 20), RED, -220, 365, 30).add(k.plain, cyl, CREAM, -220, 422, 30, [48, 8, 48]).add(k.plain, cyl, CREAM, -206, 460, 30, [6, 100, 6], { rz: -0.2 });
  s.thing().add(k.plain, new THREE.CylinderGeometry(46, 36, 110, 20), BLUE, -80, 365, -80).add(k.plain, cyl, CREAM, -80, 422, -80, [48, 8, 48]).add(k.plain, cyl, RED, -68, 460, -80, [6, 100, 6], { rz: -0.2 });
  // Half of a pizza is left.
  s.thing().box(k.plain, 330, 14, 300, 190, 317, 20, '#f3d3a4', { ry: 0.2 }).add(k.plain, new THREE.CylinderGeometry(120, 120, 14, 30, 1, false, 0.4, 3.9), YELLOW, 190, 330, 20).add(k.plain, new THREE.CylinderGeometry(124, 124, 12, 30, 1, true, 0.4, 3.9), AMBER, 190, 330, 20);
  for (const a of [0.8, 1.6, 2.5, 3.4, 4]) s.loose().add(k.plain, cyl, RED, 190 + 76 * Math.sin(a), 338, 20 + 76 * Math.cos(a), [19, 5, 19]);
  s.home();
}

function pinballs(s: InkScenery, k: Kit): void {
  [[RED, 480], [TEAL, 1010], [YELLOW, 1540]].forEach(([paint, x], i) => {
    const c = paint as string, tilt = 0.09, glow = k.lamps[i];
    here(s, x as number, -1420, -0.05 * i).thing();
    for (const u of [-190, 190]) for (const v of [-420, 420]) s.box(k.plain, 40, 620, 40, u, 310, v, STEEL);
    s.thing().box(k.plain, 460, 200, 950, 0, 690, 0, '#4a3f8c', { rx: tilt }, 160, 10).box(k.plain, 38, 52, 970, -220, 806, 0, c, { rx: tilt }, 160, 8).box(k.plain, 38, 52, 970, 220, 806, 0, c, { rx: tilt }, 160, 8).box(k.plain, 476, 66, 44, 0, 756, 482, c, {}, 160, 10);
    s.loose().add(k.fields[i], new THREE.PlaneGeometry(404, 910).rotateX(-Math.PI / 2), '#ffffff', 0, 797, 0, [1, 1, 1], { rx: tilt });
    const y = (v: number) => 806 - v * tilt;
    for (const [u, v] of [[-90, -210], [90, -230], [0, -90]]) s.thing().add(k.plain, wide, CREAM, u, y(v), v, [62, 26, 62], { rx: tilt }).add(k.plain, wide, INK, u, y(v) + 18, v, [36, 20, 36], { rx: tilt }).add(glow, wide, c, u, y(v) + 32, v, [50, 14, 50], { rx: tilt });
    for (const [u, v] of [[-150, 30], [150, 10], [-150, -340], [150, -350], [0, -350]]) s.loose().add(glow, wide, CREAM, u, y(v), v, [22, 20, 22], { rx: tilt });
    for (const q of [-1, 1]) s.loose().add(k.plain, cube, CREAM, q * 74, y(330), 330, [126, 24, 30], { rx: tilt, ry: -q * 0.45 }).add(k.plain, cube, c, q * 164, y(215), 215, [26, 26, 190], { rx: tilt, ry: q * 0.35 }).add(k.plain, wide, RED, q * 238, 706, 380, [24, 16, 24], { rz: Math.PI / 2 });
    s.add(k.plain, ball, STEEL, 60, y(120) + 8, 120, [22, 22, 22]);
    // The back, with lights around the picture.
    s.thing().box(k.plain, 490, 640, 130, 0, 1130, -470, '#4a3f8c', {}, 160, 12).box(k.plain, 440, 450, 10, 0, 1150, -402, c);
    s.loose().add(k.posters[(i + 1) % 3], cube, '#ffffff', 0, 1150, -394, [330, 400, 8]);
    for (let j = 0; j < 7; j++) s.add(glow, bead, CREAM, -192 + j * 64, 1408, -400, [17, 17, 14]);
    for (const q of [1, -1]) for (let j = 0; j < 5; j++) s.add(glow, bead, CREAM, q * 194, 980 + j * 85, -394, [15, 15, 12]);
    s.home();
  });
}

function poolTable(s: InkScenery, k: Kit): void {
  here(s, 1960, -480, 0.3).thing();
  for (const [u, v, w, d] of [[0, 384, 1540, 100], [0, -384, 1540, 100], [720, 0, 100, 680], [-720, 0, 100, 680]]) s.box(k.dark, w, 150, d, u, 690, v, '#b5563f', {}, 300, 14);
  s.thing().box(k.dark, 1440, 130, 760, 0, 600, 0, WALNUT, {}, 300, 6).loose().box(k.plain, 1340, 20, 670, 0, 734, 0, '#3f8fd0');
  for (const u of [-620, 620]) for (const v of [-310, 310]) s.thing().add(k.dark, new THREE.CylinderGeometry(76, 46, 480, 16), '#b5563f', u, 290, v).add(k.plain, ball, YELLOW, u, 50, v, [58, 50, 58]);
  for (const u of [-680, 0, 680]) for (const v of [-348, 348]) s.thing().add(k.plain, wide, YELLOW, u, 764, v, [66, 8, 66]).add(k.plain, wide, INK, u, 767, v, [50, 10, 50]);
  const colors = [YELLOW, BLUE, RED, VIOLET, '#f58a3c', TEAL, '#8a2446', INK, YELLOW, BLUE];
  colors.forEach((c, i) => { const row = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2), [u, v] = [280 + row * 62, (i - (row * (row + 1)) / 2 - row / 2) * 70]; s.thing().add(k.plain, ball, c, u, 778, v, [34, 34, 34]).add(k.plain, bead, CREAM, u - 6, 804, v + 8, [15, 8, 15]); });
  s.loose().add(k.plain, ball, CREAM, -380, 778, 30, [34, 34, 34]);
  s.thing().add(k.dark, new THREE.CylinderGeometry(7, 15, 900, 12), '#f0a850', -70, 790, 210, [1, 1, 1], { rz: Math.PI / 2, ry: 0.1 });
  s.home();
}

function bar(s: InkScenery, k: Kit): void {
  here(s, -2280, -700).thing().box(k.boards, 420, 940, 1500, 0, 470, 0, PANEL, {}, 480, 8).box(k.dark, 540, 66, 1600, 16, 972, 0, HONEY, {}, 420, 16).box(k.plain, 24, 40, 1500, 226, 120, 0, YELLOW);
  for (const [v, c, h] of [[-520, TEAL, 190], [-430, RED, 160], [-340, YELLOW, 210], [180, BLUE, 180]] as const) s.thing().add(k.plain, cyl, c, 40, 1005 + h / 2, v, [38, h, 38]).add(k.plain, cyl, c, 40, 1030 + h, v, [14, 80, 14]).add(k.plain, cyl, CREAM, 40, 1005 + h / 2, v, [39.5, 60, 39.5]);
  s.thing().add(k.plain, wide, STEEL, 60, 1080, 480, [70, 150, 70]).add(k.plain, ball, STEEL, 60, 1160, 480, [70, 50, 70]).add(k.plain, bead, RED, 60, 1218, 480, [16, 16, 16]);
  s.home();
  for (const v of [-480, 0, 480]) here(s, -1830, -700 + v).thing().add(k.plain, wide, STEEL, 0, 16, 0, [150, 28, 150]).add(k.plain, cyl, STEEL, 0, 320, 0, [24, 620, 24]).add(k.plain, new THREE.TorusGeometry(100, 13, 10, 26), STEEL_DARK, 0, 230, 0, [1, 1, 1], { rx: Math.PI / 2 }).thing().add(k.leather, wide, RED, 0, 650, 0, [160, 76, 160]).add(k.plain, wide, STEEL, 0, 622, 0, [165, 18, 165]).home();
}

function plants(s: InkScenery, k: Kit): void {
  for (const [x, z, q, c] of [[190, -1860, 1, YELLOW], [-1790, -1800, 1.15, BLUE], [2620, -1500, 1.15, RED], [1440, -760, 0.7, CREAM]] as const) {
    here(s, x, z, s.r.next() * 6, q).thing().add(k.plain, new THREE.CylinderGeometry(150, 110, 250, 22), c, 0, 125, 0).add(k.plain, wide, c, 0, 240, 0, [164, 40, 164]).add(k.plain, wide, '#6a3f4a', 0, 258, 0, [140, 8, 140]);
    s.thing(); for (let i = 0; i < 11; i++) { const long = 520 + (i % 3) * 130; s.add(k.plain, LEAF, PLANTS[i % 3], 0, 250, 0, [long * 0.95, long, long * (0.55 + (i % 4) * 0.12)], { ry: i * 2.4 }); }
    s.home();
  }
}

function lounge(s: InkScenery, k: Kit): void {
  for (const [x, z, c] of [[-1450, 420, YELLOW], [1420, 760, PINK], [-1250, 1150, TEAL]] as const) here(s, x, z, 0.4).thing().add(k.leather, PUFFS[0], c, 0, 130, 0, [300, 180, 280]).add(k.leather, PUFFS[1], c, -50, 270, -50, [210, 180, 190]).home();
  // The jukebox.
  here(s, -1360, -1990, 0.12).thing().box(k.dark, 460, 620, 200, 0, 310, 0, WALNUT, {}, 300, 14).add(k.dark, wide, WALNUT, 0, 620, 0, [230, 200, 230], { rx: Math.PI / 2 }).box(k.plain, 330, 200, 20, 0, 210, 104, '#4a3f8c');
  s.loose(); for (const [q, m, c] of [[196, 0, PINK], [158, 1, YELLOW], [120, 2, '#7fe9df']] as const) s.add(k.lamps[m], new THREE.TorusGeometry(q, 13, 8, 26, Math.PI), c, 0, 620, 106).add(k.lamps[m], cyl, c, q, 500, 106, [13, 240, 13]).add(k.lamps[m], cyl, c, -q, 500, 106, [13, 240, 13]);
  s.add(k.plain, wide, INK, 0, 600, 100, [82, 16, 82], { rx: Math.PI / 2 }).add(k.plain, wide, RED, 0, 600, 106, [30, 16, 30], { rx: Math.PI / 2 }); s.home();
}

function room(s: InkScenery, k: Kit): void {
  const back = here(s, 0, -2100);
  back.loose().box(k.plain, 6000, 1900, 40, 0, 950, -20, WALL).box(k.boards, 6000, 560, 30, 0, 280, 6, PANEL, {}, 460).box(k.dark, 6000, 40, 60, 0, 575, 14, HONEY, {}, 420, 8).box(k.dark, 6000, 90, 50, 0, 45, 20, WALNUT, {}, 420, 8);
  [[-1010, 0], [-560, 1], [-130, 2]].forEach(([x, i]) => s.thing().box(k.dark, 370, 460, 30, x, 1010 + 30 * (i % 2), 18, HONEY, { rz: (i - 1) * 0.03 }, 420, 6).loose().add(k.posters[i], cube, '#ffffff', x, 1010 + 30 * (i % 2), 34, [312, 396, 10], { rz: (i - 1) * 0.03 }));
  // A dartboard, and a shelf with the cups of the club.
  s.thing(); for (const [q, c, z] of [[190, INK, 20], [160, CREAM, 28], [112, RED, 36], [70, CREAM, 44], [28, RED, 52]] as const) s.add(k.plain, wide, c, 2140, 1010, z, [q, 20, q], { rx: Math.PI / 2 });
  s.home();
  for (const e of [1, -1]) here(s, e * 2920, 0).loose().box(k.plain, 40, 1900, 4400, 0, 950, 0, '#4a9d98').box(k.boards, 40, 560, 4400, -e * 24, 280, 0, PANEL, {}, 460).box(k.dark, 60, 40, 4400, -e * 32, 575, 0, HONEY, {}, 420, 8).home();
  // Lights on a string along the wall.
  for (let i = 0; i < 30; i++) {
    const u = i / 29, x = -2700 + u * 5400, sag = 70 * Math.abs(Math.sin(u * Math.PI * 5));
    s.loose().add(k.lamps[i % 3], ball, [PINK, YELLOW, '#7fe9df'][i % 3], x, ROOM_FLOOR + 1400 - sag, -2030, [24, 31, 24]).add(k.plain, cyl, INK, x, ROOM_FLOOR + 1436 - sag, -2030, [11, 24, 11]);
  }
}

/** Wide boards, and a rug under the table. */
function boards(g: G): void {
  const r = randomFrom(33);
  g.fillStyle = '#8a4a56';
  g.fillRect(-3000, -2200, 6000, 4400);
  for (let z = -2200; z < 2200; z += 150) for (let x = -3000 - r.span(0, 700); x < 3000;) {
    const long = r.span(700, 1300);
    g.fillStyle = r.pick(['#c98a6c', '#c07f66', '#d19676', '#b97860']); g.fillRect(x, z, long - 9, 141);
    for (let i = 0; i < 3; i++) { const [u, v] = [x + r.span(30, long * 0.6), z + r.span(24, 120)]; line(g, 5, '#a3625c', [[u, v], [u + r.span(100, 300), v + r.span(-6, 6)]]); }
    for (const u of [x + 22, x + long - 34]) for (const v of [z + 30, z + 112]) disc(g, u, v, 6, '#8a4a56');
    x += long;
  }
  const rug = (grow: number, color: string) => { g.fillStyle = color; g.beginPath(); g.roundRect(-1180 - grow, -840 - grow, 2360 + grow * 2, 1680 + grow * 2, 150 + grow); g.fill(); };
  for (const [grow, c] of [[82, INK], [70, CREAM], [40, INK], [30, '#4d59b8'], [-46, '#8f98e4'], [-62, '#4d59b8']] as const) rug(grow, c);
  for (let i = -4; i <= 4; i++) for (let j = -3; j <= 3; j++) {
    if ((i + j) % 2) continue;
    g.save(); g.translate(i * 240, j * 230); g.rotate(Math.PI / 4);
    for (const [q, c] of [[150, '#5f6cc8'], [84, '#4d59b8'], [44, '#e58aa8']] as const) { g.fillStyle = c; g.beginPath(); g.roundRect(-q / 2, -q / 2, q, q, 16); g.fill(); }
    g.restore();
  }
}

/** The printed pitch: rounded tiles, rubbed pale where the feet scrape. */
function floor(g: G): void {
  const r = randomFrom(14), [w, h] = [100, 680 / 7];
  for (let i = 0; i < 12; i += 1) for (let j = i % 2; j < 7; j += 2) { g.fillStyle = '#58ab8b'; g.beginPath(); g.roundRect(i * w - 598, j * h - 338, w - 4, h - 4, 14); g.fill(); }
  g.lineCap = 'round';
  for (const { x } of RODS) for (let i = 0; i < 7; i++) { const [u, v] = [x + r.span(-26, 26), r.span(-300, 300)]; line(g, 2, i % 2 ? '#74c2a2' : '#3f8c74', [[u - r.span(6, 20), v], [u + r.span(6, 20), v + r.span(-3, 3)]]); }
}

const FELT = new THREE.Color('#7a2f52');
const LIT = new THREE.Color('#ffe45a');

function build() {
  const root = new THREE.Group();
  const kit = pictures();
  const near = new InkScenery(randomFrom(12));
  const far = new InkScenery(randomFrom(52));
  const shell = new InkScenery(randomFrom(61));
  table(near, kit);
  for (const put of [sofa, lowTable, pinballs, poolTable, bar, plants, lounge]) put(far, kit);
  room(shell, kit);
  // The table stays straight, so that its fittings lie flat on the wood.
  near.into(root, 0);
  far.into(root);
  // The walls let the light in.
  const open = new THREE.Group();
  shell.into(open);
  for (const wall of open.children) wall.castShadow = false;
  root.add(open, paper(6000, 4400, 0, ROOM_FLOOR, 0.55, boards));

  // At a goal the goal lights up, stars fly out of it, and every lamp in the room flashes.
  const goals = [1, -1].map((end) => {
    const mesh = glowing(GOAL_DEPTH, GOAL_HALF_Y * 2);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(end * (FIELD_HALF_X + GOAL_DEPTH / 2), 0.5, 0);
    root.add(mesh);
    return { end, mesh };
  });
  const { pick, span } = randomFrom(71);
  const flying = Array.from({ length: 26 }, () => ({ z: span(-70, 70), vx: span(-0.2, 0.9), vy: span(0.6, 1), vz: span(-0.8, 0.8), turn: span(3, 8) }));
  const stars = new Swarm(plate(star(19, 0.5), 7), flying.map(() => pick([YELLOW, CREAM, PINK])), surface());
  root.add(stars.mesh);

  for (const lamp of kit.lamps) lamp.color.setScalar(0.92);

  return {
    root,
    moving: [stars.mesh],
    changing: goals.map(({ mesh }) => mesh),
    flash: (since: number) => 1 + cheerAt(since) * (0.2 + 0.7 * Math.max(0, Math.sin(since * 22))),
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      for (const { end: own, mesh } of goals) mesh.material.color.copy(FELT).lerp(LIT, own === end ? cheer : 0);
      stars.mesh.visible = cheer > 0;
      if (cheer === 0) return;
      flying.forEach(({ z, vx, vy, vz, turn }, i) => stars.put(i, end * (650 + vx * 280 * since), 70 + vy * 560 * since - 460 * since * since, z + vz * 300 * since, Math.min(1, cheer * 2), turn * since));
    },
  };
}

export const comicClub: ArenaLook = {
  paint: { pitch: '#4a9d80', pitchCorner: '#8bd6ae', lines: '#fff6dc', bar: '#d2d8e6', bumper: '#39345c', scoreUnused: '#7a6f9c', hiddenBall: '#7a1f3c' },
  ink: '#3d2440',
  sky: '#7cc0b4',
  bounce: '#a9b27e',
  sun: '#ffffff',
  floor,
  comic: { farInk: '#2f6670', night: { low: '#7cc0b4', deep: [0, 0] }, air: [2500, 5600], reach: [3300, 2700] },
  build,
};
