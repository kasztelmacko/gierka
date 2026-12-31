import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, randomFrom, surface, Swarm } from './scenery.ts';
import { drawn, flat, INK, InkScenery } from './ink-scenery.ts';
import { arch, ball, bead, cone, cyl, FAR_PUFFS, fronds, type G, paper, plate, puffs, road, SCALE, SEA, tree, tuft, wide } from './pieces.ts';

// The castle as a comic drawing, late in the afternoon: a crooked wall of pale stone, a gatehouse with two pointed
// towers behind each goal, a moat with somebody in it, and a village on market day. What is solid is as large as in
// src/core/arena.ts.

const [CREAM, SAND, GOLD, ORANGE, RED, ROSE] = ['#fff0d2', '#f3d3a4', '#ffc83d', '#f58a3c', '#e2504a', '#f58fa0'];
const [LILAC, VIOLET, TEAL, SKY, IRON] = ['#c3b2ec', '#9a6fd8', '#2ba39c', '#6fb7e8', '#4b4474'];
const STONES = ['#f6dcb4', '#f3d3a4', '#fbe6c4', '#ecc79c'];
const LEAVES = ['#7ccf6a', '#5fbd68', '#a3dc72'];
const PINES = ['#2f9c86', '#3bb08c', '#27888a'];
const ROOF_TOP = 160;
/** Height of the crossbar's top, where the front of the gatehouse begins. */
const GATE_TOP = 94;

const line = (g: G, w: number, c: string, pts: number[][]) => {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.stroke();
};

function pictures() {
  const r = randomFrom(17);
  // Only some of the blocks are drawn.
  const stone = drawn(512, 512, (g) => {
    for (let j = 0; j < 8; j++) for (let i = -1; i < 5; i++) {
      const [x, y] = [i * 116 + (j % 2 ? 58 : 0), j * 64], kind = r.next();
      if (kind < 0.42) { g.fillStyle = r.pick(['#fff', '#eadff6', '#ffe9d6']); g.beginPath(); g.roundRect(x + 4, y + 4, 108, 56, 9); g.fill(); g.strokeStyle = '#a8748c'; g.lineWidth = 5; g.stroke(); }
      else if (kind < 0.62) line(g, 5, '#a8748c', [[x + 8, y + 60], [x + 70, y + 60]]);
      if (kind > 0.93) line(g, 4, '#a8748c', [[x + 30, y + 6], [x + 44, y + 26], [x + 36, y + 44]]);
    }
  }, '#f4ead9');
  const wood = drawn(256, 512, (g) => {
    g.fillStyle = '#ffe9cf';
    g.fillRect(60, 0, 34, 512);
    for (let i = 0; i < 12; i++) { const x = r.span(6, 250), y = r.span(0, 512), l = r.span(60, 190); line(g, 5, '#8f4f6e', [[x, y], [x + r.span(-5, 5), y + l / 2], [x + r.span(-3, 3), y + l]]); }
  });
  const plaster = drawn(256, 256, (g) => {
    g.fillStyle = '#ffe8c8';
    for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(r.span(0, 256), r.span(0, 256), r.span(20, 46), r.span(8, 18), 0, 0, 7); g.fill(); }
    line(g, 4, '#c78f94', [[190, 40], [200, 62], [192, 84]]);
  });
  // Round tiles, for roofs that are far away.
  const tiles = drawn(256, 256, (g) => {
    for (let j = 0; j < 6; j++) for (let i = -1; i < 7; i++) {
      const [x, y] = [i * 42.7 + (j % 2 ? 21 : 0), j * 42.7];
      g.fillStyle = r.pick(['#fff', '#fff', '#ffdcd2', '#e6d2f2']);
      g.strokeStyle = '#6c2f5c';
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 20); g.arc(x + 21.3, y + 21, 21.3, Math.PI, 0, true); g.lineTo(x + 42.7, y); g.fill(); g.stroke();
    }
  });
  const tile = drawn(64, 128, (g) => { g.fillStyle = '#ffe2f2'; g.fillRect(8, 0, 12, 90); });
  const awning = (a: string, b: string) => drawn(512, 64, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * 64, 0, 64, 64); } });
  const pane = drawn(128, 128, (g) => {
    g.fillStyle = '#ffd45e'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#fff0b0'; g.beginPath(); g.moveTo(20, 128); g.lineTo(84, 0); g.lineTo(112, 0); g.lineTo(48, 128); g.fill();
    for (const v of [32, 64, 96]) { line(g, 7, '#8a4a5e', [[v, 0], [v, 128]]); line(g, 7, '#8a4a5e', [[0, v], [128, v]]); }
  });
  const door = drawn(128, 128, (g) => { for (const x of [0, 32, 64, 96, 128]) line(g, 6, '#6a3350', [[x, 0], [x, 128]]); for (const y of [30, 100]) line(g, 14, IRON, [[0, y], [128, y]]); });
  /** The arms of the castle: a ball with a crown. */
  const arms = (back: string, front: string) => drawn(256, 384, (g) => {
    g.fillStyle = back; g.fillRect(0, 0, 256, 384);
    g.fillStyle = front; g.fillRect(0, 0, 256, 26); g.fillRect(14, 0, 14, 384); g.fillRect(228, 0, 14, 384);
    g.beginPath(); g.arc(128, 206, 62, 0, 7); g.fill();
    g.fillStyle = back; g.beginPath(); for (let i = 0; i < 5; i++) { const a = i * 1.257 - 1.571; g.lineTo(128 + 25 * Math.cos(a), 206 + 25 * Math.sin(a)); } g.fill();
    for (let i = 0; i < 5; i++) { const a = i * 1.257 - 1.571; line(g, 8, back, [[128 + 25 * Math.cos(a), 206 + 25 * Math.sin(a)], [128 + 62 * Math.cos(a), 206 + 62 * Math.sin(a)]]); }
    g.fillStyle = front; g.beginPath(); for (const [x, y] of [[72, 134], [62, 66], [98, 98], [128, 52], [158, 98], [194, 66], [184, 134]]) g.lineTo(x, y); g.fill();
  });
  return {
    stone, wood, plaster, tiles, tile, pane, door, plain: flat(),
    red: awning('#fff3dc', '#ee5a52'), blue: awning('#fff3dc', '#3f8fd0'), gold: awning('#fff3dc', '#f5a93c'),
    purple: arms('#7447b4', '#ffd45e'), teal: arms('#1f8f8c', '#fff0d2'),
  };
}
type Kit = ReturnType<typeof pictures>;

