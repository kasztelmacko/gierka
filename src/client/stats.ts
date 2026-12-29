import { S, type Team, team_1 } from '../core/index.ts';
import { readLook } from '../net/look.ts';
import { PLACES, teamAt } from '../net/seats.ts';
import { type RoomState, seatedIn } from '../net/state.ts';
import { byId } from './dom.ts';
import { MenuBlocks } from './menu-blocks.ts';
import { nameOf, positionOf } from './players.ts';

export const COLUMNS = ['player', 'role', 'goals', 'own goals', 'ping'] as const;
type Column = (typeof COLUMNS)[number];

interface Line {
  readonly row: HTMLElement;
  readonly team: HTMLElement;
  readonly cells: Partial<Record<Column, HTMLElement>>;
}

function add(host: HTMLElement, tag: string, block: string | null, role?: string): HTMLElement {
  const element = document.createElement(tag);
  if (block) element.dataset.block = block;
  if (role) element.setAttribute('role', role);
  host.append(element);
  return element;
}

/** The score and what each player did, on the blocks of a board. */
export class StatsTable {
  private readonly score: HTMLElement;
  private readonly lines: Line[];

  constructor(board: HTMLElement, private readonly columns: readonly Column[]) {
    this.score = board.querySelector<HTMLElement>('.stats-score')!;
    const table = board.querySelector<HTMLElement>('.stats-table')!;
    const head = add(table, 'div', null, 'row');
    for (const name of columns) {
      const title = add(head, 'span', null, 'columnheader');
      title.className = name.replace(' ', '-');
      title.textContent = name;
    }
    this.lines = PLACES.map(() => {
      const row = add(table, 'div', null, 'row');
      const team = add(row, 'b', 'dark');
      const cells = Object.fromEntries(
        columns.map((name) => {
          add(row, 'i', 'stick');
          const cell = add(row, 'div', 'dark', name === 'player' ? 'rowheader' : 'cell');
          cell.className = name.replace(' ', '-');
          return [name, cell];
        }),
      ) as Line['cells'];
      return { row, team, cells };
    });
  }

  /** Shows the match as this player sees it, with the players of one team first. */
  fill(state: RoomState, you: string, numbers: ArrayLike<number>, first: Team = team_1): void {
    this.score.textContent = `${numbers[S.score_team_1]} : ${numbers[S.score_team_2]}`;
    const { colors } = readLook(JSON.parse(state.look));
    const players = seatedIn(state);
    const most = Math.max(1, ...players.map(({ goals }) => goals));
    const me = state.members.get(you);
    this.lines.forEach(({ row, team, cells }, line) => {
      const place = first === team_1 ? line : (line + 2) % 4;
      const player = players.find(({ seat }) => seat === place);
      row.hidden = !player;
      if (!player) return;
      team.dataset.block = colors[teamAt(place)];
      team.setAttribute('aria-label', `Team ${teamAt(place) + 1}`);
      const texts: Record<Column, string> = {
        player: nameOf(player),
        role: positionOf(place, state),
        goals: String(player.goals),
        'own goals': String(player.ownGoals),
        ping: player.here && player.ping > 0 ? `${player.ping} ms` : '-',
      };
      for (const name of this.columns) cells[name]!.textContent = texts[name];
      cells.player!.dataset.block = player === me ? 'light' : 'dark';
      cells.goals!.dataset.block = player.goals === most ? 'second' : 'dark';
    });
  }
}

/** The table for as long as Tab is held in a match. */
export class Stats {
  private readonly host = byId('stats');
  private readonly table = new StatsTable(this.host, COLUMNS);
  private readonly blocks = new MenuBlocks(byId<HTMLCanvasElement>('stats-blocks'));

  get shown(): boolean {
    return !this.host.hidden;
  }

  show(shown: boolean): void {
    this.host.hidden = !shown;
  }

  render(state: RoomState, you: string, numbers: ArrayLike<number>): void {
    this.table.fill(state, you, numbers);
    this.blocks.render();
  }
}
