import * as THREE from 'three';
import {
  CORNER_X,
  CORNER_Y,
  FIELD_HALF_X,
  FIELD_HALF_Y,
} from '../../core/index.ts';
import type { LOOK } from '../../net/palette.ts';
import type { ArenaLook } from './arenas/scenery.ts';

/** Rounding of the pitch markings and tiles. */
const MARK_CORNER = 26;
const TILES_X = 12;
const TILES_Y = 7;

/** The colours of an arena. */
export type Paint = typeof LOOK;

/** The floor of the pitch with its markings. */
export function pitchTexture(paint: Paint, football = false, floor?: ArenaLook['floor']): THREE.Texture {
  const scale = 2.5;
  const w = FIELD_HALF_X * 2;
  const h = FIELD_HALF_Y * 2;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const g = canvas.getContext('2d')!;
  g.scale(scale, scale);
  g.translate(w / 2, h / 2);
  g.fillStyle = paint.pitch;
  g.fillRect(-w / 2, -h / 2, w, h);

  const tileW = w / TILES_X;
  const tileH = h / TILES_Y;
  g.fillStyle = paint.pitchTile;
  for (let i = 0; i < TILES_X && !floor; i++) {
    if (football) {
      if (i % 2 === 0) g.fillRect(i * tileW - w / 2, -h / 2, tileW, h);
      continue;
    }
    for (let j = i % 2; j < TILES_Y; j += 2) {
      g.beginPath();
      g.roundRect(i * tileW - w / 2 + 2, j * tileH - h / 2 + 2, tileW - 4, tileH - 4, 14);
      g.fill();
    }
  }

  floor?.(g);

  g.fillStyle = paint.pitchCorner;
  // What the floor is made of goes on under the corners.
  if (floor) g.globalAlpha = 0.6;
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      g.beginPath();
      g.moveTo(sx * FIELD_HALF_X, sy * FIELD_HALF_Y);
      g.lineTo(sx * CORNER_X, sy * FIELD_HALF_Y);
      g.lineTo(sx * FIELD_HALF_X, sy * CORNER_Y);
      g.fill();
    }
  }

  g.globalAlpha = 1;
  g.strokeStyle = g.fillStyle = paint.lines;
  g.lineWidth = 6;
  const outline = (x: number, y: number, width: number, height: number, corner: number | number[]) => {
    g.beginPath();
    g.roundRect(x, y, width, height, corner);
    g.stroke();
  };
  const spot = (x: number, size: number) => {
    g.beginPath();
    g.roundRect(x - size / 2, -size / 2, size, size, size / 4);
    g.fill();
  };
  const edge = FIELD_HALF_X - 14;
  const side = FIELD_HALF_Y - 14;
  outline(-edge, -side, edge * 2, side * 2, MARK_CORNER);
  g.beginPath();
  g.moveTo(0, -side);
  g.lineTo(0, side);
  g.stroke();
  const arc = (x: number, half: number) => {
    g.beginPath();
    g.arc(x, 0, 88, Math.PI - half, Math.PI + half);
    g.stroke();
  };
  if (football) arc(0, Math.PI);
  else outline(-85, -85, 170, 170, MARK_CORNER * 1.6);
  spot(0, 20);
  for (const end of [1, -1]) {
    g.save();
    g.scale(end, 1);
    outline(edge - 160, -190, 160, 380, [MARK_CORNER, 0, 0, MARK_CORNER]);
    outline(edge - 70, -125, 70, 250, [MARK_CORNER, 0, 0, MARK_CORNER]);
    // The part of the circle around the spot that is outside of the box.
    if (football) arc(edge - 115, Math.acos(45 / 88));
    else outline(edge - 212, -58, 52, 116, [MARK_CORNER, 0, 0, MARK_CORNER]);
    spot(edge - 115, 12);
    g.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