/** A pointed roof of round tiles. Its tip leans a little. */
function pointed(s: InkScenery, k: Kit, x: number, y: number, z: number, wideAt: number, high: number, colors: string[], lean: number): void {
  const { r } = s, open = Math.atan2(wideAt, high), rows = Math.round(high / 19);
  const shift = (t: number) => lean * t * t;
  s.thing();
  for (let i = 0; i < 6; i++) s.add(k.plain, new THREE.CylinderGeometry(Math.max(1, wideAt * (5 - i) / 6 - 3), wideAt * (6 - i) / 6 - 3, high / 6 + 1, 24), colors[1], x + shift((i + 0.5) / 6), y + ((i + 0.5) * high) / 6, z);
  s.thing();
  for (let i = 0; i < rows; i++) {
    const t = (i + 1.1) / (rows + 0.6), q = wideAt * (1 - t) + 2, n = Math.max(5, Math.round((6.283 * (q + 8)) / 19)), size = (6.283 * (q + 8)) / n / 19;
    for (let j = 0; j < n; j++) {
      const a = ((j + (i % 2) / 2) / n) * 6.283, [sin, cos] = [Math.sin(a), Math.cos(a)];
      const down = new THREE.Vector3(sin * Math.sin(open - 0.06), -Math.cos(open - 0.06), cos * Math.sin(open - 0.06));
      const out = new THREE.Vector3(sin * Math.cos(open - 0.06), Math.sin(open - 0.06), cos * Math.cos(open - 0.06));
      const lie = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(down.clone().cross(out), down, out));
      s.add(k.tile, SCALE, r.pick(colors), x + shift(t) + sin * q, y + t * high, z + cos * q, [size, 1, 1], { rx: lie.x, ry: lie.y, rz: lie.z });
    }
  }
  s.thing().add(k.plain, ball, GOLD, x + lean, y + high + 3, z, [7, 7, 7]).add(k.plain, cyl, IRON, x + lean, y + high + 28, z, [2.4, 48, 2.4]);
}
/** A flag that blows to the right. */
function flag(s: InkScenery, k: Kit, x: number, y: number, z: number, size: number, color: string): void {
  const shape = plate([[0, 0], [0.5, 0.1], [1.1, -0.02], [0.8, 0.3], [1.15, 0.62], [0.5, 0.72], [0, 0.62]], 0.06);
  s.loose().add(k.plain, shape, color, x, y, z, [size, size, size]);
}
/** The top of a round tower: a ring of stone with teeth. */
function crown(s: InkScenery, k: Kit, x: number, y: number, z: number, q: number, n: number): void {
  const { r } = s;
  s.thing().add(k.plain, new THREE.CylinderGeometry(q + 6, q, 14, 28), LILAC, x, y, z).add(k.stone, wide, '#e9d5f0', x, y + 7, z, [q - 8, 2, q - 8]);
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 6.283; s.loose().box(k.plain, 21, 22 + r.span(-2, 3), 14, x + (q - 1) * Math.sin(a), y + 17, z + (q - 1) * Math.cos(a), r.pick(STONES), { ry: a, rz: r.span(-0.05, 0.05) }); }
}
function slit(s: InkScenery, k: Kit, x: number, y: number, z: number, ry: number, m: THREE.Material = k.plain, size = 1): void {
  const c = m === k.plain ? IRON : '#ffffff';
  s.thing().add(k.plain, plate(arch(24, 42), 6), LILAC, x, y - 6, z, [size, size, size], { ry }).add(m, plate(arch(13, 30), 9), c, x, y, z, [size, size, size], { ry }).loose();
}
function torch(s: InkScenery, k: Kit, x: number, y: number, z: number, side: number): void {
  s.thing().box(k.plain, 16, 5, 6, x - side * 8, y - 8, z, IRON).add(k.plain, new THREE.CylinderGeometry(7.5, 4, 18, 12), IRON, x, y, z).loose();
}

