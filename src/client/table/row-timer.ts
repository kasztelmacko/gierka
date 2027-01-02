import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { MENU } from '../../net/palette.ts';
import type { RowTime } from '../../net/world.ts';

/** The size of the drawing, and of the bar on the table beside a row number of size 1. */
const WIDTH = 256;
const HEIGHT = 60;
const LINE = 11;
const LONG = 1.5;
const HIGH = (LONG * HEIGHT) / WIDTH;
/** From the middle of the number to the middle of the bar. */
const BELOW = 0.47 + 0.04 + HIGH / 2;

const { warning: WARNING, shownAfter: SHOWN_AFTER } = CONFIG.rowLimit;

/** The bar under a row number that fills up while the row has the ball, and turns red shortly before the limit. */
export class RowTimer {
  readonly sprite: THREE.Sprite;
  private readonly canvas = document.createElement('canvas');
  private readonly texture = new THREE.CanvasTexture(this.canvas);
  /** What the drawing shows. */
  private drawn = '';

  constructor() {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, depthTest: false, transparent: true }));
    this.sprite.center.set(0.5, 0.5 + BELOW / HIGH);
    this.sprite.visible = false;
  }

  /** Shows the time of the row whose number is at this place, out of this many seconds. */
  show(time: RowTime | null, limit: number, label: THREE.Sprite | undefined, ink: string): void {
    this.sprite.visible = time !== null && label !== undefined && time.seconds >= SHOWN_AFTER;
    if (!this.sprite.visible) return;
    this.sprite.position.copy(label!.position);
    const size = label!.scale.x;
    this.sprite.scale.set(size * LONG, size * HIGH, 1);
    const color = time!.seconds >= limit - WARNING ? MENU.leave : MENU.second;
    this.draw(Math.round((WIDTH - 2 * LINE) * Math.min(1, time!.seconds / limit)), color, ink);
  }

  private draw(filled: number, color: string, ink: string): void {
    const look = `${filled}${color}${ink}`;
    if (look === this.drawn) return;
    this.drawn = look;
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, WIDTH, HEIGHT);
    g.fillStyle = ink;
    g.beginPath();
    g.roundRect(0, 0, WIDTH, HEIGHT, 20);
    g.fill();
    g.save();
    g.beginPath();
    g.roundRect(LINE, LINE, WIDTH - 2 * LINE, HEIGHT - 2 * LINE, 8);
    g.clip();
    g.fillStyle = MENU.light;
    g.fillRect(LINE, 0, WIDTH, HEIGHT);
    g.fillStyle = color;
    g.fillRect(LINE, 0, filled, HEIGHT);
    g.restore();
    this.texture.needsUpdate = true;
  }
}
