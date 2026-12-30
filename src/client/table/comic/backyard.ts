import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, pitchPaint, randomFrom, surface, Swarm } from '../arenas/scenery.ts';
import { road, shapes } from '../surroundings/kit.ts';
import { blade, drawn, flat, INK, InkScenery, lumpy } from './ink-scenery.ts';

// The backyard as a comic drawing: crooked houses behind the goals, a pond, washing on a line and a
// farm around them. The houses and the fence are as large as in arenas/backyard.ts, so what is solid
// in src/core/arena.ts fits both.

type G = CanvasRenderingContext2D;
const { cyl, cone } = shapes;
const ball = new THREE.SphereGeometry(1, 28, 18);
const cube = new THREE.BoxGeometry(1, 1, 1);
const wide = new THREE.CylinderGeometry(1, 1, 1, 28);
/** For what is small or far away. */
const bead = new THREE.SphereGeometry(1, 12, 8);
const PUFFS = [lumpy(1), lumpy(2.2, 4), lumpy(4.1, 6)];
const FAR_PUFFS = [lumpy(1, 5, 2), lumpy(2.2, 4, 2), lumpy(4.1, 6, 2)];
const LEAF = blade(0.17, 0.85), GRASS = blade(0.17, 0.5);
const [CREAM, YELLOW, ORANGE, RED, MINT, TEAL, DEEP, LILAC, BLUE, PURPLE] = ['#fff0c4', '#ffc03a', '#f5713a', '#e2463f', '#66d8a4', '#2fa9a6', '#1c6f82', '#a9a3e6', '#5d7be0', '#6a56b8'];

/** A flat shape with some thickness. Its picture goes from edge to edge. */
function plate(points: [number, number][], deep: number): THREE.BufferGeometry {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: deep, bevelEnabled: false }).translate(0, 0, -deep / 2);
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x0) / (x1 - x0), (p.getY(i) - y0) / (y1 - y0));
  return g;
}
const arch = (w: number, h: number): [number, number][] => [[-w / 2, 0], [w / 2, 0], ...Array.from({ length: 15 }, (_, i): [number, number] => [(Math.cos((i / 14) * Math.PI) * w) / 2, h - w / 2 + (Math.sin((i / 14) * Math.PI) * w) / 2])];