function walls(s: InkScenery, k: Kit): void {
  const { r } = s, piers = [-600, ...RODS.map(({ x }) => x), 600];
  const tooth = (x: number, z: number, along: boolean) => { const h = 24 + r.span(-2, 4); s.loose().box(k.plain, along ? 27 : 36, h, along ? 36 : 27, x, 83 + h / 2, z, r.pick(STONES), { rz: along ? r.span(-0.05, 0.05) : 0, rx: along ? 0 : r.span(-0.05, 0.05) }, 160, 3); };
  for (const q of [1, -1]) {
    s.thing().box(k.stone, 1200, 84, 33, 0, 42, q * 357, SAND, {}, 190);
    s.loose().box(k.stone, 1196, 20, 12, 0, 9, q * 378, LILAC, {}, 150);
    for (let i = 0; i + 1 < piers.length; i++) {
      const [a, b] = [piers[i], piers[i + 1]], room = b - a - 42, n = Math.max(1, Math.round(room / 46));
      for (let j = 0; j < n; j++) tooth(a + 21 + ((j + 0.5) * room) / n, q * 357, true);
    }
    for (const { x } of RODS) {
      s.thing().box(k.stone, 40, 100, 37, x, 50, q * 358.5, '#d9c3ee', {}, 100).box(k.plain, 48, 11, 44, x, 102, q * 360, CREAM, {}, 160, 3);
      for (const v of [1, -1]) s.add(k.plain, wide, IRON, x, 77, q * 358.5 + v * 19, [15, 4, 15], { rx: Math.PI / 2 });
    }
    // Shields on the outside, for whoever looks from the lobby.
    for (let i = 0; i + 1 < RODS.length; i++) {
      const x = (RODS[i].x + RODS[i + 1].x) / 2, c = [RED, TEAL, GOLD, VIOLET][i % 4], ry = q > 0 ? 0 : Math.PI;
      const shield = plate([[0, -23], [15, -9], [19, 18], [0, 23], [-19, 18], [-15, -9]], 5);
      s.thing().add(k.plain, shield, IRON, x, 48, q * 376, [1.15, 1.15, 1], { ry }).add(k.plain, shield, c, x, 48, q * 378, [1, 1, 1], { ry }).add(k.plain, ball, CREAM, x, 50, q * 381, [6, 6, 4]);
    }
    for (const e of [1, -1]) {
      s.thing().box(k.stone, 34, 84, 170, e * 618, 42, q * 260, SAND, {}, 190);
      for (let j = 0; j < 3; j++) tooth(e * 618, q * (205 + j * 46), false);
      // The towers in the corners.
      s.thing().add(k.stone, new THREE.CylinderGeometry(47, 53, 110, 28, 4), '#f9e2bd', e * 648, 55, q * 386, [1, 1, 1], {}, [2.4, 0.9]);
      crown(s, k, e * 648, 110, q * 386, 48, 8);
      for (const a of [0.5, -0.9]) slit(s, k, e * 648 + 49 * Math.sin(e * a), 44, q * (386 + 49 * Math.cos(a)), q > 0 ? e * a : Math.PI - e * a);
      // Ivy that climbs one of them.
      if (e * q > 0) { s.thing(); for (let i = 0; i < 12; i++) { const a = e * 0.1 + r.span(-0.24, 0.24); s.add(k.plain, r.pick(FAR_PUFFS), r.pick(LEAVES), e * 648 + 50 * Math.sin(a), 8 + i * 8, q * (386 + 50 * Math.cos(a)), [r.span(9, 16), r.span(8, 12), 8], { rz: r.next() * 6 }); } }
    }
  }
}

