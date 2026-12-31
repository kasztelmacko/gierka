import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, randomFrom, surface, Swarm } from './scenery.ts';
import { drawn, flat, INK, InkScenery } from './ink-scenery.ts';
import { ball, bead, cone, cube, cyl, fronds, type G, paper, puffs, road, SEA, tree, tuft, wide } from './pieces.ts';
import { MARKS } from './printer.ts';

// The stadium as a comic drawing: a training ground in the morning, just after the rain. There are puddles on the
// running track, and nobody is there yet but a fox. What is solid is as large as in src/core/arena.ts.

const [CREAM, WHITE, STEEL, NAVY, SLATE] = ['#fff3d6', '#fbf6ee', '#cfdcef', '#2f4a8c', '#4a5688'];
const [RED, YELLOW, TEAL, BLUE, ORANGE, PINK] = ['#ee5a4c', '#ffcb45', '#2fa9a4', '#4a8ae0', '#f8893c', '#f79ab4'];
const LEAVES = ['#5cc77a', '#46b483', '#86d873'];
const [MOWN, MOWN_LIGHT] = ['#57ab6c', '#66b978'];

const path = (g: G, pts: readonly (readonly number[])[]) => { g.beginPath(); for (const [x, y] of pts) g.lineTo(x, y); };
const line = (g: G, w: number, c: string, pts: readonly (readonly number[])[]) => { g.strokeStyle = c; g.lineWidth = w; path(g, pts); g.stroke(); };
const inked = (g: G, c: string, w = 9) => { g.fillStyle = c; g.strokeStyle = INK; g.lineWidth = w; g.closePath(); g.stroke(); g.fill(); };
const star = (g: G, x: number, y: number, q: number, c: string) => { path(g, Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? q * 0.48 : q; return [x + r * Math.cos(a), y + r * Math.sin(a)]; })); inked(g, c); };

function football(g: G, x: number, y: number, r: number): void {
  g.beginPath(); g.arc(x, y, r, 0, 7); inked(g, '#fff8ea', r * 0.2);
  g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
  const spot = (u: number, v: number, q: number, turn: number) => { path(g, [0, 1, 2, 3, 4].map((i) => [u + q * Math.cos(turn + i * 1.257), v + q * Math.sin(turn + i * 1.257)])); g.fillStyle = INK; g.fill(); };
  spot(x, y, r * 0.36, -1.571);
  for (let i = 0; i < 5; i++) { const a = i * 1.257 - 1.571, [c, s] = [Math.cos(a), Math.sin(a)]; line(g, r * 0.09, INK, [[x + r * 0.3 * c, y + r * 0.3 * s], [x + r * 0.8 * c, y + r * 0.8 * s]]); spot(x + r * c, y + r * s, r * 0.33, a + Math.PI); }
  g.restore();
}

/** Letters and numbers made of strokes, 1 high, so that no font has to be there first. */
const SIGNS: Record<string, readonly (readonly (readonly number[])[])[]> = {
  G: [[[0.62, 0.2], [0.5, 0.03], [0.18, 0.03], [0.02, 0.22], [0.02, 0.78], [0.18, 0.97], [0.5, 0.97], [0.64, 0.78], [0.64, 0.55], [0.38, 0.55]]],
  O: [[[0.18, 0.03], [0.5, 0.03], [0.66, 0.22], [0.66, 0.78], [0.5, 0.97], [0.18, 0.97], [0.02, 0.78], [0.02, 0.22], [0.18, 0.03]]],
  A: [[[0, 1], [0.34, 0], [0.68, 1]], [[0.14, 0.66], [0.54, 0.66]]],
  L: [[[0.04, 0], [0.04, 0.97], [0.56, 0.97]]],
  '!': [[[0.1, 0], [0.1, 0.62]], [[0.1, 0.94], [0.1, 0.97]]],
  1: [[[0.1, 0.2], [0.34, 0], [0.34, 1]]],
  2: [[[0.02, 0.2], [0.2, 0], [0.48, 0], [0.64, 0.2], [0.6, 0.44], [0.02, 1], [0.66, 1]]],
  3: [[[0.02, 0.06], [0.44, 0], [0.62, 0.18], [0.56, 0.4], [0.28, 0.48], [0.6, 0.6], [0.62, 0.84], [0.42, 1], [0, 0.94]]],
  4: [[[0.5, 1], [0.5, 0], [0, 0.68], [0.7, 0.68]]],
  5: [[[0.6, 0], [0.1, 0], [0.06, 0.42], [0.44, 0.38], [0.64, 0.6], [0.58, 0.88], [0.38, 1], [0, 0.94]]],
};
const write = (g: G, text: string, x: number, y: number, high: number, w: number, c: string) => {
  let at = x;
  for (const sign of text) { for (const stroke of SIGNS[sign]) line(g, w, c, stroke.map(([u, v]) => [at + u * high, y + v * high])); at += high * (sign === '!' ? 0.3 : 0.92); }
};

