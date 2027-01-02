import { CONFIG } from '../../config.ts';
import { hits, S, type SimState, TICK_RATE, toMm } from '../../core/index.ts';

// Finds the sounds in the steps of the physics. A browser plays ahead of the server and goes over the same
// steps again whenever the server corrects it, so each sound must be told from one that was already heard.

/** The ball hits a figure or a bar, a wall, or the pitch. */
export type Noise = 'row' | 'wall' | 'ground';

export interface Sound {
  readonly noise: Noise;
  /** In m/s. */
  readonly speed: number;
  /** Where on the table, in mm from the middle. */
  readonly x: number;
}

/** The same sound this close to one that was heard is that one, which a correction has moved a little. */
const SAME_TICKS = 0.05 * TICK_RATE;
/** Unless it is this many times as hard. */
const HARDER = 1.6;
/** What a correction adds to the past is still heard if it is no older than this. */
const LATE_TICKS = 0.25 * TICK_RATE;

/**
 * A foot that swings from the ball speeds it up over many steps, which are one kick. Steps with less than this, in
 * m/s, only hold or roll the ball.
 */
const KICK_STEP = 0.04;
/** A kick is over once this many steps add nothing to it, and is heard after the other number of them at the latest. */
const KICK_GAP = 4;
const KICK_TICKS = 0.035 * TICK_RATE;

interface Kick {
  readonly start: number;
  /** Where the ball was. It can be far away by the time the kick is heard. */
  readonly x: number;
  /** Velocity of the ball before it. */
  readonly from: readonly [x: number, y: number, z: number];
  last: number;
  heard: boolean;
}

const velocity = (state: SimState) =>
  [metres(toMm(state[S.ballVX])), metres(toMm(state[S.ballVY])), metres(toMm(state[S.ballVZ]))] as const;

const metres = (perTick: number) => (perTick * TICK_RATE) / 1000;

export class Ears {
  private heard: { noise: Noise; tick: number; speed: number }[] = [];
  private newest = -Infinity;
  private tick = 0;
  private reached = 0;
  private ball: Kick['from'] = [0, 0, 0];
  private kick: Kick | null = null;
  /** The latest steps that belonged to a kick, each at its number in the ring. */
  private readonly kicked = new Float64Array(TICK_RATE).fill(-1);

  constructor(private readonly play: (sound: Sound) => void) {}

  /** To be called before each step of the match, also of one that is played again. */
  before(state: SimState): void {
    this.tick = state[S.tick];
    // Going back to an earlier step finds the later kicks anew.
    if (this.tick !== this.reached && this.kick && this.kick.start > this.tick) this.kick = null;
    this.ball = velocity(state);
  }

  after(state: SimState): void {
    const tick = state[S.tick];
    // A match that is over stands still.
    if (tick === this.tick) return;
    this.reached = tick;
    // Another match counts from the start again.
    if (tick < this.newest - 2 * TICK_RATE) {
      this.heard = [];
      this.kick = null;
      this.kicked.fill(-1);
      this.newest = tick;
    }
    this.newest = Math.max(this.newest, tick);
    if (tick < this.newest - LATE_TICKS) return;
    const x = toMm(state[S.ballX]);
    this.followKick(state, tick, x);
    // A foot that holds the ball down presses it against the pitch or a wall, which is no hit as long as the ball stays.
    const change = Math.hypot(...velocity(state).map((v, i) => v - this.ball[i]));
    for (const noise of ['wall', 'ground'] as const) this.hear(noise, tick, Math.min(metres(hits[noise]), change), x);
  }

  private followKick(state: SimState, tick: number, x: number): void {
    const pushed = metres(hits.row) >= KICK_STEP;
    if (pushed) {
      // After a correction this may be the middle of a kick that was heard.
      if (!this.kick) this.kick = { start: tick, x, from: this.ball, last: tick, heard: this.wasKicked(tick) };
      this.kick.last = tick;
      this.kicked[tick % TICK_RATE] = tick;
    }
    const { kick } = this;
    if (!kick) return;
    const over = tick - kick.last >= KICK_GAP;
    if (!kick.heard && (over || tick - kick.start >= KICK_TICKS)) {
      kick.heard = true;
      const now = velocity(state);
      this.hear('row', kick.start, Math.hypot(...now.map((v, i) => v - kick.from[i])), kick.x);
    }
    if (over) this.kick = null;
  }

  private wasKicked(tick: number): boolean {
    for (let before = tick - KICK_GAP; before < tick; before++) if (this.kicked[before % TICK_RATE] === before) return true;
    return false;
  }

  private hear(noise: Noise, tick: number, speed: number, x: number): void {
    if (speed < CONFIG.sound.quietest) return;
    const known = this.heard.some(
      (other) => other.noise === noise && Math.abs(other.tick - tick) < SAME_TICKS && speed < other.speed * HARDER,
    );
    if (known) return;
    this.heard = this.heard.filter((other) => other.tick > this.newest - LATE_TICKS - SAME_TICKS);
    this.heard.push({ noise, tick, speed });
    this.play({ noise, speed, x });
  }
}