function pictures() {
  const r = randomFrom(9);
  const line = (g: G, w: number, c: string, pts: number[][]) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const bricks = (g: G, x: number, y: number, n: number, c: string, bw = 58, bh = 26) => { g.strokeStyle = c; g.lineWidth = 4; for (let i = 0; i < n; i++) { const row = Math.floor(r.span(-1.6, 1.99)); g.strokeRect(x + (row % 2 ? bw / 2 : 0) + Math.floor(r.span(-1, 2)) * bw, y + row * bh, bw, bh); } };
  const crack = (g: G, x: number, y: number, c: string) => { const p = [[x, y]]; for (let i = 0; i < 5; i++) p.push([p[i][0] + r.span(-16, 20), p[i][1] + r.span(8, 22)]); line(g, 4, c, p); };
  // Only some of the bricks are drawn, as if the rest is left to the reader.
  const brick = drawn(512, 512, (g) => {
    g.fillStyle = '#ffdccc'; for (const [x, y, w, h] of [[30, 60, 130, 30], [300, 330, 160, 32], [210, 160, 70, 30]]) g.fillRect(x, y, w, h);
    for (const [x, y] of [[60, 80], [330, 60], [200, 230], [400, 300], [80, 400], [290, 450]]) bricks(g, x, y, 6, '#8a2f4a');
    crack(g, 440, 130, '#8a2f4a'); crack(g, 140, 270, '#8a2f4a');
  });
  const plaster = drawn(512, 512, (g) => {
    g.fillStyle = '#c4f2dc'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(r.span(0, 512), r.span(0, 512), r.span(30, 70), r.span(14, 34), r.span(0, 3), 0, 7); g.fill(); }
    // The plaster has come off here, and bricks show.
    g.fillStyle = '#ff8f62'; g.strokeStyle = '#1f5a6a'; g.lineWidth = 5;
    for (const [x, y] of [[120, 390], [390, 120]]) { g.beginPath(); g.moveTo(x - 90, y + 40); for (const [a, b] of [[-60, 10], [-66, -16], [-24, -20], [-10, -52], [24, -46], [40, -14], [82, -4], [96, 40]]) g.lineTo(x + a, y + b); g.closePath(); g.fill(); g.stroke(); g.save(); g.clip(); bricks(g, x - 20, y, 14, '#a3443a', 50, 22); g.restore(); }
    crack(g, 300, 300, '#2b8a78'); crack(g, 60, 90, '#2b8a78');
  });
  const wood = drawn(256, 512, (g) => {
    g.fillStyle = '#fff0dc'; g.fillRect(40, 0, 30, 512); g.fillRect(170, 0, 18, 512);
    for (let i = 0; i < 12; i++) { const x = r.span(6, 250), y = r.span(0, 512), l = r.span(60, 190); line(g, 4, '#a8628a', [[x, y], [x + r.span(-5, 5), y + l / 2], [x + r.span(-3, 3), y + l]]); }
    for (const [x, y] of [[70, 130], [190, 370]]) { g.strokeStyle = '#a8628a'; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, 8, 15, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(x, y, 19, 36, 0, 0.5, 2.6); g.stroke(); }
  });
  const tile = drawn(64, 128, (g) => { g.fillStyle = '#d9f4ff'; g.fillRect(8, 0, 12, 90); });
  const awning = drawn(512, 64, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ff8a3c' : '#8f86dc'; g.fillRect(i * 64, 0, 64, 64); } });
  const pane = (curtains: boolean, plant: boolean) => drawn(256, 256, (g) => {
    g.fillStyle = '#33459f'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#4f6fd0'; g.beginPath(); g.moveTo(40, 256); g.lineTo(170, 0); g.lineTo(226, 0); g.lineTo(96, 256); g.fill();
    g.fillStyle = '#8fd3ff'; g.beginPath(); g.moveTo(116, 256); g.lineTo(240, 0); g.lineTo(254, 0); g.lineTo(130, 256); g.fill();
    if (plant) { g.fillStyle = '#57d071'; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 256); for (let i = 0; i <= 8; i++) { g.lineTo(i * 32, 190 - 46 * ((i * 7) % 3)); g.lineTo(i * 32 + 16, 226); } g.lineTo(256, 256); g.fill(); g.stroke(); }
    if (curtains) for (const s of [0, 1]) { g.save(); if (s) { g.translate(256, 0); g.scale(-1, 1); } g.fillStyle = '#ffd77a'; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(104, 0); g.quadraticCurveTo(86, 110, 26, 150); g.lineTo(38, 256); g.lineTo(0, 256); g.fill(); g.stroke(); line(g, 4, '#c98a30', [[46, 6], [30, 110]]); g.restore(); }
    line(g, 13, '#ffbf4a', [[128, 0], [128, 256]]); line(g, 13, '#ffbf4a', [[0, 120], [256, 120]]); line(g, 13, '#ffbf4a', [[5, 0], [5, 256], [251, 256], [251, 0]]);
  });
  const icon = (back: string, ink: string, kind: number) => drawn(256, 256, (g) => {
    g.fillStyle = back; g.fillRect(0, 0, 256, 256); g.strokeStyle = g.fillStyle = ink; g.lineWidth = 13; g.strokeRect(18, 18, 220, 220);
    g.lineWidth = 12;
    if (kind === 0) { // A duck.
      g.beginPath(); g.ellipse(118, 158, 62, 38, 0, 0, 7); g.fill(); g.beginPath(); g.arc(166, 104, 31, 0, 7); g.fill(); g.beginPath(); g.moveTo(190, 96); g.lineTo(224, 108); g.lineTo(190, 118); g.fill(); g.beginPath(); g.moveTo(66, 150); g.lineTo(40, 116); g.lineTo(92, 130); g.fill(); g.fillStyle = back; g.beginPath(); g.arc(172, 98, 9, 0, 7); g.fill();
    } else if (kind === 1) { // A carrot.
      g.beginPath(); g.moveTo(92, 92); g.quadraticCurveTo(140, 74, 164, 92); g.lineTo(128, 212); g.closePath(); g.fill(); for (const a of [-0.5, 0, 0.5]) line(g, 12, ink, [[128, 84], [128 + Math.sin(a) * 46, 84 - Math.cos(a) * 46]]);
    } else { // A sun.
      g.beginPath(); g.arc(128, 128, 36, 0, 7); g.fill(); for (let i = 0; i < 10; i++) { const a = i * 0.628; line(g, 13, ink, [[128 + Math.cos(a) * 54, 128 + Math.sin(a) * 54], [128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82]]); }
    }
  });
  const zigzag = drawn(128, 192, (g) => { g.fillStyle = '#35b9a8'; g.fillRect(0, 0, 128, 192); for (let y = 24; y < 200; y += 42) line(g, 13, '#ffe08a', Array.from({ length: 9 }, (_, i) => [i * 16, y + (i % 2 ? 14 : 0)])); });
  const stripes = drawn(128, 192, (g) => { g.fillStyle = '#ffd24a'; g.fillRect(0, 0, 128, 192); g.fillStyle = '#2c8f96'; for (let x = 14; x < 128; x += 40) g.fillRect(x, 0, 18, 192); });
  const fan = drawn(128, 128, (g) => { g.fillStyle = '#e8f2ff'; g.fillRect(0, 0, 128, 128); g.strokeStyle = g.fillStyle = '#26345e'; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 48, 0, 7); g.fill(); g.fillStyle = '#9fc2f2'; for (let i = 0; i < 4; i++) { g.save(); g.translate(64, 64); g.rotate(i * 1.57 + 0.4); g.beginPath(); g.ellipse(22, 0, 22, 10, 0.4, 0, 7); g.fill(); g.restore(); } });
  const stone = drawn(256, 256, (g) => { for (const [x, y, w, h] of [[10, 14, 80, 40], [120, 60, 100, 44], [30, 120, 90, 46], [150, 170, 84, 40], [14, 210, 90, 36]]) { g.fillStyle = r.pick(['#fff', '#ece4f4', '#ffeed8']); g.strokeStyle = '#75609a'; g.lineWidth = 5; g.beginPath(); g.roundRect(x, y, w, h, 9); g.fill(); g.stroke(); } }, '#f1ecfa');
  return { brick, plaster, wood, tile, awning, stone, fan, zigzag, stripes, plain: flat(), room: pane(true, false), green: pane(false, true), duck: icon('#ffc53d', INK, 0), carrot: icon('#ff7d47', '#fff0c4', 1), sun: icon('#2f8f96', '#ffd24a', 2), night: icon('#4a57b8', '#ffe08a', 2) };
}
type Kit = ReturnType<typeof pictures>;

