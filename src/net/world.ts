import {
  type ArenaId, createInput, createState, I, MAX_SCORE, R, ROD_COUNT, rodBase, S, type SimState, START_LAYOUT, step,
  type Team, team_1, TICK_RATE, type TickInput, tossBall,
} from '../core/index.ts';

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

/** A match: the state of the physics and what is needed to play it ahead of the server. */
export class World {
  readonly state: SimState = createState(START_LAYOUT);
  seed = 0;
  arena: ArenaId = 'standard';
  private readonly moves = new Float64Array(ROD_COUNT * 2);
  private readonly guess = createInput();

  write(out: { [index: number]: number; length: number; push(value: number): unknown }): void {
    const put = (at: number, value: number) => {
      if (at >= out.length) out.push(value);
      else if (out[at] !== value) out[at] = value;
    };
    this.state.forEach((value, i) => put(i, value));
    this.moves.forEach((value, i) => put(MOVES + i, Math.round(value * MOVE_ONE)));
    put(SEED, this.seed);
  }

  read(from: ArrayLike<number>): void {
    for (let i = 0; i < STATE_SIZE; i++) this.state[i] = from[i];
    this.moves.forEach((_, i) => (this.moves[i] = from[MOVES + i] / MOVE_ONE));
    this.seed = from[SEED];
  }

  toss(seed: number): void {
    tossBall(this.state, seed);
  }

  /** Puts the ball at the attack of the team and every row upright, but keeps the score. */
  putBack(team: Team): void {
    const { state } = this;
    const [x, y] = START_LAYOUT.ball!;
    const kept = [S.tick, S.score_team_1, S.score_team_2].map((word) => [word, state[word]]);
    state.set(createState({ ...START_LAYOUT, ball: [team === team_1 ? x : -x, y] }));
    for (const [word, value] of kept) state[word] = value;
  }

  /** One step of the physics. True if the ball was thrown in, which uses up the seed. */
  step(input: TickInput): boolean {
    if (isOver(this.state)) return false;
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      for (const [i, word] of [I.slide, I.spin].entries()) {
        const at = rod * 2 + i;
        this.moves[at] += (input[rod * I.size + word] - this.moves[at]) * NEWEST;
      }
    }
    const paused = this.state[S.goalTimer] > 0;
    step(this.state, input, this.arena);
    // The pause after a goal, or after the ball left play, is over.
    const thrown = paused && this.state[S.goalTimer] === 0;
    if (thrown) this.toss(this.seed);
    return thrown;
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
