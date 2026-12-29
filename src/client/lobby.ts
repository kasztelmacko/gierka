import { readLook, type TableLook } from '../net/look.ts';
import { type Team, team_1, team_2 } from '../core/index.ts';
import { coloredRows, otherPlace, PLACES, teamAt } from '../net/seats.ts';
import { canStart, isSolo, type Member, type RoomState, seatedIn, sizesOf } from '../net/state.ts';
import { byId } from './dom.ts';
import { LookPicker } from './look-picker.ts';
import { Online } from './online.ts';
import { Pitch } from './pitch.ts';
import { nameOf, positionOf } from './players.ts';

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

interface Actions {
  create(): void;
  leave(): void;
  sit(place: number): void;
  /** Trades positions with the teammate. */
  swap(): void;
  ready(ready: boolean): void;
  begin(): void;
  /** The host chose other colours, another ball, arena or rule. */
  decorate(look: TableLook): void;
  /** The player typed another name. */
  rename(name: string): void;
}

const TEAMS: readonly Team[] = [team_1, team_2];

/** The lobby, and the part of the start menu that leads there. */
export class Lobby {
  private room: LobbyView | null = null;
  private readonly names = [...document.querySelectorAll<HTMLInputElement>('.player-name')];
  private readonly picker: LookPicker;
  private readonly pitches = TEAMS.map((team) => new Pitch(byId(`pitch-${team}`), team));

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
    for (const place of PLACES) {
      byId(`position-${place}`).addEventListener('click', actions.swap);
      byId(`ready-${place}`).addEventListener('click', () => actions.ready(!this.me?.ready));
      // Someone who is away can be replaced.
      byId(`player-${place}`).addEventListener('click', () => actions.sit(place));
    }
    for (const team of TEAMS) {
      byId(`free-${team}`).addEventListener('click', () => {
        const place = PLACES.find((at) => teamAt(at) === team && !this.playerAt(at));
        if (place !== undefined) actions.sit(place);
      });
    }
  }

  private playerAt(place: number): Member | undefined {
    return this.room ? seatedIn(this.room.state).find(({ seat }) => seat === place) : undefined;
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
    const look = readLook(JSON.parse(state.look));
    this.picker.show(look, host);

    byId('local-link').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    byId('who-picks').textContent = host ? '' : `${state.members.get(state.host)?.name} picks the colors, the ball, the arena and the rules.`;

    const players = seatedIn(state);
    for (const place of PLACES) this.showPlayer(place, state, me);
    for (const team of TEAMS) {
      this.pitches[team].show(look.colors[team], coloredRows(team, me.seat, sizes), sizes[team] > 0);
      const free = byId(`free-${team}`);
      free.hidden = sizes[team] === 2;
      // Changing the place within the own team is what the position is for.
      free.setAttribute('aria-disabled', String(me.seat >= 0 && teamAt(me.seat) === team));
    }

    const both = Math.min(...sizes) > 0;
    const start = byId<HTMLButtonElement>('start-game');
    start.hidden = !host;
    start.disabled = !canStart(state);
    start.dataset.block = start.disabled ? 'dark' : 'second';
    write('start-game', both ? `start game ${sizes.join('v')}` : 'start game');
    this.say(this.notes(room, players, host).join(' '));
  }

  private showPlayer(place: number, state: RoomState, me: Member): void {
    const player = this.playerAt(place);
    byId(`card-${place}`).hidden = !player;
    if (!player) return;
    const mine = player === me;
    byId(`nick-${place}`).hidden = !mine;
    const nick = byId(`player-${place}`);
    nick.hidden = mine;
    nick.setAttribute('aria-disabled', String(player.here));
    write(`player-${place}`, nameOf(player));

    write(`position-${place}`, positionOf(place, state));
    byId(`position-${place}`).setAttribute('aria-disabled', String(!(mine && this.playerAt(otherPlace(place)))));
    const mark = byId(`ready-${place}`);
    write(`ready-${place}`, player.ready ? 'ready' : 'not ready');
    mark.setAttribute('aria-disabled', String(!mine));
    mark.dataset.block = player.ready ? 'second' : 'dark';
  }

  private notes({ state }: LobbyView, players: readonly Member[], host: boolean): string[] {
    const notes: string[] = [];
    const boss = state.members.get(state.host)?.name;
    if (state.members.size === 1) {
      return ['Start the game alone, or copy the link and send it to your friends.'];
    }
    if (Math.min(...sizesOf(state)) === 0 && !isSolo(state)) notes.push('Each team needs at least one player.');
    else if (canStart(state)) notes.push(host ? 'Everyone is ready.' : `Everyone is ready. ${boss} starts the game.`);
    else notes.push(`${players.filter(({ ready }) => ready).length} of ${players.length} ready.`);
    if (this.me!.seat >= 0 && !this.me!.ready) notes.push('Click "not ready" under your name once you are.');
    const watching = [...state.members.values()].filter(({ seat }) => seat < 0).map(({ name }) => name);
    if (watching.length > 0) notes.push(`Watching: ${watching.join(', ')}.`);
    return notes;
  }
}
