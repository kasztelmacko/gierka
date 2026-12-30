import { S } from '../core/index.ts';
import { readLook } from '../net/look.ts';
import { teamAt } from '../net/seats.ts';
import { type RoomState, seatedIn } from '../net/state.ts';
import { byId, element } from './dom.ts';
import { inkOn, LOOK } from './palette.ts';
import { positionOf, POSITIONS } from './players.ts';
import { type Result, ResultCards } from './result-cards.ts';
import type { Margins, TableScene } from './scene.ts';
import { bestOf, verdict, winnerOf } from './verdict.ts';

const CUBES = 70;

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

/** The screen after a match: the players stand on the pitch with what they did. */
export class Ending {
  private readonly again = byId<HTMLButtonElement>('play-again');
  private readonly cards: ResultCards;
  private results: readonly Result[] = [];
  private onField = false;

  constructor(scene: TableScene, actions: Actions) {
    this.cards = new ResultCards(scene);
    this.again.addEventListener('click', actions.again);
    byId('end-lobby').addEventListener('click', actions.lobby);
    byId('end-leave').addEventListener('click', actions.leave);
  }

  /** Called once for each match, so whoever leaves afterwards keeps their card. */
  fill(state: RoomState, you: string, numbers: ArrayLike<number>): void {
    const { colors } = readLook(JSON.parse(state.look));
    const winner = winnerOf(numbers);
    const me = state.members.get(you)!;
    const players = seatedIn(state);
    const best = bestOf(players, winner);
    this.results = players.map((player) => ({
      place: player.seat,
      name: player.name,
      role: positionOf(player.seat, state),
      color: colors[teamAt(player.seat)],
      mine: player === me,
      won: teamAt(player.seat) === winner,
      best: player === best,
      goals: player.goals,
      stats: [
        ['own goals', String(player.ownGoals)],
        positionOf(player.seat, state) === POSITIONS[0]
          ? ['saves', String(player.saves)]
          : ['best shot', player.bestShot > 0 ? `${player.bestShot} km/h` : '-'],
        ['on the ball', `${player.ballTime}%`],
      ],
    }));
    byId('verdict').textContent = verdict(numbers, me.seat < 0 ? null : teamAt(me.seat));
    [S.score_team_1, S.score_team_2].forEach((word, team) => {
      const cube = byId(`end-score-${team}`);
      cube.dataset.block = colors[team];
      cube.style.color = inkOn(colors[team]);
      cube.querySelector('span')!.textContent = String(numbers[word]);
    });
    // The cards are only a picture.
    byId('end-players').replaceChildren(
      ...this.results.map(({ name, role, goals, stats, best }) =>
        element('li', '', [`${name}, ${role}`, `goals ${goals}`, ...stats.map((stat) => stat.join(' ')), ...(best ? ['best player'] : [])].join(', ')),
      ),
    );
    if (this.onField) this.cards.show(this.results);
  }

  /** What the menu covers of the pitch: nothing while another one is open over it. */
  get margins(): Margins {
    return { top: byId('end-top').offsetHeight, right: 0, bottom: byId('end-bottom').offsetHeight };
  }

  /** Runs whenever the page draws. */
  frame(now: number, onField: boolean): void {
    if (onField !== this.onField) {
      this.onField = onField;
      this.cards.show(onField ? this.results : []);
    }
    this.cards.frame(now);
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
