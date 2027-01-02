import { type Echo, ECHOES, echoWave, HIT_RECIPES, hitWave, rollWave, SPEEDS, type Surface, SURFACES, VARIANTS } from './ball-waves.ts';
import { COUNTDOWN_NOTES, type CountdownBeat, countdownWave, explosionWave } from './effect-waves.ts';

type Wave = Float32Array<ArrayBuffer>;

/** All sounds of the game. */
export interface SoundSet {
  /** All variants of each hit, one list for each of the speeds. */
  readonly hits: Readonly<Record<Surface, Wave[][]>>;
  readonly roll: Wave;
  /** One for each ear. */
  readonly echoes: Readonly<Record<Echo, [left: Wave, right: Wave]>>;
  readonly countdown: Readonly<Record<CountdownBeat, Wave>>;
  readonly explosion: Wave;
}

/** An object with a value for each of these keys. */
function each<K extends string, V>(keys: readonly K[], make: (key: K) => V): Record<K, V> {
  return Object.fromEntries(keys.map((key) => [key, make(key)])) as Record<K, V>;
}

/** Takes some tenths of a second, so it runs in a worker. */
export function makeSounds(rate: number): SoundSet {
  const variants = (surface: Surface, speed: number) =>
    Array.from({ length: VARIANTS }, (_, variant) => hitWave(HIT_RECIPES[surface], speed, variant, rate));
  return {
    hits: each(SURFACES, (surface) => SPEEDS.map((speed) => variants(surface, speed))),
    roll: rollWave(rate),
    echoes: each(Object.keys(ECHOES) as Echo[], (of) => [echoWave(of, rate, 0), echoWave(of, rate, 1)]),
    countdown: each(Object.keys(COUNTDOWN_NOTES) as CountdownBeat[], (of) => countdownWave(of, rate)),
    explosion: explosionWave(rate),
  };
}