/** The gatehouse behind a goal. The goal is its gate. */
function gatehouse(s: InkScenery, k: Kit, end: number): void {
  const { r } = s, right = end > 0, at = (x: number) => end * x, face = (-end * Math.PI) / 2;
  const colors = right ? ['#8a57c8', '#7447b4', '#a06fdc'] : ['#2ba39c', '#1f8a92', '#49bdae'];
  // The front, with a hole for the goal, the sides and the roof.
  s.thing();
  for (const q of [1, -1]) {
    s.box(k.stone, 22, ROOF_TOP, 76, at(612), ROOF_TOP / 2, q * 138, '#f9e2bd', {}, 190).box(k.stone, 150, ROOF_TOP, 18, at(684), ROOF_TOP / 2, q * 167, '#f9e2bd', {}, 190);
    s.box(k.plain, 88, 94, 4, at(648), 47, q * 102, '#a58ab8');
  }
  s.box(k.stone, 22, ROOF_TOP - GATE_TOP, 200, at(612), (ROOF_TOP + GATE_TOP) / 2, 0, '#f9e2bd', {}, 190).box(k.stone, 14, ROOF_TOP, 340, at(754), ROOF_TOP / 2, 0, SAND, {}, 190);
  s.thing().box(k.stone, 146, 8, 322, at(688), ROOF_TOP - 3, 0, '#d9c3ee', {}, 170);
  // Large stones around the gate.
  s.thing();
  for (let i = -5; i <= 5; i++) { const a = i * 0.182; s.box(k.plain, 13, i === 0 ? 36 : 27, 24, at(603), 7 + 111 * Math.cos(a * 0.62) + (i === 0 ? 4 : 0), 128 * Math.sin(a), i % 2 ? LILAC : CREAM, { rx: a * 0.75 }, 160, 2.5); }
  for (const q of [1, -1]) for (let j = 0; j < 3; j++) s.box(k.plain, 10, 27, j % 2 ? 20 : 27, at(602), 15 + j * 29, q * (110 + (j % 2 ? 0 : 3)), j % 2 ? CREAM : LILAC, {}, 160, 2.5);
  for (let j = -3; j <= 3; j++) s.loose().box(k.plain, 18, 19 + r.span(-1, 2), 28, at(610), ROOF_TOP + 9, j * 50, r.pick(STONES), { rx: r.span(-0.04, 0.04) }, 160, 3);
  for (const q of [1, -1]) {
    for (let j = 0; j < 2; j++) s.loose().box(k.plain, 28, 19, 17, at(655 + j * 44), ROOF_TOP + 9, q * 168, r.pick(STONES), {}, 160, 3);
    // Banners beside the gate.
    const cloth = plate([[-17, 0], [0, 13], [17, 0], [17, 84], [-17, 84]], 3);
    s.loose().add(right ? k.purple : k.teal, cloth, '#ffffff', at(598), 58, q * 152, [1, 1, 1], { ry: face }).add(k.plain, cyl, GOLD, at(596), 143, q * 152, [2.6, 44, 2.6], { rx: Math.PI / 2 });
    torch(s, k, at(592), 116, q * 126, -end);
    // On the outside: a window with light behind it, and a ledge with flowers.
    slit(s, k, at(676), 88, q * 177, q > 0 ? 0 : Math.PI, k.pane, 1.5);
    s.loose().box(k.wood, 56, 12, 16, at(676), 78, q * 184, right ? TEAL : ORANGE);
    for (let j = 0; j < 4; j++) s.add(k.plain, FAR_PUFFS[j % 3], j % 2 ? ROSE : LEAVES[0], at(676) + (j - 1.5) * 13, 88, q * 185, [9, 8, 8]);

    // The two towers.
    const [x, z] = [at(768), q * 178];
    s.thing().add(k.stone, new THREE.CylinderGeometry(48, 54, 172, 30, 6), '#f9e2bd', x, 86, z, [1, 1, 1], {}, [2.6, 1.4]);
    s.thing().add(k.plain, new THREE.CylinderGeometry(58, 48, 16, 30), LILAC, x, 176, z).add(k.stone, new THREE.CylinderGeometry(56, 56, 34, 30), CREAM, x, 200, z, [1, 1, 1], {}, [3, 0.3]);
    for (let j = 0; j < 8; j++) { const a = (j / 8) * 6.283 + 0.2; s.loose().add(k.pane, plate(arch(15, 22), 5), '#ffffff', x + 55 * Math.sin(a), 189, z + 55 * Math.cos(a), [1, 1, 1], { ry: a }); }
    pointed(s, k, x, 214, z, 72, 128, colors, end * 12);
    flag(s, k, x + end * 12, 374, z, 44, right ? GOLD : RED);
    slit(s, k, x - end * 18, 112, z + q * 48, q > 0 ? -end * 0.36 : Math.PI + end * 0.36, k.pane, 1.2);
    slit(s, k, x + end * 26, 60, z + q * 46, q > 0 ? end * 0.5 : Math.PI - end * 0.5);
    slit(s, k, x - end * 50, 118, z, face);
  }
  // The arms over the gate.
  const shield = plate([[0, -26], [17, -9], [21, 22], [0, 27], [-21, 22], [-17, -9]], 6);
  s.thing().add(k.plain, shield, GOLD, at(598), 141, 0, [1.1, 1.1, 1], { ry: face }).add(right ? k.purple : k.teal, shield, '#ffffff', at(595), 141, 0, [0.95, 0.95, 1], { ry: face });
  // The bridge over the moat.
  for (let i = 0; i < 10; i++) s.loose().box(k.wood, 21, 10, 132 + r.span(-5, 5), at(918 + i * 22), 7, r.span(-2, 2), r.pick(['#d98a4e', '#c9743f', '#e6a064']));
  for (const q of [1, -1]) { s.loose().box(k.wood, 210, 8, 8, at(1016), 38, q * 62, ORANGE); for (const u of [918, 1016, 1114]) s.add(k.wood, cyl, '#c9743f', at(u), 22, q * 62, [6, 52, 6]).add(k.plain, ball, GOLD, at(u), 51, q * 62, [8, 8, 8]); }
}

// ---- Around the castle.
function moat(s: InkScenery, k: Kit): void {
  const { r } = s;
  // Somebody lives in it.
  const skin = '#46c4ae', belly = '#ffe08a';
  s.at(480, 0, 540, Math.PI + 0.04, 1.1).thing();
  for (const [x, q] of [[-70, 1], [-172, 0.86], [-262, 0.66]]) {
    s.add(k.plain, new THREE.TorusGeometry(34 * q, 17 * q, 12, 24, Math.PI), skin, x, -4, 0);
    for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI; s.add(k.plain, cone, ORANGE, x + Math.cos(a) * 53 * q, -4 + Math.sin(a) * 53 * q, 0, [6 * q, 15 * q, 6 * q], { rz: a - Math.PI / 2 }); }
  }
  s.add(k.plain, cone, skin, -322, 12, 0, [8, 46, 8], { rz: 0.5 }).add(k.plain, cone, ORANGE, -334, 34, 0, [12, 22, 4], { rz: 0.5 });
  s.thing().add(k.plain, cyl, skin, 26, 30, 0, [17, 80, 17], { rz: -0.14 }).add(k.plain, ball, skin, 34, 78, 0, [30, 24, 25]).add(k.plain, ball, skin, 60, 70, 0, [24, 15, 19]);
  s.add(k.plain, cyl, belly, 34, 28, 3, [13, 66, 15], { rz: -0.14 });
  for (let i = 0; i < 4; i++) s.add(k.plain, cone, ORANGE, 8 + i * 1.5, 22 + i * 20, 0, [6, 14, 6], { rz: 1.3 });
  for (const q of [1, -1]) s.add(k.plain, cone, ORANGE, 20, 104, q * 11, [5, 22, 5], { rz: 0.35 });
  s.loose();
  for (const q of [1, -1]) s.add(k.plain, ball, '#ffffff', 46, 94, q * 14, [14, 15, 12]).add(k.plain, ball, INK, 54, 95, q * 20, [6.5, 8, 7.5]);
  s.home();
  // Lily pads, one of them with a king on it.
  const pad = new THREE.CylinderGeometry(1, 1, 3, 24, 1, false, 0.35, Math.PI * 2 - 0.7);
  for (const [x, z, q] of [[190, 520, 30], [258, 552, 20], [-150, 530, 26], [-640, 530, 22], [872, 520, 18], [-300, -540, 24], [330, -530, 26], [-520, -525, 18], [975, 260, 22], [-970, -300, 24]]) {
    s.loose().add(k.plain, pad, r.pick(LEAVES), x, 1, z, [q, 1, q], { ry: r.next() * 6 });
    if (r.next() < 0.5) { s.thing(); for (let j = 0; j < 6; j++) s.add(k.plain, bead, ROSE, x + q * 0.5 + 7 * Math.cos(j * 1.047), 6, z + 7 * Math.sin(j * 1.047), [6, 3.5, 6]); s.loose().add(k.plain, bead, GOLD, x + q * 0.5, 9, z, [4, 4, 4]); }
  }
  s.at(190, 2, 520, 0.5, 1.25).thing().add(k.plain, ball, '#8fe04f', 0, 11, 0, [16, 12, 15]);
  for (const q of [1, -1]) s.add(k.plain, ball, '#8fe04f', q * 14, 6, 4, [7, 6, 12]).add(k.plain, ball, '#ffffff', q * 8, 23, 7, [5.5, 6, 5]).add(k.plain, bead, INK, q * 8, 23, 11.5, [2.4, 3.4, 2]);
  s.thing().add(k.plain, new THREE.CylinderGeometry(8, 6.5, 7, 12), GOLD, 0, 28, 0); for (let j = 0; j < 5; j++) s.add(k.plain, cone, GOLD, 7 * Math.cos(j * 1.257), 34, 7 * Math.sin(j * 1.257), [2.6, 9, 2.6]);
  s.home();
  for (let i = 0; i < 20; i++) {
    const q = i % 2 ? 1 : -1, near = r.next() < 0.5;
    const [x, z] = i < 13 ? [r.span(-880, 880), q * (near ? 478 : 604)] : [q * (near ? 910 : 1040), r.span(130, 440) * (r.next() < 0.5 ? 1 : -1)];
    const n = Math.round(r.span(2, 3));
    // Rushes.
    s.thing(); for (let j = 0; j < n; j++) { const h = r.span(44, 74), u = x + (j - 1) * 20, v = z + r.span(-6, 6); s.add(k.plain, cyl, '#5fc46a', u, h / 2, v, [4, h, 4]).add(k.plain, ball, '#d9743f', u, h, v, [8.5, 18, 8.5]); }
  }
  for (let i = 0; i < 20; i++) { const [x, z] = [r.span(-860, 860), (i % 2 ? 1 : -1) * r.span(415, 462)]; s.loose().add(k.plain, ball, r.pick([LILAC, '#d8caf2', CREAM]), x, 3, z, [r.span(9, 17), 8, r.span(8, 13)], { ry: r.next() * 6 }); }
}

