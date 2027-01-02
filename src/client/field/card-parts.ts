import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { teamAt } from '../../net/seats.ts';
import { contrast, inkOn, MENU, mix } from '../../net/palette.ts';
import { TITLE_FONT } from '../ui/fonts.ts';
import { trimOf } from '../table/figure.ts';
import { FIELD_EYE } from '../table/table-camera.ts';

// What the cards that stand on the pitch are made of, in the lobby and after a match.

/** Where the places are on the pitch, in mm. No card hides another one. */
export const SPOTS = [
  { x: -440, z: -80 },
  { x: -200, z: 130 },
  { x: 450, z: -70 },
  { x: 135, z: 120 },
];
/** How a card there is turned: towards the camera, but not all the way. */
export const TURNS = SPOTS.map(({ x, z }) => Math.atan2(FIELD_EYE.x - x, FIELD_EYE.z - z) * 0.75);

/** The side of the pitch where a place is: -1 for the first team, and 1 for the other one. */
export const sideOf = (place: number): 1 | -1 => (teamAt(place) === 0 ? -1 : 1);

export const WIDTH = 158;
/** Height of the block that a card stands on. */
export const BASE = 28;
/** Its colour, unless there is something to celebrate. */
export const BASE_COLOR = MENU.button;
/** Leans back, towards the camera above. */
const LEAN = -0.12;
/** Pixels of a picture for each mm. */
const DETAIL = 4;

/** The outline of a card: a shield with shoulders and a raised middle. */
function shield(height: number, inset: number): THREE.Shape {
  const x = WIDTH / 2 - inset;
  const top = height - inset;
  return new THREE.Shape(
    [
      [-x + 8, inset], [x - 8, inset], [x, inset + 8], [x, top - 34], [x - 10, top - 20], [38, top - 10], [28, top],
      [-28, top], [-38, top - 10], [-x + 10, top - 20], [-x, top - 34], [-x, inset + 8],
    ].map(([px, py]) => new THREE.Vector2(px, py)),
  );
}

/** The shapes that many cards have, which stay when one of them goes. */
const shared = new Set<THREE.BufferGeometry>();

export interface CardShapes {
  readonly height: number;
  readonly body: THREE.BufferGeometry;
  readonly face: THREE.BufferGeometry;
}

/** The body and the face of a card this high. All cards of a kind share them. */
export function cardShapes(height: number): CardShapes {
  const body = new THREE.ExtrudeGeometry(shield(height, 3), { depth: 12, bevelThickness: 3, bevelSize: 3, bevelSegments: 4 })
    .translate(0, 0, -15);
  const face = new THREE.ShapeGeometry(shield(height, 8));
  const uv = face.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / WIDTH + 0.5, uv.getY(i) / height);
  shared.add(body).add(face);
  return { height, body, face };
}

/** A picture that is drawn in mm from its top left corner. */
export function picture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture {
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

/** What is behind the player on a card. */
interface Backdrop {
  readonly color: string;
  /** Whether the rays are bright, for a card that stands out. */
  readonly bright: boolean;
  /** Where the rays come from, below the top. */
  readonly middle: number;
}

/** Fills a face of this height: rays from behind the player, and printed dots that grow downwards. */
export function drawBackdrop(g: CanvasRenderingContext2D, height: number, { color, bright, middle }: Backdrop): void {
  // Someone in a dark shirt would not stand out from a dark wall.
  const [wall, ray, dot] = bright
    ? [mix(color, MENU.text, 0.5), mix(color, MENU.text, 0.78), mix(color, MENU.ink, 0.12)]
    : contrast(color, MENU.ink) < 0.2
      ? [mix(color, MENU.stick, 0.55), mix(color, MENU.stick, 0.75), mix(color, MENU.stick, 0.35)]
      : [mix(color, MENU.ink, 0.5), mix(color, MENU.ink, 0.3), mix(color, MENU.ink, 0.72)];
  g.fillStyle = wall;
  g.fillRect(0, 0, WIDTH, height);
  g.fillStyle = ray;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.1;
    g.beginPath();
    g.moveTo(WIDTH / 2, middle);
    g.lineTo(WIDTH / 2 + 400 * Math.cos(a), middle + 400 * Math.sin(a));
    g.lineTo(WIDTH / 2 + 400 * Math.cos(a + 0.23), middle + 400 * Math.sin(a + 0.23));
    g.fill();
  }
  g.fillStyle = dot;
  for (let row = 0; row * 7 < height; row++) {
    const y = row * 7;
    const size = 4.4 * Math.min(1, Math.max(0, (y - middle * 0.55) / middle));
    for (let x = (row % 2) * 4; size > 0.4 && x < WIDTH + 4; x += 8) {
      g.beginPath();
      g.arc(x, y, size, 0, 7);
      g.fill();
    }
  }
}

