import {
  attackSign,
  I,
  R,
  RAD_PER_UNIT,
  RODS,
  rodBase,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
  type SimState,
  type Team,
  TEAM_RODS,
  type TickInput,
  toMm,
} from '../../core/index.ts';
import { angleToTravel, travelToAngle } from './foot-travel.ts';
import type { InputEvent } from './queue.ts';

export interface HeldRod {
  /** 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slot: number;
  /** Whether the mouse moves this rod. */
  readonly selected: boolean;
  /** The rod picked before, which moves along only while Shift is held. */
  readonly previous: boolean;
}

export interface SampleContext {
  readonly team: Team;
  /** Travel of the foot per mouse count, in mm, both along the rod and across it. */
  readonly mmPerCount: number;
  /** Current rod positions, so a slide into the end stop is not stored up. */
  readonly state: SimState;
}

const PICK = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
const SHIFT = ['ShiftLeft', 'ShiftRight'];
/** With the control button held the foot goes this share of its usual distance. */
export const FINE_SHARE = 1 / 3;

/** Mouse movement meant for one rod that the rod has not made yet, in mm. */
class Pending {
  private counts = 0;
  private mm = 0;

  add(counts: number): void {
    this.counts += counts;
  }

  /** All the distance asked for so far. */
  ask(mmPerCount: number): number {
    this.mm += this.counts * mmPerCount;
    this.counts = 0;
    return this.mm;
  }

  /** Takes off what this tick's command covers. The rest waits, so no movement is lost. */
  done(mm: number): void {
    this.mm -= mm;
  }

  clear(): void {
    this.counts = 0;
    this.mm = 0;
  }
}

const SPIN_UNIT = SPIN_INPUT_SHIFT * RAD_PER_UNIT;
const SLIDE_UNIT = SLIDE_MAX / SLIDE_INPUT_ONE;
const SPIN_LIMIT = 32767;

const wholeUnits = (exact: number, limit: number) =>
  Math.max(-limit, Math.min(limit, Math.round(exact)));

/**
 * Turns keys and mouse movement into rod commands. The rod picked last with 1 to 4
 * slides with the mouse's up and down movement and turns with its left and right
 * movement. The rod picked before keeps its place, and moves along with the picked
 * one while Shift is held. Any other rod keeps the motion it already has. Movement made
 * with the control button held counts for less, for placing the ball.
 *
 * Gets every event of a tick, then is sampled once for that tick.
 */
export class RodControls {
  private readonly pressed = new Set<string>();
  /**
   * One per rod, so that movement from before a pick or a Shift change in the same
   * tick still goes to the rods that were moving then.
   */
  private readonly spins = PICK.map(() => new Pending());
  private readonly slides = PICK.map(() => new Pending());
  private selected = 3;
  private previous = 2;

  private get together(): boolean {
    return SHIFT.some((code) => this.pressed.has(code));
  }

  handle(event: InputEvent): void {
    if (event.type === 'move') {
      const share = event.fine ? FINE_SHARE : 1;
      const slots = this.together ? [this.selected, this.previous] : [this.selected];
      for (const slot of slots) {
        this.spins[slot].add(event.dx * share);
        this.slides[slot].add(event.dy * share);
      }
      return;
    }
    if (!event.down) {
      this.pressed.delete(event.code);
      return;
    }
    this.pressed.add(event.code);
    const slot = PICK.indexOf(event.code);
    if (slot < 0 || slot === this.selected) return;
    this.previous = this.selected;
    this.selected = slot;
  }

  sample({ team, mmPerCount, state }: SampleContext, out: TickInput): void {
    // From the player's point of view: moving the mouse up slides up the screen,
    // and moving it right kicks to the right, for both teams.
    const sign = attackSign(team);
    this.spins.forEach((turning, slot) => {
      const rod = TEAM_RODS[team][slot];
      const base = rod * I.size;

      const angle = state[rodBase(rod) + R.target] * RAD_PER_UNIT;
      const travel = angleToTravel(angle);
      const turn = sign * turning.ask(mmPerCount);
      const spin = wholeUnits((travelToAngle(travel + turn) - angle) / SPIN_UNIT, SPIN_LIMIT);
      turning.done(sign * (angleToTravel(angle + spin * SPIN_UNIT) - travel));

      const sliding = this.slides[slot];
      const asked = sign * sliding.ask(mmPerCount);
      const slide = wholeUnits(asked / SLIDE_UNIT, SLIDE_INPUT_ONE);
      sliding.done(sign * slide * SLIDE_UNIT);

      const held = slot === this.selected || slot === this.previous;
      out[base + I.spin] = spin;
      out[base + I.hold] = held || spin !== 0 ? 1 : 0;
      out[base + I.slide] = slide;
      const y = toMm(state[rodBase(rod) + R.y]);
      const limit = RODS[rod].travel;
      if ((y >= limit && asked > 0) || (y <= -limit && asked < 0)) sliding.clear();
    });
  }

  held(): readonly HeldRod[] {
    return [this.selected, this.previous].map((slot) => ({
      slot,
      selected: slot === this.selected,
      previous: slot === this.previous,
    }));
  }

  /** Forgets pressed keys and pending movement, but not which rods are picked. */
  release(): void {
    this.pressed.clear();
    for (const pending of [...this.spins, ...this.slides]) pending.clear();
  }
}
