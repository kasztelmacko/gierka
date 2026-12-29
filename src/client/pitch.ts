import { FIELD_HALF_Y, RODS, type Team, team_1, TEAM_RODS } from '../core/index.ts';
import { LOOK } from './palette.ts';

const part = (kind: string, block: string, rise: number): HTMLElement => {
  const element = document.createElement('i');
  element.className = kind;
  element.dataset.block = block;
  element.dataset.rise = String(rise);
  return element;
};

/**
 * The half of a team in the lobby: a small pitch with its four rows, which reach down to the
 * players that hold them. Both goals are on the outside, so team 2 stands the other way around.
 */
export class Pitch {
  private readonly bars: HTMLElement[] = [];
  /** Those of each row. */
  private readonly figures: HTMLElement[][] = [];

  constructor(host: HTMLElement, team: Team) {
    const goal = part('goal', 'dark', 3);
    goal.style.left = team === team_1 ? '0' : '100%';
    host.append(part('frame', 'light', 0), part('grass', 'pitch', 2), goal);
    TEAM_RODS[team].forEach((rod, slot) => {
      const { count, spacing } = RODS[rod];
      // The middle of each half is between its two rows, as is that of the player below.
      const across = 12 + slot * (76 / 3);
      const left = `${team === team_1 ? across : 100 - across}%`;
      const bar = part('bar', 'stick', 10);
      bar.style.left = left;
      this.bars.push(bar);
      host.append(bar);
      const row: HTMLElement[] = [];
      this.figures.push(row);
      for (let i = 0; i < count; i++) {
        const figure = part('figure', LOOK.scoreUnused, 22);
        figure.style.left = left;
        figure.style.top = `${50 + ((i - (count - 1) / 2) * spacing * 50) / FIELD_HALF_Y}%`;
        row.push(figure);
        host.append(figure);
      }
    });
  }

  /** The rows that are not listed stay grey. Without a player, nobody holds the bars. */
  show(color: string, colored: readonly number[], taken: boolean): void {
    this.figures.forEach((row, slot) => {
      for (const figure of row) figure.dataset.block = colored.includes(slot) ? color : LOOK.scoreUnused;
    });
    for (const bar of this.bars) bar.classList.toggle('held', taken);
  }
}