/** The adverts, without names: a ball, stars, a flash, a boot with wings and a cat. */
const ADVERTS: { back: string; draw(g: G, w: number, h: number): void }[] = [
  { back: BLUE, draw(g, w, h) { for (let x = -30; x < w + 40; x += 64) line(g, 17, '#8fc0ff', [[x, h * 0.2], [x + 30, h / 2], [x, h * 0.8]]); if (w > 240) football(g, w / 2, h / 2, h * 0.32); } },
  { back: CREAM, draw(g, w, h) { for (const [u, c] of [[0.2, RED], [0.5, YELLOW], [0.8, BLUE]] as const) star(g, w * u, h * 0.52, h * 0.27, c); } },
  { back: RED, draw(g, w, h) { for (const u of [-1, 1]) for (const y of [0.3, 0.5, 0.7]) line(g, 13, '#ff9a80', [[w / 2 + u * h * 0.42, h * y], [w / 2 + u * (w * 0.42 - 24 * Math.abs(y - 0.5) * 4), h * y]]); path(g, [[w / 2 + 26, h * 0.12], [w / 2 - 52, h * 0.56], [w / 2 - 6, h * 0.56], [w / 2 - 26, h * 0.9], [w / 2 + 56, h * 0.42], [w / 2 + 8, h * 0.42]]); inked(g, YELLOW, 11); } },
  {
    back: TEAL,
    draw(g, w, h) {
      const x = w / 2;
      for (let i = 0; i < 3; i++) { path(g, [[x - 40, h * 0.3 + i * 22], [x - 150 + i * 26, h * 0.18 + i * 26], [x - 124 + i * 26, h * 0.36 + i * 24]]); inked(g, CREAM, 8); }
      path(g, [[x - 62, h * 0.24], [x - 14, h * 0.24], [x + 14, h * 0.46], [x + 88, h * 0.56], [x + 102, h * 0.76], [x - 66, h * 0.76]]); inked(g, ORANGE, 11);
      line(g, 9, CREAM, [[x - 4, h * 0.42], [x + 18, h * 0.34]]); line(g, 9, CREAM, [[x + 20, h * 0.52], [x + 38, h * 0.42]]);
      for (const u of [-48, -12, 40, 78]) line(g, 13, INK, [[x + u, h * 0.79], [x + u, h * 0.86]]);
    },
  },
  {
    back: YELLOW,
    draw(g, w, h) {
      const x = w / 2, q = h * 0.3;
      path(g, [[x - q, h * 0.16], [x - q * 0.42, h * 0.3], [x + q * 0.42, h * 0.3], [x + q, h * 0.16], [x + q * 1.12, h * 0.58], [x + q * 0.6, h * 0.86], [x - q * 0.6, h * 0.86], [x - q * 1.12, h * 0.58]]); inked(g, SLATE, 11);
      for (const s of [1, -1]) { g.fillStyle = CREAM; g.beginPath(); g.ellipse(x + s * q * 0.5, h * 0.52, 15, 19, 0, 0, 7); g.fill(); g.fillStyle = INK; g.beginPath(); g.ellipse(x + s * q * 0.46, h * 0.53, 6, 13, 0, 0, 7); g.fill(); for (const v of [0.64, 0.72]) line(g, 5, INK, [[x + s * q * 0.72, h * v], [x + s * q * 1.5, h * (v - 0.03 + (v - 0.68))]]); }
      path(g, [[x - 11, h * 0.62], [x + 11, h * 0.62], [x, h * 0.7]]); g.fillStyle = PINK; g.fill();
      if (w > 330) for (const s of [1, -1]) football(g, x + s * w * 0.36, h * 0.55, h * 0.17);
    },
  },
];
const HIGH = 246;

