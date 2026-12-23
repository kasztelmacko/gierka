import type { TickInput } from '../../core/index.ts';
import type { InputEvent } from './queue.ts';
import {
  type ControlScheme,
  type HeldRod,
  type SampleContext,
  SpinAccumulator,
  writeRod,
} from './scheme.ts';

const SELECT = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];

/** Scheme A: number keys grab one or more rods, which then move as one. */
export class SelectedRods implements ControlScheme {
  readonly id = 'selected';
  readonly name = 'A · Selected rods';
  readonly summary = 'Number keys grab rods. Everything you do moves all grabbed rods.';
  readonly keys = [
    ['1 2 3 4', 'grab keeper, defence, midfield, attack'],
    ['2 + 3', 'hold two keys, grab both'],
    ['W / S', 'slide away / towards you'],
    ['Mouse', 'pull left, flick right'],
    ['Space', 'let go, rod swings upright'],
  ] as const;

  private readonly pressed = new Set<string>();
  private grabbed = [3];
  private readonly spin = new SpinAccumulator();

  handle(event: InputEvent): void {
    if (event.type === 'move') this.spin.add(event.dx);
    if (event.type !== 'key') return;
    if (event.down) this.pressed.add(event.code);
    else this.pressed.delete(event.code);
    const slot = SELECT.indexOf(event.code);
    if (slot < 0) return;
    // Letting go of the last number keeps that rod in hand.
    const held = SELECT.flatMap((code, i) => (this.pressed.has(code) ? [i] : []));
    if (held.length > 0) this.grabbed = held;
  }

  sample({ team, unitsPerCount }: SampleContext, out: TickInput): void {
    const away = Number(this.pressed.has('KeyW')) - Number(this.pressed.has('KeyS'));
    const spin = this.spin.take(unitsPerCount);
    const hold = !this.pressed.has('Space');
    for (const slot of this.grabbed) writeRod(out, team, slot, away, spin, hold);
  }

  held(): readonly HeldRod[] {
    const spinning = !this.pressed.has('Space');
    return this.grabbed.map((slot) => ({
      slot,
      label: String(slot + 1),
      hand: 'right' as const,
      spinning,
    }));
  }

  release(): void {
    this.pressed.clear();
    this.spin.clear();
  }
}