// ---- Plants.
const GREENS = ['#4fc97c', '#7fe389', '#38b48a'], SEA = ['#49d3cf', '#2ba7bd', '#7deadb'];
function puffs(s: InkScenery, k: Kit, x: number, y: number, z: number, size: number, n: number, colors: string[], high = 0.75): void {
  const { r } = s;
  const shapes = size < 30 ? FAR_PUFFS : PUFFS;
  s.thing();
  const c = r.pick(colors);
  s.add(k.plain, r.pick(shapes), c, x, y + size * high * 0.5, z, [size, size * high, size * 0.9], { ry: r.next() * 6 });
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + r.span(-0.2, 0.2), q = size * r.span(0.45, 0.68); s.add(k.plain, r.pick(shapes), r.next() < 0.75 ? c : r.pick(colors), x + Math.cos(a) * size * 0.85, y + q * high * 0.55, z + Math.sin(a) * size * 0.72, [q, q * high, q], { ry: r.next() * 6 }); }
  s.loose();
}
function fronds(s: InkScenery, k: Kit, x: number, y: number, z: number, size: number, n: number, colors: string[]): void {
  const { r } = s, c = r.pick(colors), turn = r.next() * 6;
  s.thing();
  for (let i = 0; i < n; i++) { const q = size * r.span(0.75, 1.1); s.add(k.plain, LEAF, i % 3 ? c : r.pick(colors), x, y, z, [q, q, q], { ry: turn + (i / n) * 6.283 }); }
  for (let i = 0; i < n / 2; i++) { const q = size * 0.7; s.add(k.plain, LEAF, c, x, y + size * 0.12, z, [q, q * 1.35, q * 0.7], { ry: turn + 0.4 + (i / n) * 12.566 }); }
  s.loose();
}
function tuft(s: InkScenery, k: Kit, x: number, z: number, size: number, c: string): void {
  s.thing(); const turn = s.r.next() * 6; for (let i = 0; i < 4; i++) s.add(k.plain, GRASS, c, x, -2, z, [size, size, size], { ry: turn + i * 1.4 }); s.loose();
}
function tree(s: InkScenery, k: Kit, x: number, z: number, size: number, colors: string[], fruit?: string): void {
  const { r } = s, lean = r.span(-0.1, 0.1);
  s.thing().add(k.wood, new THREE.CylinderGeometry(size * 0.055, size * 0.1, size * 0.5, 14), '#c06a4c', x, size * 0.24, z, [1, 1, 1], { rz: lean });
  s.thing();
  const c = r.pick(colors), turn = r.next() * 6;
  for (const [u, y, v, q] of [[0, 0.82, 0, 0.32], [0.28, 0.6, 0.05, 0.27], [-0.27, 0.62, 0.06, 0.28], [0.03, 0.56, 0.25, 0.27], [0, 0.6, -0.26, 0.26]]) s.add(k.plain, r.pick(FAR_PUFFS), y > 0.8 ? c : r.next() < 0.6 ? c : r.pick(colors), x + (u * Math.cos(turn) + v * Math.sin(turn)) * size, y * size, z + (v * Math.cos(turn) - u * Math.sin(turn)) * size, [q * size, q * size * 0.88, q * size], { ry: r.next() * 6 });
  if (fruit) for (let i = 0; i < 9; i++) { const a = i * 0.7 + turn, up = [0.5, 0.66, 0.84][i % 3], o = [0.5, 0.52, 0.31][i % 3]; s.add(k.plain, bead, fruit, x + Math.cos(a) * size * o, up * size, z + Math.sin(a) * size * o, [size * 0.05, size * 0.05, size * 0.05]); }
  s.loose();
}

// ---- The houses behind the goals.
const SCALE = plate([[-10, 0], [10, 0], [10, 21], ...Array.from({ length: 9 }, (_, i): [number, number] => [10 * Math.cos((i / 8) * Math.PI), 21 + 9 * Math.sin((i / 8) * Math.PI)]), [-10, 21]], 4);
function house(s: InkScenery, k: Kit, end: number): void {
  const right = end > 0, { r } = s;
  const [wall, paint, roof, trim] = right ? [k.brick, '#ff7a45', ['#35aeb0', '#2b98a6', '#46c2b8'], PURPLE] : [k.plaster, '#62d6a2', ['#7480e6', '#6470d6', '#8b93f0'], '#d9653f'];
  // Walls, open where the goal is.
  s.thing();
  for (const q of [1, -1]) s.box(wall, 14, 136, 96, end * 607, 68, q * 153, paint, {}, 200);
  s.box(wall, 14, 46, 214, end * 607, 115, 0, paint, {}, 200);
  s.box(wall, 14, 136, 392, end * 838, 68, 0, paint, {}, 200);
  const gable = plate([[-122, 0], [122, 0], [122, 134], [0, 208], [-122, 134]], 14);
  for (const q of [1, -1]) s.add(wall, gable, paint, end * 723, 0, q * 196, [1, 1, 1], {}, [1.2, 1.05]);
  s.loose().box(k.wood, 226, 3, 378, end * 725, 1, 0, right ? '#7a4a78' : '#54508c');
  // The frame of the goal, in thick round bars.
  s.thing(); for (const q of [1, -1]) s.add(k.plain, wide, YELLOW, end * 603, 48, q * 106, [7, 96, 7]); s.add(k.plain, wide, YELLOW, end * 603, 93, 0, [7, 224, 7], { rx: Math.PI / 2 });
  // Corner stones and a foot.
  for (const q of [1, -1]) for (let i = 0; i < 5; i++) s.loose().box(k.plain, i % 2 ? 24 : 34, 24, 8, end * (i % 2 ? 836 : 831), 14 + i * 27, q * 204, r.pick([LILAC, '#bdb8f0']));
  for (const q of [1, -1]) s.box(k.stone, 250, 18, 10, end * 725, 8, q * 206, LILAC, {}, 130);
  // The roof of round tiles, and an awning over the goal.
  const slope = Math.atan2(74, 122);
  for (const side of [1, -1]) {
    s.thing().box(k.plain, 156, 6, 420, end * (725 + side * 64), 172, 0, trim, { rz: -end * side * slope });
    s.thing();
    for (let i = 0; i < 7; i++) for (let j = -10; j <= 10; j++) {
      const z = j * 20.2 + (i % 2 ? 10 : 0), t = i / 7;
      if (Math.abs(z) > 211 || (side < 0 && i < 3 && Math.abs(z) < 112)) continue;
      const x = 725 + side * (118 - t * 122), y = 144 + t * 74;
      const lie = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -end * side), new THREE.Vector3(end * side * Math.cos(slope - 0.1), -Math.sin(slope - 0.1), 0), new THREE.Vector3(end * side * Math.sin(slope - 0.1), Math.cos(slope - 0.1), 0).multiplyScalar(1)));
      s.add(k.tile, SCALE, r.pick(roof), end * x, y, z, [1, 1, 1], { rx: lie.x, ry: lie.y, rz: lie.z });
    }
  }
  s.thing(); for (let i = 0; i < 9; i++) s.add(k.plain, wide, trim, end * 725, 219, (i - 4) * 46.5, [9, 47, 9], { rx: Math.PI / 2 });
  const cloth = plate([[-110, 0], [110, 0], [110, 52], ...Array.from({ length: 41 }, (_, i): [number, number] => [110 - (i / 40) * 220, 52 + 9 * Math.abs(Math.sin((i / 40) * Math.PI * 8))]), [-110, 52]], 4);
  const down = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, end), new THREE.Vector3(-end * 0.86, -0.51, 0), new THREE.Vector3(-end * 0.51, 0.86, 0)));
  s.loose().add(k.awning, cloth, '#ffffff', end * 645, 166, 0, [1, 1, 1], { rx: down.x, ry: down.y, rz: down.z });

  // On the side that faces the lobby: a round window with a box of plants, pipes and a sign.
  for (const q of [1, -1]) {
    s.loose().add(k.stone, plate(arch(92, 104), 8), '#cfc4f0', end * 736, 40, q * 205, [1, 1, 1], q > 0 ? {} : { ry: Math.PI });
    s.add(right ? k.room : k.green, plate(arch(68, 88), 6), '#ffffff', end * 736, 46, q * 209, [1, 1, 1], q > 0 ? {} : { ry: Math.PI });
    s.box(k.wood, 104, 16, 22, end * 736, 40, q * 216, right ? TEAL : ORANGE);
    for (let i = 0; i < 4; i++) puffs(s, k, end * 736 + (i - 1.5) * 25, 44, q * 219, 13, 4, GREENS, 0.9);
    s.thing().add(k.plain, wide, right ? LILAC : '#e58a4c', end * 638, 70, q * 211, [7, 140, 7]);
    for (const y of [22, 70, 118]) s.add(k.plain, wide, right ? '#c9c4f7' : '#ffb07a', end * 638, y, q * 211, [9.5, 9, 9.5]);
    s.thing().box(k.plain, 40, 4, 4, end * 822, 122, q * 220, INK).box(right ? k.duck : k.carrot, 3, 3, 3, end * 822, 122, q * 220, '#ffffff');
    s.loose().add(right ? k.duck : k.carrot, cube, '#ffffff', end * 822, 96, q * 222, [42, 42, 6]);
  }
  // On the roof: a chimney with pots, a dormer, and a fan.
  s.thing().box(right ? k.plaster : k.brick, 40, 96, 40, end * 694, 238, -130, right ? '#ffd27a' : '#ff8a55', {}, 120).box(k.plain, 52, 10, 52, end * 694, 288, -130, trim);
  for (const q of [-11, 11]) s.loose().add(k.plain, wide, ORANGE, end * 694, 302, -130 + q, [8, 22, 8]);
  s.thing().box(k.plaster, 64, 58, 70, end * 782, 200, 60, right ? '#ffb347' : '#ffd77a', {}, 200).add(k.plain, cone, trim, end * 782, 246, 60, [60, 38, 60], { ry: 0.3 });
  for (const q of [1, -1]) s.loose().add(k.room, plate(arch(34, 42), 4), '#ffffff', end * 782, 184, 60 + q * 36, [1, 1, 1], q > 0 ? {} : { ry: Math.PI });
  s.loose().box(k.plain, 40, 34, 44, end * 776, 202, -52, '#dfe8fb').add(k.fan, cube, '#ffffff', end * 776, 202, -29, [32, 28, 3]);
  s.thing(); for (const [x, y, z] of [[790, 176, -80], [800, 168, -110], [806, 164, -140]]) s.add(k.plain, wide, '#ff9a5a', end * x, y + 12, z, [6, 36, 6], { rx: Math.PI / 2 });
  // Ivy over one corner.
  s.thing(); for (let i = 0; i < 13; i++) s.add(k.plain, r.pick(PUFFS), r.pick(GREENS), end * (846 - r.span(0, 26)), 130 - i * 9.5, 204 + r.span(0, 7), [r.span(10, 17), r.span(8, 13), 8], { rz: r.next() * 6 }); s.loose();
}

