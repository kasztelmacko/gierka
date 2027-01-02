import { CONFIG } from '../config.ts';
import {
  type ArenaId, attackSign, BALL_R, createInput, createState, GOAL_PAUSE_TICKS, I, MAX_SCORE, R, ROD_COUNT, rodBase, RODS, S,
  type SimState, START_LAYOUT, step, type Team, team_1, team_2, TEAM_RODS, TICK_RATE, type TickInput, tossBall, toUnits,
} from '../core/index.ts';
import { RowClock } from './row-limit.ts';

// The match as the server and the browsers play it. Both run this same code.

/** Input goes over the network this many times a second. */
export const NET_RATE = 120;
/** Steps of the physics for each of them. */
export const STEPS = TICK_RATE / NET_RATE;

const STATE_SIZE = createState(START_LAYOUT).length;
/** How fast each row has been slid and turned of late, per step. */
const MOVES = STATE_SIZE;
/** The number that the next toss after a goal is made from, so that browsers can show it at once. */
const SEED = MOVES + ROD_COUNT * 2;
/** The team that gets the ball after a foul of the other one, plus 1, until it has it. Else 0. */
const FOUL = SEED + 1;
/** The row that has the ball, plus 1, and since which tick, if the time of the rows is limited. Else 0. */
const ROW = FOUL + 1;
const ROW_SINCE = ROW + 1;

/** The row that gets the ball after a foul, and how far in front of it the ball lies, in mm. */
const FOUL_SLOT = CONFIG.spinFoul.ballForRow - 1;
const IN_FRONT = 27;

/** A hand of which nothing has been heard yet probably goes on for a moment. */
const FADE = 0.94;
/** Weight of the newest step in the speed of a hand. */
const NEWEST = 0.12;
/** The speeds are kept as whole numbers of this size. */
const MOVE_ONE = 16;

/** Whether a team has all its goals, going by the numbers of a match. */
export const isWon = (numbers: ArrayLike<number>): boolean =>
  Math.max(numbers[S.score_team_1], numbers[S.score_team_2]) >= MAX_SCORE;

/** Whether the pause after the last goal is over too. From then on the match stands still. */
export const isOver = (numbers: ArrayLike<number>): boolean => isWon(numbers) && numbers[S.goalTimer] <= 1;

/** Whether the match still counts down to its first toss, going by its numbers. No ball is shown until then. */
export const isOpening = (numbers: ArrayLike<number>): boolean =>
  numbers[S.goalTimer] > 0 && numbers[S.tick] + numbers[S.goalTimer] === GOAL_PAUSE_TICKS;

/** The team that gets the ball after a foul, going by the numbers of a match, or null. */
export const ballAfterFoul = (numbers: ArrayLike<number>): Team | null =>
  numbers[FOUL] ? ((numbers[FOUL] - 1) as Team) : null;

/** How long a row has had the ball, in seconds. */
export interface RowTime {
  readonly rod: number;
  readonly seconds: number;
}

/** The row that has the ball, going by the numbers of a match, or null if there is none or its time does not count. */
export const rowTime = (numbers: ArrayLike<number>): RowTime | null =>
  numbers[ROW] && numbers[S.goalTimer] === 0
    ? { rod: numbers[ROW] - 1, seconds: (numbers[S.tick] - numbers[ROW_SINCE]) / TICK_RATE }
    : null;

/** Whether the match waits for a new ball because a row had the last one for too long, going by its numbers. */
export const isTimeUp = (numbers: ArrayLike<number>): boolean => numbers[S.goalTimer] > 0 && numbers[ROW] > 0;

/** A match: the state of the physics and what is needed to play it ahead of the server. */
export class World {
  readonly state: SimState = createState(START_LAYOUT);
  seed = 0;
  arena: ArenaId = 'standard';
  /** How many seconds a row may have the ball, or 0 for no limit. */
  rowLimit = 0;
  private foul = 0;
  private readonly clock = new RowClock();
  private readonly moves = new Float64Array(ROD_COUNT * 2);
  private readonly guess = createInput();
  private readonly waiting = createInput();

  write(out: { [index: number]: number; length: number; push(value: number): unknown }): void {
    const put = (at: number, value: number) => {
      if (at >= out.length) out.push(value);
      else if (out[at] !== value) out[at] = value;
    };
    this.state.forEach((value, i) => put(i, value));
    this.moves.forEach((value, i) => put(MOVES + i, Math.round(value * MOVE_ONE)));
    put(SEED, this.seed);
    put(FOUL, this.foul);
    put(ROW, this.clock.row);
    put(ROW_SINCE, this.clock.since);
  }

