/** The groups of sounds with a volume of their own: the hits and the roll of the ball, and the countdown and the goals. */
export const SOUND_GROUPS = ['ball', 'effects'] as const;
export type SoundGroup = (typeof SOUND_GROUPS)[number];

/** From 0 for silence to 1. */
export type Volumes = Readonly<Record<SoundGroup, number>>;
