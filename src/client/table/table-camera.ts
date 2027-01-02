import * as THREE from 'three';
import { attackSign, type Team, team_1 } from '../../core/index.ts';
import type { Seat } from '../../net/seats.ts';
import { eyesAbovePitch, USUAL_HEIGHT } from '../settings/player-height.ts';
import { calm, glide } from './motion.ts';

// Where the table is seen from: the place of the player, the view of the field before and after a match, and the
// flight between the two.

/** Where the goalie stands: at the defence row, far enough from the goal to see its whole line. */
const BACK_ROWS_X = 375;

/** Where the camera is before and after a match, when the players stand on the field, and what it looks at. */
export const FIELD_EYE = new THREE.Vector3(-300, 830, 1130);
const FIELD_AIM = new THREE.Vector3(0, 45, 0);
/** What it keeps in view to each side of that and above it, in mm. */
const FIELD_HALF_WIDTH = 715;
const FIELD_HALF_HEIGHT = 400;
/** From the field to the place at the table. The countdown before the first ball is longer. */
const FLIGHT_MS = 1200;
/** From the table back to the pitch, so long that the last row is in its place at first. */
const BACK_MS = 1400;

/** What the menu covers at each side of the screen, in pixels. */
export interface Margins {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export class TableCamera {
  readonly lens = new THREE.PerspectiveCamera(36, 1, 50, 6000);
  /** Height of the camera above the pitch, in mm. */
  private eyes = eyesAbovePitch(USUAL_HEIGHT);
  private team: Team = team_1;
  /** Whether the player has the front rows. */
  private inFront = true;
  /** What the menu covers while the field is shown before or after a match, or null at the table. */
  private menu: Margins | null = null;
  /** The same on its way there, so that the view does not jump. Null once the camera is at the table. */
  private margins: Margins | null = null;
  /** When the camera last set off to the table, and when it last flew back from there. */
  private leftField = -Infinity;
  private leftTable = -Infinity;
  private lastFrame = 0;

  constructor() {
    this.lens.layers.enableAll();
  }

  /** Whether the players stand on the field, and nobody is at the table. */
  get onField(): boolean {
    return this.menu !== null;
  }

  /** Whether the camera has arrived at the place of the player. */
  get atTable(): boolean {
    return this.menu === null && this.margins === null;
  }

  setHeight(height: number): void {
    this.eyes = eyesAbovePitch(height);
  }

  setSeat({ team, slots }: Seat): void {
    this.team = team;
    this.inFront = slots.includes(3);
  }

  setField(margins: Margins | null, fly: boolean): void {
    const now = performance.now();
    if (this.menu && !margins) this.leftField = now;
    else if (!this.menu && margins) {
      this.margins = margins;
      this.leftTable = fly && !calm ? now : -Infinity;
    }
    this.menu = margins;
  }

  /** How long ago the camera left the field, in ms. On the way back this runs backwards. */
  sinceField(now: number): number {
    return this.menu ? BACK_MS - (now - this.leftTable) : now - this.leftField;
  }

  /** Moves on between the field and the table. True if it has to be aimed again. */
  move(now: number): boolean {
    const passed = now - this.lastFrame;
    this.lastFrame = now;
    if (!this.margins) return false;
    if (this.menu) {
      const [from, to, share] = [this.margins, this.menu, glide(passed)];
      // It arrives for good once it is close, because the arena is drawn again whenever the camera moves.
      const between = (side: keyof Margins) => (Math.abs(to[side] - from[side]) < 0.2 ? to[side] : from[side] + (to[side] - from[side]) * share);
      this.margins = { top: between('top'), right: between('right'), bottom: between('bottom') };
    } else if (calm || this.sinceField(now) >= FLIGHT_MS) this.margins = null;
    return true;
  }

  /** Points the camera for a screen of this size. */
  aim(w: number, h: number): void {
    const { lens } = this;
    lens.aspect = w / h;
    const near = attackSign(this.team);
    // Whoever has only the back rows stands at the second one. The view is moved instead of turned, so
    // the rows still run straight up the screen, as the mouse does, and the table stays in view.
    const aside = this.inFront ? 0 : -near * BACK_ROWS_X;
    lens.position.set(aside, this.eyes, near * 800);
    lens.lookAt(aside, 0, near * 105);
    const eye = lens.position.distanceTo(new THREE.Vector3(aside, 0, near * 105));
    // Keeps the full length of the table in view on narrower windows, and the table as large on
    // the screen for every height of the player.
    const halfWidth = 886 / eye;
    const halfHeight = Math.max(halfWidth / lens.aspect, 433 / eye);
    lens.fov = (2 * Math.atan(halfHeight) * 180) / Math.PI;
    const pixelsPerMm = h / (2 * halfHeight * eye);
    lens.setViewOffset(w, h, BACK_ROWS_X * pixelsPerMm * (aside === 0 ? 0 : 1), 0, w, h);
    if (this.margins) this.viewField(this.margins, w, h);
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
  }

  /** Moves the camera from the player's place to its view of the field, or part of the way during the flight. */
  private viewField({ top, right, bottom }: Margins, w: number, h: number): void {
    const camera = this.lens;
    const flown = Math.min(1, Math.max(0, this.sinceField(performance.now()) / FLIGHT_MS));
    const t = flown * flown * (3 - 2 * flown);
    const seat = { position: camera.position.clone(), turn: camera.quaternion.clone(), fov: camera.fov, x: camera.view!.offsetX };
    // At least a part of the screen is left for the pitch, however small the window is.
    const wide = Math.max(w - right, w * 0.3);
    const high = Math.max(h - top - bottom, h * 0.35);
    const distance = FIELD_EYE.distanceTo(FIELD_AIM);
    const half = Math.max((FIELD_HALF_WIDTH * h) / wide, (FIELD_HALF_HEIGHT * h) / high) / distance;
    camera.position.copy(FIELD_EYE);
    camera.lookAt(FIELD_AIM);
    camera.position.lerp(seat.position, t);
    camera.quaternion.slerp(seat.turn, t);
    const halfAtSeat = Math.tan((seat.fov * Math.PI) / 360);
    camera.fov = (2 * Math.atan(half + (halfAtSeat - half) * t) * 180) / Math.PI;
    camera.setViewOffset(w, h, (right / 2) * (1 - t) + seat.x * t, ((bottom - top) / 2) * (1 - t), w, h);
  }
}
