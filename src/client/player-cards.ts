import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PLACES, teamAt } from '../net/seats.ts';
import { calm, fall } from './motion.ts';
import { contrast, LOOK, mix } from './palette.ts';
import { POSITIONS } from './players.ts';
import { LOBBY_EYE, type TableScene, trimOf } from './scene.ts';

// The players in the lobby as cards that stand on the pitch, and the marks of the free places.
// Every place has a real button over it, so that it can be clicked and reached with the keyboard.

/** What a card shows. */
export interface Card {
  /** Of the player, wherever they stand. */
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly ready: boolean;
  readonly here: boolean;
  readonly host: boolean;
  /** Whether it is the player at this screen, whose card is lighter and cut like a gem. */
  readonly mine: boolean;
}

/** Where the places are on the pitch, in mm. No card hides another one. */
const SPOTS = [[-440, -80], [-200, 130], [450, -70], [135, 120]];

const WIDTH = 158;
const HEIGHT = 226;
/** Height of the block that the card stands on. */
const BASE = 28;
const NAME_HEIGHT = 54;
/** Everything on a card is drawn this much larger. */
const SIZE = 1.12;
/** Leans back, towards the camera above. */
const LEAN = -0.12;
const MARK_WIDTH = 200;
const MARK_DEPTH = 150;
const LEAVE_MS = 260;
/** Pixels of a picture for each mm. */
const DETAIL = 4;

/** The outline of a card: a shield with shoulders and a raised middle. */
function shield(inset: number): THREE.Shape {
  const x = WIDTH / 2 - inset;
  const top = HEIGHT - inset;
  return new THREE.Shape(
    [
      [-x + 8, inset], [x - 8, inset], [x, inset + 8], [x, top - 34], [x - 10, top - 20], [38, top - 10], [28, top],
      [-28, top], [-38, top - 10], [-x + 10, top - 20], [-x, top - 34], [-x, inset + 8],
    ].map(([px, py]) => new THREE.Vector2(px, py)),
  );
}

const bodyShape = new THREE.ExtrudeGeometry(shield(3), { depth: 12, bevelThickness: 3, bevelSize: 3, bevelSegments: 4 })
  .translate(0, 0, -15);
const faceShape = new THREE.ShapeGeometry(shield(8));
const uv = faceShape.getAttribute('uv') as THREE.BufferAttribute;
for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / WIDTH + 0.5, uv.getY(i) / HEIGHT);
/** Every card has these. The rest is its own. */
const shared: ReadonlySet<THREE.BufferGeometry> = new Set([bodyShape, faceShape]);

/** A picture that is drawn in mm from its top left corner. */
function picture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width * DETAIL, height * DETAIL];
  const g = canvas.getContext('2d')!;
  g.scale(DETAIL, DETAIL);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Text around this point, smaller if it would be wider than the limit. */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, limit: number, color: string): void {
  const font = (px: number) => (g.font = `${px}px "Jersey 25", system-ui, sans-serif`);
  font(size);
  const { width } = g.measureText(text);
  if (width > limit) font((size * limit) / width);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** The text on something flat, in the colours of the picture whatever the light. */
const flat = (width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) =>
  new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: picture(width, height, draw), transparent: true }),
  );

function solid(geometry: THREE.BufferGeometry, color: string, roughness = 0.5): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const box = (width: number, height: number, depth: number, radius: number, color: string, roughness?: number) =>
  solid(new RoundedBoxGeometry(width, height, depth, 4, radius), color, roughness);

/** What is behind the portrait. */
function drawFace(g: CanvasRenderingContext2D, color: string, { mine, host }: Card): void {
  const top = mine ? mix(color, LOOK.text, 0.12) : mix(color, LOOK.dark, 0.3);
  const back = g.createLinearGradient(0, 0, 0, HEIGHT);
  back.addColorStop(0, top);
  back.addColorStop(1, mix(color, LOOK.dark, 0.7));
  g.fillStyle = back;
  g.fillRect(0, 0, WIDTH, HEIGHT);
  const facet = (tone: string, ...points: [number, number][]) => {
    g.fillStyle = tone;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.fill();
  };
  if (mine) {
    facet(mix(color, LOOK.text, 0.35), [60, 0], [104, 0], [70, 90], [34, 62]);
    facet(mix(color, LOOK.text, 0.6), [104, 0], [158, 30], [158, 62], [70, 90]);
    facet(mix(color, LOOK.dark, 0.25), [158, 62], [158, 150], [96, 130], [70, 90]);
    facet(mix(color, LOOK.text, 0.2), [34, 62], [70, 90], [96, 130], [40, 190], [0, 150]);
  } else {
    facet(mix(color, LOOK.dark, 0.5), [158, 20], [158, 120], [30, 226], [0, 226], [0, 170]);
    facet(mix(color, LOOK.dark, 0.66), [158, 120], [158, 226], [30, 226]);
  }
  if (!host) return;
  const behind = mine ? mix(color, LOOK.text, 0.4) : top;
  write(g, 'host', WIDTH / 2, 20, 20, 60, contrast(behind, LOOK.dark) > contrast(behind, LOOK.text) ? LOOK.dark : LOOK.text);
}