const LOOKS = [['#fff0d2', RED], ['#ffdca8', VIOLET], ['#ffd0b8', TEAL], ['#fff0d2', ORANGE], ['#d9ecf2', '#c2447a']];
/** A crooked house with a wider upper floor. */
function house(s: InkScenery, k: Kit, x: number, z: number, ry: number, size: number, look: number): void {
  const { r } = s, [paint, roof] = LOOKS[look % LOOKS.length], beam = '#9c5648', lean = r.span(-0.03, 0.03);
  s.at(x, 0, z, ry, size).thing().box(k.stone, 164, 26, 114, 0, 10, 0, LILAC, {}, 120).box(k.plaster, 154, 90, 104, 0, 60, 0, paint, { rz: lean }).loose();
  s.thing().box(k.plaster, 180, 78, 128, 4, 142, 0, paint, { rz: -lean });
  s.add(k.plaster, plate([[-64, 0], [64, 0], [0, 84]], 178), paint, 4, 180, 0, [1, 1, 1], { ry: Math.PI / 2 });
  s.loose().box(k.wood, 188, 12, 134, 4, 104, 0, beam, { rz: -lean });
  for (const q of [1, -1]) {
    for (const u of [-84, -28, 30, 88]) s.box(k.wood, 9, 74, 5, u + 2, 143, q * 65, beam);
    for (const [u, turn] of [[-56, 0.62], [60, -0.62]]) s.box(k.wood, 8, 76, 4, u + 2, 143, q * 65, beam, { rz: turn });
    s.box(k.wood, 9, 86, 5, -72, 60, q * 53, beam).box(k.wood, 9, 86, 5, 72, 60, q * 53, beam);
    s.thing().box(k.tiles, 206, 9, 128, 4, 222, q * 39, roof, { rx: q * 0.9 }, 120, 3);
  }
  s.thing().box(k.plain, 212, 13, 15, 4, 266, 0, GOLD, {}, 160, 4);
  s.thing().box(k.stone, 28, 80, 28, 58, 262, -22, '#e6b8a0', {}, 90).box(k.plain, 36, 9, 36, 58, 302, -22, LILAC);
  s.loose().add(k.pane, plate(arch(30, 40), 5), '#ffffff', 2, 122, 66).add(k.door, plate(arch(36, 62), 6), '#d98a4e', -34, 20, 54).add(k.pane, plate(arch(28, 34), 5), '#ffffff', 34, 44, 54);
  s.box(k.wood, 44, 10, 14, 34, 38, 60, TEAL); for (let j = 0; j < 3; j++) s.add(k.plain, FAR_PUFFS[j], j % 2 ? GOLD : ROSE, 22 + j * 12, 48, 61, [8, 7, 7]);
  s.home();
}
function stall(s: InkScenery, k: Kit, x: number, z: number, ry: number, m: THREE.Material, fruit: string[]): void {
  s.at(x, 0, z, ry, 1.25).thing().box(k.wood, 120, 44, 56, 0, 24, 0, '#d98a4e'); for (const u of [-56, 56]) for (const v of [-24, 24]) s.box(k.wood, 6, 124, 6, u, 62, v, '#9c5648');
  s.loose().add(m, new THREE.BoxGeometry(142, 86, 5), '#ffffff', 0, 130, 6, [1, 1, 1], { rx: -1.12 });
  for (let i = 0; i < 6; i++) s.add(k.plain, ball, fruit[Math.floor(i / 2)], -46 + i * 18.5, 53, i % 2 ? 2 : 14, [13, 12, 13]);
  s.home();
}
function pine(s: InkScenery, k: Kit, x: number, z: number, size: number): void {
  const { r } = s, c = r.pick(PINES), lean = r.span(-0.06, 0.06);
  s.thing().add(k.wood, cyl, '#a35b4a', x, size * 0.09, z, [size * 0.05, size * 0.2, size * 0.05]).thing();
  for (let i = 0; i < 4; i++) { const q = size * (0.27 - i * 0.055); s.add(k.plain, new THREE.ConeGeometry(1, 1, 11), c, x + Math.sin(-lean) * size * (0.3 + i * 0.2), size * (0.32 + i * 0.19), z, [q, size * 0.34, q], { rz: lean, ry: r.next() * 6 }); }
}