/** Text around this point, smaller if it would be wider than the limit, with a line around it if that has a colour. */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, limit: number, color: string, line?: string): void {
  const font = (px: number) => (g.font = `${px}px ${TITLE_FONT}`);
  font(size);
  const { width } = g.measureText(text);
  if (width > limit) font((size * limit) / width);
  if (line) {
    g.strokeStyle = line;
    g.lineWidth = size * 0.24;
    g.lineJoin = 'round';
    g.strokeText(text, x, y);
  }
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** A picture that looks the same in the sun and in the shade. */
export function printed(geometry: THREE.BufferGeometry, map: THREE.Texture): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({ map });
  material.userData.printed = true;
  return new THREE.Mesh(geometry, material);
}

export const flat = (width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) =>
  printed(new THREE.PlaneGeometry(width, height), picture(width, height, draw));

function solid(geometry: THREE.BufferGeometry, color: string, roughness = 0.5): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export const box = (width: number, height: number, depth: number, radius: number, color: string, roughness?: number) =>
  solid(new RoundedBoxGeometry(width, height, depth, 4, radius), color, roughness);

/** The block under a card. */
export function pedestal(height: number, color: string): THREE.Mesh {
  const block = box(WIDTH + 14, height, 64, 5, color);
  block.position.y = height / 2;
  return block;
}

/** A star with this many points, as thick as a coin. */
function star(points: number, size: number, sharp: number, depth: number, color: string): THREE.Mesh {
  const outline = Array.from({ length: points * 2 }, (_, i) => {
    const a = (i * Math.PI) / points + Math.PI / 2;
    const r = i % 2 ? size * sharp : size;
    return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a));
  });
  return solid(new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth, bevelEnabled: false }), color);
}

/** A sticker on the corner of a card: a tick for who is ready, and a star for the best player. */
export function sticker(kind: 'tick' | 'star', height: number): THREE.Group {
  const root = new THREE.Group();
  root.add(star(12, 30, 0.76, 7, kind === 'tick' ? MENU.ready : MENU.leave));
  if (kind === 'star') {
    const front = star(5, 17, 0.5, 5, MENU.second);
    front.position.z = 7;
    root.add(front);
  } else {
    for (const [length, x, y, turn] of [[14, -7, -2, -0.8], [27, 4.5, 2, 0.75]] as const) {
      const stroke = box(7, length, 5, 1, MENU.text);
      stroke.position.set(x, y, 9);
      stroke.rotation.z = -turn;
      root.add(stroke);
    }
  }
  root.position.set(WIDTH / 2 - 12, height - 34, 22);
  root.rotation.z = -0.15;
  return root;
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

interface CardLook {
  readonly place: number;
  /** Of the player in the picture. */
  readonly color: string;
  /** Of the card around the picture. */
  readonly frame: string;
  readonly name: string;
  readonly role: string;
  /** Height of the plate with the name and the role, and of its middle above the bottom of the card. */
  readonly plate: { readonly height: number; readonly y: number };
  /** Draws what is behind the player. */
  readonly drawFace: (g: CanvasRenderingContext2D) => void;
  readonly sticker: 'tick' | 'star' | null;
}

/** A card on a block this high, without the block. */
export function standingCard(shapes: CardShapes, base: number, look: CardLook): THREE.Group {
  const { frame, plate } = look;
  const ink = inkOn(frame);
  const face = printed(shapes.face, picture(WIDTH, shapes.height, look.drawFace));
  face.position.z = 0.6;
  const bust = portrait(look.color);
  bust.scale.setScalar(1.15);
  // It looks out from behind the plate, towards the other team.
  bust.position.set(0, plate.y + 50, 20);
  bust.rotation.y = -0.22 * sideOf(look.place);
  const sign = box(WIDTH + 6, plate.height, 18, 5, frame);
  sign.position.set(0, plate.y, 40);
  const text = flat(WIDTH - 2, plate.height - 8, (g) => {
    g.fillStyle = frame;
    g.fillRect(0, 0, WIDTH, plate.height);
    g.translate(-1, -4);
    write(g, look.name, WIDTH / 2, plate.height * 0.36, plate.height * 0.56, WIDTH - 12, ink);
    write(g, look.role, WIDTH / 2, plate.height * 0.76, plate.height * 0.31, WIDTH - 12, mix(ink, frame, 0.2));
  });
  text.position.set(0, plate.y, 49.4);
  // Put up in a hurry.
  sign.rotation.z = text.rotation.z = 0.025 * sideOf(look.place);

  const card = new THREE.Group();
  card.position.y = base - 2;
  card.rotation.x = LEAN;
  card.add(solid(shapes.body, frame, 0.4), face, bust, sign, text);
  if (look.sticker) card.add(sticker(look.sticker, shapes.height));
  return card;
}

/** Puts a card of this size on the spot of a place, turned towards the camera. */
export function putAt(place: number, root: THREE.Object3D, size: number): void {
  root.position.set(SPOTS[place].x, 0, SPOTS[place].z);
  root.rotation.y = TURNS[place];
  root.scale.setScalar(size);
}

/** Takes something off the pitch for good. */
export function remove(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    if (!shared.has(part.geometry)) part.geometry.dispose();
    part.material.map?.dispose();
    part.material.dispose();
  });
  root.removeFromParent();
}
