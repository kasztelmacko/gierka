import type { InputHandle, Predict, Room } from '@colyseus/sdk';
import {
  type ArenaId, createInput, createState, I, POS_ONE, R, RAD_PER_UNIT, ROD_COUNT, rodBase, S, type SimState, SPIN_INPUT_SHIFT,
  GOAL_PAUSE_TICKS, START_LAYOUT, TEAM_RODS, TICK_RATE, type TickInput, toMm,
} from '../core/index.ts';
import { clearRows, type HandsInput, packStep, unpackStep } from '../net/hands.ts';
import { readLook, type TableLook } from '../net/look.ts';
import { type Seat, seatAt, WHOLE } from '../net/seats.ts';
import { type Member, ROOM_NAME, type RoomState, sizesOf } from '../net/state.ts';
import { isOpening, STEPS, World } from '../net/world.ts';
import type { InputQueue } from './input/queue.ts';
import type { RodControls } from './input/rod-controls.ts';
import type { HitFinder } from './sound/hit-finder.ts';
import { mmPerCount } from './input/sensitivity.ts';
import type { Settings } from './settings/settings.ts';

const STEP_MS = 1000 / TICK_RATE;
/** What was guessed wrong glides to its right place in about this time. */
const SMOOTH_MS = 60;
/** Further than this, in mm, the ball was thrown in or put back, so it is shown there at once. */
const JUMP_MM = 100;
/** How often the ping is measured, in ms. */
const PING_EVERY_MS = 1000;
/** Without an answer for this long, the ping counts as unknown and is measured again. */
const PING_LOST_MS = 5000;
/** Rooms are at /?room=CODE. */
const ROOM_PARAM = 'room';
/** The pass back into the room after the page was loaded again. */
const PASS_KEY = 'room-pass';

/** Trying again lasts about as long as the server keeps the seat. */
const RECONNECT = { minUptime: 0, maxDelay: 1500, maxRetries: 22 };

interface Listener {
  /** Something in the lobby changed. Null outside of a room. */
  room(state: RoomState | null): void;
  tossed(by: string): void;
  /** The connection is lost and being repaired. */
  lost(): void;
  back(): void;
  /** The player is out of the room, or never got in. */
  failed(reason: 'closed' | 'lost' | 'unreachable'): void;
}

let lastLook = '';
let lastArena: ArenaId = 'standard';
/** The arena in the look of a room, which is only read again when it changed. */
function arenaIn(look: string): ArenaId {
  if (look !== lastLook) [lastLook, lastArena] = [look, readLook(JSON.parse(look)).arena];
  return lastArena;
}

type TableRoom = Room<unknown, RoomState>;
type Pose = Record<string, number>;

/** What is needed for playing, from the moment the player is in the room. */
interface Visit {
  readonly room: TableRoom;
  readonly input: InputHandle<HandsInput>;
  readonly predict: Predict<RoomState>;
  readonly world: World;
  readonly shown: { pose(): Pose };
}

/**
 * The room this player is in, if any, and its match. The server plays the match. Colyseus sends it the
 * own input and calls the same physics here, ahead of the server, so that the own rows move at once.
 */
export class Online {
  /** What to draw. The numbers lie between two steps, so there is no earlier state. */
  readonly state = Float64Array.from(createState(START_LAYOUT));

  /** Time to the server and back in ms, or null if it is not known. */
  ping: number | null = null;
  private pingedAt = -Infinity;
  /** Whether the answer is still on its way. A second question would spoil the time of the first. */
  private pinging = false;

  private visit: Visit | null = null;
  /** Counts the attempts, so that a late answer to an earlier one is ignored. */
  private attempt = 0;
  private handsOn = false;
  private clock = 0;
  private readonly own = createInput();
  private readonly ahead = createState(START_LAYOUT);

  constructor(
    private readonly queue: InputQueue,
    private readonly settings: Settings,
    private readonly controls: RodControls,
    private readonly hitFinder: HitFinder,
    private readonly listener: Listener,
  ) {}

  /** The room in the address of the page. */
  static invited(): string | null {
    return new URL(location.href).searchParams.get(ROOM_PARAM);
  }

  static link(code: string): string {
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set(ROOM_PARAM, code);
    return url.href;
  }

  get code(): string | null {
    return this.visit?.room.roomId ?? null;
  }

  get id(): string | null {
    return this.visit?.room.sessionId ?? null;
  }

  get playing(): boolean {
    return this.visit?.room.state.playing ?? false;
  }

  get seat(): Seat | null {
    if (!this.visit) return null;
    const { state, sessionId } = this.visit.room;
    return seatAt(state.members.get(sessionId)?.seat ?? -1, sizesOf(state));
  }

  /** The numbers of the server, which nobody can take back: for the score. */
  get settled(): ArrayLike<number> {
    return this.visit?.room.state.world ?? this.state;
  }

