import type { InputEvent } from '../src/client/input/queue.ts';
import { RodControls } from '../src/client/input/rod-controls.ts';
import { createInput, createState, I, rodBase, S, type SimState, step, type Team, TEAM_RODS } from '../src/core/index.ts';

// The controls of a player, played by hand in the tests.

export const DEFENCE = 1;
export const MIDFIELD = 2;
export const PICK = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
export const ATTACK = 3;
export const SLIDE_MM = 0.25;
/** The foot has caught up with the hand after this many ticks. */
export const ARRIVED = 480;

export const down = (code: string): InputEvent => ({ t: 0, type: 'key', code, down: true });
export const up = (code: string): InputEvent => ({ t: 0, type: 'key', code, down: false });
export const move = (dx: number, dy = 0): InputEvent => ({ t: 0, type: 'move', dx, dy });

/** The controls wired to a simulation, one call of tick() per simulated tick. */
export function setUp(team: Team = 0, ballX = 0) {
  const controls = new RodControls();
  const s: SimState = createState({ ball: [ballX, 0] });
  const input = createInput();
  const tick = (...events: InputEvent[]) => {
    for (const event of events) controls.handle(event);
    input.fill(0);
    controls.sample(
      {
        team,
        mmPerCount: SLIDE_MM,
        state: s,
      },
      input,
    );
    // The ball waits where no figure reaches it, and would soon be out of play, which moves the rows.
    s[S.stranded] = 0;
    step(s, input);
  };
  const run = (ticks: number, ...events: InputEvent[]) => {
    for (let i = 0; i < ticks; i++) tick(...events);
  };
  const command = (slot: number, field: number) => input[TEAM_RODS[team][slot] * I.size + field];
  const rod = (slot: number, field: number) => s[rodBase(TEAM_RODS[team][slot]) + field];
  return { controls, s, tick, run, command, rod };
}