function fence(s: InkScenery, k: Kit): void {
  const { r } = s, PAINT = ['#ffc24a', '#ffb23c', '#ffd06a', '#ffc24a', '#ffb23c', '#ff8a4c', '#5fcfb4'];
  const plank = (x: number, z: number, along: boolean) => {
    const h = 88 + r.span(-1, 5), c = r.pick(PAINT), ry = along ? 0 : Math.PI / 2;
    const shape = plate([[-14, 0], [14, 0], [14, h - 8], [r.span(-5, 5), h + 9], [-14, h - 8]], 11);
    s.loose().add(k.wood, shape, c, x, 0, z, [1, 1, 1], { ry, rz: r.span(-0.018, 0.018) }, [0.5, 0.6]);
  };
  for (const q of [1, -1]) {
    for (let x = -585; x <= 585; x += 30) if (!RODS.some((rod) => Math.abs(rod.x - x) < 16)) plank(x, q * 346.5, true);
    for (const y of [30, 72]) s.loose().box(k.wood, 1196, 13, 9, 0, y, q * 358, '#d9663c');
    const post = (x: number, plain = false) => {
      s.thing().box(k.stone, 36, 100, 36, x, 48, q * 358, '#a49ce4', {}, 90).box(k.plain, 46, 9, 44, x, 101, q * 360, '#ffe39a');
      if (!plain) for (const side of [1, -1]) s.box(k.plain, 28, 28, 3, x, 77, q * 358 + side * 19, '#2c2a5c');
    };
    for (const { x } of RODS) post(x);
    for (const e of [1, -1]) {
      post(e * 618, true);
      s.loose().add(k.plain, ball, RED, e * 618, 116, q * 360, [13, 13, 13]);
      for (let z = 215; z < 336; z += 30) plank(e * 606.5, q * z, false);
      for (const y of [30, 72]) s.loose().box(k.wood, 9, 13, 140, e * 617, y, q * 270, '#d9663c');
    }
  }
}

