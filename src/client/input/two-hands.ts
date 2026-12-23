import type { TickInput } from '../../core/index.ts';
import type { InputEvent } from './queue.ts';
import {
  type ControlScheme,
  type HeldRod,
  type SampleContext,
  SpinAccumulator,
  writeRod,
} from './scheme.ts';

interface Hand {
  readonly side: 'left' | 'right';
  readonly label: string;
  readonly choose: readonly string[];
  readonly away: string;
  readonly towards: string;
  readonly button: number;
  readonly spin: SpinAccumulator;
  slot: number;
  gripping: boolean;
}

/** Scheme B: each hand has its own rod, slide keys and mouse button. */
export class TwoHands implements ControlScheme {
  readonly id = 'hands';
  readonly name = 'B · Two hands';
  readonly summary = 'Each hand holds one rod. A mouse button grips that hand’s rod for a flick, letting go swings it upright.';
  readonly keys = [
    ['1 2 3 4', 'left hand: keeper … attack'],
    ['Z X C V', 'right hand: keeper … attack'],
    ['W / S', 'slide left hand'],
    ['E / D', 'slide right hand'],
    ['LMB', 'hold, flick left hand'],
    ['RMB', 'hold, flick right hand'],
    ['LMB + RMB', 'flick both rods'],
  ] as const;

  private readonly pressed = new Set<string>();
  private readonly hands: readonly Hand[] = [
    {
      side: 'left',
      label: 'L',
      choose: ['Digit1', 'Digit2', 'Digit3', 'Digit4'],
      away: 'KeyW',
      towards: 'KeyS',
      button: 0,
      spin: new SpinAccumulator(),
      slot: 2,
      gripping: false,
    },
    {
      side: 'right',
      label: 'R',
      choose: ['KeyZ', 'KeyX', 'KeyC', 'KeyV'],
      away: 'KeyE',
      towards: 'KeyD',
      button: 2,
      spin: new SpinAccumulator(),
      slot: 3,
      gripping: false,
    },
  ];

  handle(event: InputEvent): void {
    if (event.type === 'move') {
      for (const hand of this.hands) if (hand.gripping) hand.spin.add(event.dx);
      return;
    }
    if (event.type === 'button') {
      for (const hand of this.hands) {
        if (hand.button !== event.button) continue;
        hand.gripping = event.down;
        hand.spin.clear();
      }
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
    });
  }

  sample({ team, unitsPerCount }: SampleContext, out: TickInput): void {
    for (const hand of this.hands) {
      const away = Number(this.pressed.has(hand.away)) - Number(this.pressed.has(hand.towards));
      writeRod(out, team, hand.slot, away, hand.spin.take(unitsPerCount), hand.gripping);
    }
  }

  held(): readonly HeldRod[] {
    return this.hands.map((hand) => ({
      slot: hand.slot,
      label: hand.label,
      hand: hand.side,
      spinning: hand.gripping,
    }));
  }

  release(): void {
    this.pressed.clear();
    for (const hand of this.hands) {
      hand.gripping = false;
      hand.spin.clear();
    }
  }
}
