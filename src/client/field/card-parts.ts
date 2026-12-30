import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { teamAt } from '../../net/seats.ts';
import { LOOK, mix } from '../../net/palette.ts';
import { trimOf } from '../table/figure.ts';
import { FIELD_EYE } from '../table/scene.ts';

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
export const BASE_COLOR = mix(LOOK.dark, LOOK.light, 0.16);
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

/** Fills the shape between these points. */
function facet(g: CanvasRenderingContext2D, color: string, ...points: [number, number][]): void {
  g.fillStyle = color;
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.fill();
}

/** What is behind the player on a card. */
interface Backdrop {
  /** The colours at the top and at this distance from it, with a smooth change between them. */
  readonly top: string;
  readonly bottom: string;
  readonly length: number;
  /** Four colours cut it like a gem. Two only put a shadow across it. */
  readonly facets: readonly [string, string, string, string] | readonly [string, string];
}

/** Fills a face of this height. */
export function drawBackdrop(g: CanvasRenderingContext2D, height: number, { top, bottom, length, facets }: Backdrop): void {
  const shade = g.createLinearGradient(0, 0, 0, length);
  shade.addColorStop(0, top);
  shade.addColorStop(1, bottom);
  g.fillStyle = shade;
  g.fillRect(0, 0, WIDTH, height);
  if (facets.length === 4) {
    facet(g, facets[0], [60, 0], [104, 0], [70, 90], [34, 62]);
    facet(g, facets[1], [104, 0], [158, 30], [158, 62], [70, 90]);
    facet(g, facets[2], [158, 62], [158, 150], [96, 130], [70, 90]);
    facet(g, facets[3], [34, 62], [70, 90], [96, 130], [40, 190], [0, 150]);
  } else {
    facet(g, facets[0], [158, 20], [158, 120], [30, 226], [0, 226], [0, 170]);
    facet(g, facets[1], [158, 120], [158, 226], [30, 226]);
  }
}

/** Text around this point, smaller if it would be wider than the limit. */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, limit: number, color: string): void {
  const font = (px: number) => (g.font = `${px}px "Jersey 25", system-ui, sans-serif`);
  font(size);
  const { width } = g.measureText(text);
  if (width > limit) font((size * limit) / width);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** The text on something flat, in the colours of the picture whatever the light. */
export const flat = (width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) =>
  new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: picture(width, height, draw), transparent: true }),
  );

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
  /** Of the card around the picture, and of the text on it. */
  readonly frame: string;
  readonly ink: string;
  readonly name: string;
  readonly role: string;
  /** Height of the plate with the name and the role, and of its middle above the bottom of the card. */
  readonly plate: { readonly height: number; readonly y: number };
  /** Draws what is behind the player. */
  readonly drawFace: (g: CanvasRenderingContext2D) => void;
}

/** A card on a block this high, without the block. */
export function standingCard(shapes: CardShapes, base: number, look: CardLook): THREE.Group {
  const { frame, ink, plate } = look;
  const face = new THREE.Mesh(
    shapes.face,
    new THREE.MeshBasicMaterial({ map: picture(WIDTH, shapes.height, look.drawFace) }),
  );
  face.position.z = 0.6;
  const bust = portrait(look.color);
  bust.scale.setScalar(1.15);
  // It looks out from behind the plate, towards the other team.
  bust.position.set(0, plate.y + 50, 20);
  bust.rotation.y = -0.22 * sideOf(look.place);
  const sign = box(WIDTH + 6, plate.height, 18, 5, frame);
  sign.position.set(0, plate.y, 40);
  const text = flat(WIDTH, plate.height, (g) => {
    write(g, look.name, WIDTH / 2, plate.height * 0.37, plate.height * 0.64, WIDTH - 12, ink);
    write(g, look.role, WIDTH / 2, plate.height * 0.77, plate.height * 0.355, WIDTH - 12, mix(ink, frame, 0.2));
  });
  text.position.set(0, plate.y, 49.4);

  const card = new THREE.Group();
  card.position.y = base - 2;
  card.rotation.x = LEAN;
  card.add(solid(shapes.body, frame, 0.4), face, bust, sign, text);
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
