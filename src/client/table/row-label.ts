import * as THREE from 'three';
import { mix } from '../../net/palette.ts';
import { TITLE_FONT } from '../ui/fonts.ts';

/** The filling of a row number sinks in this many steps. */
export const FILL_STEPS = 16;

/** A rounded block with a number marks a rod. Only its filling is transparent, and it is as high as fill, from 0 to 1. */
export function labelTexture(text: string, color: string, ink: string, fill: number, main: boolean): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.beginPath();
  g.roundRect(10, 10, 108, 108, 22);
  g.fillStyle = color;
  g.globalAlpha = 0.35;
  g.save();
  g.clip();
  g.fillRect(10, 10 + 108 * (1 - fill), 108, 108 * fill);
  g.restore();
  g.globalAlpha = 1;
  // A light border would not show on the light table. The primary row has the darkest one.
  g.strokeStyle = main ? ink : mix(color, ink, 0.35);
  g.lineWidth = 9;
  g.stroke();
  g.fillStyle = ink;
  g.font = `92px ${TITLE_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
