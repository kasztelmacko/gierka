import { type Client, Room } from 'colyseus';
import { createInput } from '../core/index.ts';
import { HandsInput } from '../net/hands.ts';
import { type Mode, NAME_LENGTH, type Seat, SEATS } from '../net/seats.ts';
import { Member, RoomState } from '../net/state.ts';
import { NET_RATE, STEPS, World } from '../net/world.ts';
import { Hearing } from './hearing.ts';

/** Four play, the others watch. */
const MAX_VISITORS = 8;
/** The seat of someone whose connection broke, or who loads the page again, is kept this long. */
const KEEP_SEAT_S = 30;
/** The world is sent after every second tick. */
const TICKS_PER_PATCH = 2;

/** Without the letters and digits that look alike. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

const randomSeed = () => crypto.getRandomValues(new Int32Array(1))[0];
const createCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join('');

/** Short plain text, whatever a browser sent. */
export const cleanName = (name: unknown): string =>
  typeof name === 'string'
    ? [...name.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, NAME_LENGTH).join('').trim()
    : '';

/** One room: its lobby and its match, which only the server really plays. */
export class TableRoom extends Room<{ state: RoomState; input: HandsInput }> {
  override state = new RoomState();
  override maxClients = MAX_VISITORS;
  override inputs = this.defineInput(HandsInput, { bufferMaxSize: NET_RATE });

  private world = new World();
  private readonly steps = Array.from({ length: STEPS }, createInput);
  private readonly hearing = new Map<string, Hearing>();

  override messages = {
    name: (client: Client, name: unknown) => {
      const member = this.member(client);
      member.name = '';
      member.name = cleanName(name) || this.usualName();
    },
    seat: (client: Client, seat: unknown) => {
      const member = this.member(client);
      // In a match, only someone who watches may step in for a player who left.
      if (this.state.playing && member.seat >= 0) return;
      if (!Number.isInteger(seat) || !this.seats[seat as number]) return;
      const there = this.inSeat(seat as number);
      if (there?.here) return;
      // Whoever is away has to come back in time.
      if (there) there.seat = -1;
      member.seat = seat as number;
      this.checkWaiting();
    },
    mode: (client: Client, mode: unknown) => {
      if (!this.isHost(client) || this.state.playing) return;
      if (mode === '1v1' || mode === '2v2') this.changeMode(mode);
    },
    start: (client: Client) => {
      if (!this.isHost(client) || this.state.playing || this.freeSeat() >= 0) return;
      this.world = new World();
      this.world.seed = randomSeed();
      // Nobody has an advantage from the first ball.
      this.world.toss(randomSeed());
      this.world.write(this.state.world);
      this.state.playing = true;
      this.checkWaiting();
    },
    stop: (client: Client) => {
      if (!this.isHost(client)) return;
      this.state.playing = false;
      this.checkWaiting();
    },
    toss: (client: Client) => {
      const { name, seat } = this.member(client);
      if (!this.running || seat < 0) return;
      this.world.toss(randomSeed());
      this.broadcast('tossed', name);
    },
  };

  override onCreate(): void {
    this.roomId = createCode();
    // Only those with the link come in.
    void this.setPrivate();
    this.setFixedTimestep(({ tick }) => {
      this.play();
      if (tick % TICKS_PER_PATCH === 0) this.broadcastPatch();
    }, NET_RATE, { subSteps: STEPS });
    // No patches besides those. Set any earlier, it would start a second clock that takes time from the first.
    this.patchRate = 0;
  }

  override onJoin(client: Client, options?: { name?: unknown }): void {
    const member = new Member();
    member.name = cleanName(options?.name) || this.usualName();
    member.seat = this.freeSeat();
    this.state.members.set(client.sessionId, member);
    this.hearing.set(client.sessionId, new Hearing());
    this.state.host ||= client.sessionId;
    this.checkWaiting();
  }

  override onDrop(client: Client): void {
    this.member(client).here = false;
    this.checkWaiting();
    void this.allowReconnection(client, KEEP_SEAT_S);
  }

  override onReconnect(client: Client): void {
    this.member(client).here = true;
    this.checkWaiting();
  }

  override onLeave(client: Client): void {
    this.state.members.delete(client.sessionId);
    this.hearing.delete(client.sessionId);
    if (this.state.host === client.sessionId) this.state.host = [...this.state.members.keys()][0] ?? '';
    this.checkWaiting();
  }

  private get running(): boolean {
    return this.state.playing && !this.state.waiting;
  }

  private get seats(): readonly Seat[] {
    return SEATS[this.state.mode];
  }

  private get members(): Member[] {
    return [...this.state.members.values()];
  }

  private member(client: Client): Member {
    return this.state.members.get(client.sessionId)!;
  }

  private isHost(client: Client): boolean {
    return this.state.host === client.sessionId;
  }

  private inSeat(seat: number): Member | undefined {
    return this.members.find((member) => member.seat === seat);
  }

  /** The first seat that nobody has, or -1. */
  private freeSeat(): number {
    return this.seats.findIndex((_, seat) => !this.inSeat(seat));
  }

  /** "Player 1", or the next one that nobody has. */
  private usualName(): string {
    for (let n = 1; ; n++) {
      if (!this.members.some(({ name }) => name === `Player ${n}`)) return `Player ${n}`;
    }
  }

  private checkWaiting(): void {
    const { playing } = this.state;
    this.state.waiting = playing && this.seats.some((_, seat) => !this.inSeat(seat)?.here);
  }

  /** Players keep their team if they can. */
  private changeMode(mode: Mode): void {
    if (mode === this.state.mode) return;
    const { members } = this;
    const teams = members.map(({ seat }) => this.seats[seat]?.team);
    this.state.mode = mode;
    for (const member of members) member.seat = -1;
    members.forEach((member, i) => {
      member.seat = this.seats.findIndex(({ team }, seat) => team === teams[i] && !this.inSeat(seat));
    });
    for (const member of members) if (member.seat < 0) member.seat = this.freeSeat();
  }

  /** One tick, from one message of each player. */
  private play(): void {
    const { running } = this;
    for (const [id, member] of this.state.members) {
      const inputs = this.inputs.get(id);
      const seat = this.seats[member.seat];
      if (!running || !seat) {
        // What the hands do meanwhile does not count.
        inputs.drain();
        this.hearing.set(id, new Hearing());
        continue;
      }
      this.hearing.get(id)!.listen(inputs, seat, this.steps);
    }
    if (!running) {
      for (const input of this.steps) input.fill(0);
      return;
    }
    for (const input of this.steps) if (this.world.step(input)) this.world.seed = randomSeed();
    this.world.write(this.state.world);
  }
}