function yard(s: InkScenery, k: Kit): void {
  const { r } = s;
  // Two grumpy ducks on the pond.
  for (const [x, z, ry, c] of [[-628, 468, 0.9, CREAM], [-512, 492, -0.6, YELLOW]] as const) {
    s.at(x, 0, z, ry, 1.15).thing();
    s.add(k.plain, ball, c, 0, 11, 0, [18, 14, 25]).add(k.plain, cone, c, 0, 20, -25, [8, 20, 8], { rx: -1 }).add(k.plain, ball, c, 0, 37, 12, [15, 14, 14]);
    for (const q of [1, -1]) s.add(k.plain, ball, c === CREAM ? '#ffd9a0' : '#ff9d2e', q * 17, 14, -3, [4, 9, 15], { rx: 0.2 });
    s.loose().add(k.plain, ball, '#ff7a2e', 0, 33, 27, [8, 3.4, 9]);
    for (const q of [1, -1]) s.add(k.plain, ball, '#ffffff', q * 6, 42, 23, [5, 5.6, 4]).add(k.plain, ball, INK, q * 5.4, 41, 26.4, [1.9, 2.3, 1.6]).box(k.plain, 10, 2.6, 5, q * 6, 47.4, 24, INK, { rz: q * 0.35 });
    s.home();
  }
  for (const [x, z, q] of [[-675, 505, 13], [-470, 455, 15], [-585, 525, 11]]) s.loose().add(k.plain, wide, '#4fd08a', x, 1, z, [q, 2, q]).add(k.plain, ball, '#ff9ac0', x + 3, 5, z, [5, 5, 5]);
  for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283 + r.span(-0.06, 0.06), [x, z] = edge(a, 12), q = r.span(12, 21); s.loose().add(k.plain, ball, r.pick(['#b9b4ee', '#cfcbf8', '#a19be0']), x, 2, z, [q, q * 0.62, q * 0.8], { ry: r.next() * 6 }); }
  for (const a of [2.5, 3.4, 4.4, 5.5, 6.1]) { const [x, z] = edge(a, 40); fronds(s, k, x, -2, z, r.span(46, 64), 7, SEA); }
  // Large plants in front, as if close to the reader.
  for (const [x, z, q] of [[840, 420, 74], [1010, 600, 96], [1180, 420, 70], [-960, 640, 96], [-1080, 420, 84], [-900, 330, 60], [640, 690, 70]]) { fronds(s, k, x, -2, z, q, 9, SEA); puffs(s, k, x + q * 0.9, -4, z + 26, q * 0.5, 5, [...SEA, '#4fc97c']); }
  // A cactus with yellow dots.
  s.thing(); for (const [x, y, z, w, h] of [[930, 44, 470, 26, 52], [903, 34, 474, 14, 26], [958, 40, 468, 14, 30]]) s.add(k.plain, ball, '#6fdc7c', x, y, z, [w, h, w]);
  for (let i = 0; i < 11; i++) s.add(k.plain, bead, '#ffe45a', 930 + Math.cos(i * 2.2) * 21, 22 + i * 6, 470 + 18 * Math.abs(Math.sin(i * 1.7)) + 6, [3.4, 3.4, 3.4]);
  s.loose();
  // Crates of carrots and apples, and a watering can.
  for (const [x, z, ry, c] of [[770, 330, 0.35, '#ff8a2e'], [842, 300, -0.2, '#e8413c'], [-380, -470, 0.2, '#ff8a2e']] as const) {
    s.at(x, 0, z, ry).thing(); s.box(k.wood, 64, 34, 44, 0, 17, 0, '#f2a65a').box(k.wood, 68, 8, 48, 0, 31, 0, '#d9803c');
    for (let i = 0; i < 5; i++) s.loose().add(k.plain, ball, c, ((i % 3) - 1 + (i > 2 ? 0.5 : 0)) * 20, 42, i < 3 ? -9 : 10, c === '#ff8a2e' ? [9, 9, 17] : [13, 12, 13], { ry: i * 0.3 });
    s.home();
  }
  s.at(-300, 0, 520, 0.5).thing(); s.add(k.plain, wide, BLUE, 0, 24, 0, [22, 44, 22]).add(k.plain, wide, BLUE, 36, 36, 0, [4.5, 50, 4.5], { rz: -0.8 }).add(k.plain, new THREE.CylinderGeometry(1.8, 1, 1, 16), '#9fb4f5', 56, 56, 0, [6, 12, 6], { rz: -0.8 }).add(k.plain, new THREE.TorusGeometry(20, 3.4, 10, 24, 3.4), '#3d53b8', -16, 38, 0, [1, 1, 1], { rz: 1.4 }); s.home();
  // Washing on a line behind the fence.
  for (const x of [-440, 20]) s.loose().add(k.plain, wide, '#f5913c', x, 80, -560, [6, 164, 6]).add(k.plain, ball, YELLOW, x, 166, -560, [10, 10, 10]);
  s.thing(); for (let i = 0; i < 16; i++) { const u = (i + 0.5) / 16 * 2 - 1; s.add(k.plain, cyl, INK, -210 + u * 230, 152 - 14 * (1 - u * u), -560, [1.5, 29.5, 1.5], { rz: Math.PI / 2 + u * 0.12 }); }
  [[k.zigzag, -370, 70, 88], [k.sun, -282, 74, 74], [k.stripes, -196, 62, 92], [k.night, -112, 70, 72], [k.zigzag, -34, 54, 70]].forEach(([m, x, w, h], i) => s.loose().add(m as THREE.Material, plate([[-0.5, 0], [0.5, 0.03], [0.5, 1], [-0.5, 1]], 0.04), '#ffffff', x as number, 146 - (h as number) - 8 * Math.sin(((x as number) + 440) / 146), -560 + i % 2, [w as number, h as number, 60], { rx: i % 2 ? 0.08 : -0.05 }));
  // A round lamp and a signpost at the gate.
  for (const x of [-150, 172]) s.thing().add(k.plain, wide, DEEP, x, 66, -700, [6, 134, 6]).box(k.plain, 34, 6, 34, x, 134, -700, DEEP).add(k.plain, ball, '#ffe98a', x, 152, -700, [17, 17, 17]);
  s.thing().add(k.wood, wide, '#c9703c', 690, 62, 300, [6, 124, 6]); s.loose().add(k.duck, cube, '#ffffff', 690, 116, 306, [54, 46, 7], { rz: 0.06 });

  for (const [x, z] of [[-1160, -640], [-640, -660], [420, -650], [860, -610], [1180, -300], [1160, 200], [-1180, 60], [-1160, -260], [-900, -330]]) puffs(s, k, x, -4, z, r.span(38, 56), 6, GREENS);
  for (let i = 0; i < 26; i++) { const [x, z] = [r.span(-1300, 1300), r.span(-820, 800)]; if ((Math.abs(x) < 690 && Math.abs(z) < 420) || (Math.abs(x) < 890 && Math.abs(z) < 250) || Math.hypot((x + 560) / 235, (z - 480) / 135) < 1) continue; tuft(s, k, x, z, r.span(46, 64), r.pick(['#2fa67c', '#8cea93', '#37b89a'])); }
  for (let i = 0; i < 34; i++) { const [x, z] = [r.span(-1250, 1250), r.span(-800, 780)]; if ((Math.abs(x) < 690 && Math.abs(z) < 420) || (Math.abs(x) < 890 && Math.abs(z) < 250) || Math.hypot((x + 560) / 235, (z - 480) / 135) < 1) continue;
    const c = r.pick(['#ff8fb8', '#ffffff', '#ffd24a', '#b9a4ff']); s.thing().add(k.plain, cyl, '#2fa67c', x, 9, z, [1.6, 22, 1.6]); s.thing(); for (let j = 0; j < 5; j++) s.add(k.plain, bead, c, x + Math.cos(j * 1.257) * 11, 21, z + Math.sin(j * 1.257) * 11, [9.5, 4, 9.5]); s.loose().add(k.plain, bead, '#ff9d2e', x, 24, z, [7, 5, 7]); }
}

