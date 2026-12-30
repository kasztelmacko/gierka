/** Body heights that the player can pick, in cm. Even the tallest looks at the table at a slant. */
export const SHORTEST = 150;
export const TALLEST = 210;
export const USUAL_HEIGHT = 180;
/** Height of the camera above the pitch for the usual player, in mm. */
const USUAL_EYES = 1090;

/** Within the limits, in whole cm. */
export function readHeight(value: number): number {
  return Math.round(Math.min(TALLEST, Math.max(SHORTEST, value)));
}

/** Height of the camera above the pitch in mm. The eyes rise as much as the player grows. */
export function eyesAbovePitch(height: number): number {
  return USUAL_EYES + (height - USUAL_HEIGHT) * 10;
}