function pictures() {
  const r = randomFrom(4);
  const wood = drawn(256, 512, (g) => { for (let i = 0; i < 14; i++) { const x = r.span(6, 250), y = r.span(0, 512), l = r.span(60, 200); line(g, 5, '#a8687a', [[x, y], [x + r.span(-5, 5), y + l / 2], [x, y + l]]); } });
  const roof = drawn(256, 256, (g) => { for (let j = 0; j < 4; j++) { line(g, 6, '#7f86b8', [[0, j * 64], [256, j * 64]]); for (let i = 0; i < 3; i++) line(g, 6, '#7f86b8', [[i * 86 + (j % 2) * 43, j * 64], [i * 86 + (j % 2) * 43, j * 64 + 64]]); } });
  const glass = drawn(128, 128, (g) => { g.fillStyle = '#9fe0f2'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#e2fbff'; path(g, [[16, 128], [80, 0], [112, 0], [48, 128]]); g.fill(); line(g, 9, '#5a78ac', [[64, 0], [64, 128]]); });
  const awning = (c: string) => drawn(256, 64, (g) => { for (let i = 0; i < 8; i += 2) { g.fillStyle = c; g.fillRect(i * 32, 0, 32, 64); } }, '#fff6e2');
  // The coach has a plan.
  const plan = drawn(320, 220, (g) => { g.fillStyle = '#2f7a5e'; g.fillRect(0, 0, 320, 220); g.strokeStyle = '#d9f2dc'; g.lineWidth = 5; g.strokeRect(14, 14, 292, 192); line(g, 5, '#d9f2dc', [[160, 14], [160, 206]]); for (const [x, y] of [[60, 60], [70, 150], [120, 105]]) { g.beginPath(); g.arc(x, y, 12, 0, 7); g.strokeStyle = '#ffe07a'; g.lineWidth = 7; g.stroke(); } for (const [x, y] of [[220, 70], [240, 150]]) { line(g, 7, '#ff9a8a', [[x - 11, y - 11], [x + 11, y + 11]]); line(g, 7, '#ff9a8a', [[x + 11, y - 11], [x - 11, y + 11]]); } g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.moveTo(134, 98); g.bezierCurveTo(170, 30, 200, 190, 280, 108); g.stroke(); line(g, 6, '#fff', [[262, 104], [282, 107], [272, 126]]); });
  const lamp = flat() as THREE.MeshLambertMaterial;
  lamp.userData.glow = true;
  return { plain: flat(), wood, roof, glass, plan, lamp, red: awning('#ee5a4c'), yellow: awning('#ffcb45') };
}
type Kit = ReturnType<typeof pictures>;

/** The boards around the pitch, the goals and the scoreboards. What the boards say at a goal goes into `loud`. */
function ground(s: InkScenery, loud: InkScenery, k: Kit): void {
  const quiet = new Map<string, THREE.Material>();
  const goal = new Map<number, THREE.Material>();
  const face = (kind: number, w: number, x: number, z: number, turn: number) => {
    // Only the simplest one fits on a short board.
    const own = w < 80 ? 0 : kind % ADVERTS.length, wide = Math.round(w * 3), key = `${own},${wide}`;
    if (!quiet.has(key)) quiet.set(key, drawn(wide, HIGH, (g) => ADVERTS[own].draw(g, wide, HIGH), ADVERTS[own].back));
    if (!goal.has(wide)) {
      const m = drawn(wide, HIGH, (g) => { const h = Math.min(140, (wide * 0.84) / 3.9); for (const [v, c] of [[h * 0.36, INK], [h * 0.19, '#fff3a8']] as const) write(g, 'GOAL!', wide / 2 - h * 1.93, HIGH / 2 - h / 2, h, v, c); }, '#ff7a3c');
      m.userData.glow = true;
      goal.set(wide, m);
    }
    s.loose().add(quiet.get(key)!, cube, '#ffffff', x, 45, z, [w, 82, 1.4], { ry: turn });
    loud.loose().add(goal.get(wide)!, cube, '#ffffff', x, 45, z, [w, 82, 3], { ry: turn });
  };
  const posts = [-612, ...RODS.map(({ x }) => x), 612];
  for (const q of [1, -1]) {
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, b] = [posts[i] + 17, posts[i + 1] - 17], [mid, w] = [(a + b) / 2, b - a];
      s.thing().box(k.plain, w, 90, 20, mid, 45, q * 351, NAVY).box(k.plain, w, 8, 27, mid, 92, q * 353, WHITE, {}, 160, 2.5);
      face(q > 0 ? i : i + 2, w - 4, mid, q * 340.7, q > 0 ? Math.PI : 0);
      face(i + 3, w - 4, mid, q * 361.6, q > 0 ? 0 : Math.PI);
      for (const x of [a + 12, b - 12]) s.loose().box(k.plain, 6, 76, 6, x, 34, q * 377, SLATE, { rx: -q * 0.42 });
    }
    for (const { x } of RODS) {
      s.thing().box(k.plain, 37, 100, 35, x, 50, q * 357.5, '#7f95cf', {}, 160, 3).box(k.plain, 43, 9, 40, x, 102, q * 359, WHITE, {}, 160, 3);
      for (const v of [1, -1]) s.add(k.plain, wide, INK, x, 77, q * 357.5 + v * 18, [13, 3, 13], { rx: Math.PI / 2 });
      s.box(k.plain, 37.6, 9, 35.6, x, 40, q * 357.5, YELLOW);
    }
  }
  for (const e of [1, -1]) {
    for (const q of [1, -1]) {
      s.thing().box(k.plain, 20, 90, 224, e * 611, 45, q * 228, NAVY).box(k.plain, 27, 8, 224, e * 613, 92, q * 228, WHITE, {}, 160, 2.5);
      face(q * e > 0 ? 1 : 4, 220, e * 600.7, q * 228, (-e * Math.PI) / 2);
      face(q * e > 0 ? 3 : 2, 220, e * 621.6, q * 228, (e * Math.PI) / 2);
      s.thing().box(k.plain, 35, 100, 35, e * 612, 50, q * 352, '#7f95cf', {}, 160, 3).box(k.plain, 41, 9, 41, e * 612, 102, q * 352, WHITE, {}, 160, 3);
      s.thing().add(k.plain, cyl, YELLOW, e * 612, 140, q * 352, [3, 72, 3]).add(k.plain, bead, RED, e * 612, 178, q * 352, [5, 5, 5]).box(k.plain, 36, 23, 3, e * 631, 160, q * 352, RED);
      s.thing().add(k.plain, cyl, WHITE, e * 600, 47, q * 106, [7, 94, 7]).add(k.plain, cyl, STEEL, e * 690, 45, q * 106, [3.4, 90, 3.4]);
      for (const y of [91, 3]) s.add(k.plain, cyl, STEEL, e * 645, y, q * 106, [3.4, 90, 3.4], { rz: Math.PI / 2 });
      s.thing().box(k.plain, 14, 122, 14, e * 742, 61, q * 120, SLATE).box(k.plain, 44, 9, 34, e * 742, 5, q * 120, SLATE);
    }
    s.thing().add(k.plain, cyl, WHITE, e * 600, 93, 0, [7, 226, 7], { rx: Math.PI / 2 });
    for (const y of [3, 91]) s.loose().add(k.plain, cyl, STEEL, e * 690, y, 0, [3.4, 212, 3.4], { rx: Math.PI / 2 });
    // The scoreboard leans back, so that it can be read from above.
    const lean = { rz: -e * 0.75 }, [sin, cos] = [Math.sin(0.75) * 33, Math.cos(0.75) * 33];
    s.thing().box(k.plain, 10, 66, 372, e * 744, 136, 0, '#3a4f96', lean);
    for (const u of [1, -1]) s.box(k.plain, 13, 7, 382, e * (744 + u * sin), 136 + u * cos, 0, YELLOW, lean).box(k.plain, 13, 66, 7, e * 744, 136, u * 188, YELLOW, lean);
  }
}

