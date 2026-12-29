import { COUNT_FROM, COUNT_TICKS } from '../core/index.ts';

/** The number to show this many ticks before a new ball, or 0 for none. */
export function countAt(ticksLeft: number): number {
  const count = Math.ceil(ticksLeft / COUNT_TICKS);
  return count > COUNT_FROM ? 0 : count;
}

/** Counts 3, 2, 1 over the table until a new ball drops. */
export class Countdown {
  private shown = 0;

  constructor(private readonly element: HTMLElement) {}

  show(ticksLeft: number): void {
    const count = countAt(ticksLeft);
    if (count === this.shown) return;
    this.shown = count;
    this.element.textContent = count === 0 ? '' : String(count);
    if (count === 0) return;
    this.element.animate(
      [
        { transform: 'translate(-50%, -50%) scale(1.5)', opacity: 0 },
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
      ],
      { duration: 180, easing: 'ease-out' },
    );
  }
}