function farm(s: InkScenery, k: Kit): void {
  const { r } = s;
  // A low picket fence around the lawn.
  for (const [a, b] of [[[-1240, -700], [-150, -700]], [[172, -700], [1240, -700]], [[-1240, -700], [-1240, 900]], [[1240, -700], [1240, 900]]]) {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]], long = Math.hypot(dx, dz), n = Math.round(long / 40), ry = -Math.atan2(dz, dx);
    s.thing(); for (const y of [20, 48]) s.box(k.plain, long, 7, 5, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, '#e6f0ff', { ry });
    for (let i = 1; i < n; i++) s.add(k.plain, plate([[-8, 0], [8, 0], [8, 58], [0, 68], [-8, 58]], 6), '#ffffff', a[0] + (dx * i) / n, 0, a[1] + (dz * i) / n, [1, 1, 1], { ry: ry + r.span(-0.05, 0.05), rz: r.span(-0.04, 0.04) });
  }
  // Wheat in thick rows, vegetables, and an orchard.
  for (let z = -1070; z > -2120; z -= 88) { s.thing(); for (let x = -1880; x < -70; x += 62) s.add(k.plain, r.pick(FAR_PUFFS), r.pick(['#ffcf45', '#ffc233', '#ffdc6a']), x + r.span(-8, 8), 26, z + r.span(-7, 7), [40, 44, 34], { ry: r.next() * 6 }); }
  for (let i = 0; i < 9; i++) {
    const x = 190 + i * 100, kind = Math.floor(i / 3);
    s.loose().add(k.plain, new THREE.CylinderGeometry(1, 1, 1, 20), '#a8586a', x, 0, -1500, [33, 930, 17], { rx: Math.PI / 2 });
    for (let z = -1075; z > -1950; z -= 84) {
      if (kind === 0) puffs(s, k, x, 8, z, 24, 4, ['#8fe88a', '#6fd884'], 0.8);
      else if (kind === 1) { s.loose().add(k.plain, FAR_PUFFS[1], '#ff8a2e', x, 24, z, [30, 22, 30]).add(k.plain, cyl, '#2fa67c', x, 48, z, [4, 12, 4]); }
      else fronds(s, k, x, 8, z, 40, 6, ['#49d3a8', '#36b48f']);
    }
  }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) tree(s, k, 1470 + i * 255 + r.span(-16, 16), -1720 + j * 335 + r.span(-16, 16), r.span(205, 240), i % 2 ? GREENS : ['#38b99a', '#5fd3a0'], j % 2 ? '#ff7a3c' : '#ffd24a');
  for (const [x, z] of [[-1500, -560], [-1720, -280], [-2150, -700], [-1480, 420]]) tree(s, k, x, z, r.span(240, 290), ['#38b99a', '#5fd3a0', '#4fc97c']);
  // The scarecrow does not like visitors.
  s.at(-760, 0, -1000, 0.15).thing(); s.box(k.wood, 9, 130, 9, 0, 65, 0, '#c9703c').add(k.stripes, wide, '#ffffff', 0, 76, 0, [27, 56, 17]).add(k.plain, wide, BLUE, 0, 96, 0, [10, 124, 10], { rz: Math.PI / 2 });
  s.thing().add(k.plain, ball, '#ffe0a0', 0, 128, 0, [24, 22, 21]); s.loose();
  for (const q of [1, -1]) s.add(k.plain, ball, '#ffffff', q * 9, 131, 18, [7, 7.5, 5]).add(k.plain, ball, INK, q * 7.5, 130, 22.5, [2.6, 3, 2]).add(k.plain, ball, '#ffd24a', q * 68, 96, 0, [12, 10, 9]);
  s.thing().add(k.plain, wide, PURPLE, 0, 145, 0, [42, 5, 42]).add(k.plain, cone, PURPLE, 0, 166, 0, [24, 42, 24], { rz: 0.16 }).add(k.plain, wide, ORANGE, 0, 151, 0, [24.5, 8, 24.5]); s.home();
  // A round orange tractor with a trailer of hay.
  s.at(560, 0, -870, Math.PI).thing();
  s.add(k.plain, ball, '#ff9a2e', 48, 62, 0, [72, 30, 30]).box(k.plain, 104, 34, 54, 10, 52, 0, '#ff9a2e', {}, 160, 8).box(k.plain, 66, 64, 58, -46, 92, 0, '#ff9a2e', {}, 160, 8);
  s.loose().box(k.plain, 80, 9, 72, -46, 130, 0, '#ffe39a', {}, 160, 3); for (const q of [1, -1]) s.add(k.room, cube, '#bfe9ff', -46, 102, q * 30, [46, 36, 3]).add(k.plain, ball, '#fff6c0', 108, 72, q * 17, [8, 10, 10]);
  s.add(k.room, cube, '#bfe9ff', -12, 104, 0, [3, 34, 44]).thing().add(k.plain, wide, INK, 50, 106, 10, [5, 46, 5]).add(k.plain, wide, '#6a6fd0', 50, 116, 10, [8, 24, 8]);
  for (const v of [-42, 42]) for (const [u, q] of [[-48, 44], [70, 28]]) s.thing().add(k.plain, new THREE.TorusGeometry(0.72, 0.28, 12, 32), '#36346e', u, q, v, [q, q, 44]).loose().add(k.plain, wide, '#ffe39a', u, q, v, [q * 0.5, 18, q * 0.5], { rx: Math.PI / 2 });
  s.at(812, 0, -870).thing(); s.box(k.wood, 200, 12, 94, 0, 38, 0, '#4fb8b0').box(k.wood, 200, 24, 7, 0, 54, 46, '#5fcfc0').box(k.wood, 200, 24, 7, 0, 54, -46, '#5fcfc0').box(k.plain, 116, 6, 8, -144, 36, 0, INK);
  for (const v of [-52, 52]) s.thing().add(k.plain, new THREE.TorusGeometry(0.72, 0.28, 12, 32), '#36346e', 0, 26, v, [26, 26, 34]).loose().add(k.plain, wide, '#ffe39a', 0, 26, v, [12, 15, 12], { rx: Math.PI / 2 });
  for (const [u, y] of [[-50, 74], [50, 74], [2, 128]]) s.thing().add(k.stripes, wide, '#ffe9b0', u, y, 0, [31, 82, 31], { rx: Math.PI / 2 }).box(k.plain, 3, 3, 3, u, y, 0, YELLOW);
  s.home();
  // The mill leans a little.
  s.at(1040, 0, -560, 0.35).thing(); s.add(k.plaster, new THREE.CylinderGeometry(42, 68, 230, 36, 8), '#ffd98a', 4, 112, 0, [1, 1, 1], { rz: -0.03 }, [2, 1]);
  s.add(k.stone, new THREE.CylinderGeometry(67, 74, 30, 36), LILAC, 0, 13, 0, [1, 1, 1], {}, [4, 0.4]).add(k.plain, wide, ORANGE, 6, 224, 0, [52, 12, 52]);
  s.thing().add(k.plain, new THREE.SphereGeometry(1, 32, 14, 0, 6.3, 0, 1.6), TEAL, 6, 228, 0, [48, 62, 48]).add(k.plain, ball, YELLOW, 6, 292, 0, [8, 8, 8]);
  s.loose().add(k.wood, plate(arch(38, 62), 6), RED, 0, 0, 70).add(k.room, plate(arch(30, 38), 6), '#fff', 2, 122, 55);
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4, u = [-Math.sin(a), Math.cos(a)], c = [Math.cos(a), Math.sin(a)]; s.thing().box(k.plain, 7, 138, 6, 6 + u[0] * 68, 226 + u[1] * 68, 72, '#7a4a78', { rz: a }); s.add(k.stripes, cube, '#ffffff', 6 + u[0] * 82 + c[0] * 18, 226 + u[1] * 82 + c[1] * 18, 70, [30, 100, 4], { rz: a }); }
  s.loose().add(k.plain, ball, YELLOW, 6, 226, 76, [11, 11, 8]); s.home();
  // Crooked houses of the village far away.
  for (const [x, z, q, c, m] of [[-1500, -2330, 1.2, MINT, k.plaster], [-820, -2330, 1.1, '#ff9a6a', k.brick], [60, -2280, 1.25, '#ffd27a', k.plaster], [520, -2330, 1.1, LILAC, k.stone], [1080, -2300, 1.3, '#ff8a55', k.brick]] as const) {
    s.at(x, 0, z, 0.1, q).loose(); s.box(m, 190, 150, 130, 0, 75, 0, c, {}, 200).box(m, 160, 120, 120, 14, 210, 0, r.pick([MINT, '#ffb26a', '#b9b4ee']), {}, 200).add(k.awning, cube, '#fff', 0, 148, 74, [200, 8, 40], { rx: 0.4 });
    for (const u of [-50, 50]) s.add(k.green, plate(arch(44, 62), 5), '#fff', u, 50, 68).add(k.room, plate(arch(40, 54), 5), '#fff', u * 0.8 + 14, 180, 63); s.home();
  }
}