function village(s: InkScenery, k: Kit): void {
  const { r } = s;
  [[-1330, -1000, 0.12, 1.15], [-1010, -760, 0.1, 1.05], [-930, -1330, -0.05, 1.15], [-560, -800, 0.02, 1], [260, -1290, 0, 1.15], [650, -1360, 0.08, 1.2], [560, -830, -0.1, 1.05], [1120, -980, -0.15, 1.15], [1480, -620, -0.45, 1.1], [-1650, -520, 0.4, 1.1], [1700, -1250, -0.3, 1.2]].forEach(([x, z, ry, q], i) => house(s, k, x, z, ry, q, i));
  stall(s, k, -170, -830, 0.12, k.red, [RED, LEAVES[0], GOLD]);
  stall(s, k, 260, -870, -0.12, k.blue, ['#a45fd0', ORANGE, RED]);
  stall(s, k, 110, -1130, 0, k.gold, [GOLD, ROSE, LEAVES[1]]);
  // The well.
  s.at(35, 0, -960, 0.2).thing().add(k.stone, wide, LILAC, 0, 24, 0, [44, 50, 44], {}, [3, 0.5]).add(k.plain, wide, IRON, 0, 49, 0, [35, 2, 35]);
  for (const u of [-38, 38]) s.box(k.wood, 7, 100, 7, u, 74, 0, '#9c5648'); for (const q of [1, -1]) s.thing().box(k.tiles, 116, 7, 56, 0, 136, q * 21, RED, { rx: q * 0.72 }, 110);
  s.home();
  // A cart with hay.
  s.at(1190, 0, -330, 0.5).thing().box(k.wood, 150, 14, 78, 0, 42, 0, '#d98a4e').box(k.wood, 110, 8, 8, 122, 46, 22, '#9c5648', { rz: -0.2 }).box(k.wood, 110, 8, 8, 122, 46, -22, '#9c5648', { rz: -0.2 });
  for (const q of [1, -1]) s.thing().add(k.plain, new THREE.TorusGeometry(30, 6, 10, 26), '#9c5648', -8, 34, q * 46).box(k.plain, 56, 5, 5, -8, 34, q * 46, SAND).box(k.plain, 5, 56, 5, -8, 34, q * 46, SAND);
  s.thing(); for (const [u, y, q] of [[-36, 66, 38], [26, 66, 40], [-4, 92, 34]]) s.add(k.plain, FAR_PUFFS[1], GOLD, u, y, 0, [q * 1.2, q * 0.8, q]); s.home();
  // Bunting between the houses.
  for (const [x0, x1, z] of [[-470, 470, -700]]) {
    for (const x of [x0, x1]) s.thing().add(k.wood, cyl, '#c9743f', x, 92, z, [6, 184, 6]).add(k.plain, ball, GOLD, x, 188, z, [10, 10, 10]);
    const flags = [RED, GOLD, TEAL, VIOLET, CREAM], n = 22; const y = (u: number) => 178 - 46 * (1 - (2 * u - 1) ** 2);
    s.thing(); for (let i = 0; i < n; i++) { const [a, b] = [i / n, (i + 1) / n], dx = (x1 - x0) / n, dy = y(b) - y(a); s.add(k.plain, cyl, INK, x0 + (a + b) * 0.5 * (x1 - x0), (y(a) + y(b)) / 2, z, [1.6, Math.hypot(dx, dy) + 1, 1.6], { rz: Math.atan2(dy, dx) - Math.PI / 2 }); }
    for (let i = 0; i < n; i++) s.loose().add(k.plain, plate([[-14, 0], [14, 0], [0, -34]], 3), flags[i % 5], x0 + ((i + 0.5) / n) * (x1 - x0), y((i + 0.5) / n) - 2, z + 2, [1, 1, 1], { rz: r.span(-0.12, 0.12) });
  }
  // Trees near by, and a forest around.
  for (const [x, z] of [[-1220, -420], [-760, -1080], [900, -640], [1420, -160], [1330, 420], [-1330, 240], [-1500, 620], [1650, 200], [420, -1560], [-1180, -1500]]) tree(s, k, x, z, r.span(200, 260), LEAVES, r.next() < 0.5 ? '#ff7a4a' : undefined);
  for (let i = 0; i < 90; i++) { const x = r.span(-3000, 3000), z = r.span(-2500, -1620) + Math.abs(x) * 0.12; pine(s, k, x, z, r.span(260, 400)); }
  for (const e of [1, -1]) for (let i = 0; i < 16; i++) pine(s, k, e * r.span(1900, 2900), r.span(-1500, 900), r.span(250, 360));
  // Another castle, far away on its hill.
  s.at(-250, 60, -2720, 0, 2.1).loose(); for (const [u, h, q] of [[-90, 170, 30], [0, 260, 36], [96, 190, 30]]) s.add(k.stone, cyl, '#f6d4c4', u, h / 2, 0, [q, h, q], {}, [2, 2]).add(k.plain, cone, VIOLET, u, h + 46, 0, [q * 1.45, 92, q * 1.45]); s.box(k.stone, 200, 90, 50, 0, 45, 10, '#f6d4c4', {}, 190); s.home();

  for (const [x, z] of [[-1180, -180], [-1130, 480], [1150, 560], [1180, -560], [-420, -690], [700, -700], [-980, 720], [1010, 700]]) puffs(s, k, x, -4, z, r.span(36, 54), 6, LEAVES);
  for (const [x, z, q] of [[-1120, 640, 84], [860, 690, 78], [1220, 640, 80]]) fronds(s, k, x, -2, z, q, 9, SEA);
  const free = (x: number, z: number) => Math.abs(x) > 1060 || Math.abs(z) > 625;
  for (let i = 0; i < 40; i++) { const [x, z] = [r.span(-1300, 1300), r.span(-700, 860)]; if (free(x, z)) tuft(s, k, x, z, r.span(44, 62), r.pick(['#4aa862', '#b5e87c', '#66c274'])); }
  for (let i = 0; i < 60; i++) {
    const [x, z] = [r.span(-1300, 1300), r.span(-690, 840)];
    if (!free(x, z)) continue;
    s.thing(); const c = r.pick([ROSE, '#ffffff', GOLD, LILAC]);
    for (let j = 0; j < 5; j++) s.add(k.plain, bead, c, x + Math.cos(j * 1.257) * 11, 14, z + Math.sin(j * 1.257) * 11, [9, 4, 9]);
    s.loose().add(k.plain, bead, ORANGE, x, 17, z, [6, 5, 6]);
  }
}

