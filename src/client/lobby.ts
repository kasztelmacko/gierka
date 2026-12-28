import { readLook, type TableLook } from '../net/look.ts';
import { otherPlace, PLACES, teamAt } from '../net/seats.ts';
import { canStart, type Member, type RoomState, seatedIn, sizesOf } from '../net/state.ts';
import { LookPicker } from './look-picker.ts';
import { Online } from './online.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const write = (id: string, text: string) => (byId(id).querySelector('span')!.textContent = text);

const TROUBLES = {
  closed: 'This lobby is full or no longer open. Create a new game.',
  lost: 'The connection is lost. Join again with the link.',
  unreachable: 'The server could not be reached. Try again later.',
};
type Trouble = keyof typeof TROUBLES;

/** The room as one of its members sees it. */
interface LobbyView {
  readonly code: string;
  readonly you: string;
  readonly state: RoomState;
}

/** What the two places of a team are called: rows 1 and 2, and rows 3 and 4. */
const POSITIONS = ['goalie', 'attacker'];

const nameOf = ({ name, here }: Member) => (here ? name : `${name} (away)`);

interface Actions {
  create(): void;
  leave(): void;
  sit(place: number): void;
  /** Trades positions with the teammate. */
  swap(): void;
  ready(ready: boolean): void;
  begin(): void;
  /** The host chose other colours, another ball or another arena. */
  decorate(look: TableLook): void;
  /** The player typed another name. */
  rename(name: string): void;
}

/** The lobby, and the part of the start menu that leads there. */
export class Lobby {
  private room: LobbyView | null = null;
  private readonly names = [...document.querySelectorAll<HTMLInputElement>('.player-name')];
  private readonly picker: LookPicker;
  /** The place that a click on each line leads to, or null. */
  private readonly leads: (number | null)[] = PLACES.map(() => null);

  constructor(name: string, actions: Actions) {
    this.picker = new LookPicker(byId('room-look'), actions.decorate);
    for (const field of this.names) {
      field.value = name;
      field.addEventListener('change', () => {
        for (const other of this.names) other.value = field.value;
        actions.rename(field.value);
      });
      field.addEventListener('keydown', (event) => {
        if (event.code === 'Enter') field.blur();
      });
    }
    byId('create-game').addEventListener('click', actions.create);
    byId('leave-lobby').addEventListener('click', actions.leave);
    byId('copy-link').addEventListener('click', () => this.copyLink());
    byId('start-game').addEventListener('click', actions.begin);
    for (const line of PLACES) {
      byId(`position-${line}`).addEventListener('click', actions.swap);
      byId(`ready-${line}`).addEventListener('click', () => actions.ready(!this.me?.ready));
      byId(`player-${line}`).addEventListener('click', () => {
        const place = this.leads[line];
        if (place !== null) actions.sit(place);
      });
    }
  }

  private get me(): Member | undefined {
    return this.room?.state.members.get(this.room.you);
  }

  private async copyLink(): Promise<void> {
    const link = byId('room-link');
    try {
      await navigator.clipboard.writeText(link.textContent!);
    } catch {
      // Without a secure connection only the older way works.
      getSelection()?.selectAllChildren(link);
      document.execCommand('copy');
      getSelection()?.removeAllRanges();
    }
    write('copy-link', 'copied');
    window.setTimeout(() => write('copy-link', 'copy'), 1400);
  }

  /** A line in the lobby, or in the start menu outside of a room. */
  say(text: string): void {
    byId(this.room ? 'lobby-status' : 'start-status').textContent = text;
  }

  /** Why the player is not in the room. */
  trouble(trouble: Trouble): void {
    this.say(TROUBLES[trouble]);
  }

  show(room: LobbyView | null): void {
    this.room = room;
    this.say('');
    if (!room) return;
    const { state } = room;
    const me = this.me!;
    const host = room.you === state.host;
    const sizes = sizesOf(state);
    // Without a name of their own, players see the one that the room gave them.
    for (const field of this.names) field.placeholder = me.name;
    byId('room-link').textContent = Online.link(room.code);
    this.picker.show(readLook(JSON.parse(state.look)), host);

    byId('local-link').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    byId('who-picks').textContent = host ? '' : `${state.members.get(state.host)?.name} picks the colors, the ball and the arena.`;

    const players = seatedIn(state);
    // Two lines for each team, in the order the players came, so nobody jumps when positions change.
    for (const line of PLACES) {
      const mates = players.filter(({ seat }) => teamAt(seat) === teamAt(line));
      this.showLine(line, mates[line % 2], mates, me);
    }

    const both = Math.min(...sizes) > 0;
    const start = byId<HTMLButtonElement>('start-game');
    start.hidden = !host;
    start.disabled = !canStart(state);
    start.dataset.block = start.disabled ? 'dark' : 'second';
    write('start-game', both ? `start game ${sizes.join('v')}` : 'start game');
    this.say(this.notes(room, players, host).join(' '));
  }

  private showLine(line: number, player: Member | undefined, mates: readonly Member[], me: Member): void {
    const mine = player === me;
    // An empty line leads to the team, and that of someone who is away to their place.
    const free = PLACES.find((place) => teamAt(place) === teamAt(line) && !mates.some(({ seat }) => seat === place));
    const lead = player ? (player.here ? null : player.seat) : mates.includes(me) ? null : free;
    this.leads[line] = lead ?? null;
    const button = byId(`player-${line}`);
    button.hidden = mine;
    button.setAttribute('aria-disabled', String(this.leads[line] === null));
    button.setAttribute('aria-label', player ? nameOf(player) : 'Empty place');
    write(`player-${line}`, player ? nameOf(player) : '-');
    byId(`nick-${line}`).hidden = !mine;

    for (const part of ['position-stick', 'position', 'ready-stick', 'ready']) byId(`${part}-${line}`).hidden = !player;
    if (!player) return;
    const paired = mates.some(({ seat }) => seat === otherPlace(player.seat));
    write(`position-${line}`, paired ? POSITIONS[player.seat % 2] : 'all rows');
    byId(`position-${line}`).setAttribute('aria-disabled', String(!(mine && paired)));
    const mark = byId(`ready-${line}`);
    write(`ready-${line}`, player.ready ? 'ready' : 'not ready');
    mark.setAttribute('aria-disabled', String(!mine));
    mark.dataset.block = player.ready ? 'second' : 'dark';
  }

  private notes({ state }: LobbyView, players: readonly Member[], host: boolean): string[] {
    const notes: string[] = [];
    const boss = state.members.get(state.host)?.name;
    if (state.members.size === 1) {
      notes.push('Copy the link in game settings and send it to your friends. Each team needs at least one player.');
    } else if (Math.min(...sizesOf(state)) === 0) notes.push('Each team needs at least one player.');
    else if (canStart(state)) notes.push(host ? 'Everyone is ready.' : `Everyone is ready. ${boss} starts the game.`);
    else notes.push(`${players.filter(({ ready }) => ready).length} of ${players.length} ready.`);
    if (this.me!.seat >= 0 && !this.me!.ready) notes.push('Click "not ready" next to your name once you are.');
    const watching = [...state.members.values()].filter(({ seat }) => seat < 0).map(({ name }) => name);
    if (watching.length > 0) notes.push(`Watching: ${watching.join(', ')}.`);
    return notes;
  }
}