/** The nets. They can be seen through, so they are drawn on top of the ink. The back can be pushed out. */
function nets(root: THREE.Group): { end: number; back: THREE.BufferAttribute }[] {
  const net = (w: number, h: number, segments = 1) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 22;
    g.strokeRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(c);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    map.repeat.set(Math.round(w / 15), Math.round(h / 15));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h, segments, segments), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    mesh.layers.set(MARKS);
    root.add(mesh);
    return mesh;
  };
  return [1, -1].map((end) => {
    const back = net(212, 90, 14);
    back.rotation.y = (-end * Math.PI) / 2;
    back.position.set(end * 690, 45, 0);
    const roof = net(90, 212);
    roof.rotation.x = -Math.PI / 2;
    roof.position.set(end * 645, 91, 0);
    for (const q of [1, -1]) net(90, 90).position.set(end * 645, 45, q * 106);
    return { end, back: back.geometry.attributes.position as THREE.BufferAttribute };
  });
}

// ---- Around the pitch.
function clubHouse(s: InkScenery, k: Kit): void {
  s.at(760, 0, -1040, -0.04, 1.1).thing().box(k.plain, 650, 132, 190, 0, 66, 0, CREAM).box(k.plain, 654, 30, 194, 0, 15, 0, '#8fb0e0');
  s.thing().box(k.roof, 690, 18, 250, 0, 141, 14, BLUE, { rx: 0.05 }, 130, 5);
  s.thing().box(k.plain, 210, 66, 150, -170, 180, -14, CREAM).box(k.roof, 236, 16, 180, -170, 220, -10, BLUE, { rx: 0.05 }, 130, 5);
  for (let i = 0; i < 7; i++) { if (i === 3) s.thing().box(k.wood, 60, 100, 7, 0, 50, 96, RED).add(k.plain, bead, YELLOW, 18, 50, 102, [5, 5, 5]); else s.loose().add(k.glass, cube, '#ffffff', -258 + i * 86, 74, 96, [64, 58, 7]); }
  for (let i = 0; i < 2; i++) s.loose().add(k.glass, cube, '#ffffff', -212 + i * 86, 184, 62, [66, 36, 7]);
  // The sign of the club is a ball, and a clock shows how early it is.
  s.thing().add(k.plain, ball, WHITE, 120, 186, 40, [36, 36, 36]).box(k.plain, 12, 30, 12, 120, 150, 40, SLATE);
  for (const [u, v] of [[0, 0], [22, 14], [-22, 12], [13, -24], [-14, -23]]) s.add(k.plain, bead, INK, 120 + u, 186 + v, 40 + Math.sqrt(1296 - u * u - v * v), [9, 9, 4]);
  s.thing().add(k.plain, wide, YELLOW, 262, 100, 98, [24, 8, 24], { rx: Math.PI / 2 }).add(k.plain, wide, WHITE, 262, 100, 101, [19, 8, 19], { rx: Math.PI / 2 }).box(k.plain, 3, 15, 3, 262, 106, 106, INK).box(k.plain, 12, 3, 3, 257, 100, 106, INK);
  s.loose().box(k.wood, 690, 12, 110, 0, 4, 160, '#e0a06a');
  for (const u of [-320, -110, 110, 320]) s.loose().box(k.plain, 11, 134, 11, u, 68, 126, SLATE);
  for (const [u, m] of [[-215, k.yellow], [-20, k.red], [215, k.yellow]] as const) {
    s.thing().add(k.plain, cyl, STEEL, u, 56, 200, [3.4, 112, 3.4]).add(k.plain, wide, WHITE, u, 42, 200, [28, 6, 28]);
    s.thing().add(m, new THREE.ConeGeometry(64, 34, 12), '#ffffff', u, 116, 200).add(k.plain, bead, RED, u, 135, 200, [6, 6, 6]);
    for (const q of [1, -1]) s.thing().add(k.plain, wide, q > 0 ? BLUE : TEAL, u + q * 46, 18, 204, [13, 30, 13]);
  }
  s.home();
}

