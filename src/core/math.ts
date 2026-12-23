/**
 * Deterministic maths. ECMAScript specifies + - * / on Numbers exactly
 * (IEEE 754 binary64, round to nearest even), and Math.abs/floor/min/max/imul
 * are exact too. Math.sin, cos and sqrt are "implementation-approximated", so
 * they are rebuilt here from the exact operations.
 */

export const PI = 3.141592653589793;
const HALF_PI = PI / 2;
const TWO_PI = 2 * PI;

/** Brings an angle into [-pi, pi], so a rod can turn past the top. */
function wrapRad(x: number): number {
  return x - Math.floor(x / TWO_PI + 0.5) * TWO_PI;
}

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

export function sin(x: number): number {
  const a = wrapRad(x);
  if (a > HALF_PI) return sinCore(PI - a);
  if (a < -HALF_PI) return sinCore(-PI - a);
  return sinCore(a);
}

export function cos(x: number): number {
  const a = wrapRad(x);
  return sinCore(HALF_PI - (a < 0 ? -a : a));
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Nearest integer, halves up, never -0. */
export function round(x: number): number {
  return Math.floor(x + 0.5) + 0;
}
