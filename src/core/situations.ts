import { attackSign, RODS, type Team, TEAM_RODS } from './constants.ts';
import type { Layout } from './state.ts';

export interface Situation {
  readonly name: string;
  readonly hint: string;
  layout(team: Team): Layout;
}

/** Ball centre this far in front of a rod sits just clear of a vertical foot. */
const IN_FRONT = 27;

/** Every y is given for black and mirrored for green, so both sides practise the same thing. */
function onRod(team: Team, slot: number, ballY: number, offsets: readonly number[]): Layout {
  const sign = attackSign(team);
  const rods: Record<number, number> = {};
  offsets.forEach((y, i) => {
    rods[TEAM_RODS[team][i]] = sign * y;
  });
  return {
    ball: [RODS[TEAM_RODS[team][slot]].x + sign * IN_FRONT, sign * ballY],
    rods,
  };
}

export const SITUATIONS: readonly Situation[] = [
  {
    name: 'Attack',
    hint: 'Ball at the middle attacker, open line past a still goalkeeper',
    layout: (team) => onRod(team, 3, 55, [0, 0, 0, 55]),
  },
  {
    name: 'Midfield, own attackers in the way',
    hint: 'Lift attack with the mouse, then pick midfield and shoot under it, or hold Shift and flick both',
    layout: (team) => onRod(team, 2, 55, [0, 0, 55, 55]),
  },
  {
    name: 'Defence',
    hint: 'Long shot from the back through both midfields',
    layout: (team) => onRod(team, 1, 60, [0, -60, 0, 0]),
  },
  {
    name: 'Kick-off',
    hint: 'Ball in the centre, both midfields can reach it',
    layout: () => ({ ball: [0, 0] }),
  },
];