function shelter(s: InkScenery, k: Kit, x: number, color: string): void {
  s.at(x, 0, -900, 0, 1.15).thing().box(k.plain, 236, 96, 7, 0, 48, -32, '#a8d8ee').box(k.plain, 7, 96, 62, -118, 48, -2, '#a8d8ee').box(k.plain, 7, 96, 62, 118, 48, -2, '#a8d8ee');
  s.thing().box(k.roof, 256, 12, 88, 0, 101, 4, color, { rx: 0.12 }, 130, 5);
  for (let i = 0; i < 6; i++) s.thing().box(k.plain, 30, 9, 28, -84 + i * 34, 28, -2, color, {}, 160, 4).box(k.plain, 30, 36, 8, -84 + i * 34, 48, -17, color, {}, 160, 4);
  s.home();
}

/** Somebody has found a ball before the training. */
function fox(s: InkScenery, k: Kit, x: number, z: number, turn: number, size: number): void {
  const fur = '#f58238';
  s.at(x, 0, z, turn, size).thing().add(k.plain, ball, fur, 0, 22, 0, [20, 19, 30]).add(k.plain, ball, CREAM, 0, 18, 14, [14, 14, 18]);
  for (const q of [1, -1]) s.add(k.plain, cyl, INK, q * 9, 7, 24, [4.5, 16, 4.5]).add(k.plain, ball, fur, q * 15, 11, -8, [8, 12, 14]);
  s.thing().add(k.plain, ball, fur, 0, 27, -42, [13, 13, 24], { rx: -0.5 }).add(k.plain, ball, CREAM, 0, 40, -62, [9, 9, 12], { rx: -0.5 });
  s.thing().add(k.plain, ball, fur, 0, 48, 26, [21, 18, 19]).add(k.plain, cone, CREAM, 0, 43, 47, [11, 26, 9], { rx: Math.PI / 2 }).add(k.plain, bead, INK, 0, 43, 61, [4, 4, 4]);
  for (const q of [1, -1]) s.add(k.plain, cone, fur, q * 13, 68, 22, [8, 24, 5], { rz: -q * 0.25 }).add(k.plain, cone, INK, q * 14.5, 74, 22, [4, 11, 4], { rz: -q * 0.25 });
  s.loose(); for (const q of [1, -1]) s.add(k.plain, bead, INK, q * 9, 52, 42.5, [3.2, 4.6, 3]);
  s.home();
}
const spare = (s: InkScenery, k: Kit, x: number, z: number, turn: number) => {
  s.at(x, 17, z, turn).thing().add(k.plain, ball, WHITE, 0, 0, 0, [18, 18, 18]);
  for (const [a, b] of [[0, 0.75], [1.25, 0.5], [2.5, 0.6], [3.8, 0.5], [5, 0.62], [0, 1.57]]) { const c = Math.cos(b); s.add(k.plain, bead, INK, 16 * c * Math.sin(a), 16 * Math.sin(b), 16 * c * Math.cos(a), [5, 5, 5]); }
  s.home();
};

