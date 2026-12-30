import { COUNT_FROM, COUNT_TICKS } from '../../core/index.ts';

/** The number to show this many ticks before a new ball, or 0 for none. */
export function countAt(ticksLeft: number): number {
  const count = Math.ceil(ticksLeft / COUNT_TICKS);
  return count > COUNT_FROM ? 0 : count;
}

/** The big text over the table: 3, 2, 1 until a new ball drops, or how the match ended. */
export class Countdown {
  private shown = '';

  constructor(private readonly element: HTMLElement) {}

  count(ticksLeft: number): void {
    this.show(String(countAt(ticksLeft) || ''));
  }

  /** True if the text is new. */
  show(text: string): boolean {
    if (text === this.shown) return false;
    this.shown = text;
    this.element.textContent = text;
    if (text === '') return true;
    this.element.animate(
      [
        { transform: 'translate(-50%, -50%) scale(1.5)', opacity: 0 },
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
      ],
      { duration: 180, easing: 'ease-out' },
    );
    return true;
  }
}
