import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { LOBBY_EYE, trimOf } from './scene.ts';

// What the cards that stand on the pitch are made of, in the lobby and after a match.

/** Where the places are on the pitch, in mm. No card hides another one. */
export const SPOTS = [[-440, -80], [-200, 130], [450, -70], [135, 120]];

export const WIDTH = 158;
/** Leans back, towards the camera above. */
export const LEAN = -0.12;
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

/** The body and the face of a card this high. All cards of a kind share them. */
export function cardShapes(height: number): { body: THREE.BufferGeometry; face: THREE.BufferGeometry } {
  const body = new THREE.ExtrudeGeometry(shield(height, 3), { depth: 12, bevelThickness: 3, bevelSize: 3, bevelSegments: 4 })
    .translate(0, 0, -15);
  const face = new THREE.ShapeGeometry(shield(height, 8));
  const uv = face.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / WIDTH + 0.5, uv.getY(i) / height);
  shared.add(body).add(face);
  return { body, face };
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

export function solid(geometry: THREE.BufferGeometry, color: string, roughness = 0.5): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export const box = (width: number, height: number, depth: number, radius: number, color: string, roughness?: number) =>
  solid(new RoundedBoxGeometry(width, height, depth, 4, radius), color, roughness);

/** The head and the shirt of a figure on the table. */
export function portrait(color: string): THREE.Group {
  const bust = new THREE.Group();
  const belt = box(77.5, 9, 35.5, 3, trimOf(color));
  belt.position.y = 14;
  const head = solid(new THREE.SphereGeometry(25, 32, 24), color, 0.38);
  head.position.y = 62;
  bust.add(box(76, 78, 34, 13, color, 0.38), belt, head);
  return bust;
}

export function remove(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    if (!shared.has(part.geometry)) part.geometry.dispose();
    part.material.map?.dispose();
    part.material.dispose();
  });
  root.removeFromParent();
}

/** Turned towards the camera, but not all the way. */
export const facing = ([x, z]: number[]) => Math.atan2(LOBBY_EYE.x - x, LOBBY_EYE.z - z) * 0.75;
