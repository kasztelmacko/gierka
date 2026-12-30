import { readLook, type TableLook } from '../net/look.ts';
import { otherPlace, PLACES } from '../net/seats.ts';
import { canStart, isSolo, type Member, type RoomState, seatedIn, sizesOf } from '../net/state.ts';
import { byId } from './dom.ts';
import { LookPicker } from './look-picker.ts';
import { Online } from './online.ts';
import { type Card, PlayerCards } from './player-cards.ts';
import { positionOf } from './players.ts';
import type { TableScene } from './scene.ts';

const write = (id: string, text: string) => (byId(id).querySelector('span')!.textContent = text);

const TROUBLES = {
  closed: 'This lobby is full or no longer open. Create a new game.',
  lost: 'The connection is lost. Join again with the link.',
  unreachable: 'The server could not be reached. Try again later.',
};
type Trouble = keyof typeof TROUBLES;

/** How long the answer of the teammate stays on the screen. */
const ANSWER_MS = 4000;

/** The room as one of its members sees it. */
interface LobbyView {
  readonly code: string;
  readonly you: string;
  readonly state: RoomState;
}

interface Actions {
  create(): void;
  leave(): void;
  /** Takes a place, or leaves the own one with -1. */
  sit(place: number): void;
  /** True asks the teammate to trade positions, or agrees to it. False takes that back, or refuses. */
  swap(wanted: boolean): void;
  ready(ready: boolean): void;
  begin(): void;
  /** The host chose other colours, another ball, arena or rule. */
  decorate(look: TableLook): void;
  /** The player typed another name. */
  rename(name: string): void;
}

/** The lobby, which is on the pitch, and the part of the start menu that leads there. */
export class Lobby {
  private room: LobbyView | null = null;
  private readonly names = [...document.querySelectorAll<HTMLInputElement>('.player-name')];
  private readonly picker: LookPicker;
  private readonly cards: PlayerCards;
  private readonly panel = byId('look-panel');
  /** Whether the pitch is in view with the cards on it. */
  private onField = false;
  /** The teammate this player has asked to trade positions, and the own place then. */
  private asked: { mate: Member; seat: number } | null = null;
  private answer = '';
  private answerTimer = 0;

  constructor(name: string, private readonly scene: TableScene, private readonly actions: Actions) {
    this.picker = new LookPicker(byId('room-look'), actions.decorate);
    this.cards = new PlayerCards(scene, byId('places'), (place) => this.choose(place));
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
    byId('open-look').addEventListener('click', () => this.openSettings(!this.settingsOpen));
    byId('start-game').addEventListener('click', actions.begin);
    byId('ready').addEventListener('click', () => actions.ready(!this.me?.ready));
    byId('only-watch').addEventListener('click', () => actions.sit(-1));
    byId('ask-swap').addEventListener('click', () => {
      const asks = this.me?.asks ?? false;
      // Whoever takes it back needs no answer.
      if (asks) this.asked = null;
      actions.swap(!asks);
    });
    byId('refuse-swap').addEventListener('click', () => actions.swap(false));
  }

  private playerAt(place: number): Member | undefined {
    return this.room ? seatedIn(this.room.state).find(({ seat }) => seat === place) : undefined;
  }

  private get me(): Member | undefined {
    return this.room?.state.members.get(this.room.you);
  }

  private get mate(): Member | undefined {
    const { me } = this;
    return me && me.seat >= 0 ? this.playerAt(otherPlace(me.seat)) : undefined;
  }

