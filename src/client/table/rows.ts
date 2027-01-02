import * as THREE from 'three';
import {
  attackSign, BAR_R, FIELD_HALF_Y, R, RAD_PER_UNIT, RAIL_WIDTH, ROD_HEIGHT, rodBase, RODS, type Team, TEAM_RODS, team_1, toMm,
} from '../../core/index.ts';
import { ENEMY_ROW, LOOK, mix } from '../../net/palette.ts';
import { type Seat, WHOLE } from '../../net/seats.ts';
import type { RowTime } from '../../net/world.ts';
import type { HeldRod, Strength } from '../input/rod-controls.ts';
import { DEFAULT_ROW_COLORS, type RowColors } from '../settings/row-colors.ts';
import { TITLE_FONT } from '../ui/fonts.ts';
import type { Paint } from './comic/scenery.ts';
import { MARKS, MOVING, PLAY } from './comic/printer.ts';
import { addFigure, trimOf } from './figure.ts';
import { calm, fall } from './motion.ts';
import { FILL_STEPS, labelTexture } from './row-label.ts';
import { RowTimer } from './row-timer.ts';
import { colored, joinParts, roundedBox } from './shapes.ts';

// The eight rows with their players, and the numbers beside them.

/** The rows come down one after another, once the cards are gone. */
const ROWS_AFTER_MS = 250;
const ROW_AFTER_MS = 70;

interface RodView {
  readonly root: THREE.Group;
  readonly spinner: THREE.Group;
  readonly grip: THREE.MeshLambertMaterial;
  readonly plastic: THREE.MeshLambertMaterial;
  readonly trim: THREE.MeshLambertMaterial;
  readonly bar: THREE.MeshLambertMaterial;
  readonly rubber: THREE.MeshLambertMaterial;
  readonly team: Team;
  readonly label: THREE.Sprite;
}

export class Rows {
  private readonly rods: readonly RodView[];
  private readonly labels = new Map<string, THREE.Texture>();
  private readonly timer = new RowTimer();
  private team: Team = team_1;
  /** The rows that this player can pick. */
  private slots: readonly number[] = WHOLE[0].slots;
  private rowColors = DEFAULT_ROW_COLORS;
  /** The colours of the arena. */
  private ink = LOOK.dark;
  private usualBar = '';

  constructor(private readonly scene: THREE.Scene) {
    this.rods = RODS.map((_, i) => this.addRod(i));
    for (const { root } of this.rods) root.traverse((part) => part.layers.set(MOVING));
    this.timer.sprite.layers.set(MARKS);
    scene.add(this.timer.sprite);
    // The numbers are drawn again once their font has arrived.
    document.fonts.load(`92px ${TITLE_FONT}`).then(() => this.labels.clear(), () => {});
  }

  private addRod(index: number): RodView {
    const { team, x, count, spacing, travel } = RODS[index];
    const near = attackSign(team);
    const root = new THREE.Group();
    root.position.set(x, ROD_HEIGHT, 0);
    const spinner = new THREE.Group();
    root.add(spinner);

    // enter(), setTeamColors() and show() paint all of these.
    const [bar, grip, plastic, trim, rubber] = Array.from({ length: 5 }, () => colored());
    const wall = FIELD_HALF_Y + RAIL_WIDTH;
    const barEnd = wall + travel + 12;
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(BAR_R, BAR_R, barEnd * 2, 16), bar);
    barMesh.rotation.x = Math.PI / 2;
    barMesh.castShadow = true;
    spinner.add(barMesh);

    const gripMesh = roundedBox(28, 28, 110, 6, grip);
    gripMesh.position.z = near * (barEnd + 50);
    spinner.add(gripMesh);

