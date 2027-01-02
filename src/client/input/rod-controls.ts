import { CONFIG } from '../../config.ts';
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
import { type Action, actionOf, DEFAULT_KEYS, type Keys, PRESET_ACTIONS } from '../settings/keybinds.ts';
import { DEFAULT_PRESETS, type Pair, type Presets } from '../settings/presets.ts';
import { angleToTravel, travelToAngle } from './foot-travel.ts';
import { KeySlide, KeyTurn } from './key-row.ts';
import { MouseTurn } from './mouse-turn.ts';
import type { InputEvent } from './queue.ts';

export interface HeldRod {
  /** 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slot: number;
  /** Whether this is the primary rod, which the mouse moves. If not, it is the secondary one, which the keys move. */
  readonly primary: boolean;
}

export interface Strength {
  readonly mouse: number;
  readonly keys: number;
}

interface SampleContext {
  readonly team: Team;
  /** Travel of the foot per mouse count, in mm, both along the rod and across it. */
  readonly mmPerCount: number;
  /** Current rod positions, so a slide into the end stop is not stored up. */
  readonly state: SimState;
}

/** The actions that pick a primary rod, by its slot. */
const PICK: readonly Action[] = ['goalkeeper', 'defence', 'midfield', 'attack'];

/** Up and down the screen, as the mouse counts it. */
const SLIDES: Partial<Record<Action, 1 | -1>> = { up: -1, down: 1 };
/** Left and right on the screen. */
const TURNS: Partial<Record<Action, 1 | -1>> = { left: -1, right: 1 };

/**
 * A slow hand moves the mouse by single counts, and browsers do not always say exactly when.
 * Copied one by one they would jerk the foot, which would knock the ball away instead of
 * pushing it. The foot therefore glides after the hand and closes the distance in about
 * this time.
 */
const FOLLOW_TICKS = CONFIG.mouse.smoothing * TICK_RATE;
/** This far behind it closes the distance twice as fast, and further behind faster still, so quick shots stay direct. */
const FOLLOW_MM = CONFIG.mouse.smoothingDistance;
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

/** Movement meant for one rod that the rod has not made yet, in mm. */
class Pending {
  private counts = 0;
  private mm = 0;

  add(counts: number): void {
    this.counts += counts;
  }