function training(s: InkScenery, k: Kit): void {
  const { r } = s;
  clubHouse(s, k);
  shelter(s, k, -640, RED);
  shelter(s, k, -130, BLUE);
  for (let i = 0; i < 5; i++) { const z = -588 - i * 49; s.thing().box(k.plain, 5, 11, 42, 330, 36, z, i % 2 ? WHITE : RED).box(k.plain, 5, 38, 5, 330, 19, z - 19, STEEL).box(k.plain, 5, 38, 5, 330, 19, z + 19, STEEL).box(k.plain, 24, 4, 5, 338, 2, z - 19, STEEL).box(k.plain, 24, 4, 5, 338, 2, z + 19, STEEL); }
  for (let i = 0; i < 6; i++) { const [x, z] = [780 + i * 40, -390 + (i % 2) * 56]; s.thing().add(k.plain, cone, ORANGE, x, 18, z, [14, 36, 14]).add(k.plain, wide, ORANGE, x, 2, z, [19, 4, 19]).add(k.plain, new THREE.CylinderGeometry(6.4, 9.4, 8, 14), WHITE, x, 17, z); }
  // A board with the plan of the day, and a crate of bottles.
  s.at(-900, 0, -330, 0.5).thing().box(k.wood, 190, 130, 8, 0, 92, 0, '#e0a06a').add(k.plan, cube, '#ffffff', 0, 92, 4, [174, 114, 4]); for (const u of [-74, 74]) s.thing().box(k.wood, 9, 164, 9, u, 82, -12, '#c9804f', { rx: 0.16 }); s.home();
  s.at(-868, 0, 330, 0.3).thing().box(k.plain, 84, 30, 54, 0, 16, 0, RED, {}, 160, 3); for (let i = 0; i < 8; i++) { const [u, v] = [-30 + (i % 4) * 20, i < 4 ? -13 : 13]; s.thing().add(k.plain, cyl, '#9fe6ff', u, 38, v, [7, 30, 7]).add(k.plain, cyl, i % 3 ? BLUE : YELLOW, u, 56, v, [4.6, 8, 4.6]); } s.home();
  for (const [x, z, a] of [[-820, -250, 0.4], [-784, -278, 2], [-770, -238, 4], [-812, 262, 1.1], [752, 438, 3]]) spare(s, k, x, z, a);
  fox(s, k, 815, 345, -0.55, 1.45);

  // More pitches, trees around, and floodlights.
  for (const [x, z] of [[-760, -1500], [760, -1740]]) for (const q of [1, -1]) {
    const at = x + q * 586;
    s.thing(); for (const v of [-66, 66]) s.add(k.plain, cyl, WHITE, at, 38, z + v, [5.5, 76, 5.5]).add(k.plain, cyl, STEEL, at + q * 28, 36, z + v, [3.4, 90, 3.4], { rz: q * 0.62 });
    s.add(k.plain, cyl, WHITE, at, 76, z, [5.5, 140, 5.5], { rx: Math.PI / 2 });
  }
  for (let i = 0; i < 14; i++) tree(s, k, -2050 + i * 300 + r.span(-50, 50), -2230 + r.span(-60, 60), r.span(250, 330), LEAVES);
  for (let i = 0; i < 9; i++) for (const q of [1, -1]) tree(s, k, q * (1620 + r.span(-50, 70)), -1560 + i * 285, r.span(230, 310), LEAVES);
  for (let i = 0; i < 26; i++) tree(s, k, (i % 2 ? 1 : -1) * r.span(1950, 2900), r.span(-2300, 900), r.span(260, 360), LEAVES);
  for (const [x, z] of [[-1180, -930], [330, -960], [1260, -960], [-390, -960], [-1420, 560], [1430, 520]]) puffs(s, k, x, -4, z, r.span(40, 56), 6, LEAVES);
  for (const [x, z, q] of [[-1390, -620, 84], [1400, -560, 80], [1180, 800, 76]]) fronds(s, k, x, -2, z, q, 9, SEA);
  const outside = (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x) - 440), z) > 850;
  for (let i = 0; i < 46; i++) { const [x, z] = [r.span(-1500, 1500), r.span(-860, 920)]; if (outside(x, z)) tuft(s, k, x, z, r.span(44, 62), r.pick(['#3f9f6c', '#a6e27c', '#5fc07a'])); }
  for (let i = 0; i < 60; i++) { const [x, z] = [r.span(-1500, 1500), r.span(-860, 920)]; if (!outside(x, z)) continue; s.thing(); const c = r.pick([WHITE, YELLOW, PINK]); for (let j = 0; j < 5; j++) s.add(k.plain, bead, c, x + Math.cos(j * 1.257) * 10, 13, z + Math.sin(j * 1.257) * 10, [8, 4, 8]); s.loose().add(k.plain, bead, ORANGE, x, 16, z, [5, 5, 5]); }
  for (const x of [-1290, 1290]) for (const z of [-760, 760]) {
    s.thing().add(k.plain, cyl, STEEL, x, 200, z, [10, 400, 10]).box(k.plain, 44, 40, 44, x, 20, z, SLATE);
    s.at(x, 0, z, Math.atan2(-x, -z)).thing().box(k.plain, 150, 66, 14, 0, 410, 0, SLATE);
    for (const u of [-48, 0, 48]) s.loose().add(k.lamp, wide, '#fff6c8', u, 410, 9, [20, 7, 20], { rx: Math.PI / 2 }); s.home();
  }
  // The sprinklers, which go off at a goal.
  for (const e of [1, -1]) for (const q of [1, -1]) s.thing().add(k.plain, wide, SLATE, e * 700, 5, q * 262, [13, 10, 13]).add(k.plain, cyl, YELLOW, e * 700, 15, q * 262, [5, 14, 5]);
}

