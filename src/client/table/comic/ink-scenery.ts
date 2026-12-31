import * as THREE from 'three';
import type { randomFrom } from '../arenas/scenery.ts';

// The things of an arena that is drawn like a comic. They are collected into one mesh for each
// picture. Every part knows which thing it belongs to, so that printer.ts can put lines around both.

type Random = ReturnType<typeof randomFrom>;
type Triple = [number, number, number];
export interface Turn {
  rx?: number;
  ry?: number;
  rz?: number;
}

export const INK = '#1b1838';
/** Numbers from 0 to 1 that are far apart for things that come after each other. */
export const spread = (n: number): number => (n * 0.61803398875) % 1;

interface Batch {
  readonly position: number[];
  readonly normal: number[];
  readonly uv: number[];
  readonly color: number[];
  readonly ids: number[];
  readonly index: number[];
}

export class InkScenery {
  private readonly batches = new Map<THREE.Material, Batch>();
  private readonly place = new THREE.Matrix4();
  private readonly matrix = new THREE.Matrix4();
  private readonly turned = new THREE.Matrix3();
  private readonly v = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private group = 1;
  private part = 1;
  private free = true;

  constructor(readonly r: Random) {}

  /** Everything until the next call is one thing: thick lines around it, thin ones inside. */
  thing(): this {
    this.group++;
    this.free = false;
    return this;
  }

  /** Every part is a thing of its own again. */
  loose(): this {
    this.free = true;
    return this;
  }

  /** What follows is built around this place, turned and scaled. */
  at(x: number, y: number, z: number, ry = 0, size = 1): this {
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    this.place.compose(new THREE.Vector3(x, y, z), turn, new THREE.Vector3(size, size, size));
    return this;
  }

  home(): this {
    this.place.identity();
    return this;
  }

