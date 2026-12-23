/**
 * Deterministic maths. ECMAScript specifies + - * / on Numbers exactly
 * (IEEE 754 binary64, round to nearest even), and Math.abs/floor/min/max/imul
 * are exact too. Math.sin, cos and sqrt are "implementation-approximated", so
 * they are rebuilt here from the exact operations.
 */

export const PI = 3.141592653589793;
const HALF_PI = PI / 2;

export function sqrt(x: number): number {
  if (!(x > 0)) return 0;
  let scale = 1;
  while (x >= 4) {
    x *= 0.25;
    scale *= 2;
  }
  while (x < 1) {
    x *= 4;
    scale *= 0.5;
  }
  let y = 0.6 + x * 0.35;
  y = 0.5 * (y + x / y);
  y = 0.5 * (y + x / y);
  y = 0.5 * (y + x / y);
  y = 0.5 * (y + x / y);
  return y * scale;
}

/** Taylor series in Horner form, accurate to about 1e-12 on [-pi/2, pi/2]. */
function sinCore(x: number): number {
  const q = x * x;
  let s = 1;
  for (let k = 17; k >= 3; k -= 2) s = 1 - (q / (k * (k - 1))) * s;
  return x * s;
}

/** Valid for |x| <= 3/2 pi, which covers every rod angle. */
export function sin(x: number): number {
  if (x > HALF_PI) return sinCore(PI - x);
  if (x < -HALF_PI) return sinCore(-PI - x);
  return sinCore(x);
}

/** Valid for |x| <= pi, which covers a rod turned halfway round. */
export function cos(x: number): number {
  return sinCore(HALF_PI - (x < 0 ? -x : x));
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Nearest integer, halves up, never -0. */
export function round(x: number): number {
  return Math.floor(x + 0.5) + 0;
}