  addMm(mm: number): void {
    this.mm += mm;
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
 * Turns keys and mouse movement into rod commands. The primary rod slides with the mouse's
 * up and down movement and turns with its left and right movement. The secondary rod belongs
 * to the keyboard: W and S slide it, and A and D flick it. With Shift they slide it slowly and
 * tilt it. 1 to 4 pick the primary rod, and the one before it becomes the secondary. Q and E
 * pick both at once, as the presets say. Those are the usual keys, which the player can change. Any other
 * rod keeps the motion it already has.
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
  private readonly mouseTurn = new MouseTurn();
  /** The keys for flicks as far as they are down since the last pick, the newest last. */
  private turnKeys: string[] = [];
  private keys = DEFAULT_KEYS;
  private presets = DEFAULT_PRESETS;
  private slots: readonly number[] = [0, 1, 2, 3];
  private primary = 3;
  private secondary = 2;

  /** The keys of the player. Lets go of those that are down. */
  setKeys(keys: Keys): void {
    if (keys === this.keys) return;
    this.release();
    this.keys = keys;
  }

  setPresets(presets: Presets): void {
    this.presets = presets;
  }

  /** Which rows this player has, two at least. The front two are picked first. */
  setSlots(slots: readonly number[]): void {
    if (slots.join() === this.slots.join()) return;
    this.release();
    this.slots = slots;
    this.primary = slots[slots.length - 1];
    this.secondary = slots[slots.length - 2];
  }

  /** Slide of the secondary rod in this tick, in mm down the screen. The newest key counts, here and below. */
  private keySlide(): number {
    const ways = [...this.pressed].map((code) => this.wayOf(SLIDES, code));
    return this.slide.ask(ways.findLast((way) => way !== 0) ?? 0, this.slow());
  }

  /** Turn of the secondary rod in this tick, in mm of foot travel to the right. */
  private keyTurn(): number {
    const key = this.turnKeys.at(-1);
    return this.turn.ask(key ? this.wayOf(TURNS, key) : 0, this.slow());
  }

  /** Whether the key for small adjustments is held: a slow slide, and a tilt instead of a flick. */
  private slow(): boolean {
    return [...this.pressed].some((code) => actionOf(this.keys, code) === 'slow');
  }

  /** The direction this key stands for, or 0. */
  private wayOf(ways: Partial<Record<Action, 1 | -1>>, code: string): 1 | -1 | 0 {
    const action = actionOf(this.keys, code);
    return (action && ways[action]) ?? 0;
  }

  handle(event: InputEvent): void {
    if (event.type === 'move') {
      this.spins[this.primary].add(event.dx);
      this.slides[this.primary].add(event.dy);
      return;
    }
    if (!event.down) {
      this.pressed.delete(event.code);
      this.turnKeys = this.turnKeys.filter((code) => code !== event.code);
      return;
    }
    this.pressed.add(event.code);
    if (this.wayOf(TURNS, event.code) !== 0) {
      this.spins[this.secondary].clear();
      this.turnKeys.push(event.code);
      return;
    }
    const action = actionOf(this.keys, event.code);
    const preset = PRESET_ACTIONS.findIndex((other) => other === action);
    if (preset !== -1) {
      this.pick(this.presets[preset]);
      return;
    }
    const slot = action ? PICK.indexOf(action) : -1;
    if (slot !== -1 && slot !== this.primary) this.pick({ primary: slot, secondary: this.primary });
  }

  /** Takes both rods in hand. Does nothing unless this player has both. */
  private pick({ primary, secondary }: Pair): void {
    if (!this.slots.includes(primary) || !this.slots.includes(secondary)) return;
    // A rod that becomes the secondary stays put until a new press.
    if (secondary !== this.secondary) this.turnKeys = [];
    this.primary = primary;
    this.secondary = secondary;
  }

  sample({ team, mmPerCount, state }: SampleContext, out: TickInput): void {
    // From the player's point of view: moving the mouse up slides up the screen,
    // and moving it right kicks to the right, for both teams.
    const sign = attackSign(team);
    // The row glides after the keys as it does after the mouse, so that it starts and stops softly.
    this.slides[this.secondary].addMm(this.keySlide());
    const keyTurned = this.keyTurn();
    this.spins.forEach((turning, slot) => {
      const rod = TEAM_RODS[team][slot];
      const base = rod * I.size;

      const angle = state[rodBase(rod) + R.target] * RAD_PER_UNIT;
      const travel = angleToTravel(angle);
      const turnByKey = slot === this.secondary ? keyTurned : 0;
      const wanted = turning.ask(mmPerCount);
      const turnByMouse = this.mouseTurn.limit(wanted);
      const turn = sign * (turnByMouse + turnByKey);
      const spin = wholeUnits((travelToAngle(travel + turn) - angle) / SPIN_UNIT, SPIN_LIMIT);
      turning.done(sign * (angleToTravel(angle + spin * SPIN_UNIT) - travel) - turnByKey);
      if (turnByMouse !== 0 && spin !== 0) this.mouseTurn.spend(turnByMouse);
      // Otherwise the row would go on turning long after the hand has stopped.
      if (this.mouseTurn.tired && turnByMouse !== wanted) turning.clear();

      const sliding = this.slides[slot];
      const asked = sign * sliding.ask(mmPerCount);
      const slide = wholeUnits(asked / SLIDE_UNIT, SLIDE_INPUT_ONE);
      sliding.done(sign * slide * SLIDE_UNIT);

      const held = slot === this.primary || slot === this.secondary;
      out[base + I.spin] = spin;
      out[base + I.hold] = held || spin !== 0 ? 1 : 0;
      out[base + I.slide] = slide;
      const y = toMm(state[rodBase(rod) + R.y]);
      const limit = RODS[rod].travel;
      if ((y >= limit && asked > 0) || (y <= -limit && asked < 0)) sliding.clear();
    });
    this.mouseTurn.tick();
  }

  /** How much strength each hand has left for turning its row, from 0 to 1. */
  get strength(): Strength {
    return { mouse: this.mouseTurn.strength, keys: this.turn.strength };
  }

  held(): readonly HeldRod[] {
    return [
      { slot: this.primary, primary: true },
      { slot: this.secondary, primary: false },
    ];
  }

  /** Forgets pressed keys and pending movement, but not which rods are picked. */
  release(): void {
    this.pressed.clear();
    this.turnKeys = [];
    for (const pending of [...this.spins, ...this.slides]) pending.clear();
  }
}
