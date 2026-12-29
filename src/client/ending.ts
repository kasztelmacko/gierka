import { S, type Team, team_1, team_2 } from '../core/index.ts';
import { readLook } from '../net/look.ts';
import type { RoomState } from '../net/state.ts';
import { byId } from './dom.ts';
import { LOOK } from './palette.ts';
import { COLUMNS, StatsTable } from './stats.ts';

const CUBES = 70;

const winnerOf = (numbers: ArrayLike<number>): Team =>
  numbers[S.score_team_1] > numbers[S.score_team_2] ? team_1 : team_2;

/** The big word for a player of that team, or for someone who watches. */
export function verdict(numbers: ArrayLike<number>, team: Team | null): string {
  if (team === null) return 'Game over';
  return team === winnerOf(numbers) ? 'Victory' : 'Defeat';
}

/** Lets cubes fall over the table, many of them in the colour of the winners. */
export function rainCubes(state: RoomState, numbers: ArrayLike<number>): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const color = readLook(JSON.parse(state.look)).colors[winnerOf(numbers)];
  const colors = [color, color, LOOK.light, LOOK.second];
  for (let i = 0; i < CUBES; i++) {
    const cube = document.createElement('i');
    cube.className = 'cube';
    cube.style.left = `${Math.random() * 100}vw`;
    cube.style.setProperty('--size', `${1.2 + Math.random() * 1.6}vh`);
    cube.style.setProperty('--color', colors[i % colors.length]);
    document.body.append(cube);
    const turn = Math.random() * 360;
    const fall = cube.animate(
      [
        { transform: `translateY(0) rotate(${turn}deg)` },
        { transform: `translateY(115vh) rotate(${turn + (Math.random() - 0.5) * 540}deg)` },
      ],
      { duration: 1300 + Math.random() * 900, delay: Math.random() * 700, easing: 'ease-in' },
    );
    fall.onfinish = () => cube.remove();
  }
}

interface Actions {
  /** Another match with the same teams. */
  again(): void;
  /** Takes everyone back to the lobby. */
  lobby(): void;
  leave(): void;
}

/** The screen after a match, with the final table. */
export class Ending {
  private readonly table = new StatsTable(
    byId('screen-end'),
    COLUMNS.filter((name) => name !== 'ping'),
  );
  private readonly again = byId<HTMLButtonElement>('play-again');

  constructor(actions: Actions) {
    this.again.addEventListener('click', actions.again);
    byId('end-lobby').addEventListener('click', actions.lobby);
    byId('end-leave').addEventListener('click', actions.leave);
  }

  /** Called once for each match, so whoever leaves afterwards stays in the table. */
  fill(state: RoomState, you: string, numbers: ArrayLike<number>): void {
    this.table.fill(state, you, numbers, winnerOf(numbers));
  }

  /** Who can go on, and how. */
  update({ members, host, waiting }: RoomState, you: string): void {
    const mine = host === you;
    this.again.hidden = !mine;
    this.again.disabled = waiting;
    this.again.dataset.block = waiting ? 'dark' : 'second';
    byId('end-lobby').hidden = !mine;
    byId('end-status').textContent = !mine
      ? `${members.get(host)?.name} can start another match.`
      : waiting
        ? 'A player is missing. You can change the teams in the lobby.'
        : '';
  }
}