    for (let i = 0; i < count; i++) {
      addFigure(spinner, (i - (count - 1) / 2) * spacing, plastic, trim);
    }
    const bumperSpan = ((count - 1) / 2) * spacing + 25;
    for (const side of [1, -1]) {
      const bumper = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 10, 16), rubber);
      bumper.rotation.x = Math.PI / 2;
      bumper.position.z = side * bumperSpan;
      spinner.add(bumper);
    }
    joinParts(spinner);

    const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
    // The label belongs to the rod's place at the table, so it does not slide along.
    label.position.set(x, ROD_HEIGHT + 62, near * (wall - 26));
    label.visible = false;
    label.layers.set(MARKS);
    this.scene.add(root, label);
    return { root, spinner, grip, plastic, trim, bar, rubber, team, label };
  }

  /** The players of a row are one thing. Its bar, its grip and its bumpers are others. */
  inkNumbers(): [THREE.Material, number][] {
    return this.rods.flatMap(({ plastic, trim, bar, grip, rubber }, i) => [
      ...[plastic, bar, grip, rubber].map((material, k): [THREE.Material, number] => [material, PLAY + k * 0.3 + i / 50]),
      [trim, PLAY + i / 50],
    ]);
  }

  /** Takes the colours of an arena. The bars get theirs from show(). */
  enter(paint: Paint, ink: string): void {
    for (const { rubber } of this.rods) rubber.color.set(paint.bumper);
    this.usualBar = paint.bar;
    this.ink = ink;
    this.labels.clear();
  }

  setSeat({ team, slots }: Seat): void {
    this.team = team;
    this.slots = slots;
  }

  /** Paints the two rows that this player holds, from the next show() on. */
  setRowColors(colors: RowColors): void {
    this.rowColors = colors;
  }

  /** Recolours figures, grips and trim. */
  setTeamColors(colors: readonly [string, string]): void {
    for (const view of this.rods) {
      const hex = colors[view.team];
      view.plastic.color.set(hex);
      view.grip.color.set(mix(hex, LOOK.dark, 0.22));
      view.trim.color.set(trimOf(hex));
    }
  }

  private label(text: string, color: string, fill: number, main: boolean): THREE.Texture {
    const level = Math.ceil(fill * FILL_STEPS) / FILL_STEPS;
    const key = `${text}${color}/${level}/${main}`;
    let texture = this.labels.get(key);
    if (!texture) this.labels.set(key, (texture = labelTexture(text, color, this.ink, level, main)));
    return texture;
  }

  /**
   * Numbers the rows this player can pick, with colours for the two in hand, and those the other
   * team holds, without telling which of them is the primary one. The number of each of the
   * two empties as the hand there tires. The bars of the two in hand have the colours of their numbers,
   * and nobody else sees that. Everyone sees the time of the row that has the ball, if that is limited.
   */
  show(held: readonly HeldRod[], state: ArrayLike<number>, strength: Strength, time: RowTime | null, limit: number): void {
    this.rods.forEach(({ label, team, bar }, index) => {
      const slot = TEAM_RODS[team].indexOf(index);
      const own = team === this.team;
      const inHand = state[rodBase(index) + R.held] !== 0;
      const mine = own ? held.find((h) => h.slot === slot) : undefined;
      let color = LOOK.notHeld;
      if (mine) color = this.rowColors[mine.primary ? 0 : 1];
      else if (!own && inHand) color = ENEMY_ROW;
      bar.color.set(mine ? color : this.usualBar);

      label.visible = own ? this.slots.includes(slot) : inHand;
      // The far ones look smaller.
      label.scale.setScalar(own ? 46 : 56);
      const fill = mine ? strength[mine.primary ? 'mouse' : 'keys'] : 1;
      const texture = this.label(String(slot + 1), color, fill, mine?.primary ?? false);
      if (label.material.map !== texture) {
        label.material.map = texture;
        label.material.needsUpdate = true;
      }
    });
    this.timer.show(time, limit, time ? this.rods[time.rod].label : undefined, this.ink);
  }

  /** Lets the rows come down this long after the camera has left the field. Their numbers appear at the table only. */
  drop(since: number, onField: boolean, atTable: boolean): void {
    this.rods.forEach(({ root, label }, i) => {
      const falling = since - ROWS_AFTER_MS - i * ROW_AFTER_MS;
      root.visible = falling > 0 || (calm && !onField);
      root.position.y = ROD_HEIGHT + fall(falling);
      if (!atTable) label.visible = false;
    });
    if (!atTable) this.timer.sprite.visible = false;
  }

  /** Puts the rows where they are in the match. */
  place(state: ArrayLike<number>): void {
    this.rods.forEach(({ root, spinner }, rod) => {
      const b = rodBase(rod);
      root.position.z = toMm(state[b + R.y]);
      spinner.rotation.z = state[b + R.angle] * RAD_PER_UNIT;
    });
  }
}
