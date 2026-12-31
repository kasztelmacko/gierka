import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { LOOK } from '../../../net/palette.ts';

/** What an arena looks like, apart from what every arena has: the pitch, the rows and the score. */
export interface ArenaLook {
  /** Colours of the shared parts that differ from the usual ones. */
  readonly paint: Partial<typeof LOOK>;
  /** The numbers of the rows. */
  readonly ink: string;
  readonly sky: string;
  /** What is far away fades into the sky. */
  readonly haze?: boolean;
  /** Light from below. */
  readonly bounce: string;
  readonly sun: string;
  /** Straight mown stripes and round markings, as on a football pitch. */
  readonly football?: boolean;
  /** Paints the pitch in place of its tiles, in mm from its middle. */
  readonly floor?: (g: CanvasRenderingContext2D) => void;
  /** Drawn like a comic by comic/printer.ts, with lines in this colour far away. The haze is the sky. */
  readonly comic?: {
    readonly farInk: string;
    readonly night?: Night;
    /** How far away the haze begins, and where it is thick. */
    readonly air?: readonly [number, number];
    /** How far from the middle things throw shadows, to each side and to the front and back. */
    readonly reach?: readonly [number, number];
  };
  build(): ArenaScenery;
}

/** At night what shines has a halo, and what is below fades into the colour of the streets. */
interface Night {
  readonly low: string;
  /** The height where that starts, and where nothing else is left. */
  readonly deep: readonly [number, number];
}

export interface ArenaScenery {
  readonly root: THREE.Group;
  /**
   * Shows a goal at that end, 1 or -1, that many seconds after it. Between goals nothing moves,
   * so that the ball is the only thing to follow.
   */
  celebrate(end: number, since: number): void;
}

/** The effects of a goal are over when the ball comes back. */
export const GOAL_SECONDS = 1.5;

/** How strong the effect of a goal is, 0 to 1. */
export const cheerAt = (since: number): number =>
  since < 0 || since >= GOAL_SECONDS ? 0 : Math.min(1, since * 6, (GOAL_SECONDS - since) / 0.5);

/** The table is drawn first, then the outline of the ball where the table hides it. Walls count as table. */
export const WALL_ORDER = -2;

/** Numbers that look random but are the same each time, so an arena never changes. */
export function randomFrom(seed: number) {
  let last = seed;
  const next = () => ((last = (last * 16807) % 2147483647) - 1) / 2147483646;
  return {
    next,
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
    span: (a: number, b: number) => a + next() * (b - a),
  };
}

/** A muted pitch in another colour, as bright as the usual one, so the ball and rows stay easy to see. */
export function pitchPaint(pitch: string, pitchTile: string, pitchCorner: string) {
  return { pitch, pitchTile, pitchCorner };
}

const SURFACES = {
  plain: { roughness: 0.75 },
} as const;
type Surface = keyof typeof SURFACES;

export const surface = (kind: Surface, color = '#ffffff') =>
  new THREE.MeshStandardMaterial({ ...SURFACES[kind], color });

interface Place {
  rx?: number;
  ry?: number;
  rz?: number;
  /** Size of the shape along its own axes. */
  size?: readonly [number, number, number];
  surface?: Surface;
}

interface Batch {
  readonly surface: Surface;
  readonly position: number[];
  readonly normal: number[];
  readonly color: number[];
  readonly index: number[];
}

/**
 * Collects everything in an arena that stands still, and draws it in one piece for each kind of
 * surface. Hundreds of separate meshes would slow the game down.
 */
export class Scenery {
  private readonly batches = new Map<Surface, Batch>();
  private readonly boxes = new Map<string, THREE.BufferGeometry>();
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Matrix3();
  private readonly at = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  /** `soft` rounds the edges of its boxes much more. */
  constructor(private readonly soft = false) {}

  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, place: Place = {}): void {
    const { rx = 0, ry = 0, rz = 0, size = [1, 1, 1], surface: kind = 'plain' } = place;
    let batch = this.batches.get(kind);
    if (!batch) this.batches.set(kind, (batch = { surface: kind, position: [], normal: [], color: [], index: [] }));
    const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    this.matrix.compose(this.at.set(x, y, z), spin, new THREE.Vector3(...size));
    this.turn.getNormalMatrix(this.matrix);
    const { position, normal } = shape.attributes;
    const first = batch.position.length / 3;
    this.tint.set(color);
    for (let i = 0; i < position.count; i++) {
      this.at.fromBufferAttribute(position, i).applyMatrix4(this.matrix);
      batch.position.push(this.at.x, this.at.y, this.at.z);
      this.at.fromBufferAttribute(normal, i).applyNormalMatrix(this.turn);
      batch.normal.push(this.at.x, this.at.y, this.at.z);
      batch.color.push(this.tint.r, this.tint.g, this.tint.b);
    }
    const { index } = shape;
    const corners = index ? index.count : position.count;
    for (let i = 0; i < corners; i++) batch.index.push(first + (index ? index.getX(i) : i));
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, place?: Place): void {
    const key = [w, h, d].join();
    let shape = this.boxes.get(key);
    if (!shape) {
      const radius = Math.min(w, h, d) * (this.soft ? 0.4 : 0.14);
      this.boxes.set(key, (shape = new RoundedBoxGeometry(w, h, d, this.soft ? 4 : 1, radius)));
    }
    this.add(shape, color, x, y, z, place);
  }

  into(root: THREE.Group, order = 0): void {
    for (const { surface: kind, position, normal, color, index } of this.batches.values()) {
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      shape.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      shape.setIndex(index);
      const material = surface(kind);
      material.vertexColors = true;
      const mesh = new THREE.Mesh(shape, material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.renderOrder = order;
      root.add(mesh);
    }
    for (const shape of this.boxes.values()) shape.dispose();
  }
}

/** Many small things of one shape that move. `put` places one of them; size 0 hides it. */
export class Swarm {
  readonly mesh: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();
  private readonly size = new THREE.Vector3();

  constructor(shape: THREE.BufferGeometry, colors: readonly string[], material: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(shape, material, colors.length);
    colors.forEach((color, i) => this.mesh.setColorAt(i, new THREE.Color(color)));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.visible = false;
  }

  put(i: number, x: number, y: number, z: number, size: number, turn = 0): void {
    this.turn.setFromEuler(this.angles.set(turn, turn, 0));
    this.matrix.compose(this.at.set(x, y, z), this.turn, this.size.setScalar(Math.max(size, 1e-4)));
    this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The ground around the pitch, painted on a canvas with the middle of the pitch at 0, 0. */
export function groundMesh(w: number, d: number, middle: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = d;
  const g = canvas.getContext('2d')!;
  g.translate(w / 2, d / 2 - middle);
  draw(g);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, -1.5, middle);
  mesh.receiveShadow = true;
  return mesh;
}

/** A soft round patch of colour, given as "r,g,b". */
export function patch(g: CanvasRenderingContext2D, x: number, z: number, size: number, color: string, strength: number): void {
  const fade = g.createRadialGradient(x, z, 0, x, z, size);
  fade.addColorStop(0, `rgba(${color},${strength})`);
  fade.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = fade;
  g.fillRect(x - size, z - size, size * 2, size * 2);
}

/** A surface that shows its own colour in any light, for the inside of a goal. */
export function glowing(w: number, h: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial());
}
