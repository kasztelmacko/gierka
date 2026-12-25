import {
  createInput,
  createState,
  figureGap,
  I,
  LEG_LENGTH,
  RAD_PER_UNIT,
  S,
  type SimState,
  SPIN_INPUT_SHIFT,
  step,
  TICK_RATE,
  toMm,
  toUnits,
} from '../core/index.ts';
import type { InputQueue } from './input/queue.ts';
import type { RodControls } from './input/rod-controls.ts';
import { mmPerCount } from './input/mouse-velocity.ts';
import { ENEMY_ROD, moveBall, pinBall, playLayout, PLAY_SCOPE } from './lab.ts';
import { MOUSE_DPI_DEFAULT, type Settings } from './settings.ts';

const TICK_MS = 1000 / TICK_RATE;
/** After a longer stall (a hidden tab, a breakpoint) the lost time is skipped. */
const MAX_CATCH_UP_MS = 500;

/**
 * Runs the simulation at its fixed rate against the wall clock. This is the only
 * place where real time meets the simulation, and it only decides how many ticks
 * to run and which input events belong to each.
 */
export class Game {
  state: SimState;
  /** The state one tick earlier, for interpolation. */
  before: SimState;
  onTick: (state: SimState) => void = () => {};
  onPlaced: (state: SimState) => void = () => {};
  /** Velocity the current physics would have given the ball, in state units. */
  onHit: (vx: number, vy: number) => void = () => {};

  private readonly input = createInput();
  private situation: SimState;
  private clock = 0;
  private running = false;
  private ballDx = 0;
  private ballDy = 0;
  /** Vector mode pins the ball and only reports the hit. Kick mode lets the ball go. */
  vectorMode = true;

  constructor(
    private readonly queue: InputQueue,
    private readonly settings: Settings,
    private readonly controls: RodControls,
  ) {
    this.situation = this.freshSituation();
    this.state = this.situation.slice();
    this.before = this.state.slice();
    this.place(this.situation);
  }

  private freshSituation(): SimState {
    return createState(playLayout());
  }

  private place(from: SimState): void {
    const { scoreBlack, scoreGreen } = S;
    const score = [this.state[scoreBlack], this.state[scoreGreen]];
    this.state = from.slice();
    this.state[scoreBlack] = score[0];
    this.state[scoreGreen] = score[1];
    this.before = this.state.slice();
    this.onPlaced(this.state);
  }

  start(now: number): void {
    this.running = true;
    this.clock = now;
    this.queue.clear();
    this.controls.release();
  }

  pause(): void {
    this.running = false;
    this.queue.clear();
    this.controls.release();
    this.ballDx = 0;
    this.ballDy = 0;
  }

  /** Queues one ball step, in mm. A later tick applies it once. */
  nudgeBall(dx: number, dy: number): void {
    this.ballDx += dx;
    this.ballDy += dy;
  }

  setVectorMode(on: boolean): void {
    this.vectorMode = on;
    if (on) pinBall(this.state);
  }

  /** Moves a ball already in play onto the new speed range. */
  rescaleBall(fromMax: number, toMax: number): void {
    if (fromMax === toMax || fromMax <= 0) return;
    const factor = toMax / fromMax;
    const cap = toUnits((toMax * 1000) / TICK_RATE);
    for (const state of [this.state, this.before]) {
      let vx = toUnits(toMm(state[S.ballVX]) * factor);
      let vy = toUnits(toMm(state[S.ballVY]) * factor);
      const speed = Math.hypot(vx, vy);
      let spinFactor = factor;
      if (speed > cap) {
        spinFactor *= cap / speed;
        vx = Math.round((vx * cap) / speed);
        vy = Math.round((vy * cap) / speed);
      }
      state[S.ballVX] = vx;
      state[S.ballVY] = vy;
      state[S.ballWX] = Math.round(state[S.ballWX] * spinFactor);
      state[S.ballWY] = Math.round(state[S.ballWY] * spinFactor);
      state[S.ballWZ] = Math.round(state[S.ballWZ] * spinFactor);
    }
  }

  /** Puts everything back to the start of the chosen situation. */
  resetSituation(): void {
    this.situation = this.freshSituation();
    this.place(this.situation);
  }

  /** Makes the current moment the one that retry() returns to. */
  saveSituation(): void {
    this.situation = this.state.slice();
  }

  retry(): void {
    this.place(this.situation);
  }

  /** Runs every tick that is due and returns how far time is into the next one, 0 to 1. */
  advance(now: number): number {
    if (!this.running) return 1;
    if (now - this.clock > MAX_CATCH_UP_MS) this.clock = now - TICK_MS;
    while (this.clock + TICK_MS <= now) {
      this.clock += TICK_MS;
      this.liveTick();
    }
    return (now - this.clock) / TICK_MS;
  }

  private liveTick(): void {
    this.input.fill(0);
    this.sampleControls(this.clock);
    this.input[ENEMY_ROD * I.size + I.hold] = this.settings.enemyHeld ? 1 : 0;
    this.before.set(this.state);
    const wasVx = this.state[S.ballVX];
    const wasVy = this.state[S.ballVY];
    const gapBefore = figureGap(this.state, PLAY_SCOPE);
    step(this.state, this.input, PLAY_SCOPE);
    if (this.vectorMode) {
      const hit = pinBall(this.state);
      if (hit.vx !== 0 || hit.vy !== 0) this.onHit(hit.vx, hit.vy);
    } else if (
      gapBefore < 8 &&
      (this.state[S.ballVX] !== wasVx || this.state[S.ballVY] !== wasVy) &&
      (this.state[S.ballVX] !== 0 || this.state[S.ballVY] !== 0)
    ) {
      this.onHit(this.state[S.ballVX], this.state[S.ballVY]);
    }
    if (this.ballDx !== 0 || this.ballDy !== 0) {
      moveBall(this.state, this.ballDx, this.ballDy);
      this.ballDx = 0;
      this.ballDy = 0;
    }
    this.before[S.ballX] = this.state[S.ballX];
    this.before[S.ballY] = this.state[S.ballY];
    if (this.vectorMode) {
      this.before[S.ballVX] = 0;
      this.before[S.ballVY] = 0;
    }
    this.onTick(this.state);
  }

  private sampleControls(until: number): void {
    for (const event of this.queue.take(until)) this.controls.handle(event);
    const travel = mmPerCount(this.settings.mouseMm, this.settings.mouseDpi, MOUSE_DPI_DEFAULT);
    this.controls.sample(
      {
        team: this.settings.team,
        unitsPerCount: travel / (SPIN_INPUT_SHIFT * RAD_PER_UNIT * LEG_LENGTH),
        mmPerCount: travel,
        state: this.state,
      },
      this.input,
    );
  }
}
