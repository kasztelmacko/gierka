import {
  attackSign,
  I,
  R,
  RAD_PER_UNIT,
  RODS,
  rodBase,
  SLIDE_INPUT_ONE,
  SLIDE_MAX,
  SPIN_INPUT_SHIFT,
  type SimState,
  type Team,
  TEAM_RODS,
  TICK_RATE,
  type TickInput,
  toMm,
} from '../../core/index.ts';
import { angleToTravel, travelToAngle } from './foot-travel.ts';
import { KeySlide, KeyTurn } from './key-row.ts';
import type { InputEvent } from './queue.ts';

export interface HeldRod {
  /** 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slot: number;
  /** Whether the mouse moves this rod. If not, the keys do. */
  readonly selected: boolean;
}

interface SampleContext {
  readonly team: Team;
  /** Travel of the foot per mouse count, in mm, both along the rod and across it. */
  readonly mmPerCount: number;
  /** Current rod positions, so a slide into the end stop is not stored up. */
  readonly state: SimState;
}

export const PICK = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];

/** The slots of a pair of rods that one key picks together. */
interface Preset {
  readonly mouse: number;
  readonly keys: number;
}

/** By key code. Players cannot change these yet. */
export const PRESETS: Readonly<Record<string, Preset>> = {
  KeyQ: { mouse: 0, keys: 1 },
  KeyE: { mouse: 3, keys: 2 },
};

/** Up and down the screen, as the mouse counts it. */
export const SLIDE_KEYS: Record<string, 1 | -1> = { KeyW: -1, KeyS: 1 };
/** Left and right on the screen. */
export const TURN_KEYS: Record<string, 1 | -1> = { KeyA: -1, KeyD: 1 };
/** Held for small adjustments: a slow slide, and a tilt instead of a flick. */
export const SHIFT = ['ShiftLeft', 'ShiftRight'];

/**
 * A slow hand moves the mouse by single counts, and browsers do not always say exactly when.
 * Copied one by one they would jerk the foot, which would knock the ball away instead of
 * pushing it. The foot therefore glides after the hand and closes the distance in about
 * this time.
 */
const FOLLOW_TICKS = 0.05 * TICK_RATE;
/** This far behind it closes the distance twice as fast, and further behind faster still, so quick shots stay direct. */
const FOLLOW_MM = 4;
/** Smallest step, about one unit of a rod command. Less would round to nothing and stop the foot short. */
const MIN_STEP_MM = 0.006;

/** How much of the distance to the hand the foot covers in this tick. */
function followed(mm: number): number {
  const far = mm / FOLLOW_MM;
  const rate = (1 + far * far) / FOLLOW_TICKS;
  // Divided so that it never swings past the speed of a fast hand.
  const step = Math.max((Math.abs(mm) * rate) / (1 + rate), MIN_STEP_MM);
  return Math.sign(mm) * Math.min(Math.abs(mm), step);
}

/** Mouse movement meant for one rod that the rod has not made yet, in mm. */
class Pending {
  private counts = 0;
  private mm = 0;

  add(counts: number): void {
    this.counts += counts;
  }

  /** The distance asked of the rod in this tick. */
  ask(mmPerCount: number): number {
    this.mm += this.counts * mmPerCount;
    this.counts = 0;
    return followed(this.mm);
  }

  /** Takes off what this tick's command covers. The rest waits, so no movement is lost. */
  done(mm: number): void {
    this.mm -= mm;
  }

  clear(): void {
    this.counts = 0;
    this.mm = 0;
  }
}

const SPIN_UNIT = SPIN_INPUT_SHIFT * RAD_PER_UNIT;
const SLIDE_UNIT = SLIDE_MAX / SLIDE_INPUT_ONE;
const SPIN_LIMIT = 32767;

const wholeUnits = (exact: number, limit: number) =>
  Math.max(-limit, Math.min(limit, Math.round(exact)));

/**
 * Turns keys and mouse movement into rod commands. The rod picked last with 1 to 4
 * slides with the mouse's up and down movement and turns with its left and right
 * movement. The rod picked before it belongs to the keys: W and S slide it, and A and D
 * flick it. With Shift they slide it slowly and tilt it. Q and E pick both rods at once. Any
 * other rod keeps the motion it already has.
 *
 * Gets every event of a tick, then is sampled once for that tick.
 */
export class RodControls {
  private readonly pressed = new Set<string>();
  /**
   * One per rod, so that movement from before a pick in the same tick still goes to the
   * rod that was picked then.
   */
  private readonly spins = PICK.map(() => new Pending());
  private readonly slides = PICK.map(() => new Pending());
  private readonly slide = new KeySlide();
  private readonly turn = new KeyTurn();
  /** A and D as far as they are down since the last pick, the newest last. */
  private turnKeys: string[] = [];
  private slots: readonly number[] = [0, 1, 2, 3];
  private mouseSlot = 3;
  private keySlot = 2;

