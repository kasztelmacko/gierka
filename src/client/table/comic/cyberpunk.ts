import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, randomFrom } from './scenery.ts';
import { cone } from './pieces.ts';
import { drawn, flat, INK, InkScenery, lumpy } from './ink-scenery.ts';
import { MARKS } from './printer.ts';

// Cyberpunk as a comic drawing: a roof between two crooked skyscrapers, with shops for walls, over a city in a
// sea of clouds. What is solid is as large as in src/core/arena.ts.

type G = CanvasRenderingContext2D;
const cube = new THREE.BoxGeometry(1, 1, 1);
const wide = new THREE.CylinderGeometry(1, 1, 1, 24);
const few = new THREE.CylinderGeometry(1, 1, 1, 10);
const ball = new THREE.SphereGeometry(1, 24, 16);
const bead = new THREE.SphereGeometry(1, 12, 8);
const PUFFS = [lumpy(1, 5, 3), lumpy(2.2, 4, 3), lumpy(4.1, 6, 3)];

const [PLUM, MAGENTA, TEAL, INDIGO, VIOLET, BLUE] = ['#8a4bb0', '#c04a8a', '#2b8ea0', '#4f48b0', '#7463d6', '#4470cc'];
const [PALE, CREAM, DARK, ORANGE] = ['#b9b2f2', '#ffe9c2', '#2c2766', '#ff9350'];
const [PINK, AQUA, LEMON, LIME, RED] = ['#ff4fa0', '#3df0e0', '#ffd23f', '#8dff7a', '#ff5a4a'];
const NEONS = [PINK, AQUA, LEMON];

const TOP = 126;
const LEVELS = [200, 270, 340, 400];
/** Deep below, the city is lost in the light of its streets. */
const DEEP = -1000;

// ---- Pictures.
const line = (g: G, w: number, c: string, pts: number[][]) => {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.stroke();
};

/** A wall with windows. Those with a light on shine by themselves. One picture is six windows wide and five high. */
function windows(seed: number, lit: number, lights: string[]): THREE.MeshLambertMaterial {
  const r = randomFrom(seed);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const m = canvas.getContext('2d')!;
  m.fillStyle = '#000';
  m.fillRect(0, 0, 1024, 1024);
  const material = drawn(1024, 1024, (g) => {
    const [w, h] = [1024 / 6, 1024 / 5];
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i % 2 ? '#e2dcff' : '#d2caf6';
      g.fillRect(r.span(0, 900), r.span(0, 980), r.span(50, 130), 22);
    }
    for (let j = 0; j < 5; j++) {
      // The edge of each floor.
      g.fillStyle = '#a79ee6';
      g.fillRect(0, j * h + h - 20, 1024, 12);
      line(g, 5, INK, [[0, j * h + h - 6], [1024, j * h + h - 6]]);
      for (let i = 0; i < 6; i++) {
        const [x, y, a, b] = [i * w + 28, j * h + 30, w - 56, h - 74];
        g.fillStyle = INK;
        g.fillRect(x - 9, y - 9, a + 18, b + 18);
        g.fillStyle = '#6c63ce';
        g.fillRect(x, y, a, b);
        g.fillStyle = '#9791ee';
        g.beginPath(); g.moveTo(x + a * 0.2, y + b); g.lineTo(x + a * 0.62, y); g.lineTo(x + a * 0.86, y); g.lineTo(x + a * 0.44, y + b); g.fill();
        if (r.next() < lit) {
          const c = r.pick(lights);
          m.fillStyle = c;
          m.fillRect(x, y, a, b);
          m.fillStyle = 'rgba(255,255,255,.35)';
          m.fillRect(x, y, a, b * 0.3);
          // Somebody lives here.
          const kind = Math.floor(r.next() * 6);
          m.fillStyle = m.strokeStyle = g.fillStyle = '#000';
          g.fillStyle = '#5a3a78';
          const both = (draw: (q: G) => void) => { draw(m); g.save(); g.beginPath(); g.rect(x, y, a, b); g.clip(); draw(g); g.restore(); };
          if (kind === 0) both((q) => { q.beginPath(); q.arc(x + a / 2, y + b * 0.62, 17, 0, 7); q.fill(); q.fillRect(x + a / 2 - 28, y + b * 0.8, 56, b * 0.2); });
          if (kind === 1) both((q) => { q.beginPath(); q.ellipse(x + a * 0.6, y + b - 16, 20, 18, 0, 0, 7); q.fill(); q.beginPath(); q.moveTo(x + a * 0.6 - 16, y + b - 26); q.lineTo(x + a * 0.6 - 14, y + b - 62); q.lineTo(x + a * 0.6, y + b - 50); q.lineTo(x + a * 0.6 + 14, y + b - 62); q.lineTo(x + a * 0.6 + 16, y + b - 26); q.fill(); });
          if (kind === 2) both((q) => { for (let k = 0; k < 4; k++) q.fillRect(x, y + 8 + k * 19, a, 7); });
          if (kind === 3) both((q) => { q.fillRect(x + a / 2 - 4, y, 8, b); });
        }
        g.fillStyle = '#c9c1fa';
        g.fillRect(x - 16, y + b + 9, a + 32, 12);
        line(g, 4, INK, [[x - 16, y + b + 23], [x + a + 16, y + b + 23]]);
      }
    }
  }) as THREE.MeshLambertMaterial;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  material.userData = { lights: map, power: new THREE.Color(1, 1, 1) };
  return material;
}

