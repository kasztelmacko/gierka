import { attackSign, I, type Team, TEAM_RODS, type TickInput } from '../../core/index.ts';
import type { InputEvent } from './queue.ts';

export interface HeldRod {
  /** 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slot: number;
  /** Whether the mouse turns this rod. */
  readonly selected: boolean;
  /** The rod picked before, which moves along only while Shift is held. */
  readonly previous: boolean;
}

export interface SampleContext {
  readonly team: Team;
  /** Rod rotation per mouse count, in spin input units. */
  readonly unitsPerCount: number;
}

const PICK = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
const SHIFT = ['ShiftLeft', 'ShiftRight'];

export const KEY_HELP = [
  ['1 2 3 4', 'pick keeper, defence, midfield, attack'],
  ['W / S', 'slide the picked rod'],
  ['Mouse', 'turn the picked rod'],
  ['Shift', 'hold: the previous rod moves along'],
] as const;

/** Collects the mouse counts meant for one rod and hands them out as whole spin units. */
class SpinAccumulator {
  private counts = 0;
  private remainder = 0;

  add(counts: number): void {
    this.counts += counts;
  }

  take(unitsPerCount: number): number {
    const exact = this.counts * unitsPerCount + this.remainder;
    const whole = Math.trunc(exact);
    this.counts = 0;
    this.remainder = exact - whole;
    return Math.max(-32767, Math.min(32767, whole));
  }

  clear(): void {
    this.counts = 0;
    this.remainder = 0;
  }
}

/**
 * Turns keys and mouse movement into rod commands. The rod picked last with 1 to 4
 * slides with W and S and turns with the mouse. The rod picked before keeps its
 * angle, and moves along with the picked one while Shift is held. Any other rod
 * swings upright.
 *
 * Gets every event of a tick, then is sampled once for that tick.
 */
export class RodControls {
  private readonly pressed = new Set<string>();
  /**
   * One per rod, so that movement from before a pick or a Shift change in the same
   * tick still goes to the rods that were moving then.
   */
  private readonly spins = PICK.map(() => new SpinAccumulator());
  private selected = 3;
  private previous = 2;

  private get together(): boolean {
    return SHIFT.some((code) => this.pressed.has(code));
  }

  handle(event: InputEvent): void {
    if (event.type === 'move') {
      this.spins[this.selected].add(event.dx);
      if (this.together) this.spins[this.previous].add(event.dx);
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

  sample({ team, unitsPerCount }: SampleContext, out: TickInput): void {
    // From the player's point of view: W slides up the screen, and moving the
    // mouse right kicks to the right, for both teams.
    const sign = attackSign(team);
    const away = Number(this.pressed.has('KeyW')) - Number(this.pressed.has('KeyS'));
    const together = this.together;
    this.spins.forEach((accumulator, slot) => {
      const base = TEAM_RODS[team][slot] * I.size;
      const spin = accumulator.take(unitsPerCount);
      const held = slot === this.selected || slot === this.previous;
      const moving = slot === this.selected || (together && slot === this.previous);
      out[base + I.spin] = sign * spin;
      out[base + I.hold] = held || spin !== 0 ? 1 : 0;
      out[base + I.slide] = moving ? -sign * away * 100 : 0;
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
    for (const spin of this.spins) spin.clear();
  }
}