  /** A click on the own card is for being ready, and any other one for the place. */
  private choose(place: number): void {
    const { me } = this;
    if (me?.seat === place) this.actions.ready(!me.ready);
    else this.actions.sit(place);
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

  get settingsOpen(): boolean {
    return !this.panel.hidden;
  }

  /** The settings of the game open beside the pitch, which shows every change. */
  openSettings(open: boolean): void {
    this.panel.hidden = !open;
    byId('open-look').setAttribute('aria-expanded', String(open));
    write('open-look', open ? 'close settings' : 'game settings');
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
    this.showCards();
    if (!room) {
      this.asked = null;
      return;
    }
    const { state } = room;
    const me = this.me!;
    const { mate } = this;
    const host = room.you === state.host;
    const sizes = sizesOf(state);
    // Without a name of their own, players see the one that the room gave them.
    for (const field of this.names) field.placeholder = me.name;
    byId('room-link').textContent = Online.link(room.code);
    this.picker.show(readLook(JSON.parse(state.look)), host);
    byId('local-link').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    byId('who-picks').textContent = host ? '' : `${state.members.get(state.host)?.name} picks the colors, the ball, the arena and the rules.`;

    this.followAnswer(me, mate);
    const seated = me.seat >= 0;
    byId('ask-swap').hidden = !mate?.here;
    byId('ask-swap').dataset.block = mate?.asks ? 'second' : 'dark';
    write('ask-swap', mate?.asks ? 'swap' : me.asks ? 'cancel swap' : 'ask to swap');
    byId('refuse-swap').hidden = !mate?.asks;
    byId('only-watch').hidden = !seated;
    const ready = byId('ready');
    ready.hidden = !seated;
    ready.dataset.block = me.ready ? 'second' : 'dark';
    write('ready', me.ready ? 'ready' : 'not ready');

    const start = byId<HTMLButtonElement>('start-game');
    start.hidden = !host;
    start.disabled = !canStart(state);
    start.dataset.block = start.disabled ? 'dark' : 'second';
    write('start-game', Math.min(...sizes) > 0 ? `start game ${sizes.join('v')}` : 'start game');
    this.say(this.notes(room, seatedIn(state), host).join(' '));
  }

  /** Notices that the teammate has turned the question down. The server only says that it is gone. */
  private followAnswer(me: Member, mate: Member | undefined): void {
    const { asked } = this;
    this.asked = me.asks && mate ? { mate, seat: me.seat } : null;
    // A new question makes the last answer old.
    if (me.asks) this.answer = '';
    if (!asked || me.asks || mate !== asked.mate || !mate.here || me.seat !== asked.seat || this.room!.state.playing) return;
    this.answer = `${mate.name} wants to keep the positions.`;
    clearTimeout(this.answerTimer);
    this.answerTimer = window.setTimeout(() => {
      this.answer = '';
      this.show(this.room);
    }, ANSWER_MS);
  }

  private showCards(): void {
    if (!this.room) {
      this.cards.show(null, readLook(null).colors);
      return;
    }
    const { state, you } = this.room;
    const cards = PLACES.map((place): Card | null => {
      const entry = [...state.members].find(([, { seat }]) => seat === place);
      if (!entry) return null;
      const [id, { name, ready, here }] = entry;
      return { id, name, ready, here, role: positionOf(place, state), host: id === state.host, mine: id === you };
    });
    this.cards.show(this.onField ? cards : null, readLook(JSON.parse(state.look)).colors);
  }

  /** Runs whenever the page draws. The field is only shown in a lobby. */
  frame(now: number, onField: boolean): void {
    if (onField !== this.onField) {
      this.onField = onField;
      this.showCards();
      if (!onField) this.scene.setLobby(null);
    }
    if (onField) {
      // Another menu may be open over the lobby, which then has no size.
      const height = (id: string) => byId(id).offsetHeight;
      this.scene.setLobby({ top: height('lobby-top'), right: this.panel.offsetWidth, bottom: height('lobby-bottom') });
    }
    this.cards.frame(now);
  }

  private notes({ state }: LobbyView, players: readonly Member[], host: boolean): string[] {
    const notes: string[] = [];
    const me = this.me!;
    const { mate } = this;
    const boss = state.members.get(state.host)?.name;
    if (this.answer) notes.push(this.answer);
    if (mate?.asks) notes.push(`${mate.name} asks to swap positions with you.`);
    else if (me.asks) notes.push(`Waiting for ${mate?.name} to agree to the swap.`);
    else if (me.seat < 0) {
      notes.push(players.length === PLACES.length ? 'All places are taken, so you are watching.' : 'Click a free place on the pitch to join.');
    } else if (state.members.size === 1) notes.push('Start the game alone, or copy the link and send it to your friends.');
    else if (Math.min(...sizesOf(state)) === 0 && !isSolo(state)) notes.push('Each team needs at least one player.');
    else if (canStart(state)) notes.push(host ? 'Everyone is ready.' : `Everyone is ready. ${boss} starts the game.`);
    else if (!me.ready) notes.push('Click your card when you are ready.');
    else notes.push(`${players.filter(({ ready }) => ready).length} of ${players.length} ready.`);
    const watching = [...state.members.values()].filter((member) => member.seat < 0 && member !== me).map(({ name }) => name);
    if (watching.length > 0) notes.push(`Watching: ${watching.join(', ')}.`);
    return notes;
  }
}