/** Something that shines in its own colour. */
function neon(): THREE.Material {
  const material = flat();
  material.userData.glow = true;
  return material;
}

function pictures() {
  const r = randomFrom(12);
  const metal = drawn(256, 256, (g) => {
    for (let x = 16; x < 256; x += 48) { g.fillStyle = '#c9c2f0'; g.fillRect(x, 0, 14, 256); line(g, 4, '#6a5fae', [[x, 0], [x, 256]]); }
    for (let i = 0; i < 6; i++) { const [x, y] = [r.span(0, 220), r.span(20, 230)]; line(g, 5, '#6a5fae', [[x, y], [x + 26, y + 5]]); }
  });
  const brick = drawn(256, 256, (g) => {
    g.lineWidth = 4;
    g.strokeStyle = '#6d3f8e';
    for (let i = 0; i < 26; i++) { const row = Math.floor(r.next() * 9); g.strokeRect((row % 2 ? 29 : 0) + Math.floor(r.next() * 4) * 58, row * 28, 58, 28); }
    g.fillStyle = '#e3d0f4';
    for (let i = 0; i < 5; i++) g.fillRect(Math.floor(r.next() * 4) * 58, Math.floor(r.next() * 9) * 28, 54, 24);
  });
  const deck = drawn(512, 512, (g) => {
    for (const [x, y, w, h] of [[0, 0, 256, 256], [256, 0, 256, 128], [256, 128, 128, 128], [384, 128, 128, 128], [0, 256, 128, 256], [128, 256, 384, 256]]) {
      g.fillStyle = r.pick(['#fff', '#e4defc', '#d8d0f8']);
      g.fillRect(x, y, w, h);
      g.strokeStyle = '#5a4fa8'; g.lineWidth = 5; g.strokeRect(x, y, w, h);
      g.fillStyle = '#5a4fa8'; for (const [a, b] of [[16, 16], [w - 16, h - 16]]) { g.beginPath(); g.arc(x + a, y + b, 5, 0, 7); g.fill(); }
    }
  });
  const awning = drawn(512, 64, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff1d8' : '#ff5f8f'; g.fillRect(i * 64, 0, 64, 64); } });
  const sea = drawn(512, 64, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffd86b' : '#28a8a8'; g.fillRect(i * 64, 0, 64, 64); } });
  const fan = drawn(128, 128, (g) => { g.fillStyle = '#e6e9ff'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#2a2560'; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill(); g.fillStyle = '#a9b4f2'; for (let i = 0; i < 4; i++) { g.save(); g.translate(64, 64); g.rotate(i * 1.57 + 0.4); g.beginPath(); g.ellipse(24, 0, 24, 11, 0.4, 0, 7); g.fill(); g.restore(); } });
  const hazard = drawn(256, 64, (g) => { g.fillStyle = '#ffd23f'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#2c2350'; for (let x = -64; x < 256; x += 64) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 32, 64); g.lineTo(x + 96, 0); g.lineTo(x + 64, 0); g.fill(); } });
  return {
    metal, brick, deck, awning, sea, fan, hazard, plain: flat(),
    homes: windows(3, 0.4, ['#ffcf4a', '#ffcf4a', '#ffa14f', '#ff7ab8']),
    offices: windows(8, 0.36, ['#66e8f0', '#ffd860', '#c08bff']),
    city: windows(21, 0.42, ['#ffc64a', '#ff7fb0', '#6fe4f0']),
    neon: neon(),
    /** One for each floor of either skyscraper, so that they can light up one after another. */
    rings: [0, 1].map(() => LEVELS.map(neon)),
  };
}
type Kit = ReturnType<typeof pictures>;

// ---- Shapes.
/** A tube along these points, flat in x and y. */
function tube(points: number[][], thick: number, closed = false, smooth = false): THREE.BufferGeometry {
  const at = points.map(([x, y]) => new THREE.Vector3(x, y, 0));
  let path: THREE.Curve<THREE.Vector3>;
  if (smooth) path = new THREE.CatmullRomCurve3(at, closed);
  else {
    const lines = new THREE.CurvePath<THREE.Vector3>();
    at.forEach((p, i) => { const q = at[i + 1] ?? (closed ? at[0] : null); if (q) lines.add(new THREE.LineCurve3(p, q)); });
    path = lines;
  }
  return new THREE.TubeGeometry(path, points.length * (smooth ? 5 : 6), thick, 6, closed);
}
const circle = (r: number, n = 18, from = 0, to = Math.PI * 2) => Array.from({ length: n }, (_, i) => { const a = from + ((to - from) * i) / (n - 1); return [r * Math.cos(a), r * Math.sin(a)]; });

/** The four walls of a house in mm, whose picture of six by five windows is `tile` mm wide. */
function walls(w: number, h: number, d: number, tile: number, shift: number): THREE.BufferGeometry {
  const [position, normal, uv]: number[][] = [[], [], []];
  // Whole windows on each side.
  const wins = (long: number) => Math.max(1, Math.round((long / tile) * 6)) / 6;
  for (let k = 0; k < 4; k++) {
    const [across, out] = k % 2 ? [d, w / 2] : [w, d / 2];
    const [sin, cos] = [[0, 1, 0, -1][k], [1, 0, -1, 0][k]];
    const u = Math.round((shift + k * 0.37) * 6) / 6;
    const v = Math.round(shift * 2.3 * 5) / 5;
    for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
      position.push((x * across * cos) / 2 + out * sin, y * h, out * cos - (x * across * sin) / 2);
      normal.push(sin, 0, cos);
      uv.push(u + ((x + 1) / 2) * wins(across), v + (y * h) / tile);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// ---- Signs. They stand upright at the place set with s.at(), and look along its z.
/** A made-up letter. */
function letter(s: InkScenery, k: Kit, x: number, y: number, z: number, size: number, color: string): void {
  const { r } = s, t = size * 0.15;
  const bar = (u: number, v: number, w: number, h: number) => s.add(k.neon, cube, color, x + u * size, y + v * size, z, [w * size + t, h * size + t, 3]);
  const kind = Math.floor(r.next() * 7);
  if (kind === 0) { bar(0, 0.4, 0.72, 0); bar(0, -0.4, 0.72, 0); bar(0, 0, 0, 0.8); bar(0, 0, 0.45, 0); }
  if (kind === 1) { bar(-0.36, 0, 0, 0.8); bar(0.36, 0, 0, 0.8); bar(0, 0.4, 0.72, 0); bar(0, -0.02, 0.72, 0); }
  if (kind === 2) { bar(0, 0.4, 0.72, 0); bar(0.36, 0.1, 0, 0.6); bar(-0.36, -0.2, 0, 0.4); bar(0.02, -0.4, 0.72, 0); bar(-0.1, 0, 0.4, 0); }
  if (kind === 3) { bar(-0.36, 0, 0, 0.8); bar(0, 0.4, 0.72, 0); bar(0, 0, 0.6, 0); bar(0, -0.4, 0.72, 0); }
  if (kind === 4) { bar(0, 0.22, 0.8, 0); bar(-0.2, 0, 0, 0.8); bar(0.24, -0.1, 0, 0.62); bar(0, -0.4, 0.4, 0); }
  if (kind === 5) { bar(-0.36, 0, 0, 0.8); bar(0.36, 0, 0, 0.8); bar(0, 0.4, 0.72, 0); bar(0, -0.4, 0.72, 0); }
  if (kind === 6) { bar(0, 0.42, 0.3, 0); bar(0, 0.14, 0.8, 0); bar(-0.3, -0.18, 0, 0.44); bar(0.3, -0.18, 0, 0.44); }
}
/** A board with letters one under another, and a tube around it. */
function column(s: InkScenery, k: Kit, x: number, y: number, z: number, n: number, size: number, color: string, frame = PALE): void {
  const h = n * size * 1.25 + size * 0.5, w = size * 1.5;
  s.thing().box(k.plain, w, h, 8, x, y, z, DARK, {}, 160, 3).box(k.plain, w + 8, 7, 11, x, y + h / 2, z, frame).box(k.plain, w + 8, 7, 11, x, y - h / 2, z, frame);
  for (let i = 0; i < n; i++) letter(s, k, x, y + ((n - 1) / 2 - i) * size * 1.25, z + 6, size * 0.86, color);
  s.loose();
}
function catSign(s: InkScenery, k: Kit, z: number, q: number): void {
  const paths: [number[][], string, boolean][] = [
    [[[-40, -18], [-42, 8], [-40, 46], [-20, 30], [20, 30], [40, 46], [42, 8], [40, -18], [22, -36], [-22, -36]], PINK, true],
    [[[-26, 4], [-19, 11], [-12, 4]], LEMON, false], [[[12, 4], [19, 11], [26, 4]], LEMON, false],
    [[[-10, -16], [-4, -21], [0, -14], [4, -21], [10, -16]], AQUA, false],
    [[[-52, -2], [-32, -7]], AQUA, false], [[[-52, -18], [-32, -15]], AQUA, false], [[[52, -2], [32, -7]], AQUA, false], [[[52, -18], [32, -15]], AQUA, false],
  ];
  for (const [p, c, closed] of paths) s.add(k.neon, tube(p, 2.6, closed), c, 0, 0, z, [q, q, 1]);
}
function bowlSign(s: InkScenery, k: Kit, z: number, q: number): void {
  s.add(k.neon, tube([[-44, 2], ...circle(40, 12, Math.PI * 1.02, Math.PI * 1.98).map(([x, y]) => [x, y]), [44, 2]], 2.8, true), AQUA, 0, -4, z, [q, q, 1]);
  s.add(k.neon, tube([[-18, -46], [18, -46]], 2.8), AQUA, 0, 0, z, [q, q, 1]);
  for (const x of [-22, -4, 14]) s.add(k.neon, tube([[x, 12], [x + 6, 20], [x, 28], [x + 6, 36]], 2.4, false, true), PINK, 0, 0, z, [q, q, 1]);
  for (const d of [0, 9]) s.add(k.neon, tube([[16 + d, 6], [48 + d, 46 - d]], 2.4), LEMON, 0, 0, z, [q, q, 1]);
  s.add(k.neon, tube([[-26, -14], [-13, -20], [0, -14], [13, -20], [26, -14]], 2.2, false, true), LEMON, 0, 0, z, [q, q, 1]);
}

// ---- Things that hang on walls or stand on roofs.
function cooler(s: InkScenery, k: Kit, x: number, y: number, z: number, size = 1): void {
  s.thing().box(k.plain, 44 * size, 32 * size, 24 * size, x, y, z + 12 * size, '#cdd3fa').add(k.fan, cube, '#ffffff', x - 6 * size, y, z + 25 * size, [25 * size, 25 * size, 2]);
  s.box(k.plain, 5 * size, 22 * size, 2, x + 15 * size, y, z + 25 * size, '#8f93d6').loose();
}
function pipe(s: InkScenery, k: Kit, x: number, y0: number, y1: number, z: number, thick: number, color: string): void {
  s.thing().add(k.plain, few, color, x, (y0 + y1) / 2, z, [thick, y1 - y0, thick]);
  for (let y = y0 + 20; y < y1; y += 70) s.add(k.plain, few, PALE, x, y, z, [thick * 1.45, 8, thick * 1.45]);
  s.loose();
}
function balcony(s: InkScenery, k: Kit, x: number, y: number, z: number, w: number, color: string): void {
  const { r } = s;
  s.thing().box(k.plain, w, 7, 34, x, y, z + 17, color).box(k.plain, w, 5, 5, x, y + 28, z + 32, PALE);
  for (let i = 0; i <= 6; i++) s.box(k.plain, 3.4, 28, 3.4, x + (i / 6 - 0.5) * (w - 5), y + 14, z + 32, PALE);
  s.thing();
  for (let i = 0; i < 3; i++) { const q = r.span(9, 14); s.add(k.plain, r.pick(PUFFS), r.pick(['#35c495', '#2ba7bd', '#63dba0']), x + (r.next() - 0.5) * w * 0.8, y + 8 + q * 0.7, z + 18, [q, q, q]); }
  s.loose();
}
function tank(s: InkScenery, k: Kit, x: number, y: number, z: number, q: number, color: string): void {
  s.thing();
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.box(k.plain, q * 0.13, q * 0.7, q * 0.13, x + a * q * 0.5, y + q * 0.35, z + b * q * 0.5, DARK);
  s.thing().add(k.metal, wide, color, x, y + q * 1.25, z, [q * 0.72, q * 1.15, q * 0.72], {}, [4, 1]);
  for (const v of [0.95, 1.5]) s.add(k.plain, wide, PALE, x, y + q * v, z, [q * 0.76, q * 0.09, q * 0.76]);
  s.thing().add(k.plain, cone, MAGENTA, x, y + q * 2.05, z, [q * 0.86, q * 0.5, q * 0.86]).loose();
}
function mast(s: InkScenery, k: Kit, x: number, y: number, z: number, h: number): void {
  s.thing().add(k.plain, few, PALE, x, y + h / 2, z, [3, h, 3]);
  for (const v of [0.55, 0.72, 0.86]) s.box(k.plain, 34 * (1.3 - v), 3.5, 3.5, x, y + h * v, z, PALE);
  s.loose().add(k.neon, bead, RED, x, y + h + 5, z, [6, 6, 6]);
}
function dish(s: InkScenery, k: Kit, x: number, y: number, z: number, q: number, ry: number): void {
  s.thing().add(k.plain, few, DARK, x, y + q * 0.5, z, [q * 0.1, q, q * 0.1]);
  s.add(k.plain, ball, CREAM, x, y + q * 1.1, z, [q * 0.72, q * 0.72, q * 0.2], { ry, rx: -0.5 });
  s.add(k.plain, bead, RED, x + Math.sin(ry) * q * 0.4, y + q * 1.35, z + Math.cos(ry) * q * 0.4, [q * 0.13, q * 0.13, q * 0.13]).loose();
}

// ---- The roof with the pitch.
function roof(s: InkScenery, k: Kit): void {
  s.loose().add(k.deck, cube, '#8078d8', 0, -11.5, 0, [1300, 20, 836], {}, [5, 3.2]);
  for (const q of [1, -1]) s.box(k.hazard, 1306, 16, 9, 0, -8, q * 419, '#ffffff', { rx: 0 }, 60);
  const posts = [-614, ...RODS.map(({ x }) => x), 614], paint = [VIOLET, MAGENTA, TEAL, INDIGO, PLUM, BLUE];
  for (const q of [1, -1]) {
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, b] = [posts[i] + 17, posts[i + 1] - 17], [mid, w] = [(a + b) / 2, b - a];
      const color = paint[(i + (q > 0 ? 0 : 2)) % paint.length];
      s.home().thing().box(i % 2 ? k.metal : k.brick, w + 4, 86, 34, mid, 43, q * 358, color, {}, 110).box(k.plain, w + 6, 8, 42, mid, 88, q * 358, PALE);
      if (w < 90) continue;
      // On the roofs, low enough to see the pitch over them.
      s.loose();
      if (i % 3 === 0) for (const u of [-24, 14]) s.thing().box(k.plain, 28, 11, 24, mid + u, 97, q * 358, '#cdd3fa').add(k.fan, cube, '#ffffff', mid + u, 103, q * 358, [20, 1.6, 20]);
      else if (i % 3 === 1) s.thing().add(k.plain, few, ORANGE, mid, 96, q * 352, [4, w - 12, 4], { rz: Math.PI / 2 }).add(k.plain, few, AQUA, mid, 96, q * 363, [3, w - 12, 3], { rz: Math.PI / 2 });
      else s.thing().box(k.plain, 50, 10, 24, mid, 96, q * 358, TEAL).box(k.plain, 30, 4, 14, mid, 102, q * 358, DARK);
      // On the outside, a street of little shops.
      s.at(mid, 0, q * 375, q > 0 ? 0 : Math.PI);
      if (i % 2) {
        s.thing().box(k.plain, 96, 38, 8, 0, 60, 4, DARK).box(k.plain, 102, 5, 11, 0, 80, 5, PALE).box(k.plain, 102, 5, 11, 0, 40, 5, PALE);
        const c = NEONS[((i - 1) / 2 + (q > 0 ? 0 : 1)) % 3];
        for (const u of [-1, 0, 1]) letter(s, k, u * 29, 60, 10, 24, c);
        s.thing().box(k.plain, 36, 34, 14, -20, 17, 12, RED).loose().box(k.neon, 20, 18, 3, -24, 21, 20, CREAM);
        for (const u of [18, 38]) s.loose().add(k.plain, few, u < 20 ? TEAL : ORANGE, u, 11, 14, [8, 22, 8]);
      } else {
        s.loose().box(k.neon, 78, 34, 3, 0, 26, 2, i % 4 ? '#ffb648' : '#ff8fc0');
        s.thing(); for (const u of [-39, -13, 13, 39]) s.box(k.plain, 5, 38, 6, u, 26, 3, DARK); s.box(k.plain, 90, 9, 12, 0, 6, 7, PALE);
        const cloth = new THREE.BoxGeometry(100, 26, 4);
        s.loose().add(i % 4 ? k.sea : k.awning, cloth, '#ffffff', 0, 57, 15, [1, 1, 1], { rx: -0.95 });
      }
    }
    s.home();
    for (const { x } of RODS) {
      s.thing().box(k.metal, 38, 98, 40, x, 49, q * 358, INDIGO, {}, 90).box(k.plain, 46, 9, 46, x, 101, q * 359, PALE);
      for (const v of [1, -1]) s.add(k.plain, wide, DARK, x, 77, q * 358 + v * 21, [15, 4, 15], { rx: Math.PI / 2 });
    }
    for (const e of [1, -1]) {
      s.thing().box(k.metal, 44, 104, 44, e * 618, 52, q * 358, PLUM, {}, 90).box(k.plain, 50, 9, 50, e * 618, 107, q * 358, PALE);
      if (e < 0 || q > 0) s.loose().add(k.neon, ball, RED, e * 618, 119, q * 358, [11, 11, 11]);
      s.thing().box(k.brick, 34, 86, 172, e * 618, 43, q * 256, e > 0 ? TEAL : MAGENTA, {}, 110).box(k.plain, 42, 8, 172, e * 618, 88, q * 256, PALE);
    }
  }
  // Someone is watching from the corner.
  s.at(616, 111, -356, -0.7, 1.05).thing();
  const fur = '#ff9d4a';
  s.add(k.plain, ball, fur, 0, 17, 0, [15, 18, 17]).add(k.plain, ball, fur, 0, 42, 6, [15, 13, 13]);
  for (const u of [1, -1]) s.add(k.plain, cone, fur, u * 9, 56, 5, [6, 13, 5], { rz: -u * 0.2 }).add(k.plain, ball, CREAM, u * 7, 3, 14, [5, 4, 7]);
  s.add(k.plain, tube([[0, 0], [16, -4], [26, 6], [24, 22]], 4.5, false, true), fur, 6, 6, -12);
  s.loose(); for (const u of [1, -1]) s.add(k.neon, bead, LIME, u * 6, 43, 17.6, [3.6, 4.2, 2.4]);
  s.home();
}

/** The house under the roof, and the walls of the skyscrapers below it. */
function below(s: InkScenery, k: Kit): void {
  s.home().loose().add(k.homes, walls(1290, 960, 826, 420, 0.17), '#7a63dc', 0, -981, 0);
  for (const e of [1, -1]) s.add(k.offices, walls(196, 990, 364, 380, 0.4), e > 0 ? '#a5508f' : '#3f8fb4', e * 748, -990, 0);
  for (const q of [1, -1]) {
    s.at(0, 0, q * 414, q > 0 ? 0 : Math.PI);
    [-430, 40, 455].forEach((x, i) => column(s, k, x, -165, 14, 4, 46, NEONS[(i + (q > 0 ? 0 : 1)) % 3], i % 2 ? AQUA : ORANGE));
    for (const [x, y] of [[-250, -86], [-250, -236], [250, -160], [-590, -160], [600, -90]]) balcony(s, k, x, y, 0, 104, railing(x));
    for (const [x, y] of [[-130, -70], [170, -70], [-130, -200], [330, -260], [-330, -300], [540, -230]]) cooler(s, k, x, y, 0, 1.15);
    for (const [x, c] of [[-350, TEAL], [130, ORANGE], [372, MAGENTA]] as const) pipe(s, k, x, -700, -20, 10, 9, c);
  }
  s.home();
}
/** The colour of a balcony. */
const railing = (x: number) => [TEAL, MAGENTA, ORANGE, PLUM][Math.abs(Math.round(x / 10)) % 4];

/** The skyscraper over a goal. Its door is the goal. */
function tower(s: InkScenery, k: Kit, end: number): void {
  const right = end > 0;
  const [skin, body, base, second] = right ? [k.homes, '#b85aa6', MAGENTA, TEAL] : [k.offices, '#3f93bd', TEAL, PLUM];
  const at = (x: number) => end * x;
  // The ground floor.
  s.home();
  for (const q of [1, -1]) {
    s.thing().box(k.brick, 238, 118, 74, at(721), 59, q * 139, base, {}, 130);
    s.thing().box(k.plain, 10, 106, 14, at(601), 53, q * 110, PALE);
    s.loose().add(k.neon, few, PINK, at(595.5), 50, q * 109, [3, 96, 3]);
    // Paper lanterns beside the door.
    for (const y of [82, 54]) s.thing().add(k.neon, ball, y > 60 ? RED : '#ff9a3c', at(592), y, q * 146, [11, 13, 12]).add(k.plain, few, DARK, at(592), y + 13, q * 146, [6, 4, 6]).add(k.plain, few, DARK, at(592), y - 13, q * 146, [6, 4, 6]);
    s.loose().box(k.plain, 14, 5, 40, at(594), 102, q * 146, PALE);
  }
  s.thing().box(k.plain, 200, 22, 210, at(716), 108, 0, second);
  s.thing().box(k.plain, 20, 98, 206, at(701), 49, 0, DARK).box(k.plain, 16, 118, 210, at(832), 59, 0, base);
  s.loose().add(k.neon, few, PINK, at(595.5), 100, 0, [3, 222, 3], { rx: Math.PI / 2 });
  s.loose().box(k.plain, 256, 8, 368, at(716), 121, 0, PALE).add(k.deck, cube, '#6a5fd0', at(716), TOP - 1, 0, [242, 3, 352], {}, [1, 1.4]);
  // The tower itself, a little narrower towards the top.
  const [low, high] = [LEVELS[2], 500];
  s.loose().add(skin, walls(136, low - TOP, 236, 250, right ? 0.2 : 0.6), body, at(768), TOP, 0);
  s.add(skin, walls(114, high - low, 200, 250, right ? 0.7 : 0.3), body, at(772), low, 0);
  s.thing().box(k.plain, 152, 12, 252, at(768), low, 0, PALE).box(k.plain, 130, 12, 216, at(772), high, 0, PALE);
  LEVELS.forEach((y, i) => {
    const [w, d] = i < 2 ? [136, 236] : i === 2 ? [150, 250] : [114, 200];
    const c = i % 2 ? AQUA : PINK, x = at(i < 3 ? 768 : 772);
    for (const q of [1, -1]) {
      s.loose().add(k.rings[right ? 1 : 0][i], cube, c, x, y, q * (d / 2 + 4), [w + 12, 5, 5]);
      s.add(k.rings[right ? 1 : 0][i], cube, c, x + (q * (w / 2 + 4)), y, 0, [5, 5, d + 12]);
    }
  });
  // Signs on the front: a cat or a bowl of noodles, between two columns of letters.
  s.at(at(698), 278, 0, (-end * Math.PI) / 2);
  s.thing().add(k.plain, wide, DARK, 0, 0, 0, [62, 8, 62], { rx: Math.PI / 2 }).add(k.neon, tube(circle(61, 30), 3.4, false), right ? AQUA : PINK, 0, 0, 6);
  if (right) catSign(s, k, 8, 0.92);
  else bowlSign(s, k, 8, 0.86);
  for (const u of [1, -1]) column(s, k, u * 92, -20, 2, 4, 30, u > 0 ? LEMON : right ? PINK : AQUA, ORANGE);
  // The two sides of it, one of which faces the lobby.
  for (const q of [1, -1]) {
    s.at(at(768), 0, q * 118, q > 0 ? 0 : Math.PI);
    const near = q * end;
    column(s, k, near * -36, 300, 8, 4, 38, right ? LEMON : PINK, right ? AQUA : LEMON);
    balcony(s, k, near * 34, 236, 0, 62, right ? TEAL : MAGENTA);
    balcony(s, k, near * -14, 158, 0, 88, right ? ORANGE : PLUM);
    cooler(s, k, near * 38, 312, 0, 1.1);
    pipe(s, k, near * 60, TOP, 330, 7, 6, right ? TEAL : ORANGE);
    s.home();
    // The foot of the tower, on the outside.
    s.at(at(745), 0, q * 178, q > 0 ? 0 : Math.PI);
    s.loose().box(k.neon, 88, 50, 4, 0, 52, 1, right ? '#ffb648' : '#7fe9f0');
    s.thing(); for (const u of [-44, -15, 15, 44]) s.box(k.plain, 6, 54, 7, u, 52, 3, DARK); s.box(k.plain, 100, 8, 12, 0, 24, 6, PALE);
    s.loose().add(right ? k.awning : k.sea, new THREE.BoxGeometry(112, 32, 4), '#ffffff', 0, 88, 15, [1, 1, 1], { rx: -0.95 });
    cooler(s, k, near * 78, 56, 0, 0.9);
  }
  s.home();
  // On top.
  tank(s, k, at(790), high + 6, 52, 46, right ? ORANGE : LEMON);
  s.thing().box(k.metal, 70, 46, 72, at(766), high + 29, -46, second).box(k.plain, 80, 8, 82, at(766), high + 54, -46, PALE);
  mast(s, k, at(750), high + 58, -30, 120);
  dish(s, k, at(780), high + 58, -62, 34, end * 0.6 + 0.4);
}

// ---- The city.
function city(s: InkScenery, k: Kit): void {
  const { r } = s, step = 360, skins = ['#8a63d8', '#a5508f', '#3f86b4', '#5a55c4', '#b0559a', '#3c8f9f'];
  for (let i = -8; i <= 8; i++) for (let j = -9; j <= 6; j++) {
    const [x, z] = [i * step + r.span(-55, 55), j * step + r.span(-55, 55)], [w, d] = [r.span(160, 240), r.span(160, 240)];
    const away = Math.hypot(x, z);
    if (away > 3300 || (Math.abs(x) < 900 + w / 2 && Math.abs(z) < 500 + d / 2)) continue;
    let top = away > 1750 && r.next() < 0.36 ? r.span(-60, 330) : -r.span(away < 1300 ? 330 : 200, 700);
    // Room for the train.
    if (Math.abs(z - TRACK_Z) < d / 2 + 90) top = Math.min(top, -230);
    const c = r.pick(skins), tile = r.pick([330, 400, 470]);
    s.home().loose().add(k.city, walls(w, top - DEEP, d, tile, r.next()), c, x, DEEP, z);
    s.thing().box(k.plain, w + 16, 14, d + 16, x, top, z, PALE, {}, 160, 2).box(k.plain, w - 8, 3, d - 8, x, top + 7, z, r.pick([PLUM, INDIGO, TEAL]));
    if (r.next() < 0.45) {
      const n = r.pick(NEONS);
      s.loose();
      for (const q of [1, -1]) s.add(k.neon, cube, n, x, top - 16, z + q * (d / 2 + 5), [w + 14, 7, 7]).add(k.neon, cube, n, x + q * (w / 2 + 5), top - 16, z, [7, 7, d + 14]);
    }
    s.thing().box(k.metal, w * 0.42, 40, d * 0.36, x + w * 0.18, top + 26, z - d * 0.16, r.pick([MAGENTA, TEAL, VIOLET])).box(k.plain, w * 0.46, 7, d * 0.4, x + w * 0.18, top + 48, z - d * 0.16, PALE);
    if (r.next() < 0.6) tank(s, k, x - w * 0.24, top + 8, z + d * 0.18, 34, r.pick([ORANGE, LEMON, AQUA]));
    if (r.next() < 0.4) mast(s, k, x + w * 0.2, top + 50, z - d * 0.2, r.span(70, 130));
    // Large signs that can be seen from the roof.
    if (r.next() < 0.45) {
      const color = r.pick(NEONS);
      s.at(x, 0, z + d / 2, 0);
      if (r.next() < 0.5) column(s, k, r.span(-0.2, 0.2) * w, top - 160, 10, 4, 50, color, ORANGE);
      else { s.thing().box(k.plain, 150, 76, 10, 0, top + 74, -30, DARK).box(k.plain, 8, 60, 8, -50, top + 24, -30, PALE).box(k.plain, 8, 60, 8, 50, top + 24, -30, PALE); for (const u of [-1, 0, 1]) letter(s, k, u * 46, top + 74, -23, 38, color); }
      s.home();
    }
  }
}

const TRACK_Z = -1010;
function train(s: InkScenery, k: Kit): void {
  s.home().loose().box(k.plain, 6400, 30, 60, 0, -70, TRACK_Z, PALE, {}, 160, 3).box(k.plain, 6400, 10, 74, 0, -52, TRACK_Z, VIOLET);
  for (let x = -2900; x <= 2900; x += 580) s.thing().box(k.metal, 60, 900, 50, x, -535, TRACK_Z, INDIGO).box(k.plain, 110, 26, 84, x, -96, TRACK_Z, PALE);
  for (let i = 0; i < 5; i++) {
    const x = -760 + i * 296, last = i === 0 || i === 4;
    s.thing().box(k.plain, 284, 78, 66, x, -4, TRACK_Z, CREAM, {}, 160, 14).box(k.plain, 286, 14, 68, x, -24, TRACK_Z, PINK, {}, 160, 3).box(k.plain, 220, 10, 40, x, 38, TRACK_Z, PALE);
    s.loose();
    for (let u = -2; u <= 2; u++) if (!(last && Math.abs(u) === 2)) for (const q of [1, -1]) s.box(k.neon, 40, 26, 3, x + u * 52, 12, TRACK_Z + q * 33.5, LEMON);
    if (last) { const e = i ? 1 : -1; s.box(k.plain, 70, 34, 69, x + e * 110, 10, TRACK_Z, DARK, {}, 160, 8).add(k.neon, bead, CREAM, x + e * 142, -18, TRACK_Z + 22, [6, 8, 8]); }
  }
}

function car(s: InkScenery, k: Kit, x: number, y: number, z: number, ry: number, color: string, size = 1): void {
  s.at(x, y, z, ry, size).thing();
  s.add(k.plain, ball, color, 0, 0, 0, [88, 24, 42]).add(k.plain, ball, DARK, -8, 15, 0, [46, 25, 31]).box(k.plain, 40, 5, 30, -10, 39, 0, color).box(k.plain, 12, 26, 6, -76, 18, 0, PALE);
  for (const [u, v] of [[50, 36], [50, -36], [-50, 36], [-50, -36]]) s.thing().add(k.plain, wide, PALE, u, -8, v, [21, 14, 21]).add(k.neon, wide, AQUA, u, -16, v, [15, 5, 15]);
  s.loose();
  for (const q of [1, -1]) s.add(k.neon, bead, CREAM, 80, 0, q * 16, [8, 7, 9]).add(k.neon, bead, RED, -83, 2, q * 18, [6, 5, 9]);
  s.home();
}

function clouds(s: InkScenery, k: Kit): void {
  const { r } = s;
  for (let i = 0; i < 64; i++) {
    const a = r.span(0, 6.283), far = r.span(1000, 3100), size = r.span(90, 190), x = far * Math.cos(a), z = far * Math.sin(a) - 200, y = r.span(-640, -380);
    s.thing();
    const c = r.pick(['#8d7be8', '#b58cf0', '#7aa0f0']);
    for (let n = 0; n < 6; n++) { const u = (n - 2.5) / 2.5, q = size * (1.15 - 0.6 * Math.abs(u)) * r.span(0.85, 1.1); s.add(k.plain, r.pick(PUFFS), c, x + u * size * 1.9, y + q * 0.35, z + r.span(-0.3, 0.3) * size, [q, q * 0.72, q], { ry: r.next() * 6 }); }
  }
  s.loose();
}

/** The pitch: plates of metal with a few scratches. */
function floor(g: G): void {
  const r = randomFrom(31), [w, h] = [80, 68];
  for (let i = 0; i < 15; i++) for (let j = 0; j < 10; j++) {
    g.fillStyle = (i + j) % 2 ? '#7f7bbb' : '#736eb0';
    g.fillRect(i * w - 600, j * h - 340, w + 0.5, h + 0.5);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const [x, y] = [Math.round(r.span(-7, 7)) * w, Math.round(r.span(-4, 4)) * h];
    const c = i % 2 ? '#5f5a9e' : '#958fce';
    if (i % 3) line(g, 2, c, [[x + 14, y + 12], [x + 30, y + 12], [x + 36, y + 18]]);
    else { g.fillStyle = c; for (const [a, b] of [[8, 8], [72, 8], [8, 60], [72, 60]]) { g.beginPath(); g.arc(x + a, y + b, 2.4, 0, 7); g.fill(); } }
  }
}

const GATE = new THREE.Color('#4a3f94');
const LIT = new THREE.Color('#ffe45a');

/** A soft round light. */
function haloPicture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, strength] of [[0, 0.5], [0.45, 0.6], [0.7, 0.2], [1, 0]]) light.addColorStop(at, `rgba(255, 255, 255, ${strength})`);
  g.fillStyle = light;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function build() {
  const root = new THREE.Group();
  const kit = pictures();
  const near = new InkScenery(randomFrom(19));
  const far = new InkScenery(randomFrom(47));
  roof(near, kit);
  below(near, kit);
  for (const end of [1, -1]) tower(near, kit, end);
  city(far, kit);
  train(far, kit);
  clouds(far, kit);
  car(far, kit, -960, 40, 400, 0.9, ORANGE);
  car(far, kit, 1010, 60, -470, 2.6, PINK, 1.1);
  car(far, kit, 260, 110, -760, 0.2, LEMON, 0.9);
  car(far, kit, 1230, -170, 330, 1.2, AQUA, 1.1);
  car(far, kit, -1250, 60, -620, -0.3, LIME, 1.1);
  near.into(root);
  far.into(root);

  // The light of the streets, under everything.
  const streets = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), new THREE.MeshLambertMaterial({ color: '#7d4fc0' }));
  streets.rotation.x = -Math.PI / 2;
  streets.position.y = DEEP;
  root.add(streets);

  // At a goal the tower lights up floor by floor, and a ball of light turns over the door.
  kit.city.userData.power.setScalar(0.7);
  const gates = [1, -1].map((end) => {
    const mesh = glowing(92, 204);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(end * 647, 1, 0);
    root.add(mesh);
    return { end, mesh, rings: kit.rings[end > 0 ? 1 : 0] as THREE.MeshLambertMaterial[] };
  });
  const holo = new THREE.Group();
  const shine = neon() as THREE.MeshLambertMaterial;
  shine.vertexColors = false;
  shine.color.set(AQUA);
  for (const turn of [[0, 0], [1.05, 0], [2.1, 0], [Math.PI / 2, 1]]) holo.add(new THREE.Mesh(new THREE.TorusGeometry(52, 3, 6, 36), shine).rotateY(turn[1] ? 0 : turn[0]).rotateX(turn[1] ? Math.PI / 2 : 0));
  holo.visible = false;
  // Its halo, because only the lights of the map get one by themselves.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloPicture(), color: AQUA, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.layers.set(MARKS);
  halo.visible = false;
  root.add(holo, halo);
  for (const m of [kit.homes, kit.offices]) m.userData.power.setScalar(0.92);
  const rings = kit.rings.flat();

  return {
    root,
    moving: [holo],
    changing: [...gates.map(({ mesh }) => mesh), ...root.children.filter((o) => o instanceof THREE.Mesh && rings.includes(o.material))],
    flash: (since: number) => 1 + 0.5 * cheerAt(since),
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      for (const { end: own, mesh, rings } of gates) {
        const share = own === end ? cheer : 0;
        mesh.material.color.copy(GATE).lerp(LIT, share);
        rings.forEach((ring, i) => ring.color.setScalar(0.85 + 2 * share * Math.min(1, Math.max(0, since * 7 - i))));
      }
      holo.visible = cheer > 0;
      holo.position.set(end * 630, 236, 0);
      holo.rotation.set(0.3, since * 2.4, 0.2);
      holo.scale.setScalar(0.6 + 0.4 * cheer);
      halo.visible = holo.visible;
      halo.position.copy(holo.position);
      halo.scale.setScalar(230 * holo.scale.x);
      halo.material.opacity = 0.55 * cheer;
    },
  };
}

export const comicCyberpunk: ArenaLook = {
  paint: { pitch: '#7a75b6', pitchCorner: '#a9a3e0', lines: '#fff2fb', bar: '#d3d4ea', bumper: '#2a2350', scoreUnused: '#d8d2fa', hiddenBall: '#fff2fb' },
  ink: '#fff2fb',
  sky: '#4a3a9c',
  bounce: '#7f88ab',
  sun: '#ffffff',
  floor,
  comic: { farInk: '#33277c', night: { low: '#7d4fc0', deep: [-120, -820] } },
  build,
};
