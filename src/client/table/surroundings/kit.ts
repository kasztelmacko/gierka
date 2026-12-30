import * as THREE from 'three';
import { patch, type randomFrom, Scenery } from '../arenas/scenery.ts';

// What the surroundings of the arenas are made of. They are only to look at: nothing here is solid.

export type Random = ReturnType<typeof randomFrom>;
export type G = CanvasRenderingContext2D;

/** The shadows of the sun reach this far from the middle of the pitch. */
const [SHADOW_X, SHADOW_Z] = [1250, 950];

/** Scenery that throws shadows near the pitch only. What is further away is drawn once and not twice. */
export class Surroundings extends Scenery {
  private readonly far = new Scenery();

  override add(...part: Parameters<Scenery['add']>): void {
    const [, , x, , z] = part;
    if (Math.abs(x) < SHADOW_X && Math.abs(z) < SHADOW_Z) super.add(...part);
    else this.far.add(...part);
  }

  override into(root: THREE.Group): void {
    super.into(root);
    const far = new THREE.Group();
    this.far.into(far);
    for (const mesh of far.children) mesh.castShadow = false;
    root.add(far);
  }
}

const cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
const cone = new THREE.ConeGeometry(1, 1, 14);
const globe = new THREE.IcosahedronGeometry(1, 2);
/** A globe for small things, with a quarter of the triangles. */
const bead = new THREE.IcosahedronGeometry(1, 1);
const cube = new THREE.BoxGeometry(1, 1, 1);
/** A roof with a ridge along x, 1 wide, 1 high and 1 deep, standing on its foot. */
const prism = (() => {
  const s = new THREE.Shape([[-0.5, 0], [0.5, 0], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
})();
export const shapes = { cyl, cone, globe, bead, cube, prism };

/** The ground outside reaches this far: x from -WIDE to WIDE, z from BACK to FRONT. */
export const [WIDE, BACK, FRONT] = [3100, -2700, 1500];
export const outside = (draw: (g: G) => void) => farGround(WIDE * 2, FRONT - BACK, 0, (BACK + FRONT) / 2, -4, draw);
export const cover = (g: G, color: string) => {
  g.fillStyle = color;
  g.fillRect(-WIDE, BACK, WIDE * 2, FRONT - BACK);
};

/** Paints the far ground, w by d mm around cx, cz, in the coordinates of the scene. */
export function farGround(w: number, d: number, cx: number, cz: number, y: number, draw: (g: G) => void, k = 0.5): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = w * k;
  canvas.height = d * k;
  const g = canvas.getContext('2d')!;
  g.scale(k, k);
  g.translate(w / 2 - cx, d / 2 - cz);
  draw(g);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(cx, y, cz);
  mesh.receiveShadow = true;
  return mesh;
}

/** Lets the edges of the ground near the pitch fade into the far one. */
export function fadeEdges(mesh: THREE.Mesh, wide = 220): THREE.Mesh {
  const material = mesh.material as THREE.MeshStandardMaterial;
  const canvas = (material.map as THREE.CanvasTexture).image as HTMLCanvasElement;
  const g = canvas.getContext('2d')!;
  const { width: w, height: d } = canvas;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  for (const [x0, y0, x1, y1] of [[0, 0, wide, 0], [w, 0, w - wide, 0], [0, 0, 0, wide], [0, d, 0, d - wide]]) {
    const fade = g.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, w, d);
  }
  material.transparent = true;
  material.depthWrite = false;
  mesh.renderOrder = -3;
  return mesh;
}

export function patches(g: G, r: Random, count: number, box: number[], colors: string[], strength = 0.3): void {
  for (let i = 0; i < count; i++) patch(g, r.span(box[0], box[1]), r.span(box[2], box[3]), r.span(120, 340), colors[i % colors.length], strength);
}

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

