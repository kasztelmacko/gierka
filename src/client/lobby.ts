import { type Mode, SEATS } from '../net/seats.ts';
import type { Member, RoomState } from '../net/state.ts';
import { Online } from './online.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const TROUBLES = {
  closed: 'This room is full or no longer open. Create a new one.',
  lost: 'The connection is lost. Join again with the link.',
  unreachable: 'The server could not be reached. Try again later.',
};
export type Trouble = keyof typeof TROUBLES;

const MODES = Object.keys(SEATS) as Mode[];

const rowNames = (slots: readonly number[]) => `rows ${slots.map((slot) => slot + 1).join(' ')}`;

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
  sit(seat: number): void;
  choose(mode: Mode): void;
  begin(): void;
  end(): void;
  /** The player typed another name. */
  rename(name: string): void;
}

/** The tab for playing with friends. */
export class Lobby {
  private room: LobbyView | null = null;
  private readonly modes = MODES.map((mode) => ({ mode, input: byId<HTMLInputElement>(`mode-${mode}`) }));
  private readonly seats = [0, 1, 2, 3].map((i) => byId<HTMLButtonElement>(`seat-${i}`));

  constructor(name: string, actions: Actions) {
    const field = byId<HTMLInputElement>('player-name');
    field.value = name;
    field.addEventListener('change', () => actions.rename(field.value));
    field.addEventListener('keydown', (event) => {
      if (event.code === 'Enter') field.blur();
    });
    byId('create-room').addEventListener('click', actions.create);
    byId('leave-room').addEventListener('click', actions.leave);
    byId('copy-link').addEventListener('click', () => this.copyLink());
    byId('start-match').addEventListener('click', () => {
      if (this.room?.state.playing) actions.end();
      else actions.begin();
    });
    for (const { mode, input } of this.modes) {
      input.addEventListener('change', () => {
        actions.choose(mode);
        // The room answers with the mode it really has.
        this.show(this.room);
      });
    }
    this.seats.forEach((button, place) => {
      button.addEventListener('click', () => {
        const seat = this.seatAt(place);
        if (seat !== null) actions.sit(seat);
      });
    });
    this.show(null);
  }

  /** Each team has a line with two places. In 1v1 only the first one is used. */
  private seatAt(place: number): number | null {
    if (this.room?.state.mode !== '1v1') return place;
    return place % 2 === 0 ? place / 2 : null;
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
    const label = byId('copy-link').querySelector('span')!;
    label.textContent = 'copied';
    window.setTimeout(() => (label.textContent = 'copy'), 1400);
  }

  say(text: string): void {
    byId('online-status').textContent = text;
  }

  /** Why the player is not in the room. */
  trouble(trouble: Trouble): void {
    this.say(TROUBLES[trouble]);
  }

  show(room: LobbyView | null): void {
    this.room = room;
    byId('outside-room').hidden = room !== null;
    byId('inside-room').hidden = room === null;
    this.say('');
    if (!room) return;

    const members = [...room.state.members.values()];
    const me = room.state.members.get(room.you)!;
    const { mode: chosen, playing, waiting } = room.state;
    const host = room.you === room.state.host;
    const seats = SEATS[chosen];
    byId('room-link').textContent = Online.link(room.code);
    byId('local-link').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

    for (const { mode, input } of this.modes) {
      input.checked = mode === chosen;
      input.disabled = !input.checked && (!host || playing);
    }
    this.seats.forEach((button, place) => {
      const at = this.seatAt(place);
      button.hidden = at === null;
      if (at === null) return;
      const player = members.find(({ seat }) => seat === at);
      const text = player ? nameOf(player) : 'free';
      button.querySelector('span')!.textContent = `${rowNames(seats[at].slots)}: ${text}`;
      button.setAttribute('aria-pressed', String(player === me));
      button.disabled = player !== me && (player?.here || (playing && me.seat >= 0));
      button.classList.toggle('free', !player);
    });

    const start = byId<HTMLButtonElement>('start-match');
    const taken = members.filter(({ seat }) => seat >= 0).length;
    const missing = seats.length - taken;
    start.hidden = !host;
    start.disabled = !playing && missing > 0;
    start.querySelector('span')!.textContent = playing ? 'end match' : 'start match';

    const watching = members.filter(({ seat }) => seat < 0).map(({ name }) => name);
    const notes = watching.length > 0 ? [`Watching: ${watching.join(', ')}.`] : [];
    if (waiting) notes.push(me.seat < 0 ? 'Take the free place to play.' : 'The match goes on once every place is taken.');
    else if (playing) notes.push('Press Esc to play.');
    else if (missing > 0) {
      notes.push(`${missing} more ${missing === 1 ? 'player' : 'players'} needed. Esc lets you practise until then.`);
    } else if (!host) {
      const name = room.state.members.get(room.state.host)!.name;
      notes.push(`${name} starts the match.`);
    }
    this.say(notes.join(' '));
  }
}
