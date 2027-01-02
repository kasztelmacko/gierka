import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { BALL_R, FIELD_HALF_X, FIELD_HALF_Y } from '../../core/index.ts';
import { MENU } from '../../net/palette.ts';
import type { BallHit } from '../sound/hit-finder.ts';
import { TITLE_FONT } from '../ui/fonts.ts';
import { MARKS } from './comic/printer.ts';
import { calm } from './motion.ts';

// POW! or BOOM! where a very fast shot came from. It stands behind the shot, so the ball flies away from it.

const { powFrom, boomFrom, word: LIFE } = CONFIG.marks;

/** Half its width in mm, for a player with marks of medium strength. */
const HALF_WIDTH = 62;
const HEIGHT = 60;
/** How far behind the ball its middle is, and how far from the walls it stays, in mm. */
const BEHIND = 62;
const FROM_WALL = 60;
/** It jumps out a little too large, and has its size after the second time, in seconds. At the end it fades. */
const OUT = 0.06;
const SETTLED = 0.13;
const FADE = 0.15;
const [W, H] = [512, 352];

/** The word in a burst with uneven spikes. */
function draw(text: string, burst: string, letters: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [W, H];
  const g = canvas.getContext('2d')!;
  g.translate(W / 2, H / 2);
  g.lineJoin = 'round';
  g.strokeStyle = MENU.ink;
  const spikes = 13;
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i / spikes) * Math.PI;
    const reach = i % 2 ? 0.68 : 0.88 + 0.1 * Math.sin(i * 2.3);
    g.lineTo(Math.cos(angle) * reach * (W / 2), Math.sin(angle) * reach * (H / 2));
  }
  g.closePath();
  g.fillStyle = burst;
  g.lineWidth = 16;
  g.stroke();
  g.fill();

  g.rotate(-0.12);
  g.font = `${text.length > 4 ? 140 : 158}px ${TITLE_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 24;
  g.strokeText(text, 0, 8);
  g.fillStyle = letters;
  g.fillText(text, 0, 8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class ShotWord {
  readonly mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, (2 * H) / W),
    new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }),
  );
  /** As strong as the other marks, from 0 for none to 1. */
  strength = 0;
  /** Drawn at the first shot, when the letters have long been loaded. */
  private readonly pictures = new Map<string, THREE.Texture>();
  private since = -Infinity;

  constructor() {
    this.mesh.layers.set(MARKS);
    this.mesh.visible = false;
  }

  hit({ surface, speed, after, at: [x, y], push: [px, py] }: BallHit): void {
    // A fast ball that only brushes a figure is no shot.
    if (surface !== 'row' || after < powFrom || speed < powFrom / 2 || this.strength === 0 || calm) return;
    const boom = after >= boomFrom;
    const text = boom ? 'BOOM!' : 'POW!';
    let picture = this.pictures.get(text);
    if (!picture) this.pictures.set(text, (picture = boom ? draw(text, MENU.leave, MENU.second) : draw(text, MENU.second, MENU.light)));
    this.mesh.material.map = picture;
    this.mesh.material.needsUpdate = true;
    const inside = (v: number, half: number) => Math.max(FROM_WALL - half, Math.min(half - FROM_WALL, v));
    const back = BALL_R + BEHIND * (0.6 + 0.8 * this.strength);
    this.mesh.position.set(inside(x - px * back, FIELD_HALF_X), HEIGHT, inside(y - py * back, FIELD_HALF_Y));
    this.since = performance.now();
  }

  /** To be called for each frame with the camera, which it faces. */
  follow(camera: THREE.Camera, inPlay: boolean): void {
    const age = (performance.now() - this.since) / 1000;
    const { mesh } = this;
    mesh.visible = inPlay && age < LIFE;
    if (!mesh.visible) return;
    const pop = age < OUT ? 0.4 + (0.75 * age) / OUT : Math.max(1, 1.15 - (0.15 * (age - OUT)) / (SETTLED - OUT));
    mesh.scale.setScalar(HALF_WIDTH * (0.6 + 0.8 * this.strength) * pop);
    mesh.quaternion.copy(camera.quaternion);
    mesh.material.opacity = Math.min(1, (LIFE - age) / FADE);
  }
}
