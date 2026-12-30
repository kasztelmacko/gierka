import * as THREE from 'three';
import {
  BASE, BASE_COLOR, box, cardShapes, drawBackdrop, pedestal, putAt, remove, sideOf, SPOTS, standingCard, TURNS, WIDTH, write,
} from './card-parts.ts';
import { calm, fall } from '../table/motion.ts';
import { inkOn, LOOK, mix } from '../../net/palette.ts';
import type { TableScene } from '../table/scene.ts';

/** What one player did in a match. */
export interface Result {
  readonly place: number;
  readonly name: string;
  readonly role: string;
  readonly color: string;
  /** Whether it is the player at this screen, whose card has a light frame unless they are the best. */
  readonly mine: boolean;
  readonly won: boolean;
  readonly best: boolean;
  readonly goals: number;
  /** Up to three lines of what else there is to tell, each with a name and a value. */
  readonly stats: readonly (readonly [string, string])[];
}

const HEIGHT = 318;
const SIZE = 1.16;
/** Winners stand on a higher block. */
const WINNER_BASE = 58;
/** From the top of the card down to where the stats begin. */
const STATS_TOP = 196;
/** Every goal is a cube beside the card, in stacks. */
const CUBE = 27;
const STACK = 5;
const CUBES_ASIDE = 122;
/** So far in front of the card that they stand clear of it. */
const CUBES_AHEAD = 62;
/** The cards fall once the rows are gone, one after another, and then the cubes. */
const CARDS_AFTER_MS = 1100;
const CARD_AFTER_MS = 130;
const CUBES_AFTER_MS = 750;
const CUBE_AFTER_MS = 110;

const UP = new THREE.Vector3(0, 1, 0);

const SHAPES = cardShapes(HEIGHT);

/** The picture behind the player, and the stats below the name. */
function drawFace(g: CanvasRenderingContext2D, { color, best, stats }: Result, frame: string): void {
  const back = best ? mix(LOOK.best, LOOK.dark, 0.35) : mix(color, LOOK.dark, 0.3);
  drawBackdrop(g, HEIGHT, {
    top: back,
    bottom: mix(back, LOOK.dark, 0.6),
    length: STATS_TOP,
    facets: best
      ? [LOOK.best, LOOK.text, mix(LOOK.best, LOOK.dark, 0.5), mix(LOOK.best, LOOK.dark, 0.2)]
      : [mix(back, LOOK.dark, 0.25), mix(back, LOOK.dark, 0.5)],
  });
  g.fillStyle = frame;
  g.fillRect(0, STATS_TOP, WIDTH, HEIGHT - STATS_TOP);
  const ink = inkOn(frame);
  stats.forEach(([name, value], line) => {
    const y = 236 + line * 25;
    g.textAlign = 'left';
    write(g, name, 14, y, 20, 60, mix(ink, frame, 0.25));
    g.textAlign = 'right';
    write(g, value, WIDTH - 14, y, 22, 62, ink);
  });
}

function build(result: Result, frame: string): THREE.Group {
  const { place, color, name, role, won } = result;
  const base = won ? WINNER_BASE : BASE;
  const root = new THREE.Group();
  root.add(pedestal(base, won ? LOOK.second : BASE_COLOR), standingCard(SHAPES, base, {
    place, color, name, role, frame,
    ink: inkOn(frame),
    plate: { height: 50, y: 144 },
    drawFace: (g) => drawFace(g, result, frame),
  }));
  putAt(place, root, SIZE);
  return root;
}

/** The goals of a player as cubes, first to last, beside the card and a bit in front of it. */
function buildCubes({ place, goals, color }: Result): THREE.Mesh[] {
  return Array.from({ length: goals }, (_, n) => {
    // The next stack is in front of the one before and further out, so that all cubes can be counted.
    const stack = Math.floor(n / STACK);
    const cube = box(CUBE, CUBE, CUBE, 3, color, 0.45);
    cube.position
      .set(sideOf(place) * (CUBES_ASIDE + stack * 20), CUBE / 2 + (n % STACK) * (CUBE + 1), CUBES_AHEAD + stack * (CUBE + 3))
      .applyAxisAngle(UP, TURNS[place]);
    cube.position.x += SPOTS[place].x;
    cube.position.z += SPOTS[place].z;
    cube.rotation.y = TURNS[place];
    return cube;
  });
}

/** Something that falls onto its place. */
interface Falling {
  readonly object: THREE.Object3D;
  /** Of its place, in mm. */
  readonly height: number;
  readonly since: number;
}

const falling = (object: THREE.Object3D, since: number): Falling => ({ object, height: object.position.y, since });

/** The players after a match, as cards on the pitch with a cube for every goal. */
export class ResultCards {
  private readonly root = new THREE.Group();
  private parts: Falling[] = [];

  constructor(scene: TableScene) {
    scene.add(this.root);
  }

  /** Puts these players on the pitch in place of those before, or nobody. */
  show(results: readonly Result[]): void {
    for (const { object } of this.parts) remove(object);
    const now = performance.now() + CARDS_AFTER_MS;
    this.parts = results.flatMap((result, i) => {
      const since = now + i * CARD_AFTER_MS;
      const frame = result.best ? LOOK.best : result.mine ? LOOK.light : LOOK.dark;
      return [
        falling(build(result, frame), since),
        ...buildCubes(result).map((cube, n) => falling(cube, since + CUBES_AFTER_MS + n * CUBE_AFTER_MS)),
      ];
    });
    for (const { object } of this.parts) this.root.add(object);
    this.frame(performance.now());
  }

  /** Lets everything fall onto its place. */
  frame(now: number): void {
    for (const { object, height, since } of this.parts) {
      object.visible = calm || now >= since;
      object.position.y = height + fall(now - since);
    }
  }
}