// ---- The ground.
const edge = (a: number, grow = 0) => { const k = 1 + 0.07 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 5); return [-560 + (165 + grow) * k * Math.cos(a), 480 + (72 + grow) * k * Math.sin(a)]; };
function paper(w: number, d: number, cz: number, y: number, scale: number, draw: (g: G) => void): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = w * scale; c.height = d * scale;
  const g = c.getContext('2d')!; g.scale(scale, scale); g.translate(w / 2, d / 2 - cz); g.lineCap = g.lineJoin = 'round'; draw(g);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map }));
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, y, cz); mesh.receiveShadow = true; mesh.userData.ink = 0.02;
  return mesh;
}
function lawn(g: G, near: boolean): void {
  const r = randomFrom(44);
  g.fillStyle = '#4ecb8f'; g.fillRect(-3100, -2800, 6200, 4400);
  const blob = (x: number, z: number, q: number, c: string) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * 6.283, k = q * (1 + 0.12 * Math.sin(a * 3 + x) + 0.07 * Math.sin(a * 7 + z)); g.lineTo(x + Math.cos(a) * k * 1.7, z + Math.sin(a) * k * 0.8); } g.fill(); };
  for (let i = 0; i < 70; i++) blob(r.span(-3000, 3000), r.span(-2600, 1300), r.span(60, 190), i % 2 ? '#62d99a' : '#3fbd8c');
  g.fillStyle = '#f0a94e'; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.roundRect(-1960, -2160, 1930, 1140, 40); g.fill(); g.stroke();
  g.fillStyle = '#8e4a68'; g.beginPath(); g.roundRect(126, -2010, 936, 990, 40); g.fill(); g.stroke();
  const lane = [[-3100, -960], [-1500, -850], [-400, -876], [700, -874], [1500, -874], [3100, -974]];
  const gate = [[10, -870], [10, -760], [10, -470]];
  for (const [w, c] of [[136, INK], [126, '#ffd9a0']] as const) { road(g, lane, w, c); if (w === 136) road(g, gate, 110, c); }
  road(g, gate, 100, '#ffd9a0'); road(g, lane, 126, '#ffd9a0');
  road(g, lane.map(([x, z]) => [x, z + 34]), 13, '#f0b878'); road(g, lane.map(([x, z]) => [x, z - 34]), 13, '#f0b878');
  if (!near) return;
  // Flagstones around the pitch, with ink in the joints.
  g.save(); g.beginPath(); g.roundRect(-920, -462, 1840, 924, 60); g.fillStyle = '#c3cdf2'; g.fill(); g.strokeStyle = INK; g.lineWidth = 9; g.stroke(); g.clip();
  g.lineWidth = 2.6; g.strokeStyle = '#4a4a94';
  for (let j = -6; j < 6; j++) for (let i = -11; i < 11; i++) { const [x, z] = [i * 92 + (j % 2 ? 46 : 0), j * 80]; g.fillStyle = r.pick(['#c3cdf2', '#d3daf8', '#b6c0ea', '#c9e2ee']); g.fillRect(x, z, 92, 80); g.strokeRect(x, z, 92, 80); if (r.next() < 0.16) { g.beginPath(); g.moveTo(x + 20, z); g.lineTo(x + 34, z + 20); g.lineTo(x + 26, z + 38); g.stroke(); } }
  g.restore();
  // Blades of grass, a few strokes at a time.
  g.lineWidth = 3;
  for (let i = 0; i < 330; i++) { const [x, z] = [r.span(-1320, 1320), r.span(-800, 920)]; if (Math.abs(x) < 940 && Math.abs(z) < 480) continue; g.strokeStyle = r.next() < 0.6 ? '#1f8f78' : '#a4f0b0'; for (const o of [-6, 0, 6]) { g.beginPath(); g.moveTo(x + o, z); g.quadraticCurveTo(x + o, z - 7, x + o * 1.8, z - 12); g.stroke(); } }
  for (const [grow, c] of [[22, INK], [17, '#e8e4ff'], [3, INK], [-1, '#3fb4e6'], [-24, '#62cdf2'], [-44, '#3fb4e6']] as const) { g.beginPath(); for (let i = 0; i <= 90; i++) { const [x, z] = edge((i / 90) * 6.283, grow); g.lineTo(x, z); } g.fillStyle = c; g.fill(); }
  g.strokeStyle = '#d9f8ff'; g.lineWidth = 5; for (const [x, z, q] of [[-600, 500, 40], [-490, 470, 34], [-660, 460, 26], [-545, 445, 30]]) { g.beginPath(); g.ellipse(x, z, q, 7, 0, 0.3, 2.4); g.stroke(); }
}