/** What stands far away gets a painted shadow, as the real ones only reach around the table. */
export class Shade {
  private readonly spots: [number, number, number, number, number][] = [];
  add(x: number, z: number, w: number, d: number, turn = 0): void {
    this.spots.push([x, z, w, d, turn]);
  }
  /** `all` paints those near the pitch too, where the sun does not reach the ground. */
  paint(g: G, color = '20,40,30', strength = 0.34, all = false): void {
    for (const [x, z, w, d, turn] of this.spots) {
      if (!all && Math.abs(x) < 1000 && Math.abs(z) < 700) continue;
      g.save();
      g.translate(x + 14, z - 10);
      g.rotate(-turn);
      g.scale(w, d);
      const fade = g.createRadialGradient(0, 0, 0.35, 0, 0, 1);
      fade.addColorStop(0, `rgba(${color},${strength})`);
      fade.addColorStop(1, `rgba(${color},0)`);
      g.fillStyle = fade;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
  }
}

/** Builds things that turn as a whole, around a place on the ground. */
export class Spot {
  private readonly cos: number;
  private readonly sin: number;
  constructor(private readonly s: Scenery, readonly x: number, readonly z: number, readonly turn = 0, private readonly k = 1, private readonly y = 0) {
    this.cos = Math.cos(turn);
    this.sin = Math.sin(turn);
  }
  put(shape: THREE.BufferGeometry, color: string, u: number, y: number, v: number, size: [number, number, number], ry = 0, rx = 0, rz = 0): this {
    const { k } = this;
    // Turned in itself first, and then with the whole thing.
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.turn).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz))),
    );
    this.s.add(shape, color, this.x + (u * this.cos + v * this.sin) * k, this.y + y * k, this.z + (v * this.cos - u * this.sin) * k, {
      rx: e.x, ry: e.y, rz: e.z, size: [size[0] * k, size[1] * k, size[2] * k],
    });
    return this;
  }
  /** A box with its foot at y. */
  box(w: number, h: number, d: number, u: number, y: number, v: number, color: string, ry = 0, rx = 0, rz = 0): this {
    return this.put(cube, color, u, y + h / 2, v, [w, h, d], ry, rx, rz);
  }
}

export function tree(s: Scenery, shade: Shade, r: Random, x: number, z: number, size: number, greens: string[], fruit?: string): void {
  shade.add(x, z, size * 0.75, size * 0.6);
  s.add(cyl, '#8a5f3c', x, size * 0.25, z, { size: [size * 0.075, size * 0.5, size * 0.075] });
  const blobs = [[0, 0.72, 0, 0.36], [-0.24, 0.56, 0.08, 0.26], [0.25, 0.58, -0.04, 0.27], [0.03, 0.56, 0.24, 0.25], [-0.05, 0.6, -0.22, 0.26]];
  const turn = r.next() * 6;
  for (const [u, y, v, k] of blobs) {
    const [a, b] = [u * Math.cos(turn) + v * Math.sin(turn), v * Math.cos(turn) - u * Math.sin(turn)];
    s.add(globe, r.pick(greens), x + a * size, y * size, z + b * size, { size: [k * size, k * size * 0.9, k * size] });
  }
  if (!fruit) return;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    s.add(bead, fruit, x + Math.cos(a) * size * 0.4, size * (0.5 + 0.22 * (i % 3)), z + Math.sin(a) * size * 0.4, { size: [size * 0.045, size * 0.045, size * 0.045] });
  }
}

export function pine(s: Scenery, shade: Shade, r: Random, x: number, z: number, size: number, greens: string[]): void {
  shade.add(x, z, size * 0.5, size * 0.42);
  s.add(cyl, '#7a5638', x, size * 0.1, z, { size: [size * 0.05, size * 0.2, size * 0.05] });
  for (let i = 0; i < 4; i++) {
    const w = size * (0.3 - i * 0.055);
    s.add(cone, greens[i % greens.length], x, size * (0.3 + i * 0.19), z, { ry: r.next() * 6, size: [w, size * 0.32, w] });
  }
}

export function bush(s: Scenery, shade: Shade, r: Random, x: number, z: number, size: number, greens: string[]): void {
  shade.add(x, z, size * 1.8, size * 1.2);
  for (let k = 0; k < 3; k++) {
    const q = size * r.span(0.75, 1.1);
    s.add(globe, r.pick(greens), x + (k - 1) * size, q * 0.5, z + r.span(-0.3, 0.3) * size, { size: [q, q * 0.85, q] });
  }
}

/** Posts with two rails between two points. */
export function railFence(s: Scenery, a: number[], b: number[], color: string, h = 62, gap = 90): void {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const long = Math.hypot(dx, dz);
  const n = Math.max(1, Math.round(long / gap));
  const ry = -Math.atan2(dz, dx);
  for (let i = 0; i <= n; i++) s.box(11, h, 11, a[0] + (dx * i) / n, h / 2 - 2, a[1] + (dz * i) / n, color, { ry });
  for (const y of [h * 0.42, h * 0.8]) s.add(cube, color, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, { ry, size: [long, 8, 5] });
}
