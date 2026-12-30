import * as THREE from 'three';
import { PLACES, teamAt } from '../net/seats.ts';
import {
  BASE, BASE_COLOR, cardShapes, facet, flat, pedestal, picture, remove, SPOTS, standingCard, TURNS, WIDTH, write,
} from './card-parts.ts';
import { calm, fall } from './motion.ts';
import { inkOn, LOOK, mix } from './palette.ts';
import { POSITIONS } from './players.ts';
import type { TableScene } from './scene.ts';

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

const HEIGHT = 226;
/** Everything on a card is drawn this much larger. */
const SIZE = 1.12;
const MARK_WIDTH = 200;
const MARK_DEPTH = 150;
const LEAVE_MS = 260;
const SHAPES = cardShapes(HEIGHT);

/** What is behind the portrait. */
function drawFace(g: CanvasRenderingContext2D, color: string, { mine, host }: Card): void {
  const top = mine ? mix(color, LOOK.text, 0.12) : mix(color, LOOK.dark, 0.3);
  const back = g.createLinearGradient(0, 0, 0, HEIGHT);
  back.addColorStop(0, top);
  back.addColorStop(1, mix(color, LOOK.dark, 0.7));
  g.fillStyle = back;
  g.fillRect(0, 0, WIDTH, HEIGHT);
  if (mine) {
    facet(g, mix(color, LOOK.text, 0.35), [60, 0], [104, 0], [70, 90], [34, 62]);
    facet(g, mix(color, LOOK.text, 0.6), [104, 0], [158, 30], [158, 62], [70, 90]);
    facet(g, mix(color, LOOK.dark, 0.25), [158, 62], [158, 150], [96, 130], [70, 90]);
    facet(g, mix(color, LOOK.text, 0.2), [34, 62], [70, 90], [96, 130], [40, 190], [0, 150]);
  } else {
    facet(g, mix(color, LOOK.dark, 0.5), [158, 20], [158, 120], [30, 226], [0, 226], [0, 170]);
    facet(g, mix(color, LOOK.dark, 0.66), [158, 120], [158, 226], [30, 226]);
  }
  if (!host) return;
  const behind = mine ? mix(color, LOOK.text, 0.4) : top;
  write(g, 'host', WIDTH / 2, 20, 20, 60, inkOn(behind));
}

function build(card: Card, place: number, teamColor: string): THREE.Group {
  const { mine, here, name, role } = card;
  // Someone who is away has no colour.
  const color = here ? teamColor : LOOK.scoreUnused;
  const ready = here && card.ready;
  const tone = ready ? LOOK.second : BASE_COLOR;
  const state = flat(WIDTH, BASE, (g) => {
    g.fillStyle = tone;
    g.fillRect(0, 2, WIDTH, BASE - 4);
    write(g, !here ? 'away' : ready ? 'ready' : 'not ready', WIDTH / 2, BASE / 2 + 1, 24, WIDTH, ready ? LOOK.dark : LOOK.text);
  });
  state.position.set(0, BASE / 2, 32.4);

  const root = new THREE.Group();
  root.add(pedestal(BASE, tone), state, standingCard(SHAPES, BASE, {
    place, color, name, role,
    frame: mine ? LOOK.light : LOOK.dark,
    ink: mine ? LOOK.dark : LOOK.text,
    plate: { height: 54, y: 38 },
    drawFace: (g) => drawFace(g, color, card),
  }));
  root.scale.setScalar(SIZE);
  return root;
}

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
    const { x, z } = SPOTS[place];
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(MARK_WIDTH, MARK_DEPTH),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 1.5, z);
    const ghost = new THREE.Mesh(
      SHAPES.body,
      new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5, roughness: 0.4 }),
    );
    ghost.position.set(x, 4, z);
    ghost.rotation.y = TURNS[place];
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
      this.label(mark.button, place, card);
    });
  }

  /** Says what a click on the place does. */
  private label(button: HTMLButtonElement, place: number, card: Card | null | undefined): void {
    const team = `team ${teamAt(place) + 1}`;
    button.disabled = card != null && card.here && !card.mine;
    button.title = card?.mine ? `Click your card when you are ${card.ready ? 'not ready after all' : 'ready'}` : '';
    if (!card) {
      button.setAttribute('aria-label', `Free place, ${POSITIONS[place % 2]}, ${team}`);
      return;
    }
    const state = !card.here ? 'away, click to take the place' : card.ready ? 'ready' : 'not ready';
    button.setAttribute('aria-label', `${card.name}, ${card.role}, ${team}, ${state}`);
  }

  private stand(card: Card, place: number, color: string, now: number): void {
    const key = JSON.stringify([card, color, this.fontReady]);
    const old = this.standing.get(card.id);
    if (old?.key === key) return;
    const root = build(card, place, color);
    root.position.set(SPOTS[place].x, 0, SPOTS[place].z);
    root.rotation.y = TURNS[place];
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

  /** Puts the button over the card, or over the mark on the ground. */
  private cover({ style }: HTMLButtonElement, place: number, card: boolean): void {
    const { x, z } = SPOTS[place];
    const turn = TURNS[place];
    const half = (SIZE * (WIDTH + 12)) / 2;
    const corners = [-1, 1].flatMap((side) =>
      [-1, 1].map((end) =>
        card
          ? this.scene.onScreen(x + Math.cos(turn) * side * half, end < 0 ? 0 : SIZE * (HEIGHT + BASE), z - Math.sin(turn) * side * half)
          : this.scene.onScreen(x + (side * MARK_WIDTH) / 2, 0, z + (end * MARK_DEPTH) / 2),
      ),
    );
    const across = corners.map((corner) => corner.x);
    const down = corners.map((corner) => corner.y);
    const [left, top] = [Math.min(...across), Math.min(...down)];
    style.translate = `${left.toFixed(1)}px ${top.toFixed(1)}px`;
    style.width = `${(Math.max(...across) - left).toFixed(1)}px`;
    style.height = `${(Math.max(...down) - top).toFixed(1)}px`;
  }
}
