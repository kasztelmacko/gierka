import * as THREE from 'three';
import { PLACES, teamAt } from '../../net/seats.ts';
import {
  BASE, BASE_COLOR, cardShapes, drawBackdrop, flat, pedestal, picture, putAt, remove, SPOTS, standingCard, TURNS, WIDTH, write,
} from './card-parts.ts';
import { calm, fall } from '../table/motion.ts';
import { MENU } from '../../net/palette.ts';
import { TITLE_FONT } from '../ui/fonts.ts';
import { POSITIONS } from '../ui/players.ts';
import type { TableScene } from '../table/scene.ts';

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
  /** Whether it is the player at this screen, whose card is lighter and has bright rays. */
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
  drawBackdrop(g, HEIGHT, { color, bright: mine, middle: 112 });
  if (host) write(g, 'host', WIDTH / 2, 24, 24, 60, MENU.second, MENU.ink);
}

function build(card: Card, place: number, teamColor: string): THREE.Group {
  const { mine, here, name, role } = card;
  // Someone who is away has no colour.
  const color = here ? teamColor : MENU.away;
  const ready = here && card.ready;
  const tone = ready ? MENU.second : BASE_COLOR;
  const state = flat(WIDTH, BASE - 6, (g) => {
    g.fillStyle = tone;
    g.fillRect(0, 0, WIDTH, BASE);
    write(g, !here ? 'away' : ready ? 'ready!' : 'not ready', WIDTH / 2, BASE / 2 - 2, 21, WIDTH, ready ? MENU.ink : MENU.text);
  });
  state.position.set(0, BASE / 2, 32.4);

  const root = new THREE.Group();
  root.add(pedestal(BASE, tone), state, standingCard(SHAPES, BASE, {
    place, color, name, role,
    frame: mine ? MENU.light : MENU.dark,
    sticker: ready ? 'tick' : null,
    plate: { height: 64, y: 40 },
    drawFace: (g) => drawFace(g, color, card),
  }));
  putAt(place, root, SIZE);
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
    document.fonts.load(`35px ${TITLE_FONT}`).then(() => (this.fontReady = true), () => {});
  }

  private addMark(place: number, host: HTMLElement, choose: (place: number) => void): Mark {
    const { x, z } = SPOTS[place];
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(MARK_WIDTH, MARK_DEPTH),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 1.5, z);
    // Until the field is shown.
    mesh.visible = false;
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
      const frame = () => {
        g.beginPath();
        for (const [x, y] of [[12, 16], [MARK_WIDTH - 9, 10], [MARK_WIDTH - 13, MARK_DEPTH - 9], [8, MARK_DEPTH - 14]]) g.lineTo(x, y);
        g.closePath();
      };
      g.lineJoin = 'round';
      frame();
      g.globalAlpha = 0.6;
      g.fillStyle = MENU.dark;
      g.fill();
      g.globalAlpha = 1;
      for (const [tone, width] of [[MENU.ink, 17], [MENU.light, 11], [color, 6]] as const) {
        g.strokeStyle = tone;
        g.lineWidth = width;
        g.stroke();
      }
      // A plus.
      for (const [tone, width] of [[MENU.ink, 27], [MENU.second, 16]] as const) {
        g.strokeStyle = tone;
        g.lineWidth = width;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(MARK_WIDTH / 2, 32);
        g.lineTo(MARK_WIDTH / 2 + 1, 76);
        g.moveTo(MARK_WIDTH / 2 - 22, 55);
        g.lineTo(MARK_WIDTH / 2 + 22, 53);
        g.stroke();
      }
      write(g, POSITIONS[place % 2], MARK_WIDTH / 2, 111, 40, 170, MENU.text, MENU.ink);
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
