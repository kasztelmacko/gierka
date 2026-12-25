import { PHYSICS_VERSION, TICK_RATE } from './constants.ts';
import { DEFAULT_TUNE, getTune, readTune, setTune, type Tune } from './tune.ts';
import { hashState } from './hash.ts';
import { createInput, isValidInputEntry, type TickInput } from './input.ts';
import { isValidState, S, type SimState } from './state.ts';
import { step } from './step.ts';

/** A stretch of play: a start state, the inputs of every tick, the end state's hash. */
export interface Recording {
  readonly format: 'pilkarzyk-replay';
  readonly physics: number;
  readonly tickRate: number;
  readonly start: readonly number[];
  /** Per tick, the non-zero input values as flat index, value pairs. */
  readonly inputs: readonly (readonly number[])[];
  readonly finalHash: string;
  /** Physics values used for this clip. Missing means the defaults. */
  readonly tune?: Tune;
}

const KEYFRAME_TICKS = TICK_RATE / 4;
const MAX_TICKS = TICK_RATE * 60;
/** Enough for the wind-up before a shot and the ball's way to the goal after it. */
const LEAD_TICKS = TICK_RATE * 0.4;
const TAIL_TICKS = TICK_RATE * 1.2;

export function packInput(input: TickInput): number[] {
  const packed: number[] = [];
  for (let i = 0; i < input.length; i++) if (input[i] !== 0) packed.push(i, input[i]);
  return packed;
}

export function unpackInput(packed: readonly number[], out: TickInput): void {
  out.fill(0);
  for (let i = 0; i < packed.length; i += 2) out[packed[i]] = packed[i + 1];
}

/**
 * Records everything since the current situation started, one minute at most, and
 * can cut out the last shot. Hashes come from the live run, so replaying a clip
 * checks the simulation instead of agreeing with itself.
 */
export class Recorder {
  private inputs: number[][] = [];
  private hashes: string[] = [];
  private keyframes: { at: number; state: SimState }[] = [];
  private shotAt = -1;
  private shotCount = 0;
  private previousShot: Recording | null = null;

  begin(state: SimState): void {
    this.previousShot = this.lastShot();
    this.inputs = [];
    this.hashes = [];
    this.keyframes = [{ at: 0, state: state.slice() }];
    this.shotAt = -1;
    this.shotCount = state[S.shotCount];
  }

  /** Call after every step with that tick's input and the state it led to. */
  push(input: TickInput, state: SimState): void {
    this.inputs.push(packInput(input));
    this.hashes.push(hashState(state));
    const at = this.inputs.length;
    if (state[S.shotCount] !== this.shotCount) {
      this.shotCount = state[S.shotCount];
      this.shotAt = at;
    }
    if (at % KEYFRAME_TICKS === 0) this.keyframes.push({ at, state: state.slice() });
    if (at >= MAX_TICKS + KEYFRAME_TICKS * 2) this.dropOldest();
  }

  /** The last shot with some play before and after it, or null before the first one. */
  lastShot(): Recording | null {
    if (this.shotAt < 0) return this.previousShot;
    const wanted = Math.max(0, this.shotAt - LEAD_TICKS);
    let from = this.keyframes[0];
    for (const k of this.keyframes) if (k.at <= wanted) from = k;
    const to = Math.min(this.inputs.length, this.shotAt + TAIL_TICKS);
    return {
      format: 'pilkarzyk-replay',
      physics: PHYSICS_VERSION,
      tickRate: TICK_RATE,
      start: Array.from(from.state),
      inputs: this.inputs.slice(from.at, to),
      finalHash: this.hashes[to - 1],
      tune: { ...getTune() },
    };
  }

  private dropOldest(): void {
    const cut = this.keyframes[2].at;
    if (this.shotAt >= 0 && this.shotAt - LEAD_TICKS < cut) {
      this.previousShot = this.lastShot();
      this.shotAt = -1;
    }
    this.inputs = this.inputs.slice(cut);
    this.hashes = this.hashes.slice(cut);
    this.keyframes = this.keyframes.slice(2).map((k) => ({ at: k.at - cut, state: k.state }));
    if (this.shotAt >= 0) this.shotAt -= cut;
  }
}

/** Steps through a recording one tick at a time. */
export class Playback {
  readonly recording: Recording;
  readonly state: SimState;
  private readonly input = createInput();
  private at = 0;

  constructor(recording: Recording) {
    this.recording = recording;
    this.state = Int32Array.from(recording.start);
    setTune(recording.tune ? (readTune(recording.tune) ?? DEFAULT_TUNE) : DEFAULT_TUNE);
  }

  get done(): boolean {
    return this.at >= this.recording.inputs.length;
  }

  step(): void {
    unpackInput(this.recording.inputs[this.at++], this.input);
    step(this.state, this.input);
  }
}

export interface ReplayResult {
  readonly ticks: number;
  readonly finalHash: string;
  readonly matches: boolean;
}

export function runReplay(recording: Recording): ReplayResult {
  const previous = { ...getTune() };
  try {
    const playback = new Playback(recording);
    while (!playback.done) playback.step();
    const finalHash = hashState(playback.state);
    return {
      ticks: recording.inputs.length,
      finalHash,
      matches: finalHash === recording.finalHash,
    };
  } finally {
    setTune(previous);
  }
}

/** Validates untrusted JSON. Throws with a readable reason. */
export function parseRecording(data: unknown): Recording {
  const r = data as Partial<Recording> | null;
  if (typeof r !== 'object' || r === null || r.format !== 'pilkarzyk-replay') {
    throw new Error('not a pilkarzyk replay');
  }
  if (r.physics !== PHYSICS_VERSION || r.tickRate !== TICK_RATE) {
    throw new Error(`replay needs physics ${r.physics} at ${r.tickRate} Hz`);
  }
  if (!Array.isArray(r.start) || !isValidState(r.start)) throw new Error('bad start state');
  if (typeof r.finalHash !== 'string') throw new Error('missing final hash');
  if (!Array.isArray(r.inputs) || r.inputs.length === 0 || r.inputs.length > MAX_TICKS * 2) {
    throw new Error('bad input length');
  }
  if (r.tune !== undefined && readTune(r.tune) === null) throw new Error('bad tune');
  for (const packed of r.inputs) {
    if (!Array.isArray(packed) || packed.length % 2 !== 0) throw new Error('bad input');
    for (let i = 0; i < packed.length; i += 2) {
      if (!isValidInputEntry(packed[i], packed[i + 1])) throw new Error('bad input');
    }
  }
  return r as Recording;
}
