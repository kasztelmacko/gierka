import { CONFIG } from '../../config.ts';
import { lastHits, S, type SimState, TICK_RATE, toMm } from '../../core/index.ts';
import type { Surface } from './ball-waves.ts';

// Finds the hits of the ball in the steps of the physics. A browser plays ahead of the server and goes over the same
// steps again whenever the server corrects it, so each hit must be told from one that was already heard.

export interface BallHit {
  readonly surface: Surface;
  /** In m/s. */
  readonly speed: number;
  /** How fast the ball is after it, in m/s. */
  readonly after: number;
  /** Where the ball was, in mm from the middle of the pitch. */
  readonly at: Place;
  /** Which way the ball was pushed, along and across the pitch. Shorter than 1 if it was pushed up or down as well. */
  readonly push: readonly [x: number, y: number];
}

type Place = readonly [x: number, y: number, z: number];

/** The same hit this close to one that was heard is that one, which a correction has moved a little. */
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
  readonly at: Place;
  /** Velocity of the ball before it. */
  readonly from: Place;
  last: number;
  heard: boolean;
}

const placeOf = (state: SimState): Place => [toMm(state[S.ballX]), toMm(state[S.ballY]), toMm(state[S.ballZ])];

const velocity = (state: SimState): Place =>
  [metres(toMm(state[S.ballVX])), metres(toMm(state[S.ballVY])), metres(toMm(state[S.ballVZ]))];

/** How the velocity of the ball has changed since. */
const changeFrom = (from: Place, state: SimState): Place => {
  const [x, y, z] = velocity(state);
  return [x - from[0], y - from[1], z - from[2]];
};

const metres = (perTick: number) => (perTick * TICK_RATE) / 1000;

export class HitFinder {
  private heard: { surface: Surface; tick: number; speed: number }[] = [];
  private newest = -Infinity;
  private tick = 0;
  private reached = 0;
  private ball: Kick['from'] = [0, 0, 0];
  private kick: Kick | null = null;
  /** The latest steps that belonged to a kick, each at its number in the ring. */
  private readonly kicked = new Float64Array(TICK_RATE).fill(-1);

  constructor(private readonly found: (hit: BallHit) => void) {}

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
    const at = placeOf(state);
    this.followKick(state, tick, at);
    // A foot that holds the ball down presses it against the pitch or a wall, which is no hit as long as the ball stays.
    const change = changeFrom(this.ball, state);
    const most = Math.hypot(...change);
    for (const surface of ['wall', 'post', 'ground'] as const) this.hear(surface, tick, Math.min(metres(lastHits[surface]), most), at, change, state);
  }

  private followKick(state: SimState, tick: number, at: Place): void {
    const pushed = metres(lastHits.row) >= KICK_STEP;
    if (pushed) {
      // After a correction this may be the middle of a kick that was heard.
      if (!this.kick) this.kick = { start: tick, at, from: this.ball, last: tick, heard: this.wasKicked(tick) };
      this.kick.last = tick;
      this.kicked[tick % TICK_RATE] = tick;
    }
    const { kick } = this;
    if (!kick) return;
    const over = tick - kick.last >= KICK_GAP;
    if (!kick.heard && (over || tick - kick.start >= KICK_TICKS)) {
      kick.heard = true;
      const change = changeFrom(kick.from, state);
      this.hear('row', kick.start, Math.hypot(...change), kick.at, change, state);
    }
    if (over) this.kick = null;
  }

  private wasKicked(tick: number): boolean {
    for (let before = tick - KICK_GAP; before < tick; before++) if (this.kicked[before % TICK_RATE] === before) return true;
    return false;
  }

  private hear(surface: Surface, tick: number, speed: number, at: Place, change: Place, state: SimState): void {
    if (speed < CONFIG.sound.quietest) return;
    const known = this.heard.some(
      (other) => other.surface === surface && Math.abs(other.tick - tick) < SAME_TICKS && speed < other.speed * HARDER,
    );
    if (known) return;
    this.heard = this.heard.filter((other) => other.tick > this.newest - LATE_TICKS - SAME_TICKS);
    this.heard.push({ surface, tick, speed });
    const size = Math.hypot(...change) || 1;
    this.found({ surface, speed, after: Math.hypot(...velocity(state)), at, push: [change[0] / size, change[1] / size] });
  }
}
