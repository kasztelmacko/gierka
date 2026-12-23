import type { ControlScheme } from './scheme.ts';
import { SelectedRods } from './selected-rods.ts';
import { TwoHands } from './two-hands.ts';

/** Every scheme the menu offers. Tab switches between them during play. */
export const createSchemes = (): readonly ControlScheme[] => [new SelectedRods(), new TwoHands()];
