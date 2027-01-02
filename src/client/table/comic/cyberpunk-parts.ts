import * as THREE from 'three';
import { randomFrom } from './scenery.ts';
import { cone } from './pieces.ts';
import { drawn, flat, INK, InkScenery, lumpy } from './ink-scenery.ts';

// The colours, pictures, signs and small things that the cyberpunk arena is made of.

export type G = CanvasRenderingContext2D;
export const cube = new THREE.BoxGeometry(1, 1, 1);
export const wide = new THREE.CylinderGeometry(1, 1, 1, 24);
export const few = new THREE.CylinderGeometry(1, 1, 1, 10);
export const ball = new THREE.SphereGeometry(1, 24, 16);
export const bead = new THREE.SphereGeometry(1, 12, 8);
export const PUFFS = [lumpy(1, 5, 3), lumpy(2.2, 4, 3), lumpy(4.1, 6, 3)];

export const [PLUM, MAGENTA, TEAL, INDIGO, VIOLET, BLUE] = ['#8a4bb0', '#c04a8a', '#2b8ea0', '#4f48b0', '#7463d6', '#4470cc'];
export const [PALE, CREAM, DARK, ORANGE] = ['#b9b2f2', '#ffe9c2', '#2c2766', '#ff9350'];
export const [PINK, AQUA, LEMON, LIME, RED] = ['#ff4fa0', '#3df0e0', '#ffd23f', '#8dff7a', '#ff5a4a'];
export const NEONS = [PINK, AQUA, LEMON];

export const TOP = 126;
export const LEVELS = [200, 270, 340, 400];
/** Deep below, the city is lost in the light of its streets. */
export const DEEP = -1000;

