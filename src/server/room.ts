import { type Client, Room } from 'colyseus';
import { createInput, RODS, S, team_1, team_2, TEAM_RODS, type TickInput, touchedRows } from '../core/index.ts';
import { HandsInput } from '../net/hands.ts';
import { readLook } from '../net/look.ts';
import { inPlay, NAME_LENGTH, otherPlace, PLACES, plays, seatAt, type Sizes, teamAt } from '../net/seats.ts';
import { canStart, freePlace, isSolo, Member, RoomState, seatedIn, sizesOf } from '../net/state.ts';
import { isOver, isWon, NET_RATE, STEPS, World } from '../net/world.ts';
import { Hearing } from './hearing.ts';
import { Scorers } from './scorers.ts';
import { Spins } from './spins.ts';
import { Touches } from './touches.ts';

/** Four play, the others watch. */
const MAX_VISITORS = 8;
/** The seat of someone whose connection broke, or who loads the page again, is kept this long. */
const KEEP_SEAT_S = 30;
/** The world is sent after every second tick. */
const TICKS_PER_PATCH = 2;
const MAX_PING = 9999;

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
  private scorers = new Scorers();
  private spins = new Spins();
  private touches = new Touches();
  private spinFoul = false;
  private readonly steps = Array.from({ length: STEPS }, createInput);
  private readonly hearing = new Map<string, Hearing>();

  override messages = {
    name: (client: Client, name: unknown) => {
      const member = this.member(client);
      member.name = '';
      member.name = cleanName(name) || this.usualName();
    },
    seat: (client: Client, place: unknown) => {
      const member = this.member(client);
      // In a match, only someone who watches may step in for a player who left.
      if (this.state.playing && member.seat >= 0) return;
      if (place === -1) return this.move(member, -1);
      if (!this.places.includes(place as number) || place === member.seat) return;
      const there = this.inSeat(place as number);
      if (there?.here) return;
      // Whoever is away has to come back in time.
      if (there) there.seat = -1;
      this.move(member, place as number);
    },
    /**
     * Asks the teammate to trade positions, or agrees if they asked first. Anything but true takes
     * the own question back and turns theirs down.
     */
    swap: (client: Client, wanted: unknown) => {
      const member = this.member(client);
      const mate = this.mateOf(member);
      if (this.state.playing || !mate?.here) return;
      if (wanted === true && !mate.asks) {
        member.asks = true;
        return;
      }
      member.asks = mate.asks = false;
      if (wanted !== true) return;
      [member.seat, mate.seat] = [mate.seat, member.seat];
      member.ready = mate.ready = false;
    },
    ready: (client: Client, ready: unknown) => {
      const member = this.member(client);
      if (!this.state.playing && member.seat >= 0) member.ready = ready === true;
    },
    ping: (client: Client, ms: unknown) => {
      if (Number.isFinite(ms)) this.member(client).ping = Math.min(Math.max(Math.round(ms as number), 0), MAX_PING);
    },
    look: (client: Client, look: unknown) => {
      if (this.isHost(client) && !this.state.playing) this.state.look = JSON.stringify(readLook(look));
    },
    start: (client: Client) => {
      if (!this.isHost(client)) return;
      if (this.state.playing) {
        // Another one with the same teams.
        if (isOver(this.world.state) && !this.state.waiting) this.begin();
        return;
      }
      if (!canStart(this.state)) return;
      // Whoever plays alone gets the first place of the team, the only one the match has there.
      for (const member of seatedIn(this.state)) {
        if (!this.inSeat(otherPlace(member.seat))) member.seat -= member.seat % 2;
      }
      this.begin();
      this.state.playing = true;
      this.checkTeams();
    },
    stop: (client: Client) => {
      if (!this.isHost(client)) return;
      this.state.playing = false;
      for (const member of this.members) member.ready = false;
      this.checkTeams();
    },
    toss: (client: Client) => {
      const { name, seat } = this.member(client);
      if (!this.running || seat < 0 || isWon(this.world.state)) return;
      // The ball belongs to the other team then, and a toss would take it away.
      if (this.world.fouled) return;
      this.world.toss(randomSeed());
      this.forgetTouches();
      this.broadcast('tossed', name);
    },
    reset: (client: Client) => {
      const { seat } = this.member(client);
      // With an opponent it would give one team the ball. After a goal the toss comes anyway.
      if (!this.running || seat < 0 || !isSolo(this.state) || this.world.state[S.goalTimer] > 0) return;
      this.world.putBack(teamAt(seat));
      this.forgetTouches();
    },
  };

  override onCreate(options?: { look?: unknown }): void {
    this.roomId = createCode();
    this.state.look = JSON.stringify(readLook(options?.look));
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
    // In the lobby everyone picks a place. A match that waits for a player gets the next one who comes.
    if (this.state.playing) member.seat = this.freePlace();
    this.state.members.set(client.sessionId, member);
    this.hearing.set(client.sessionId, new Hearing());
    this.state.host ||= client.sessionId;
    this.checkTeams();
  }

  override onDrop(client: Client): void {
    const member = this.member(client);
    member.here = false;
    member.ready = false;
    this.checkTeams();
    void this.allowReconnection(client, KEEP_SEAT_S);
  }

  override onReconnect(client: Client): void {
    this.member(client).here = true;
    this.checkTeams();
  }

  override onLeave(client: Client): void {
    this.state.members.delete(client.sessionId);
    this.hearing.delete(client.sessionId);
    if (this.state.host === client.sessionId) this.state.host = [...this.state.members.keys()][0] ?? '';
    this.checkTeams();
  }

  private get running(): boolean {
    return this.state.playing && !this.state.waiting;
  }

  private get sizes(): Sizes {
    return sizesOf(this.state);
  }

  /** The rows of teams with players, as bits. Without any, a team is as good as a wall. */
  private get playedRows(): number {
    const { sizes } = this;
    let rows = 0;
    for (const team of [team_1, team_2] as const) {
      if (sizes[team] > 0) for (const rod of TEAM_RODS[team]) rows |= 1 << rod;
    }
    return rows;
  }

  /** The places to sit at. A match only has those it started with. */
  private get places(): readonly number[] {
    return this.state.playing ? PLACES.filter((place) => inPlay(place, this.sizes)) : PLACES;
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

  private mateOf({ seat }: Member): Member | undefined {
    return seat < 0 ? undefined : this.inSeat(otherPlace(seat));
  }

  private move(member: Member, place: number): void {
    member.seat = place;
    member.ready = member.asks = false;
    this.checkTeams();
  }

  /** The first place of the match that nobody has, or -1. */
  private freePlace(): number {
    return this.places.find((place) => !this.inSeat(place)) ?? -1;
  }

  /** "Player 1", or the next one that nobody has. */
  private usualName(): string {
    for (let n = 1; ; n++) {
      if (!this.members.some(({ name }) => name === `Player ${n}`)) return `Player ${n}`;
    }
  }

  /** Counts the teams in the lobby, and in a match looks whether everyone is there. */
  private checkTeams(): void {
    const { state } = this;
    if (!state.playing) {
      const teams = seatedIn(state).map(({ seat }) => teamAt(seat));
      state.size1 = teams.filter((team) => team === team_1).length;
      state.size2 = teams.length - state.size1;
    }
    // A question ends when one of the two is gone, or when the match starts.
    for (const member of this.members) {
      if (state.playing || !member.here || !this.mateOf(member)?.here) member.asks = false;
    }
    state.waiting = state.playing && freePlace(state) !== null;
  }

  /** One tick, from one message of each player. */
  private play(): void {
    const { running } = this;
    for (const [id, member] of this.state.members) {
      const inputs = this.inputs.get(id);
      const seat = seatAt(member.seat, this.sizes);
      // The dev server brings rooms back after a change of the code, but not what was heard in them.
      if (!running || !seat || !this.hearing.has(id)) {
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
    for (const input of this.steps) this.step(input);
    this.world.write(this.state.world);
  }

  private step(input: TickInput): void {
    const { state } = this.world;
    const thrown = this.world.step(input);
    const touched = touchedRows & this.playedRows;
    this.spins.follow(state, touched);
    this.touches.follow(state, touched);
    const goal = this.scorers.follow(state, touched);
    if (goal && !goal.own && this.spinFoul && this.spins.spun(goal.rod)) this.world.callFoul(RODS[goal.rod].team);
    else if (goal) {
      const player = this.members.find(({ seat }) => plays(seat, this.sizes, goal.rod));
      if (player) player[goal.own ? 'ownGoals' : 'goals']++;
      if (isWon(state)) this.sumUp();
    }
    if (!thrown) return;
    this.world.seed = randomSeed();
    this.forgetTouches();
  }

  /** Tells every player what their rows did in the match. */
  private sumUp(): void {
    const { time, best, saves } = this.touches;
    const sum = (counts: ArrayLike<number>, rods: readonly number[]) => rods.reduce((total, rod) => total + counts[rod], 0);
    const rods = RODS.map((_, rod) => rod);
    const all = Math.max(1, sum(time, rods));
    for (const member of seatedIn(this.state)) {
      const own = rods.filter((rod) => plays(member.seat, this.sizes, rod));
      member.bestShot = Math.round(Math.max(...own.map((rod) => best[rod])));
      member.ballTime = Math.round((100 * sum(time, own)) / all);
      member.saves = Math.min(255, sum(saves.count, own));
    }
  }

  /** There is a new ball, which nobody has touched. */
  private forgetTouches(): void {
    this.scorers.forget();
    this.spins.forget();
    this.touches.forget();
  }

  /** A new match from 0:0. */
  private begin(): void {
    this.world = new World();
    const { arena, spinFoul, rowLimit } = readLook(JSON.parse(this.state.look));
    this.world.arena = arena;
    this.world.rowLimit = rowLimit;
    this.spinFoul = spinFoul;
    this.scorers = new Scorers();
    this.spins = new Spins();
    this.touches = new Touches();
    for (const member of this.members) member.goals = member.ownGoals = member.bestShot = member.ballTime = member.saves = 0;
    this.world.seed = randomSeed();
    // The toss gives nobody an advantage, and the countdown before it lets everyone get to the table.
    this.world.open();
    this.world.write(this.state.world);
  }
}