  /**
   * Whether the first ball is still to come, so that none is drawn. The server knows, but this browser plays
   * ahead of it and throws the ball in a little earlier. At first its own numbers are not those of this match yet.
   */
  get opening(): boolean {
    const tick = this.visit?.world.state[S.tick] ?? 0;
    const thrown = tick >= GOAL_PAUSE_TICKS && tick < GOAL_PAUSE_TICKS + TICK_RATE;
    return isOpening(this.settled) && !thrown;
  }

  /** Goes to a room, or opens a new one. */
  async enter(code: string | null): Promise<void> {
    this.leave();
    const attempt = this.attempt;
    try {
      const sdk = await import('@colyseus/sdk');
      const client = new sdk.Client(location.origin);
      const options = { name: this.settings.name };
      const pass = code === null ? null : readPass(code);
      let room: TableRoom | null = null;
      // After a reload the seat is still there. If not, the player comes in like anyone else.
      if (pass) room = await client.reconnect<RoomState>(pass).catch(() => null);
      if (!room && code === null) room = await client.create<RoomState>(ROOM_NAME, { ...options, look: readLook(this.settings) });
      if (!room) room = await client.joinById<RoomState>(code!, options);
      if (attempt !== this.attempt) {
        void room.leave();
        return;
      }
      this.arrive(room, sdk);
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.leave();
      // The server answers with a code. Without one it was not reached at all.
      this.listener.failed((error as { code?: number }).code ? 'closed' : 'unreachable');
    }
  }

  private arrive(room: TableRoom, sdk: typeof import('@colyseus/sdk')): void {
    Object.assign(room.reconnection, RECONNECT);
    const update = () => {
      if (this.visit?.room === room) this.listener.room(room.state);
    };
    room.onStateChange.once(() => {
      this.visit = this.prepare(room, sdk);
      savePass(room);
      update();
      const callbacks = sdk.Callbacks.get(room);
      for (const field of ['size1', 'size2', 'look', 'host', 'playing', 'waiting'] as const) callbacks.listen(field, later(update), false);
      // Goals and pings change during a match, and nothing but the stats shows them.
      const follow = (member: Member) => {
        for (const field of ['name', 'seat', 'here', 'ready', 'asks'] as const) callbacks.listen(member, field, later(update), false);
      };
      callbacks.onAdd('members', (member) => {
        follow(member);
        later(update)();
      }, false);
      for (const member of room.state.members.values()) follow(member);
      callbacks.onRemove('members', later(update));
    });
    room.onMessage('tossed', (by: string) => this.listener.tossed(by));
    room.onDrop(() => this.listener.lost());
    room.onReconnect(() => {
      // The new pass is only there after this.
      queueMicrotask(() => savePass(room));
      this.listener.back();
      update();
    });
    room.onLeave(() => {
      if (this.visit?.room !== room) return;
      this.leave();
      this.listener.failed('lost');
    });
  }

  private prepare(room: TableRoom, { Predict }: typeof import('@colyseus/sdk')): Visit {
    const input = room.input<HandsInput>();
    const predict = Predict.get(room);
    const world = new World();
    const shown = predict.sim({
      input,
      world: { match: world },
      step: (_, { match }, message) => this.play(match, message, room.state),
      adopt: ({ match }) => {
        match.arena = arenaIn(room.state.look);
        if (room.state.world.length > 0) match.read(room.state.world);
      },
      pose: ({ match }) => poseOf(match.state),
      smoothMs: SMOOTH_MS,
      snap: JUMP_MM,
    });
    return { room, input, predict, world, shown };
  }

  /** One tick ahead of the server: the own hands as they are, and those of the others as expected. */
  private play(world: World, message: object, { playing, waiting }: RoomState): void {
    if (!playing || waiting) return;
    const { seat } = this;
    for (let step = 0; step < STEPS; step++) {
      const input = world.expect();
      if (seat) {
        clearRows(input, seat);
        unpackStep(message, step, seat, input);
      }
      this.hitFinder.before(world.state);
      world.step(input);
      this.hitFinder.after(world.state);
    }
  }

  leave(): void {
    this.attempt++;
    const { visit } = this;
    this.visit = null;
    this.ping = null;
    this.pingedAt = -Infinity;
    this.pinging = false;
    if (!visit) return;
    sessionStorage.removeItem(PASS_KEY);
    void visit.room.leave();
  }

  private say(type: string, message?: unknown): void {
    this.visit?.room.send(type, message);
  }

  sit = (place: number) => this.say('seat', place);
  swap = (wanted: boolean) => this.say('swap', wanted);
  ready = (ready: boolean) => this.say('ready', ready);
  decorate = (look: TableLook) => this.say('look', look);
  begin = () => this.say('start');
  end = () => this.say('stop');
  toss = () => this.say('toss');
  reset = () => this.say('reset');
  rename = () => this.say('name', this.settings.name);

