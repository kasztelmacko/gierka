import * as THREE from 'three';
import { blade, InkScenery, lumpy } from './ink-scenery.ts';

// Shapes, plants and ground that the comic arenas share.

export type G = CanvasRenderingContext2D;

/** A path through these points. */
export function road(g: G, points: number[][], wide: number, color: string, edge?: string): void {
  g.lineCap = g.lineJoin = 'round';
  const line = () => {
    g.beginPath();
    g.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]];
      if (i + 2 === points.length) g.quadraticCurveTo(a[0], a[1], b[0], b[1]);
      else g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    }
    g.stroke();
  };
  if (edge) (g.strokeStyle = edge), (g.lineWidth = wide + 26), line();
  g.strokeStyle = color;
  g.lineWidth = wide;
  line();
}

/** The pictures that plants are made of. */
interface Kit {
  readonly plain: THREE.Material;
  readonly wood: THREE.Material;
}
export const cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
export const cone = new THREE.ConeGeometry(1, 1, 14);
export const ball = new THREE.SphereGeometry(1, 28, 18);
export const cube = new THREE.BoxGeometry(1, 1, 1);
export const wide = new THREE.CylinderGeometry(1, 1, 1, 28);
/** For what is small or far away. */
export const bead = new THREE.SphereGeometry(1, 12, 8);
export const PUFFS = [lumpy(1), lumpy(2.2, 4), lumpy(4.1, 6)];
export const FAR_PUFFS = [lumpy(1, 5, 2), lumpy(2.2, 4, 2), lumpy(4.1, 6, 2)];
export const LEAF = blade(0.17, 0.85), GRASS = blade(0.17, 0.5);

/** A flat shape with some thickness. Its picture goes from edge to edge. */
export function plate(points: [number, number][], deep: number): THREE.BufferGeometry {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: deep, bevelEnabled: false }).translate(0, 0, -deep / 2);
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x0) / (x1 - x0), (p.getY(i) - y0) / (y1 - y0));
  return g;
}
export const arch = (w: number, h: number): [number, number][] => [[-w / 2, 0], [w / 2, 0], ...Array.from({ length: 15 }, (_, i): [number, number] => [(Math.cos((i / 14) * Math.PI) * w) / 2, h - w / 2 + (Math.sin((i / 14) * Math.PI) * w) / 2])];

/** A tile with a round end, 20 mm wide and 30 long. */
export const SCALE = plate([[-10, 0], [10, 0], [10, 21], ...Array.from({ length: 9 }, (_, i): [number, number] => [10 * Math.cos((i / 8) * Math.PI), 21 + 9 * Math.sin((i / 8) * Math.PI)]), [-10, 21]], 4);

// ---- Plants.
export const GREENS = ['#4fc97c', '#7fe389', '#38b48a'], SEA = ['#49d3cf', '#2ba7bd', '#7deadb'];
export function puffs(s: InkScenery, k: Kit, x: number, y: number, z: number, size: number, n: number, colors: string[], high = 0.75): void {
  const { r } = s;
  const shapes = size < 30 ? FAR_PUFFS : PUFFS;
  s.thing();
  const c = r.pick(colors);
  s.add(k.plain, r.pick(shapes), c, x, y + size * high * 0.5, z, [size, size * high, size * 0.9], { ry: r.next() * 6 });
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + r.span(-0.2, 0.2), q = size * r.span(0.45, 0.68); s.add(k.plain, r.pick(shapes), r.next() < 0.75 ? c : r.pick(colors), x + Math.cos(a) * size * 0.85, y + q * high * 0.55, z + Math.sin(a) * size * 0.72, [q, q * high, q], { ry: r.next() * 6 }); }
  s.loose();
}
export function fronds(s: InkScenery, k: Kit, x: number, y: number, z: number, size: number, n: number, colors: string[]): void {
  const { r } = s, c = r.pick(colors), turn = r.next() * 6;
  s.thing();
  for (let i = 0; i < n; i++) { const q = size * r.span(0.75, 1.1); s.add(k.plain, LEAF, i % 3 ? c : r.pick(colors), x, y, z, [q, q, q], { ry: turn + (i / n) * 6.283 }); }
  for (let i = 0; i < n / 2; i++) { const q = size * 0.7; s.add(k.plain, LEAF, c, x, y + size * 0.12, z, [q, q * 1.35, q * 0.7], { ry: turn + 0.4 + (i / n) * 12.566 }); }
  s.loose();
}
export function tuft(s: InkScenery, k: Kit, x: number, z: number, size: number, c: string): void {
  s.thing(); const turn = s.r.next() * 6; for (let i = 0; i < 4; i++) s.add(k.plain, GRASS, c, x, -2, z, [size, size, size], { ry: turn + i * 1.4 }); s.loose();
}
export function tree(s: InkScenery, k: Kit, x: number, z: number, size: number, colors: string[], fruit?: string): void {
  const { r } = s, lean = r.span(-0.1, 0.1);
  s.thing().add(k.wood, new THREE.CylinderGeometry(size * 0.055, size * 0.1, size * 0.5, 14), '#c06a4c', x, size * 0.24, z, [1, 1, 1], { rz: lean });
  s.thing();
  const c = r.pick(colors), turn = r.next() * 6;
  for (const [u, y, v, q] of [[0, 0.82, 0, 0.32], [0.28, 0.6, 0.05, 0.27], [-0.27, 0.62, 0.06, 0.28], [0.03, 0.56, 0.25, 0.27], [0, 0.6, -0.26, 0.26]]) s.add(k.plain, r.pick(FAR_PUFFS), y > 0.8 ? c : r.next() < 0.6 ? c : r.pick(colors), x + (u * Math.cos(turn) + v * Math.sin(turn)) * size, y * size, z + (v * Math.cos(turn) - u * Math.sin(turn)) * size, [q * size, q * size * 0.88, q * size], { ry: r.next() * 6 });
  if (fruit) for (let i = 0; i < 9; i++) { const a = i * 0.7 + turn, up = [0.5, 0.66, 0.84][i % 3], o = [0.5, 0.52, 0.31][i % 3]; s.add(k.plain, bead, fruit, x + Math.cos(a) * size * o, up * size, z + Math.sin(a) * size * o, [size * 0.05, size * 0.05, size * 0.05]); }
  s.loose();
}

/** Ground of w by d mm around x = 0 and z = cz, painted in the coordinates of the scene. All of it counts as one thing. */
export function paper(w: number, d: number, cz: number, y: number, scale: number, draw: (g: G) => void): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = w * scale; c.height = d * scale;
  const g = c.getContext('2d')!; g.scale(scale, scale); g.translate(w / 2, d / 2 - cz); g.lineCap = g.lineJoin = 'round'; draw(g);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map }));
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, y, cz); mesh.receiveShadow = true; mesh.userData.ink = 0.02;
  return mesh;
}