/** The tiles of the pitch in two calm greens, with a few strokes of grass. */
function floor(g: G): void {
  const r = randomFrom(6);
  const [w, h] = [1200 / 12, 680 / 7];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) {
    g.fillStyle = (i + j) % 2 ? '#4dbd8c' : '#3dab84';
    g.fillRect(i * w - 600, j * h - 340, w + 0.5, h + 0.5);
  }
  g.lineCap = 'round';
  g.lineWidth = 2;
  for (let i = 0; i < 46; i++) {
    const [x, y] = [r.span(-560, 560), r.span(-310, 310)];
    g.strokeStyle = i % 2 ? '#2c8f74' : '#74dba6';
    for (const o of [-4, 0, 4]) line(g, [[x + o, y], [x + o * 1.7, y - 8]]);
  }
}
function line(g: G, points: number[][]): void {
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.stroke();
}

const FLOORS = ['#54508c', '#7a4a78'];
const LIT = new THREE.Color('#ffe45a');

function build() {
  const root = new THREE.Group();
  const kit = pictures();
  const wall = new InkScenery(randomFrom(19));
  const things = new InkScenery(randomFrom(27));
  fence(wall, kit);
  for (const end of [1, -1]) house(wall, kit, end);
  yard(things, kit);
  farm(things, kit);
  wall.into(root);
  things.into(root);
  root.add(paper(6200, 4400, -600, -5, 0.6, (g) => lawn(g, false)), paper(2700, 1750, 60, -1.5, 1.45, (g) => lawn(g, true)));

  // At a goal, the house lights up, its chimney smokes and straw flies out.
  const floors = [1, -1].map((end) => {
    const floor = glowing(226, 378);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(end * 725, 3.2, 0);
    root.add(floor);
    return { end, floor, usual: new THREE.Color(FLOORS[end > 0 ? 1 : 0]) };
  });
  const r = randomFrom(5);
  const smoke = new Swarm(lumpy(3, 4), Array(8).fill('#ffffff'), surface('plain'));
  smoke.mesh.castShadow = false;
  const straws = Array.from({ length: 60 }, () => ({
    z: r.span(-110, 110), vx: r.span(-0.15, 0.75), vy: r.span(0.5, 1), vz: r.span(-0.6, 0.6), turn: r.span(2, 9),
  }));
  const straw = new Swarm(new THREE.BoxGeometry(26, 7, 7), straws.map(() => r.pick([YELLOW, CREAM, ORANGE])), surface('plain'));
  root.add(smoke.mesh, straw.mesh);

  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      smoke.mesh.visible = straw.mesh.visible = cheer > 0;
      for (const { end: own, floor, usual } of floors) floor.material.color.copy(usual).lerp(LIT, own === end ? cheer : 0);
      if (cheer === 0) return;
      for (let i = 0; i < 8; i++) {
        const u = (since * 0.7 + i / 8) % 1;
        smoke.put(i, end * (694 + u * 70) + 9 * Math.sin(i * 2.4), 322 + u * 130, -130 - u * 80, Math.sin(u * Math.PI) * cheer * 25);
      }
      straws.forEach(({ z, vx, vy, vz, turn }, i) => {
        const y = 170 + vy * 420 * since - 420 * since * since;
        straw.put(i, end * (640 + vx * 260 * since), y, z + vz * 260 * since, Math.min(1, cheer * 2), turn * since);
      });
    },
  };
}

export const comicBackyard: ArenaLook = {
  paint: { ...pitchPaint('#3aa782', '#3aa782', '#7fe0a8'), lines: '#fff6d8', bar: '#c9ced0', bumper: '#5b4632', scoreUnused: '#a08a66' },
  ink: '#3d2413',
  sky: '#a8cdf6',
  bounce: '#8fbf6a',
  sun: '#ffffff',
  floor,
  comic: { farInk: '#5b74c9' },
  build,
};