// ---- The ground.
function smallPitch(g: G, x: number, z: number): void {
  g.save(); g.translate(x, z);
  for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? MOWN_LIGHT : MOWN; g.fillRect(-620 + i * 124, -380, 125, 760); }
  g.strokeStyle = WHITE; g.lineWidth = 9; g.strokeRect(-586, -346, 1172, 692); line(g, 9, WHITE, [[0, -346], [0, 346]]); g.beginPath(); g.arc(0, 0, 106, 0, 7); g.stroke();
  for (const q of [1, -1]) g.strokeRect(q > 0 ? 426 : -586, -182, 160, 364);
  g.restore();
}
/** Rain that is left on the ground, with a bit of the sky in it. */
function puddle(g: G, x: number, z: number, q: number, seed: number): void {
  const shape = (k: number, dx = 0, dz = 0) => { g.beginPath(); for (let i = 0; i <= 36; i++) { const a = (i / 36) * 6.283, u = q * k * (1 + 0.16 * Math.sin(a * 2 + seed) + 0.09 * Math.sin(a * 5 + seed * 2)); g.lineTo(x + dx + Math.cos(a) * u * 1.5, z + dz + Math.sin(a) * u * 0.62); } };
  shape(1); g.fillStyle = '#7fcfea'; g.strokeStyle = '#3f5f9c'; g.lineWidth = 5; g.fill(); g.stroke();
  shape(0.62, -q * 0.2, -q * 0.06); g.fillStyle = '#c4f0fa'; g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath(); g.ellipse(x + q * 0.6, z + q * 0.1, q * 0.36, q * 0.14, 0, 0.2, 2.8); g.stroke();
}
function land(g: G, near: boolean): void {
  const r = randomFrom(31);
  g.fillStyle = '#84d089'; g.fillRect(-3100, -2900, 6200, 4500);
  const blob = (x: number, z: number, q: number, c: string) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * 6.283, k = q * (1 + 0.12 * Math.sin(a * 3 + x) + 0.07 * Math.sin(a * 7 + z)); g.lineTo(x + Math.cos(a) * k * 1.7, z + Math.sin(a) * k * 0.8); } g.fill(); };
  for (let i = 0; i < 80; i++) blob(r.span(-3000, 3000), r.span(-2600, 1300), r.span(60, 190), i % 2 ? '#a2e08f' : '#6fc282');
  smallPitch(g, -760, -1500); smallPitch(g, 760, -1740);
  const lane = [[-3100, -975], [0, -965], [420, -900], [1200, -905], [3100, -990]];
  road(g, lane, 88, INK); road(g, lane, 76, '#f6dcae');
  if (!near) return;
  const oval = (grow: number) => { g.beginPath(); g.roundRect(-1000 - grow, -560 - grow, 2000 + grow * 2, 1120 + grow * 2, 560 + grow); };
  oval(258); g.fillStyle = INK; g.fill();
  oval(252); g.fillStyle = '#e8735a'; g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 70; i++) blob(r.span(-1250, 1250), r.span(-820, 820), r.span(20, 60), i % 2 ? '#f08a6c' : '#d9614e');
  g.restore();
  for (let i = 0; i <= 5; i++) { oval(4 + i * 49); g.strokeStyle = CREAM; g.lineWidth = 6; g.stroke(); }
  g.save(); oval(1); g.clip();
  for (let i = -11; i < 11; i++) { g.fillStyle = i % 2 ? '#4f9f66' : '#5aab70'; g.fillRect(i * 100, -562, 100, 1124); }
  g.lineWidth = 3;
  for (let i = 0; i < 260; i++) { const [x, z] = [r.span(-1000, 1000), r.span(-550, 550)]; if (Math.abs(x) < 720 && Math.abs(z) < 390) continue; g.strokeStyle = i % 3 ? '#38805a' : '#92d68c'; for (const o of [-5, 0, 5]) { g.beginPath(); g.moveTo(x + o, z); g.quadraticCurveTo(x + o, z - 6, x + o * 1.8, z - 11); g.stroke(); } }
  g.restore();
  oval(1); g.strokeStyle = INK; g.lineWidth = 4; g.stroke();
  g.fillStyle = CREAM; g.fillRect(-330, -812, 9, 246);
  for (let i = 0; i < 5; i++) write(g, String(i + 1), -300, -606 - i * 49, 34, 5.5, CREAM);
  [[-960, 610, 74], [300, 672, 58], [-420, 720, 50], [1130, 330, 70], [-1190, -60, 66], [1000, -560, 56], [-880, 120, 42], [560, 480, 46], [-560, 470, 52], [60, -690, 54], [890, 180, 40], [-1010, -640, 50]].forEach(([x, z, q], i) => puddle(g, x, z, q, i * 1.7));
}

