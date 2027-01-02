/** What the player sets the volume of: the hits and the roll of the ball, and the countdown and the goals. */
export const VOLUMES = ['ball', 'effects'] as const;
export type VolumeOf = (typeof VOLUMES)[number];

/** From 0 for silence to 1. */
export type Volume = Readonly<Record<VolumeOf, number>>;
