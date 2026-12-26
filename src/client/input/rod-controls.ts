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
import { keySlide, Swing } from './key-row.ts';
import type { InputEvent } from './queue.ts';

export interface HeldRod {
  /** 0 goalkeeper, 1 defence, 2 midfield, 3 attack. */
  readonly slot: number;
  /** Whether the mouse moves this rod. */
  readonly selected: boolean;
  /** The rod picked before, which the W, A, S and D keys move. */
  readonly previous: boolean;
}

interface SampleContext {
  readonly team: Team;
  /** Travel of the foot per mouse count, in mm, both along the rod and across it. */
  readonly mmPerCount: number;
  /** Current rod positions, so a slide into the end stop is not stored up. */
  readonly state: SimState;
}

const PICK = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
/** Up and down the screen, as the mouse counts it. */
const SLIDE_KEYS: Record<string, 1 | -1> = { KeyW: -1, KeyS: 1 };
/** Left and right on the screen. */
const FLICK_KEYS: Record<string, 1 | -1> = { KeyA: -1, KeyD: 1 };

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
 * movement. The rod picked before it belongs to the keys: W and S slide it, A and D
 * flick it. Any other rod keeps the motion it already has.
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
  /** Rods that A or D has set in motion, by slot. */
  private readonly swings = new Map<number, Swing>();
  /** The flick keys pressed since the last pick, the newest last. */
  private flickKeys: string[] = [];
  /** The slide key in use, and for how many ticks. */
  private slideKey = '';
  private slideTicks = 0;
  private selected = 3;
  private previous = 2;

  /** Slide of the keyboard rod in this tick, in mm down the screen. The newest key counts. */
  private keySlide(): number {
    const key = [...this.pressed].findLast((code) => code in SLIDE_KEYS) ?? '';
    if (key !== this.slideKey) this.slideTicks = 0;
    this.slideKey = key;
    return key === '' ? 0 : SLIDE_KEYS[key] * keySlide(this.slideTicks++);
  }

  private flick(code: string): void {
    this.flickKeys.push(code);
    this.spins[this.previous].clear();
    const swing = this.swings.get(this.previous);
    if (swing) swing.flick(FLICK_KEYS[code]);
    else this.swings.set(this.previous, new Swing(FLICK_KEYS[code]));
  }

  handle(event: InputEvent): void {
    if (event.type === 'move') {
      this.spins[this.selected].add(event.dx);
      this.slides[this.selected].add(event.dy);
      return;
    }
    if (!event.down) {
      this.pressed.delete(event.code);
      this.flickKeys = this.flickKeys.filter((code) => code !== event.code);
      return;
    }
    this.pressed.add(event.code);
    if (event.code in FLICK_KEYS) {
      this.flick(event.code);
      return;
    }
    const slot = PICK.indexOf(event.code);
    if (slot < 0 || slot === this.selected) return;
    this.previous = this.selected;
    this.selected = slot;
    // The mouse takes the rod as it is, and the rod it leaves stays put until a new flick.
    this.swings.delete(slot);
    this.flickKeys = [];
  }

  sample({ team, mmPerCount, state }: SampleContext, out: TickInput): void {
    // From the player's point of view: moving the mouse up slides up the screen,
    // and moving it right kicks to the right, for both teams.
    const sign = attackSign(team);
    const keyed = this.keySlide();
    const lastFlick = this.flickKeys.at(-1);
    this.spins.forEach((turning, slot) => {
      const rod = TEAM_RODS[team][slot];
      const base = rod * I.size;

      const angle = state[rodBase(rod) + R.target] * RAD_PER_UNIT;
      const travel = angleToTravel(angle);
      const swing = this.swings.get(slot);
      const flickKey = slot === this.previous && lastFlick ? FLICK_KEYS[lastFlick] : 0;
      const turn = sign * (swing ? swing.ask(sign * angle, flickKey) : turning.ask(mmPerCount));
      const spin = wholeUnits((travelToAngle(travel + turn) - angle) / SPIN_UNIT, SPIN_LIMIT);
      if (!swing) turning.done(sign * (angleToTravel(angle + spin * SPIN_UNIT) - travel));
      else if (swing.over(state[rodBase(rod) + R.angle] * RAD_PER_UNIT, flickKey)) {
        this.swings.delete(slot);
      }

      const sliding = this.slides[slot];
      const byKey = slot === this.previous ? keyed : 0;
      const asked = sign * (sliding.ask(mmPerCount) + byKey);
      const slide = wholeUnits(asked / SLIDE_UNIT, SLIDE_INPUT_ONE);
      sliding.done(sign * slide * SLIDE_UNIT - byKey);

      const held = slot === this.selected || slot === this.previous;
      out[base + I.spin] = spin;
      out[base + I.hold] = held || swing || spin !== 0 ? 1 : 0;
      out[base + I.slide] = slide;
      const y = toMm(state[rodBase(rod) + R.y]);
      const limit = RODS[rod].travel;
      if ((y >= limit && asked > 0) || (y <= -limit && asked < 0)) sliding.clear();
    });
  }

  held(): readonly HeldRod[] {
    return [this.selected, this.previous].map((slot) => ({
      slot,
      selected: slot === this.selected,
      previous: slot === this.previous,
    }));
  }

  /** Stops flicks under way, for when the rods are put somewhere else. */
  dropFlicks(): void {
    this.swings.clear();
    this.flickKeys = [];
  }

  /** Forgets pressed keys and pending movement, but not which rods are picked. */
  release(): void {
    this.pressed.clear();
    this.flickKeys = [];
    for (const pending of [...this.spins, ...this.slides]) pending.clear();
  }
}
