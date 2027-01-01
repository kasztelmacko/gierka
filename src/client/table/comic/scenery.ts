import * as THREE from 'three';

/** The colours of the parts that every arena has. */
export interface Paint {
  readonly pitch: string;
  readonly pitchCorner: string;
  readonly lines: string;
  readonly bar: string;
  readonly bumper: string;
  readonly scoreUnused: string;
  /** The rim of a ball behind the wall. The usual one is dark. */
  readonly hiddenBall?: string;
}

/** What an arena looks like, apart from what every arena has: the pitch, the rows and the score. */
export interface ArenaLook {
  readonly paint: Paint;
  /** The numbers of the rows. */
  readonly ink: string;
  readonly sky: string;
  /** Light from below. */
  readonly bounce: string;
  /** Round markings, as on a football pitch. */
  readonly football?: boolean;
  /** Paints the pitch under its markings, in mm from its middle. */
  readonly floor: (g: CanvasRenderingContext2D) => void;
  /** Drawn like a comic by comic/printer.ts, with lines in this colour far away. The haze is the sky. */
  readonly comic: {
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
  /** What moves at a goal. Meanwhile it is drawn in every frame, and the rest of the arena is not. */
  readonly moving: readonly THREE.Object3D[];
  /** What stays in its place at a goal but changes its colour. */
  readonly changing: readonly THREE.Object3D[];
  /**
   * Shows a goal at that end, 1 or -1, that many seconds after it. Between goals nothing moves,
   * so that the ball is the only thing to follow. It may only touch what is in the two lists.
   */
  celebrate(end: number, since: number): void;
  /** How much brighter all lights are that many seconds after a goal, where they flash. */
  flash?(since: number): number;
}

/** The effects of a goal are over when the ball comes back. */
export const GOAL_SECONDS = 1.5;

/** How strong the effect of a goal is, 0 to 1. */
export const cheerAt = (since: number): number =>
  since < 0 || since >= GOAL_SECONDS ? 0 : Math.min(1, since * 6, (GOAL_SECONDS - since) / 0.5);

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

/** For what flies around after a goal. */
export const surface = () => new THREE.MeshLambertMaterial();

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

/** A surface that shows its own colour in any light, for the inside of a goal. */
export function glowing(w: number, h: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial());
}
