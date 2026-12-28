import { readLook, type TableLook } from '../net/look.ts';
import { PLACES, seatAt, teamAt } from '../net/seats.ts';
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
export type Trouble = keyof typeof TROUBLES;

/** What the team plays, by how many are in it. */
const TEAM_NOTES = ['nobody yet', 'one player has all 4 rows', 'two rows each'];

/** The room as one of its members sees it. */
export interface LobbyView {
  readonly code: string;
  readonly you: string;
  readonly state: RoomState;
}

const nameOf = ({ name, here }: Member) => (here ? name : `${name} (away)`);

interface Actions {
  create(): void;
  leave(): void;
  sit(place: number): void;
  /** Trades rows with the teammate. */
  swap(): void;
  ready(ready: boolean): void;
  begin(): void;
  /** The host chose other colours or another ball. */
  decorate(look: TableLook): void;
  /** The player typed another name. */
  rename(name: string): void;
}

/** The lobby, and the part of the start menu that leads there. */
export class Lobby {
  private room: LobbyView | null = null;
  private readonly names = [...document.querySelectorAll<HTMLInputElement>('.player-name')];
  private readonly picker: LookPicker;

  constructor(name: string, actions: Actions) {
    this.picker = new LookPicker(actions.decorate);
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
    byId('be-ready').addEventListener('click', () => actions.ready(!this.me?.ready));
    for (const id of ['swap-1', 'swap-2']) byId(id).addEventListener('click', actions.swap);
    for (const place of PLACES) byId(`place-${place}`).addEventListener('click', () => actions.sit(place));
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
    byId('room-link').textContent = Online.link(room.code);
    this.picker.show(readLook(JSON.parse(state.look)), host);

    sizes.forEach((size, team) => {
      const mine = size === 2 && me.seat >= 0 && teamAt(me.seat) === team;
      byId(`size-${team + 1}`).hidden = mine;
      byId(`size-${team + 1}`).textContent = TEAM_NOTES[size];
      byId(`swap-${team + 1}`).hidden = !mine;
    });
    const players = seatedIn(state);
    for (const place of PLACES) {
      const player = players.find(({ seat }) => seat === place);
      const rows = seatAt(place, sizes)!.slots.map((slot) => slot + 1).join(' ');
      const button = byId(`place-${place}`);
      write(`place-${place}`, player ? `rows ${rows}: ${nameOf(player)}` : 'free place');
      button.setAttribute('aria-pressed', String(player === me));
      button.setAttribute('aria-disabled', String(Boolean(player?.here)));
      button.classList.toggle('free', !player);
      const mark = byId(`ready-${place}`);
      mark.hidden = byId(`ready-stick-${place}`).hidden = !player;
      mark.textContent = player?.ready ? 'ready' : 'not ready';
      mark.dataset.block = player?.ready ? 'second' : 'dark';
    }

    const ready = byId<HTMLButtonElement>('be-ready');
    ready.disabled = me.seat < 0;
    ready.setAttribute('aria-pressed', String(me.ready));
    write('be-ready', me.seat < 0 ? 'watching' : me.ready ? 'you are ready' : "I'm ready");
    const both = Math.min(...sizes) > 0;
    const start = byId<HTMLButtonElement>('start-game');
    start.hidden = !host;
    start.disabled = !canStart(state);
    write('start-game', both ? `start game ${sizes.join('v')}` : 'start game');
    this.say(this.notes(room, players, host).join(' '));
  }

  private notes({ state }: LobbyView, players: readonly Member[], host: boolean): string[] {
    const notes: string[] = [];
    const boss = state.members.get(state.host)?.name;
    if (state.members.size === 1) {
      notes.push('Send the link to your friends. Each team needs at least one player.');
      if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
        notes.push('This link starts with localhost, so it only works on this computer.');
      }
    } else if (Math.min(...sizesOf(state)) === 0) notes.push('Each team needs at least one player.');
    else if (canStart(state)) notes.push(host ? 'Everyone is ready.' : `Everyone is ready. ${boss} starts the game.`);
    else notes.push(`${players.filter(({ ready }) => ready).length} of ${players.length} ready.`);
    if (!host) notes.push(`${boss} picks the colors and the ball.`);
    const watching = [...state.members.values()].filter(({ seat }) => seat < 0).map(({ name }) => name);
    if (watching.length > 0) notes.push(`Watching: ${watching.join(', ')}.`);
    return notes;
  }
}