/** The head and the shirt of a figure on the table. */
function portrait(color: string): THREE.Group {
  const bust = new THREE.Group();
  const belt = box(77.5, 9, 35.5, 3, trimOf(color));
  belt.position.y = 14;
  const head = solid(new THREE.SphereGeometry(25, 32, 24), color, 0.38);
  head.position.y = 62;
  bust.add(box(76, 78, 34, 13, color, 0.38), belt, head);
  return bust;
}

function build(card: Card, teamColor: string, turned: number): THREE.Group {
  const { mine, here } = card;
  // Someone who is away has no colour.
  const color = here ? teamColor : LOOK.scoreUnused;
  const frame = mine ? LOOK.light : LOOK.dark;
  const ink = mine ? LOOK.dark : LOOK.text;
  const root = new THREE.Group();

  const ready = here && card.ready;
  const tone = ready ? LOOK.second : mix(LOOK.dark, LOOK.light, 0.16);
  const base = box(WIDTH + 14, BASE, 64, 5, tone);
  base.position.y = BASE / 2;
  const state = flat(WIDTH, BASE, (g) => {
    g.fillStyle = tone;
    g.fillRect(0, 2, WIDTH, BASE - 4);
    write(g, !here ? 'away' : ready ? 'ready' : 'not ready', WIDTH / 2, BASE / 2 + 1, 24, WIDTH, ready ? LOOK.dark : LOOK.text);
  });
  state.position.set(0, BASE / 2, 32.4);
  root.add(base, state);

  const upper = new THREE.Group();
  upper.position.y = BASE - 2;
  upper.rotation.x = LEAN;
  const body = solid(bodyShape, frame, 0.4);
  const face = new THREE.Mesh(
    faceShape,
    new THREE.MeshBasicMaterial({ map: picture(WIDTH, HEIGHT, (g) => drawFace(g, color, card)) }),
  );
  face.position.z = 0.6;
  const bust = portrait(color);
  bust.scale.setScalar(1.15);
  bust.position.set(0, 86, 20);
  bust.rotation.y = turned;
  const plate = box(WIDTH + 6, NAME_HEIGHT, 18, 5, frame);
  plate.position.set(0, 38, 40);
  const text = flat(WIDTH, NAME_HEIGHT, (g) => {
    write(g, card.name, WIDTH / 2, 20, 35, WIDTH - 12, ink);
    write(g, card.role, WIDTH / 2, 42, 19, WIDTH - 12, mix(ink, frame, 0.2));
  });
  text.position.set(0, 38, 49.4);
  upper.add(body, face, bust, plate, text);
  root.add(upper);
  root.scale.setScalar(SIZE);
  return root;
}

function remove(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    if (!shared.has(part.geometry)) part.geometry.dispose();
    part.material.map?.dispose();
    part.material.dispose();
  });
  root.removeFromParent();
}

/** Turned towards the camera, but not all the way. */
const facing = ([x, z]: number[]) => Math.atan2(LOBBY_EYE.x - x, LOBBY_EYE.z - z) * 0.75;

interface Standing {
  readonly root: THREE.Group;
  /** Everything it shows, to notice a change. */
  readonly key: string;
  readonly place: number;
  /** When it started to fall onto its place. */
  readonly since: number;
}

interface Mark {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** The card that would stand there, while the pointer is over the place. */
  readonly ghost: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly button: HTMLButtonElement;
  key: string;
}

export class PlayerCards {
  private readonly root = new THREE.Group();
  private readonly standing = new Map<string, Standing>();
  private readonly leaving: { root: THREE.Object3D; since: number }[] = [];
  private readonly marks: readonly Mark[];
  private fontReady = false;

  constructor(private readonly scene: TableScene, host: HTMLElement, choose: (place: number) => void) {
    scene.add(this.root);
    this.marks = PLACES.map((place) => this.addMark(place, host, choose));
    document.fonts.load('35px "Jersey 25"').then(() => (this.fontReady = true), () => {});
  }

