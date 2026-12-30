import * as THREE from 'three';
import { box, cardShapes, facing, flat, LEAN, picture, portrait, remove, solid, SPOTS, WIDTH, write } from './card-parts.ts';
import { calm, fall } from './motion.ts';
import { inkOn, LOOK, mix } from './palette.ts';
import type { TableScene } from './scene.ts';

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
/** The block under a card. Winners stand higher. */
const BASE = 28;
const WINNER_BASE = 58;
const NAME_HEIGHT = 50;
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

const { body: bodyShape, face: faceShape } = cardShapes(HEIGHT);

function drawFace(g: CanvasRenderingContext2D, { color, best, stats }: Result, frame: string): void {
  const back = best ? mix(LOOK.best, LOOK.dark, 0.35) : mix(color, LOOK.dark, 0.3);
  const shade = g.createLinearGradient(0, 0, 0, STATS_TOP);
  shade.addColorStop(0, back);
  shade.addColorStop(1, mix(back, LOOK.dark, 0.6));
  g.fillStyle = shade;
  g.fillRect(0, 0, WIDTH, HEIGHT);
  const facet = (tone: string, ...points: [number, number][]) => {
    g.fillStyle = tone;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.fill();
  };
  if (best) {
    facet(LOOK.best, [60, 0], [104, 0], [70, 90], [34, 62]);
    facet(LOOK.text, [104, 0], [158, 30], [158, 62], [70, 90]);
    facet(mix(LOOK.best, LOOK.dark, 0.5), [158, 62], [158, 170], [96, 130], [70, 90]);
    facet(mix(LOOK.best, LOOK.dark, 0.2), [34, 62], [70, 90], [96, 130], [40, 190], [0, 150]);
  } else {
    facet(mix(back, LOOK.dark, 0.25), [158, 20], [158, 120], [30, 226], [0, 226], [0, 170]);
    facet(mix(back, LOOK.dark, 0.5), [158, 120], [158, 226], [30, 226]);
  }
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

function build(result: Result): THREE.Group {
  const { color, mine, won, best } = result;
  const frame = best ? LOOK.best : mine ? LOOK.light : LOOK.dark;
  const ink = inkOn(frame);
  const root = new THREE.Group();
  const height = won ? WINNER_BASE : BASE;
  const base = box(WIDTH + 14, height, 64, 5, won ? LOOK.second : mix(LOOK.dark, LOOK.light, 0.16));
  base.position.y = height / 2;

  const upper = new THREE.Group();
  upper.position.y = height - 2;
  upper.rotation.x = LEAN;
  const face = new THREE.Mesh(
    faceShape,
    new THREE.MeshBasicMaterial({ map: picture(WIDTH, HEIGHT, (g) => drawFace(g, result, frame)) }),
  );
  face.position.z = 0.6;
  const bust = portrait(color);
  bust.scale.setScalar(1.15);
  bust.position.set(0, 194, 20);
  bust.rotation.y = result.place < 2 ? 0.22 : -0.22;
  const plate = box(WIDTH + 6, NAME_HEIGHT, 18, 5, frame);
  plate.position.set(0, 144, 40);
  const text = flat(WIDTH, NAME_HEIGHT, (g) => {
    write(g, result.name, WIDTH / 2, 18, 32, WIDTH - 12, ink);
    write(g, result.role, WIDTH / 2, 38, 18, WIDTH - 12, mix(ink, frame, 0.2));
  });
  text.position.set(0, 144, 49.4);
  upper.add(solid(bodyShape, frame, 0.4), face, bust, plate, text);
  root.add(base, upper);
  root.scale.setScalar(SIZE);
  return root;
}

/** The players after a match, as cards on the pitch with a cube for every goal. */
export class ResultCards {
  private readonly root = new THREE.Group();
  private parts: { readonly object: THREE.Object3D; readonly height: number; readonly since: number }[] = [];

  constructor(scene: TableScene) {
    scene.add(this.root);
  }

  /** Puts these players on the pitch in place of those before, or nobody. */
  show(results: readonly Result[]): void {
    for (const { object } of this.parts) remove(object);
    const now = performance.now() + CARDS_AFTER_MS;
    this.parts = results.flatMap((result, i) => {
      const [x, z] = SPOTS[result.place];
      const card = build(result);
      card.position.set(x, 0, z);
      const turn = facing(SPOTS[result.place]);
      card.rotation.y = turn;
      const since = now + i * CARD_AFTER_MS;
      const side = result.place < 2 ? -1 : 1;
      const cubes = Array.from({ length: result.goals }, (_, n) => {
        const cube = box(CUBE, CUBE, CUBE, 3, result.color, 0.45);
        const height = CUBE / 2 + (n % STACK) * (CUBE + 1);
        // The next stack stands in front of the one before and further out, so that all cubes can be counted.
        const stack = Math.floor(n / STACK);
        cube.position.set(side * (CUBES_ASIDE + stack * 20), height, CUBES_AHEAD + stack * (CUBE + 3)).applyAxisAngle(UP, turn).add(card.position);
        cube.rotation.y = turn;
        return { object: cube, height, since: since + CUBES_AFTER_MS + n * CUBE_AFTER_MS };
      });
      return [{ object: card, height: 0, since }, ...cubes];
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
