import { attackSign, I, type Team, TEAM_RODS, type TickInput } from '../../core/index.ts';
import type { InputEvent } from './queue.ts';

export interface HeldRod {
  /** 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slot: number;
  readonly label: string;
  readonly hand: 'left' | 'right';
  /** Whether mouse movement spins this rod right now. */
  readonly spinning: boolean;
}

export interface SampleContext {
  readonly team: Team;
  /** Rod rotation per mouse count, in spin input units. */
  readonly unitsPerCount: number;
}

/**
 * Turns raw input into rod commands. A scheme gets every event of a tick, then is
 * sampled once for that tick. New schemes only need an entry in schemes.ts.
 */
export interface ControlScheme {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly keys: readonly (readonly [keys: string, action: string])[];
  handle(event: InputEvent): void;
  sample(context: SampleContext, out: TickInput): void;
  held(): readonly HeldRod[];
  /** Forgets pressed keys and pending movement, but not which rods are chosen. */
  release(): void;
}

/** Collects mouse counts for one hand and hands them out as whole spin units. */
export class SpinAccumulator {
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
 * Writes one rod's command from the player's point of view: `away` slides from the
 * player (+1) or towards them (-1), and positive spin kicks towards the right.
 */
export function writeRod(
  out: TickInput,
  team: Team,
  slot: number,
  away: number,
  spin: number,
  hold: boolean,
): void {
  const sign = attackSign(team);
  const base = TEAM_RODS[team][slot] * I.size;
  out[base + I.slide] = -sign * away * 100;
  out[base + I.spin] = hold ? sign * spin : 0;
  out[base + I.hold] = hold ? 1 : 0;
}
