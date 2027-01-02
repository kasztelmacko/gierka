// What all sounds are made with. A sound is a list of samples from -1 to 1, so many of them for each second.

/** Numbers from -1 to 1 that are the same each time. */
export function random(seed: number): () => number {
  let state = seed * 7919 + 7;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state / 2147483647) * 2 - 1;
  };
}

/** Share of the way to go in each sample, to leave out what is above this tone. */
export const below = (hz: number, rate: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);

/** Makes the loudest sample this loud. */
export function level(samples: Float32Array<ArrayBuffer>, peak: number): Float32Array<ArrayBuffer> {
  const most = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  return samples.map((v) => (v * peak) / most);
}

/** Fades the last bit of a sound out, this many seconds, so that it does not end with a jump. */
export function ending(samples: Float32Array<ArrayBuffer>, seconds: number, rate: number): Float32Array<ArrayBuffer> {
  return samples.map((v, i) => v * Math.min(1, (samples.length - 1 - i) / (seconds * rate)));
}