  private start(m: THREE.Material, x: number, y: number, z: number, t: Turn, size: Triple, color: string) {
    let b = this.batches.get(m);
    if (!b) this.batches.set(m, (b = { position: [], normal: [], uv: [], color: [], ids: [], index: [] }));
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0));
    this.matrix.compose(new THREE.Vector3(x, y, z), turn, new THREE.Vector3(...size)).premultiply(this.place);
    this.turned.getNormalMatrix(this.matrix);
    this.tint.set(color);
    if (this.free) this.group++;
    this.part++;
    return b;
  }

  private corner(b: Batch, p: Triple, n: Triple, u: number, w: number): void {
    const { v, tint } = this;
    v.set(...p).applyMatrix4(this.matrix);
    b.position.push(v.x, v.y, v.z);
    v.set(...n).applyMatrix3(this.turned).normalize();
    b.normal.push(v.x, v.y, v.z);
    b.uv.push(u, w);
    b.color.push(tint.r, tint.g, tint.b);
    b.ids.push(0.05 + 0.95 * spread(this.group), spread(this.part));
  }

  /** Any shape. Its picture repeats `uv` times. */
  add(m: THREE.Material, shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, size: Triple = [1, 1, 1], t: Turn = {}, uv: [number, number] = [1, 1]): this {
    const b = this.start(m, x, y, z, t, size, color);
    const first = b.position.length / 3;
    const { position: p, normal: n, uv: map } = shape.attributes;
    for (let i = 0; i < p.count; i++) {
      this.corner(b, [p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], map.getX(i) * uv[0], map.getY(i) * uv[1]);
    }
    const corners = shape.index ? shape.index.count : p.count;
    for (let i = 0; i < corners; i++) b.index.push(first + (shape.index ? shape.index.getX(i) : i));
    return this;
  }

  /** A box around x, y, z with blunt edges. Its picture is `tile` mm large and runs along the longest side. */
  box(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, color: string, t: Turn = {}, tile = 160, edge = Math.min(1.2, Math.min(w, h, d) * 0.1)): this {
    const b = this.start(m, x, y, z, t, [1, 1, 1], color);
    const half = [w / 2, h / 2, d / 2];
    const long = half.indexOf(Math.max(...half));
    const first = b.position.length / 3;
    const [ou, ov] = [this.r.next(), this.r.next()];
    const local: Triple[] = [];
    for (let a = 0; a < 3; a++) {
      const others = [0, 1, 2].filter((i) => i !== a);
      const along = others.includes(long) ? long : others[0];
      const across = others.find((i) => i !== along)!;
      for (let k = 0; k < 8; k++) {
        const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
        const p = s.map((q, i) => q * (half[i] - (i === a ? 0 : edge))) as Triple;
        local.push(p);
        this.corner(b, p, s.map((q, i) => (i === a ? q : 0)) as Triple, p[across] / tile + ou, p[along] / tile + ov);
      }
    }
    const tri = (i: number, j: number, k: number) => {
      const [p, q, s] = [i, j, k].map((c) => new THREE.Vector3(...local[c]));
      const middle = p.clone().add(q).add(s);
      const facing = q.sub(p).cross(s.sub(p)).dot(middle);
      b.index.push(first + i, first + (facing > 0 ? j : k), first + (facing > 0 ? k : j));
    };
    const quad = (i: number, j: number, k: number, l: number) => {
      tri(i, j, k);
      tri(i, k, l);
    };
    for (let a = 0; a < 3; a++) {
      const [f, g] = [0, 1, 2].filter((i) => i !== a);
      const [p, q] = [1 << f, 1 << g];
      for (const s of [0, 1 << a]) quad(a * 8 + s, a * 8 + s + p, a * 8 + s + p + q, a * 8 + s + q);
      // The edges along this axis, between the two other faces.
      for (const s of [0, p, q, p + q]) quad(f * 8 + s, f * 8 + s + (1 << a), g * 8 + s + (1 << a), g * 8 + s);
    }
    for (let k = 0; k < 8; k++) tri(k, 8 + k, 16 + k);
    return this;
  }

  /** `crooked` is how much everything leans and bends. */
  into(root: THREE.Object3D, crooked = 1): void {
    for (const [material, { position, normal, uv, color, ids, index }] of this.batches) {
      // Nothing is quite straight.
      for (let i = 0; i < position.length; i += 3) {
        const [x, y, z] = [position[i], position[i + 1], position[i + 2]];
        if (y < 2) continue;
        const bend = Math.min(1, y / 60) * 3 * crooked;
        position[i] = x + bend * Math.sin(y * 0.021 + z * 0.013 + x * 0.004);
        position[i + 1] = y + 1.6 * crooked * Math.sin(x * 0.03 + z * 0.021);
        position[i + 2] = z + bend * 0.7 * Math.sin(y * 0.018 + x * 0.017);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      g.setAttribute('ids', new THREE.Float32BufferAttribute(ids, 2));
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
}

/** A picture that is multiplied with the colour of the part. */
export function drawn(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, back = '#ffffff'): THREE.Material {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const g = canvas.getContext('2d')!;
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  g.lineCap = g.lineJoin = 'round';
  draw(g);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return new THREE.MeshLambertMaterial({ map, vertexColors: true });
}

export const flat = (): THREE.Material => new THREE.MeshLambertMaterial({ vertexColors: true });

/** A round thing with lumps, like the outline of a bush. */
export function lumpy(seed: number, lumps = 5, detail = 4, deep = 0.17): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const { position: p, normal } = g.attributes;
  const v = new THREE.Vector3();
  const points = Array.from({ length: lumps * 6 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / (lumps * 6);
    const a = i * 2.39996 + seed;
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    // Lit like a plain ball, so that the shadow on it is one calm shape.
    normal.setXYZ(i, v.x, v.y, v.z);
    const near = Math.min(...points.map((q) => q.distanceTo(v)));
    v.multiplyScalar(1 - deep + deep * Math.sqrt(Math.max(0, 1 - (near / 0.62) ** 2)) * 1.5);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** A long leaf that bends over, 1 long. */
export function blade(wide: number, bend: number): THREE.BufferGeometry {
  const [position, normal, uv, index]: number[][] = [[], [], [], []];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const w = wide * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) ** 0.8;
    for (const s of [-1, 0, 1]) {
      position.push(s * w, Math.sin(t * 1.5) * (1 - bend * t * t * 0.7) + (s ? 0 : -w * 0.35), t * t * bend);
      normal.push(s * 0.4, 0.8, 0.45);
      uv.push(s * 0.5 + 0.5, t);
    }
    const a = i * 3;
    if (i) for (const k of [0, 1]) index.push(a - 3 + k, a - 2 + k, a + 1 + k, a - 3 + k, a + 1 + k, a + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // Both sides can be seen.
  g.setIndex([...index, ...index.slice().reverse()]);
  return g;
}
