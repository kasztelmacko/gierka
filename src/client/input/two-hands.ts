import { attackSign, I, type Team, TEAM_RODS, type TickInput } from '../../core/index.ts';
import type { InputEvent } from './queue.ts';

export interface HeldRod {
  /** 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slot: number;
  readonly label: string;
  readonly hand: 'left' | 'right';
  /** Whether the mouse turns this rod. True for exactly one held rod. */
  readonly selected: boolean;
}

export interface SampleContext {
  readonly team: Team;
  /** Rod rotation per mouse count, in spin input units. */
  readonly unitsPerCount: number;
}

interface Hand {
  readonly side: 'left' | 'right';
  readonly label: string;
  readonly choose: readonly string[];
  readonly away: string;
  readonly towards: string;
  slot: number;
}

export const KEY_HELP = [
  ['1 2 3 4', 'left hand: keeper … attack'],
  ['Z X C V', 'right hand: keeper … attack'],
  ['W / S', 'slide left hand'],
  ['E / D', 'slide right hand'],
  ['Mouse', 'turn the glowing rod'],
  ['Last rod key', 'picks the glowing rod'],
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
 * Turns keys and mouse movement into rod commands. Each hand holds one rod and
 * slides it with its own keys. The mouse turns the selected rod, which is the one
 * whose key was pressed last. The other held rod keeps its angle, so it can stay
 * lifted out of the way; a rod in neither hand swings upright.
 *
 * Gets every event of a tick, then is sampled once for that tick.
 */
export class TwoHands {
  private readonly pressed = new Set<string>();
  private readonly hands: readonly [Hand, Hand] = [
    {
      side: 'left',
      label: 'L',
      choose: ['Digit1', 'Digit2', 'Digit3', 'Digit4'],
      away: 'KeyW',
      towards: 'KeyS',
      slot: 2,
    },
    {
      side: 'right',
      label: 'R',
      choose: ['KeyZ', 'KeyX', 'KeyC', 'KeyV'],
      away: 'KeyE',
      towards: 'KeyD',
      slot: 3,
    },
  ];
  /**
   * One per rod, so that movement from before a key press in the same tick still
   * goes to the rod that was selected then.
   */
  private readonly spins = TEAM_RODS[0].map(() => new SpinAccumulator());
  private selected = this.hands[1].slot;

  handle(event: InputEvent): void {
    if (event.type === 'move') {
      this.spins[this.selected].add(event.dx);
      return;
    }
    if (!event.down) {
      this.pressed.delete(event.code);
      return;
    }
    this.pressed.add(event.code);
    this.hands.forEach((hand, i) => {
      const slot = hand.choose.indexOf(event.code);
      if (slot < 0) return;
      // Two hands cannot share a rod, so taking the other hand's rod swaps them.
      const other = this.hands[1 - i];
      if (other.slot === slot) other.slot = hand.slot;
      hand.slot = slot;
      this.selected = slot;
    });
  }

  sample({ team, unitsPerCount }: SampleContext, out: TickInput): void {
    // From the player's point of view: away from them slides up the screen, and
    // moving the mouse right kicks to the right, for both teams.
    const sign = attackSign(team);
    this.spins.forEach((accumulator, slot) => {
      const base = TEAM_RODS[team][slot] * I.size;
      const spin = accumulator.take(unitsPerCount);
      const hand = this.hands.find((h) => h.slot === slot);
      out[base + I.spin] = sign * spin;
      out[base + I.hold] = hand || spin !== 0 ? 1 : 0;
      if (!hand) return;
      const away = Number(this.pressed.has(hand.away)) - Number(this.pressed.has(hand.towards));
      out[base + I.slide] = -sign * away * 100;
    });
  }

  held(): readonly HeldRod[] {
    return this.hands.map(({ slot, label, side }) => ({
      slot,
      label,
      hand: side,
      selected: slot === this.selected,
    }));
  }

  /** Forgets pressed keys and pending movement, but not which rods are held and selected. */
  release(): void {
    this.pressed.clear();
    for (const spin of this.spins) spin.clear();
  }
}
