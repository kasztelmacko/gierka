import type { SimState } from './state.ts';

/** Two independent 32-bit FNV-1a style lanes over the state words, as 16 hex digits. */
export function hashState(s: SimState): string {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < s.length; i++) {
    const w = s[i];
    a = Math.imul(a ^ (w & 0xffff), 0x01000193);
    a = Math.imul(a ^ (w >>> 16), 0x01000193);
    b = Math.imul(b ^ w, 0x85ebca6b);
    b ^= b >>> 13;
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(a) + hex(b);
}