// ---- The ground.
function land(g: G, near: boolean): void {
  const r = randomFrom(29);
  g.fillStyle = '#9ad66c';
  g.fillRect(-3100, -2900, 6200, 4500);
  const blob = (x: number, z: number, q: number, c: string) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * 6.283, k = q * (1 + 0.12 * Math.sin(a * 3 + x) + 0.07 * Math.sin(a * 7 + z)); g.lineTo(x + Math.cos(a) * k * 1.7, z + Math.sin(a) * k * 0.8); } g.fill(); };
  for (let i = 0; i < 70; i++) blob(r.span(-3000, 3000), r.span(-2600, 1300), r.span(60, 190), i % 2 ? '#b2e27a' : '#83c967');
  const lanes = [[[-3100, -560], [-1700, -640], [-900, -950], [-100, -960], [700, -980], [1300, -700], [3100, -620]], [[1100, 0], [1500, 20], [1900, -300], [1500, -640]], [[-1100, 0], [-1500, -60], [-1720, -420], [-1650, -660]]];
  for (const lane of lanes) road(g, lane, 142, INK);
  g.fillStyle = INK; g.beginPath(); g.ellipse(40, -960, 366, 216, 0, 0, 7); g.fill();
  for (const lane of lanes) road(g, lane, 130, '#ffdca0');
  g.fillStyle = '#ffdca0'; g.beginPath(); g.ellipse(40, -960, 360, 210, 0, 0, 7); g.fill();
  g.strokeStyle = '#e8ac7c'; g.lineWidth = 5;
  for (let i = 0; i < 46; i++) { const a = r.next() * 6.283, q = Math.sqrt(r.next()); g.beginPath(); g.roundRect(40 + 320 * q * Math.cos(a), -960 + 176 * q * Math.sin(a), 30, 18, 7); g.stroke(); }
  if (!near) return;
  const ring = (x: number, z: number, corner: number, c: string) => { g.fillStyle = c; g.beginPath(); g.roundRect(-x, -z, x * 2, z * 2, corner); g.fill(); };
  for (const [grow, c] of [[22, INK], [16, SAND], [3, INK], [-2, '#35a6cf'], [-16, '#57c3e2']] as const) ring(1010 + grow, 574 + grow, 140 + grow, c);
  for (const [grow, c] of [[16, '#35a6cf'], [3, INK], [-3, SAND], [-18, INK], [-23, '#f0cf9e']] as const) ring(926 + grow, 490 + grow, 90 + grow, c);
  // Waves, and stones in the sand.
  g.strokeStyle = '#d5f6ff'; g.lineWidth = 5;
  for (let i = 0; i < 44; i++) { const q = i % 2 ? 1 : -1, [x, z] = i < 32 ? [r.span(-880, 880), q * r.span(512, 556)] : [q * r.span(948, 990), r.span(-430, 430)]; g.beginPath(); g.ellipse(x, z, r.span(14, 32), 6, 0, 0.3, 2.6); g.stroke(); }
  g.save(); g.beginPath(); g.roundRect(-900, -464, 1800, 928, 66); g.clip(); g.lineWidth = 3;
  for (let j = -7; j < 7; j++) for (let i = -13; i < 13; i++) {
    if (r.next() > 0.36) continue;
    const [x, z] = [i * 74 + (j % 2 ? 37 : 0) + r.span(-4, 4), j * 68 + r.span(-3, 3)];
    g.fillStyle = r.pick(['#fbe2b8', '#e6c0a8', '#dcc3e2']); g.strokeStyle = '#a8748c';
    g.beginPath(); g.roundRect(x, z, 66, 58, 14); g.fill(); g.stroke();
  }
  g.restore();
  g.lineWidth = 3;
  for (let i = 0; i < 330; i++) { const [x, z] = [r.span(-1320, 1320), r.span(-800, 920)]; if (Math.abs(x) < 1050 && Math.abs(z) < 610) continue; g.strokeStyle = r.next() < 0.6 ? '#4a9c5c' : '#d9f59a'; for (const o of [-6, 0, 6]) { g.beginPath(); g.moveTo(x + o, z); g.quadraticCurveTo(x + o, z - 7, x + o * 1.8, z - 12); g.stroke(); } }
}

