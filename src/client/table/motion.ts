/** Whether the player asked their system for less motion. */
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const DROP_MS = 360;
const BOUNCE_MS = 260;
const DROP_FROM = 620;
const BOUNCE_TO = 46;

/** How high above its place something is, in mm, this long after it started to fall there. It bounces once. */
export function fall(ms: number): number {
  if (calm || ms >= DROP_MS + BOUNCE_MS) return 0;
  if (ms < DROP_MS) return DROP_FROM * (1 - (Math.max(ms, 0) / DROP_MS) ** 2);
  const t = (ms - DROP_MS) / BOUNCE_MS;
  return BOUNCE_TO * 4 * t * (1 - t);
}

/** Share of the way that is left behind after this time, for something that slows down as it arrives. */
export const glide = (ms: number): number => (calm ? 1 : 1 - Math.exp(-0.012 * ms));