/** The pitch: mown stripes with tufts here and there. */
function floor(g: G): void {
  const r = randomFrom(18);
  for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? MOWN : MOWN_LIGHT; g.fillRect(i * 100 - 600, -340, 100.5, 680); }
  g.lineCap = 'round';
  for (let i = 0; i < 44; i++) { const [x, y] = [r.span(-560, 560), r.span(-310, 310)]; for (const o of [-4, 0, 4]) line(g, 2, i % 2 ? '#43905c' : '#8ad08f', [[x + o, y], [x + o * 1.7, y - 8]]); }
}

function build() {
  const root = new THREE.Group();
  const kit = pictures();
  const [stand, loud, things] = [new InkScenery(randomFrom(6)), new InkScenery(randomFrom(7)), new InkScenery(randomFrom(45))];
  ground(stand, loud, kit);
  training(things, kit);
  // The boards stay straight, so that their pictures lie flat on them.
  stand.into(root, 0);
  things.into(root);
  const shout = new THREE.Group();
  loud.into(shout, 0);
  shout.visible = false;
  root.add(shout, paper(6200, 4500, -650, -5, 0.6, (g) => land(g, false)), paper(3000, 1900, 0, -1.5, 1.35, (g) => land(g, true)));
  const ends = nets(root);

  const { pick, span } = randomFrom(83);
  const drops = Array.from({ length: 72 }, (_, i) => ({ side: i % 2 ? 1 : -1, wait: span(0, 0.7), turn: span(-1.1, 1.1), out: span(150, 330), up: span(300, 460), size: span(0.6, 1.2) }));
  const water = new Swarm(new THREE.SphereGeometry(9, 10, 8), drops.map(() => pick(['#8fe0ff', '#d9f7ff', '#5fc0ee'])), surface());
  root.add(water.mesh);

  kit.lamp.color.setScalar(0.9);

  return {
    root,
    moving: [shout, water.mesh],
    changing: [],
    flash: (since: number) => 1 + 0.55 * cheerAt(since) * Math.max(0, Math.sin(since * 20)),
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      shout.visible = cheer > 0;
      for (const { end: own, back } of ends) {
        const push = own === end && cheer > 0 ? 26 * Math.exp(-since * 3) * Math.sin(Math.min(1, since * 9) * (Math.PI / 2)) : 0;
        for (let i = 0; i < back.count; i++) { const [u, v] = [back.getX(i) / 106, back.getY(i) / 45]; back.setZ(i, -push * (1 - u * u) * (1 - v * v)); }
        back.needsUpdate = true;
      }
      water.mesh.visible = cheer > 0;
      if (cheer === 0) return;
      // Away from the pitch, so that no drop falls on it.
      drops.forEach(({ side, wait, turn, out, up, size }, i) => {
        const t = since - wait, y = 20 + up * t - 520 * t * t;
        water.put(i, end * (700 + Math.cos(turn) * out * t), Math.max(0, y), side * 262 + Math.sin(turn) * out * t, t > 0 && y > 0 ? size * Math.min(1, cheer * 2) : 0, 0);
      });
    },
  };
}

export const comicStadium: ArenaLook = {
  paint: { pitch: MOWN, pitchCorner: '#8fd694', lines: '#fffaf0', bar: '#d6deec', bumper: '#35406e', scoreUnused: '#8fa2d8' },
  football: true,
  ink: '#2a2f5e',
  sky: '#c6ecf4',
  bounce: '#8fa88f',
  sun: '#ffffff',
  floor,
  comic: { farInk: '#4f86a8' },
  build,
};
