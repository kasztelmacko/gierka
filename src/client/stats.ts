import { S } from '../core/index.ts';
import { readLook } from '../net/look.ts';
import { PLACES, teamAt } from '../net/seats.ts';
import { type RoomState, seatedIn } from '../net/state.ts';
import { byId } from './dom.ts';
import { MenuBlocks } from './menu-blocks.ts';
import { nameOf, positionOf } from './players.ts';

const COLUMNS = ['player', 'role', 'goals', 'own goals', 'ping'] as const;
type Column = (typeof COLUMNS)[number];

interface Line {
  readonly row: HTMLElement;
  readonly team: HTMLElement;
  readonly cells: Record<Column, HTMLElement>;
}

function add(host: HTMLElement, tag: string, block: string | null, role?: string): HTMLElement {
  const element = document.createElement(tag);
  if (block) element.dataset.block = block;
  if (role) element.setAttribute('role', role);
  host.append(element);
  return element;
}

/** The score and what each player did, for as long as Tab is held in a match. */
export class Stats {
  private readonly host = byId('stats');
  private readonly score = byId('stats-score');
  private readonly lines: Line[];
  private readonly blocks: MenuBlocks;

  constructor() {
    const table = byId('stats-table');
    const head = add(table, 'div', null, 'row');
    for (const name of COLUMNS) {
      const title = add(head, 'span', null, 'columnheader');
      title.className = name.replace(' ', '-');
      title.textContent = name;
    }
    this.lines = PLACES.map((place) => {
      const row = add(table, 'div', null, 'row');
      row.dataset.place = String(place);
      const team = add(row, 'b', 'dark');
      const cells = Object.fromEntries(
        COLUMNS.map((name) => {
          add(row, 'i', 'stick');
          const cell = add(row, 'div', 'dark', name === 'player' ? 'rowheader' : 'cell');
          cell.className = name.replace(' ', '-');
          return [name, cell];
        }),
      ) as Line['cells'];
      return { row, team, cells };
    });
    this.blocks = new MenuBlocks(byId<HTMLCanvasElement>('stats-blocks'));
  }

  get shown(): boolean {
    return !this.host.hidden;
  }

  show(shown: boolean): void {
    this.host.hidden = !shown;
  }

  /** Draws the match as this player sees it. */
  render(state: RoomState, you: string, numbers: ArrayLike<number>): void {
    this.score.textContent = `${numbers[S.score_team_1]} : ${numbers[S.score_team_2]}`;
    const { colors } = readLook(JSON.parse(state.look));
    const players = seatedIn(state);
    const most = Math.max(1, ...players.map(({ goals }) => goals));
    const me = state.members.get(you);
    this.lines.forEach(({ row, team, cells }, place) => {
      const player = players.find(({ seat }) => seat === place);
      row.hidden = !player;
      if (!player) return;
      team.dataset.block = colors[teamAt(place)];
      team.setAttribute('aria-label', `Team ${teamAt(place) + 1}`);
      cells.player.textContent = nameOf(player);
      cells.player.dataset.block = player === me ? 'light' : 'dark';
      cells.role.textContent = positionOf(player.seat, state);
      cells.goals.textContent = String(player.goals);
      cells.goals.dataset.block = player.goals === most ? 'second' : 'dark';
      cells['own goals'].textContent = String(player.ownGoals);
      cells.ping.textContent = player.here && player.ping > 0 ? `${player.ping} ms` : '-';
    });
    this.blocks.render();
  }
}