  private addMark(place: number, host: HTMLElement, choose: (place: number) => void): Mark {
    const [x, z] = SPOTS[place];
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(MARK_WIDTH, MARK_DEPTH),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 1.5, z);
    const ghost = new THREE.Mesh(
      bodyShape,
      new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5, roughness: 0.4 }),
    );
    ghost.position.set(x, 4, z);
    ghost.rotation.y = facing(SPOTS[place]);
    ghost.scale.setScalar(SIZE);
    this.root.add(mesh, ghost);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'place';
    button.addEventListener('click', () => choose(place));
    host.append(button);
    return { mesh, ghost, button, key: '' };
  }

  /** The card at each place, or null for a free one. Without a list the field is left alone. */
  show(cards: readonly (Card | null)[] | null, colors: readonly [string, string]): void {
    const now = performance.now();
    for (const [id, { root, place }] of this.standing) {
      if (cards?.[place]?.id === id) continue;
      this.standing.delete(id);
      this.leaving.push({ root, since: now });
    }
    this.marks.forEach((mark, place) => {
      const card = cards?.[place];
      const color = colors[teamAt(place)];
      mark.mesh.visible = cards !== null && !card;
      if (mark.mesh.visible) this.paint(mark, color, place);
      if (card) this.stand(card, place, color, now);
      mark.button.disabled = card != null && card.here && !card.mine;
      const team = `team ${teamAt(place) + 1}`;
      const state = card && (!card.here ? 'away, click to take the place' : card.ready ? 'ready' : 'not ready');
      mark.button.setAttribute('aria-label', card ? `${card.name}, ${card.role}, ${team}, ${state}` : `Free place, ${POSITIONS[place % 2]}, ${team}`);
      mark.button.title = card?.mine ? `Click your card when you are ${card.ready ? 'not ready after all' : 'ready'}` : '';
    });
  }

  private stand(card: Card, place: number, color: string, now: number): void {
    const key = JSON.stringify([card, color, this.fontReady]);
    const old = this.standing.get(card.id);
    if (old?.key === key) return;
    const root = build(card, color, teamAt(place) === 0 ? 0.22 : -0.22);
    const [x, z] = SPOTS[place];
    root.position.set(x, 0, z);
    root.rotation.y = facing(SPOTS[place]);
    this.root.add(root);
    if (old) remove(old.root);
    this.standing.set(card.id, { root, key, place, since: old?.since ?? now });
  }

  private paint(mark: Mark, color: string, place: number): void {
    const key = `${color} ${this.fontReady}`;
    if (mark.key === key) return;
    mark.key = key;
    mark.ghost.material.color.set(color);
    const { material } = mark.mesh;
    material.map?.dispose();
    material.map = picture(MARK_WIDTH, MARK_DEPTH, (g) => {
      g.beginPath();
      g.roundRect(6, 6, MARK_WIDTH - 12, MARK_DEPTH - 12, 24);
      g.globalAlpha = 0.62;
      g.fillStyle = LOOK.dark;
      g.fill();
      g.globalAlpha = 1;
      for (const [tone, width] of [[LOOK.light, 9], [color, 5]] as const) {
        g.strokeStyle = tone;
        g.lineWidth = width;
        g.stroke();
      }
      g.fillStyle = LOOK.light;
      g.beginPath();
      g.roundRect(92, 24, 16, 60, 4);
      g.roundRect(70, 46, 60, 16, 4);
      g.fill();
      write(g, POSITIONS[place % 2], MARK_WIDTH / 2, 113, 42, 170, LOOK.text);
    });
    material.needsUpdate = true;
  }

  /** Moves the cards, and keeps the buttons over the places. */
  frame(now: number): void {
    for (const { root, since } of this.standing.values()) root.position.y = fall(now - since);
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const { root, since } = this.leaving[i];
      const t = calm ? 1 : (now - since) / LEAVE_MS;
      if (t < 1) root.scale.setScalar(SIZE * (1 - t * t));
      else {
        remove(root);
        this.leaving.splice(i, 1);
      }
    }
    this.marks.forEach(({ mesh, ghost, button }, place) => {
      ghost.visible = mesh.visible && button.matches(':hover, :focus-visible');
      this.cover(button, place, !mesh.visible);
    });
  }

  private cover(button: HTMLButtonElement, place: number, card: boolean): void {
    const [x, z] = SPOTS[place];
    const corners: { x: number; y: number }[] = [];
    for (const side of [1, -1]) {
      for (const end of [0, 1]) {
        const turn = facing(SPOTS[place]);
        const half = (side * SIZE * (WIDTH + 12)) / 2;
        corners.push(
          card
            ? this.scene.onScreen(x + Math.cos(turn) * half, end * SIZE * (HEIGHT + BASE), z - Math.sin(turn) * half)
            : this.scene.onScreen(x + (side * MARK_WIDTH) / 2, 0, z + (end - 0.5) * MARK_DEPTH),
        );
      }
    }
    const [left, right] = [Math.min(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.x))];
    const [top, bottom] = [Math.min(...corners.map((c) => c.y)), Math.max(...corners.map((c) => c.y))];
    const { style } = button;
    style.translate = `${left.toFixed(1)}px ${top.toFixed(1)}px`;
    style.width = `${(right - left).toFixed(1)}px`;
    style.height = `${(bottom - top).toFixed(1)}px`;
  }
}