// ---- Pictures.
export const line = (g: G, w: number, c: string, pts: number[][]) => {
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
export function neon(): THREE.Material {
  const material = flat();
  material.userData.glow = true;
  return material;
}

export function pictures() {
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
export type Kit = ReturnType<typeof pictures>;

// ---- Shapes.
/** A tube along these points, flat in x and y. */
export function tube(points: number[][], thick: number, closed = false, smooth = false): THREE.BufferGeometry {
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
export const circle = (r: number, n = 18, from = 0, to = Math.PI * 2) => Array.from({ length: n }, (_, i) => { const a = from + ((to - from) * i) / (n - 1); return [r * Math.cos(a), r * Math.sin(a)]; });

/** The four walls of a house in mm, whose picture of six by five windows is `tile` mm wide. */
export function walls(w: number, h: number, d: number, tile: number, shift: number): THREE.BufferGeometry {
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
export function letter(s: InkScenery, k: Kit, x: number, y: number, z: number, size: number, color: string): void {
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
export function column(s: InkScenery, k: Kit, x: number, y: number, z: number, n: number, size: number, color: string, frame = PALE): void {
  const h = n * size * 1.25 + size * 0.5, w = size * 1.5;
  s.thing().box(k.plain, w, h, 8, x, y, z, DARK, {}, 160, 3).box(k.plain, w + 8, 7, 11, x, y + h / 2, z, frame).box(k.plain, w + 8, 7, 11, x, y - h / 2, z, frame);
  for (let i = 0; i < n; i++) letter(s, k, x, y + ((n - 1) / 2 - i) * size * 1.25, z + 6, size * 0.86, color);
  s.loose();
}
export function catSign(s: InkScenery, k: Kit, z: number, q: number): void {
  const paths: [number[][], string, boolean][] = [
    [[[-40, -18], [-42, 8], [-40, 46], [-20, 30], [20, 30], [40, 46], [42, 8], [40, -18], [22, -36], [-22, -36]], PINK, true],
    [[[-26, 4], [-19, 11], [-12, 4]], LEMON, false], [[[12, 4], [19, 11], [26, 4]], LEMON, false],
    [[[-10, -16], [-4, -21], [0, -14], [4, -21], [10, -16]], AQUA, false],
    [[[-52, -2], [-32, -7]], AQUA, false], [[[-52, -18], [-32, -15]], AQUA, false], [[[52, -2], [32, -7]], AQUA, false], [[[52, -18], [32, -15]], AQUA, false],
  ];
  for (const [p, c, closed] of paths) s.add(k.neon, tube(p, 2.6, closed), c, 0, 0, z, [q, q, 1]);
}
export function bowlSign(s: InkScenery, k: Kit, z: number, q: number): void {
  s.add(k.neon, tube([[-44, 2], ...circle(40, 12, Math.PI * 1.02, Math.PI * 1.98).map(([x, y]) => [x, y]), [44, 2]], 2.8, true), AQUA, 0, -4, z, [q, q, 1]);
  s.add(k.neon, tube([[-18, -46], [18, -46]], 2.8), AQUA, 0, 0, z, [q, q, 1]);
  for (const x of [-22, -4, 14]) s.add(k.neon, tube([[x, 12], [x + 6, 20], [x, 28], [x + 6, 36]], 2.4, false, true), PINK, 0, 0, z, [q, q, 1]);
  for (const d of [0, 9]) s.add(k.neon, tube([[16 + d, 6], [48 + d, 46 - d]], 2.4), LEMON, 0, 0, z, [q, q, 1]);
  s.add(k.neon, tube([[-26, -14], [-13, -20], [0, -14], [13, -20], [26, -14]], 2.2, false, true), LEMON, 0, 0, z, [q, q, 1]);
}

// ---- Things that hang on walls or stand on roofs.
export function cooler(s: InkScenery, k: Kit, x: number, y: number, z: number, size = 1): void {
  s.thing().box(k.plain, 44 * size, 32 * size, 24 * size, x, y, z + 12 * size, '#cdd3fa').add(k.fan, cube, '#ffffff', x - 6 * size, y, z + 25 * size, [25 * size, 25 * size, 2]);
  s.box(k.plain, 5 * size, 22 * size, 2, x + 15 * size, y, z + 25 * size, '#8f93d6').loose();
}
export function pipe(s: InkScenery, k: Kit, x: number, y0: number, y1: number, z: number, thick: number, color: string): void {
  s.thing().add(k.plain, few, color, x, (y0 + y1) / 2, z, [thick, y1 - y0, thick]);
  for (let y = y0 + 20; y < y1; y += 70) s.add(k.plain, few, PALE, x, y, z, [thick * 1.45, 8, thick * 1.45]);
  s.loose();
}
export function balcony(s: InkScenery, k: Kit, x: number, y: number, z: number, w: number, color: string): void {
  const { r } = s;
  s.thing().box(k.plain, w, 7, 34, x, y, z + 17, color).box(k.plain, w, 5, 5, x, y + 28, z + 32, PALE);
  for (let i = 0; i <= 6; i++) s.box(k.plain, 3.4, 28, 3.4, x + (i / 6 - 0.5) * (w - 5), y + 14, z + 32, PALE);
  s.thing();
  for (let i = 0; i < 3; i++) { const q = r.span(9, 14); s.add(k.plain, r.pick(PUFFS), r.pick(['#35c495', '#2ba7bd', '#63dba0']), x + (r.next() - 0.5) * w * 0.8, y + 8 + q * 0.7, z + 18, [q, q, q]); }
  s.loose();
}
export function tank(s: InkScenery, k: Kit, x: number, y: number, z: number, q: number, color: string): void {
  s.thing();
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.box(k.plain, q * 0.13, q * 0.7, q * 0.13, x + a * q * 0.5, y + q * 0.35, z + b * q * 0.5, DARK);
  s.thing().add(k.metal, wide, color, x, y + q * 1.25, z, [q * 0.72, q * 1.15, q * 0.72], {}, [4, 1]);
  for (const v of [0.95, 1.5]) s.add(k.plain, wide, PALE, x, y + q * v, z, [q * 0.76, q * 0.09, q * 0.76]);
  s.thing().add(k.plain, cone, MAGENTA, x, y + q * 2.05, z, [q * 0.86, q * 0.5, q * 0.86]).loose();
}
export function mast(s: InkScenery, k: Kit, x: number, y: number, z: number, h: number): void {
  s.thing().add(k.plain, few, PALE, x, y + h / 2, z, [3, h, 3]);
  for (const v of [0.55, 0.72, 0.86]) s.box(k.plain, 34 * (1.3 - v), 3.5, 3.5, x, y + h * v, z, PALE);
  s.loose().add(k.neon, bead, RED, x, y + h + 5, z, [6, 6, 6]);
}
export function dish(s: InkScenery, k: Kit, x: number, y: number, z: number, q: number, ry: number): void {
  s.thing().add(k.plain, few, DARK, x, y + q * 0.5, z, [q * 0.1, q, q * 0.1]);
  s.add(k.plain, ball, CREAM, x, y + q * 1.1, z, [q * 0.72, q * 0.72, q * 0.2], { ry, rx: -0.5 });
  s.add(k.plain, bead, RED, x + Math.sin(ry) * q * 0.4, y + q * 1.35, z + Math.cos(ry) * q * 0.4, [q * 0.13, q * 0.13, q * 0.13]).loose();
}