/** The pitch: a lawn in two calm greens. */
function floor(g: G): void {
  const r = randomFrom(8), [w, h] = [100, 680 / 7];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) { g.fillStyle = (i + j) % 2 ? '#8cb866' : '#7fab60'; g.fillRect(i * w - 600, j * h - 340, w + 0.5, h + 0.5); }
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) { const [x, y] = [r.span(-560, 560), r.span(-310, 310)]; for (const o of [-4, 0, 4]) line(g, 2, i % 2 ? '#64934f' : '#a9d07c', [[x + o, y], [x + o * 1.7, y - 8]]); }
}

const GATE = new THREE.Color('#8a6f9c');
const DARK = new THREE.Color('#4b3a6a');
const LIT = new THREE.Color('#ffe45a');

function build() {
  const root = new THREE.Group();
  const kit = pictures();
  const wall = new InkScenery(randomFrom(23));
  const things = new InkScenery(randomFrom(37));
  walls(wall, kit);
  for (const end of [1, -1]) gatehouse(wall, kit, end);
  moat(things, kit);
  village(things, kit);
  wall.into(root);
  things.into(root);
  root.add(paper(6200, 4500, -650, -5, 0.6, (g) => land(g, false)), paper(2700, 1750, 60, -1.5, 1.45, (g) => land(g, true)));

  // At a goal the portcullis falls behind the ball, the torches flare up, and the towers throw confetti.
  const fire = new THREE.MeshBasicMaterial({ color: '#ffb52e' });
  fire.userData.glow = true;
  const core = new THREE.MeshBasicMaterial({ color: '#fff3a8' });
  core.userData.glow = true;
  const gates = [1, -1].map((end) => {
    const floor = glowing(92, 200);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(end * 647, 0.8, 0);
    const back = glowing(206, 96);
    back.rotation.y = (-end * Math.PI) / 2;
    back.position.set(end * 691, 48, 0);
    const bars = new InkScenery(randomFrom(3));
    bars.thing();
    for (let i = -4; i <= 4; i++) bars.box(kit.plain, 8, 84, 8, 0, 42, i * 22, IRON).add(kit.plain, cone, IRON, 0, -5, i * 22, [6, 13, 6], { rx: Math.PI });
    for (const y of [14, 42, 70]) bars.box(kit.plain, 7, 8, 198, 0, y, 0, '#6a5f9c');
    const portcullis = new THREE.Group();
    bars.into(portcullis);
    portcullis.position.x = end * 612;
    const flames = [1, -1].map((s) => {
      const flame = new THREE.Group();
      const tongue = new THREE.Mesh(new THREE.ConeGeometry(8, 26, 12), fire);
      tongue.position.y = 8;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(4.4, 14, 10), core);
      inner.position.set(-end * 5, 4, 0);
      flame.add(new THREE.Mesh(new THREE.SphereGeometry(8, 14, 10), fire), tongue, inner);
      flame.position.set(end * 592, 131, s * 126);
      return flame;
    });
    root.add(floor, back, portcullis, ...flames);
    return { end, floor, back, portcullis, flames };
  });
  const { pick, span } = randomFrom(41);
  const bits = Array.from({ length: 50 }, (_, i) => ({ side: i % 2 ? 1 : -1, vx: span(-150, 150), up: span(200, 420), vz: span(-150, 150), turn: span(3, 9) }));
  const confetti = new Swarm(new THREE.BoxGeometry(28, 6, 20), bits.map(() => pick([GOLD, CREAM, VIOLET, RED, SKY])), surface());
  root.add(confetti.mesh);

  return {
    root,
    moving: [confetti.mesh, ...gates.flatMap(({ portcullis, flames }) => [portcullis, ...flames])],
    changing: gates.flatMap(({ floor, back }) => [floor, back]),
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      confetti.mesh.visible = cheer > 0;
      for (const { end: own, floor, back, portcullis, flames } of gates) {
        const share = own === end ? cheer : 0;
        floor.material.color.copy(GATE).lerp(LIT, share);
        back.material.color.copy(DARK).lerp(LIT, share);
        for (const flame of flames) flame.scale.setScalar(1 + share * 0.9);
        // It is up again before the ball comes back.
        const down = share > 0 ? Math.min(1, Math.max(0, (since - 0.12) / 0.16)) ** 2 * Math.min(1, Math.max(0, (1.45 - since) / 0.35)) : 0;
        portcullis.position.y = 10 + 74 * (1 - down);
      }
      if (cheer === 0) return;
      bits.forEach(({ side, vx, up, vz, turn }, i) => {
        confetti.put(i, end * 768 + vx * since, 230 + up * since - 260 * since * since, side * 178 + vz * since, Math.min(1, cheer * 2), turn * since);
      });
    },
  };
}

export const comicCastle: ArenaLook = {
  paint: { pitch: '#7fab60', pitchCorner: '#b4dc88', lines: '#fff6dc', bar: '#d2ccd8', bumper: '#4b3a5c', scoreUnused: '#a58ab8' },
  ink: '#3d2440',
  sky: '#ffd0b0',
  bounce: '#a9b27e',
  sun: '#ffffff',
  floor,
  comic: { farInk: '#a8688c' },
  build,
};