  start(): void {
    this.handsOn = true;
    this.letGo();
  }

  /** The match goes on, but this player lets go of the rows. */
  pause(): void {
    this.handsOn = false;
    this.letGo();
  }

  private letGo(): void {
    this.queue.clear();
    this.controls.release();
  }

  /** Asks the server for a sign of life now and then. */
  measurePing(now: number): void {
    const { visit } = this;
    if (!visit || now - this.pingedAt < (this.pinging ? PING_LOST_MS : PING_EVERY_MS)) return;
    if (this.pinging) this.ping = null;
    this.pingedAt = now;
    this.pinging = true;
    visit.room.ping((ms) => {
      if (this.visit !== visit) return;
      this.ping = ms;
      this.pinging = false;
      this.say('ping', ms);
    });
  }

  /** Runs whenever the page draws, also in the lobby. */
  frame(now: number): void {
    const { visit } = this;
    if (!visit) return;
    const ticks = visit.predict.tick(now);
    // The steps end now, whatever was skipped before.
    const due = ticks * STEPS * STEP_MS;
    if (this.clock + due > now || this.clock + due < now - 2 * STEPS * STEP_MS) this.clock = now - due;
    for (let i = 0; i < ticks; i++) this.send(visit);
    if (this.playing) this.look(visit.shown.pose());
  }

  /** Turns the time of one tick into a message with what the hands did. */
  private send({ input, world }: Visit): void {
    const { seat } = this;
    const active = seat !== null && this.handsOn && this.playing;
    this.ahead.set(world.state);
    for (let step = 0; step < STEPS; step++) {
      this.clock += STEP_MS;
      this.own.fill(0);
      if (active) this.useHands(seat);
      packStep(this.own, seat ?? WHOLE[0], step, input.data);
    }
    input.send();
  }

  private useHands(seat: Seat): void {
    for (const event of this.queue.take(this.clock)) this.controls.handle(event);
    this.controls.sample(
      { team: seat.team, mmPerCount: mmPerCount(this.settings.mouseSensitivity), state: this.ahead },
      this.own,
    );
    turnTargets(this.ahead, this.own, seat);
  }

  private look(pose: Pose): void {
    const { state } = this;
    const { world } = this.visit!;
    state.set(world.state);
    // Only the turning of the ball needs it, and it has to run evenly.
    state[S.tick] = this.clock / STEP_MS;
    state[S.ballX] = pose.x * POS_ONE;
    state[S.ballY] = pose.y * POS_ONE;
    state[S.ballZ] = pose.z * POS_ONE;
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      state[rodBase(rod) + R.y] = pose[SLIDES[rod]] * POS_ONE;
      state[rodBase(rod) + R.angle] = Math.atan2(pose[SINES[rod]], pose[COSINES[rod]]) / RAD_PER_UNIT;
    }
  }
}

const RODS = Array.from({ length: ROD_COUNT }, (_, rod) => rod);
const SLIDES = RODS.map((rod) => `slide${rod}`);
const SINES = RODS.map((rod) => `sine${rod}`);
const COSINES = RODS.map((rod) => `cosine${rod}`);

/** Everything that moves, as numbers that Colyseus can blend. An angle would jump at a full turn. */
function poseOf(state: SimState): Pose {
  const pose: Pose = { x: toMm(state[S.ballX]), y: toMm(state[S.ballY]), z: toMm(state[S.ballZ]) };
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const angle = state[rodBase(rod) + R.angle] * RAD_PER_UNIT;
    pose[SLIDES[rod]] = toMm(state[rodBase(rod) + R.y]);
    pose[SINES[rod]] = Math.sin(angle);
    pose[COSINES[rod]] = Math.cos(angle);
  }
  return pose;
}

/** Turns the own rows of a state to where the hand is after this step. */
function turnTargets(state: SimState, input: TickInput, { team, slots }: Seat): void {
  for (const slot of slots) {
    const rod = TEAM_RODS[team][slot];
    state[rodBase(rod) + R.target] += input[rod * I.size + I.spin] * SPIN_INPUT_SHIFT;
  }
}

/** Runs once, after everything that arrived together has been read. */
function later(action: () => void): () => void {
  let waiting = false;
  return () => {
    if (waiting) return;
    waiting = true;
    queueMicrotask(() => {
      waiting = false;
      action();
    });
  };
}

const savePass = ({ roomId, reconnectionToken }: Room) =>
  sessionStorage.setItem(PASS_KEY, JSON.stringify([roomId, reconnectionToken]));

function readPass(code: string): string | null {
  const [room, pass] = JSON.parse(sessionStorage.getItem(PASS_KEY) ?? '[]') as string[];
  return room === code ? pass : null;
}