  /** Which rows this player has, two at least. The front two are picked first. */
  setSlots(slots: readonly number[]): void {
    if (slots.join() === this.slots.join()) return;
    this.release();
    this.slots = slots;
    this.mouseSlot = slots[slots.length - 1];
    this.keySlot = slots[slots.length - 2];
  }

  /** Slide of the keyboard rod in this tick, in mm down the screen. The newest key counts, here and below. */
  private keySlide(): number {
    const key = [...this.pressed].findLast((code) => code in SLIDE_KEYS);
    return this.slide.ask(key ? SLIDE_KEYS[key] : 0, this.shift());
  }

  /** Turn of the keyboard rod in this tick, in mm of foot travel to the right. */
  private keyTurn(): number {
    const key = this.turnKeys.at(-1);
    return this.turn.ask(key ? TURN_KEYS[key] : 0, this.shift());
  }

  private shift(): boolean {
    return SHIFT.some((code) => this.pressed.has(code));
  }

  handle(event: InputEvent): void {
    if (event.type === 'move') {
      this.spins[this.mouseSlot].add(event.dx);
      this.slides[this.mouseSlot].add(event.dy);
      return;
    }
    if (!event.down) {
      this.pressed.delete(event.code);
      this.turnKeys = this.turnKeys.filter((code) => code !== event.code);
      return;
    }
    this.pressed.add(event.code);
    if (event.code in TURN_KEYS) {
      this.spins[this.keySlot].clear();
      this.turnKeys.push(event.code);
      return;
    }
    if (event.code in PRESETS) {
      this.pick(PRESETS[event.code]);
      return;
    }
    const slot = PICK.indexOf(event.code);
    if (slot !== this.mouseSlot) this.pick({ mouse: slot, keys: this.mouseSlot });
  }

  /** Gives one rod to the mouse and one to the keys. Does nothing unless this player has both. */
  private pick({ mouse, keys }: Preset): void {
    if (!this.slots.includes(mouse) || !this.slots.includes(keys)) return;
    // A rod that comes to the keys stays put until a new press.
    if (keys !== this.keySlot) this.turnKeys = [];
    this.mouseSlot = mouse;
    this.keySlot = keys;
  }

  sample({ team, mmPerCount, state }: SampleContext, out: TickInput): void {
    // From the player's point of view: moving the mouse up slides up the screen,
    // and moving it right kicks to the right, for both teams.
    const sign = attackSign(team);
    const keySlid = this.keySlide();
    const keyTurned = this.keyTurn();
    this.spins.forEach((turning, slot) => {
      const rod = TEAM_RODS[team][slot];
      const base = rod * I.size;

      const angle = state[rodBase(rod) + R.target] * RAD_PER_UNIT;
      const travel = angleToTravel(angle);
      const turnByKey = slot === this.keySlot ? keyTurned : 0;
      const turn = sign * (turning.ask(mmPerCount) + turnByKey);
      const spin = wholeUnits((travelToAngle(travel + turn) - angle) / SPIN_UNIT, SPIN_LIMIT);
      turning.done(sign * (angleToTravel(angle + spin * SPIN_UNIT) - travel) - turnByKey);

      const sliding = this.slides[slot];
      const slideByKey = slot === this.keySlot ? keySlid : 0;
      const asked = sign * (sliding.ask(mmPerCount) + slideByKey);
      const slide = wholeUnits(asked / SLIDE_UNIT, SLIDE_INPUT_ONE);
      sliding.done(sign * slide * SLIDE_UNIT - slideByKey);

      const held = slot === this.mouseSlot || slot === this.keySlot;
      out[base + I.spin] = spin;
      out[base + I.hold] = held || spin !== 0 ? 1 : 0;
      out[base + I.slide] = slide;
      const y = toMm(state[rodBase(rod) + R.y]);
      const limit = RODS[rod].travel;
      if ((y >= limit && asked > 0) || (y <= -limit && asked < 0)) sliding.clear();
    });
  }

  /** How much strength the hand on the keys has left for flicks, from 0 to 1. */
  get strength(): number {
    return this.turn.strength;
  }

  held(): readonly HeldRod[] {
    return [
      { slot: this.mouseSlot, selected: true },
      { slot: this.keySlot, selected: false },
    ];
  }

  /** Forgets pressed keys and pending movement, but not which rods are picked. */
  release(): void {
    this.pressed.clear();
    this.turnKeys = [];
    for (const pending of [...this.spins, ...this.slides]) pending.clear();
  }
}