  read(from: ArrayLike<number>): void {
    for (let i = 0; i < STATE_SIZE; i++) this.state[i] = from[i];
    this.moves.forEach((_, i) => (this.moves[i] = from[MOVES + i] / MOVE_ONE));
    this.seed = from[SEED];
    this.foul = from[FOUL] ?? 0;
    this.clock.row = from[ROW] ?? 0;
    this.clock.since = from[ROW_SINCE] ?? 0;
  }

  /** Takes back the goal that this team has just scored. After the pause the other team gets the ball. */
  callFoul(team: Team): void {
    this.state[team === team_1 ? S.score_team_1 : S.score_team_2]--;
    this.foul = (team === team_1 ? team_2 : team_1) + 1;
  }

  get fouled(): boolean {
    return this.foul !== 0;
  }

  /** Whether the last row had the ball for too long, and the new one is still to come. */
  get timeUp(): boolean {
    return this.state[S.goalTimer] > 0 && this.clock.row > 0;
  }

  /** Measures the time of the row with the ball, and takes the ball away when it is up. */
  private followRow(): void {
    const { state, clock } = this;
    if (this.rowLimit === 0 || state[S.goalTimer] > 0) clock.stop();
    else if (clock.follow(state, this.rowLimit)) {
      this.hideBall();
      // The rows go back to the middle, as after any ball.
      state[S.stranded] = 1;
      state[S.goalTimer] = GOAL_PAUSE_TICKS;
    }
  }

  /** Puts the ball at rest in the middle, where no figure reaches it, while it is not shown. */
  private hideBall(): void {
    for (const word of [S.ballX, S.ballY, S.ballVX, S.ballVY, S.ballVZ, S.ballWX, S.ballWY, S.ballWZ]) this.state[word] = 0;
    this.state[S.ballZ] = toUnits(BALL_R);
  }

  /** Lays the ball in front of the middle figure of the third row of the team that did not foul. */
  private giveBall(): void {
    const team = (this.foul - 1) as Team;
    this.foul = 0;
    this.state[S.ballX] = toUnits(RODS[TEAM_RODS[team][FOUL_SLOT]].x + attackSign(team) * IN_FRONT);
    this.state[S.ballY] = 0;
  }

  /** Counts down to the first toss, which is made from the seed. Until then the ball is not shown. */
  open(): void {
    this.hideBall();
    this.state[S.goalTimer] = GOAL_PAUSE_TICKS;
  }

  toss(seed: number): void {
    this.foul = 0;
    this.clock.stop();
    tossBall(this.state, seed);
  }

  /** Puts the ball at the attack of the team and every row upright, but keeps the score. */
  putBack(team: Team): void {
    const { state } = this;
    const [x, y] = START_LAYOUT.ball!;
    const kept = [S.tick, S.score_team_1, S.score_team_2].map((word) => [word, state[word]]);
    state.set(createState({ ...START_LAYOUT, ball: [team === team_1 ? x : -x, y] }));
    for (const [word, value] of kept) state[word] = value;
    this.clock.stop();
  }

  /** One step of the physics. True if there is a new ball, which uses up the seed. */
  step(input: TickInput): boolean {
    if (isOver(this.state)) return false;
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      for (const [i, word] of [I.slide, I.spin].entries()) {
        const at = rod * 2 + i;
        this.moves[at] += (input[rod * I.size + word] - this.moves[at]) * NEWEST;
      }
    }
    const paused = this.state[S.goalTimer] > 0;
    const { timeUp } = this;
    step(this.state, this.foul ? this.still(input) : input, this.arena);
    // The pause after a goal or a foul, or after the ball left play, is over.
    const thrown = paused && this.state[S.goalTimer] === 0;
    if (thrown && this.foul) this.giveBall();
    else if (thrown) this.toss(this.seed);
    if (!timeUp) this.followRow();
    return thrown;
  }

  /** After a foul the rows wait in the middle, so that no figure stands where the ball will lie. */
  private still(input: TickInput): TickInput {
    this.waiting.fill(0);
    for (let at = I.hold; at < input.length; at += I.size) this.waiting[at] = input[at];
    return this.waiting;
  }

  /** What the hands probably do in the next step, going by what they did last. */
  expect(): TickInput {
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      const to = rod * I.size;
      for (const [i, word] of [I.slide, I.spin].entries()) {
        this.guess[to + word] = Math.round(this.moves[rod * 2 + i] *= FADE);
      }
      this.guess[to + I.hold] = this.state[rodBase(rod) + R.held];
    }
    return this.guess;
  }
}
