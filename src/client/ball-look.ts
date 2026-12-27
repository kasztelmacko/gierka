import * as THREE from 'three';
import { PALETTE } from './palette.ts';
import type { BallLook } from './settings.ts';

// The ball is a cube blown up to a sphere, so a design is one square that is drawn on all six sides.

const SIZE = 512;
/** Only some designs use the colour, which the player picks. */
type Draw = (g: CanvasRenderingContext2D, color: string) => void;

const { vanilla, teal } = PALETTE;

function block(g: CanvasRenderingContext2D, color: string, x: number, y: number, size: number, corner: number): void {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, size, size, corner);
  g.fill();
}

/** Two by two blocks on a side with gaps between them. */
function tiles(g: CanvasRenderingContext2D, colors: readonly string[]): void {
  const half = SIZE / 2;
  const gap = 13;
  colors.forEach((color, i) => {
    block(g, color, (i % 2) * half + gap, Math.floor(i / 2) * half + gap, half - gap * 2, 58);
  });
}

function fill(g: CanvasRenderingContext2D, color: string): void {
  g.fillStyle = color;
  g.fillRect(0, 0, SIZE, SIZE);
}

const DESIGNS: Record<BallLook, Draw> = {
  /** Light blocks with dark gaps. */
  blocks: (g) => {
    fill(g, teal);
    tiles(g, [vanilla, vanilla, vanilla, vanilla]);
  },
  /** One coloured block on each side. */
  dice: (g, color) => {
    fill(g, vanilla);
    block(g, color, SIZE * 0.25, SIZE * 0.25, SIZE * 0.5, 62);
  },
  /** Light and dark blocks in turn. */
  checkers: (g) => {
    fill(g, vanilla);
    tiles(g, [teal, vanilla, vanilla, teal]);
  },
  /** Dark blocks joined by seams. */
  football: (g) => {
    fill(g, vanilla);
    g.fillStyle = teal;
    g.fillRect(SIZE / 2 - 9, 0, 18, SIZE);
    g.fillRect(0, SIZE / 2 - 9, SIZE, 18);
    block(g, teal, SIZE * 0.29, SIZE * 0.29, SIZE * 0.42, 54);
  },
  plain: fill,
};

export function ballTexture(look: BallLook, color: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  DESIGNS[look](canvas.getContext('2d')!, color);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function ballGeometry(radius: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(2, 2, 2, 12, 12, 12);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const p = new THREE.Vector3();
  // Even angles instead of even distances, so that blocks near the corners stay as large.
  const even = (v: number) => Math.tan((v * Math.PI) / 4);
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    p.set(even(p.x), even(p.y), even(p.z)).normalize();
    normal.setXYZ(i, p.x, p.y, p.z);
    p.multiplyScalar(radius);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  return geometry;
}
