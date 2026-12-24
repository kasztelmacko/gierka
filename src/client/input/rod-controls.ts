import {
  attackSign,
  I,
  R,
  RODS,
  rodBase,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  type SimState,
  type Team,
  TEAM_RODS,
  type TickInput,
  toMm,
} from '../../core/index.ts';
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
  /** Rod rotation per mouse count, in spin input units. */
  readonly unitsPerCount: number;
  /** Rod slide per mouse count, in mm. */
  readonly mmPerCount: number;
  /** Current rod positions, so a slide into the end stop is not stored up. */
  readonly state: SimState;
}

const PICK = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
const SHIFT = ['ShiftLeft', 'ShiftRight'];

export const KEY_HELP = [
  ['1 2 3 4', 'pick keeper, defence, midfield, attack'],
  ['Mouse up / down', 'slide the picked rod'],
  ['Mouse left / right', 'turn the picked rod'],
  ['Shift', 'hold: the previous rod moves along'],
] as const;

/** Collects the mouse counts meant for one rod and hands them out as whole units. */
class Accumulator {
  private counts = 0;
  private remainder = 0;

  add(counts: number): void {
    this.counts += counts;
  }

  take(perCount: number, limit: number): number {
    const exact = this.counts * perCount + this.remainder;
    const whole = Math.trunc(exact);
    this.counts = 0;
    this.remainder = exact - whole;
    return Math.max(-limit, Math.min(limit, whole));
  }

  /** Distance asked for this tick, in mm, keeping what full speed cannot cover yet. */
  takeMm(mmPerCount: number, maxMm: number): number {
    this.remainder += this.counts * mmPerCount;
    this.counts = 0;
    const move = Math.max(-maxMm, Math.min(maxMm, this.remainder));
    this.remainder -= move;
    return move;
  }

  /** Drops distance still waiting, for a rod that has reached the end of its travel. */
  dropPending(): void {
    this.remainder = 0;
    this.counts = 0;
  }

  clear(): void {
    this.counts = 0;
    this.remainder = 0;
  }
}

/**
 * Turns keys and mouse movement into rod commands. The rod picked last with 1 to 4
 * slides with the mouse's up and down movement and turns with its left and right
 * movement. The rod picked before keeps its place, and moves along with the picked
 * one while Shift is held. Any other rod swings upright.
 *
 * Gets every event of a tick, then is sampled once for that tick.
 */
export class RodControls {
  private readonly pressed = new Set<string>();
  /**
   * One per rod, so that movement from before a pick or a Shift change in the same
   * tick still goes to the rods that were moving then.
   */
  private readonly spins = PICK.map(() => new Accumulator());
  private readonly slides = PICK.map(() => new Accumulator());
  private selected = 3;
  private previous = 2;
  private locked = false;

  /** Keeps the mouse on one rod and ignores the pick keys. */
  lockTo(slot: number): void {
    this.selected = slot;
    this.previous = slot;
    this.locked = true;
  }

  private get together(): boolean {
    return SHIFT.some((code) => this.pressed.has(code));
  }

  handle(event: InputEvent): void {
    if (event.type === 'move') {
      this.spins[this.selected].add(event.dx);
      this.slides[this.selected].add(event.dy);
      if (this.together) {
        this.spins[this.previous].add(event.dx);
        this.slides[this.previous].add(event.dy);
      }
      return;
    }
    if (!event.down) {
      this.pressed.delete(event.code);
      return;
    }
    this.pressed.add(event.code);
    const slot = PICK.indexOf(event.code);
    if (this.locked || slot < 0 || slot === this.selected) return;
    this.previous = this.selected;
    this.selected = slot;
  }

  sample({ team, unitsPerCount, mmPerCount, state }: SampleContext, out: TickInput): void {
    // From the player's point of view: moving the mouse up slides up the screen,
    // and moving it right kicks to the right, for both teams.
    const sign = attackSign(team);
    this.spins.forEach((accumulator, slot) => {
      const rod = TEAM_RODS[team][slot];
      const base = rod * I.size;
      const spin = accumulator.take(unitsPerCount, 32767);
      const asked = this.slides[slot].takeMm(mmPerCount, SLIDE_MAX);
      const slide = Math.max(
        -SLIDE_INPUT_ONE,
        Math.min(SLIDE_INPUT_ONE, Math.round((asked / SLIDE_MAX) * SLIDE_INPUT_ONE)),
      );
      const held = slot === this.selected || slot === this.previous;
      out[base + I.spin] = sign * spin;
      out[base + I.hold] = held || spin !== 0 ? 1 : 0;
      out[base + I.slide] = sign * slide;
      const y = toMm(state[rodBase(rod) + R.y]);
      const travel = RODS[rod].travel;
      const world = sign * asked;
      if ((y >= travel && world > 0) || (y <= -travel && world < 0)) this.slides[slot].dropPending();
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
    for (const accumulator of [...this.spins, ...this.slides]) accumulator.clear();
  }
}
