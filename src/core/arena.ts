import { block, type Solid } from './collision.ts';
import {
  BAR_BOTTOM,
  BAR_THICKNESS,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  GOAL_BACK_BOUNCE,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  MAX_SCORE,
  NET_BOUNCE,
  RAIL_TOP,
  ROOM_FLOOR,
  SCORE_CUBE,
  SCORE_GAP,
  SCORE_HEIGHT,
  SCORE_POST,
  SCORE_POST_TOP,
  SCORE_POST_Y,
  SCORE_SPAN,
  SCORE_X,
  TABLE_BOTTOM,
  TABLE_HALF_X,
  TABLE_HALF_Y,
  WALL_BOUNCE,
} from './constants.ts';

// The places to play. The pitch, the rows, the inside of the walls and the goals are the same in
// all of them, so play on the ground does not depend on the arena. They differ in what a ball
// meets that flies higher than the walls.

export const ARENA_IDS = ['standard', 'backyard', 'castle', 'stadium', 'cyberpunk', 'gym'] as const;
export type ArenaId = (typeof ARENA_IDS)[number];

export interface Arena {
  /** Everything solid. The last four are the rows of score cubes, which `placeScore` moves. */
  readonly solids: readonly Solid[];
  /** Outer face of the long walls. A ball past it is out of play. */
  readonly halfY: number;
  /** Outer end of what stands behind the goals, which is out of play too. */
  readonly halfX: number;
  /** Half the width of what stands behind the goals. Beside it is the ground, behind a thin wall. */
  readonly endHalfY: number;
  /** Outer face of that thin wall. */
  readonly endX: number;
  /** Height of the ground around the pitch, and how far down a ball counts as over the arena. */
  readonly ground: number;
  readonly bottom: number;
  /** Where the score cubes of team 2 are. Those of team 1 are across from them. */
  readonly scoreX: number;
  readonly scoreHeight: number;
}

const BACK_X = FIELD_HALF_X + GOAL_DEPTH;
const SCORE_BLOCKS = 4;

/** The crossbar is hard, the net behind it is not. Neither is seen in every arena. */
const bar = (side: number): Solid[] => [
  block(side * (FIELD_HALF_X - BAR_THICKNESS / 2), side * (FIELD_HALF_X + BAR_THICKNESS / 2), -GOAL_HALF_Y, GOAL_HALF_Y, BAR_BOTTOM, BAR_BOTTOM + BAR_THICKNESS, WALL_BOUNCE),
  block(side * (FIELD_HALF_X + BAR_THICKNESS / 2), side * BACK_X, -GOAL_HALF_Y, GOAL_HALF_Y, BAR_BOTTOM, BAR_BOTTOM + BAR_THICKNESS, NET_BOUNCE),
];

/** The posts that hold the scoreboard stick. */
const scorePosts = (side: number, x: number, z0: number, z1: number): Solid[] =>
  [1, -1].map((s) =>
    block(side * x - SCORE_POST / 2, side * x + SCORE_POST / 2, s * SCORE_POST_Y - SCORE_POST / 2, s * SCORE_POST_Y + SCORE_POST / 2, z0, z1, WALL_BOUNCE),
  );

const withScore = (solids: Solid[]): Solid[] => [
  ...solids,
  ...Array.from({ length: SCORE_BLOCKS }, () => block(0, 0, 0, 0, 0, 0, WALL_BOUNCE)),
];

/** The same block at both ends of the pitch, mirrored. */
type Both = (x0: number, x1: number, y0: number, y1: number, z1: number, z0?: number) => Solid;

/** An arena that stands on the ground: long walls, and something behind either goal. */
function onGround(
  shape: Pick<Arena, 'halfY' | 'halfX' | 'endHalfY' | 'endX'>,
  behindGoal: (at: Both) => Solid[],
  { scoreX, scoreHeight, ground = 0 }: Pick<Arena, 'scoreX' | 'scoreHeight'> & Partial<Arena> = { scoreX: SCORE_X - 58, scoreHeight: SCORE_HEIGHT + 64 },
): Arena {
  const { halfY, halfX, endHalfY, endX } = shape;
  const solids = [1, -1].flatMap((side) => {
    const at: Both = (x0, x1, y0, y1, z1, z0 = 0) => block(side * x0, side * x1, y0, y1, z0, z1, WALL_BOUNCE);
    return [
      block(-endX, endX, side * FIELD_HALF_Y, side * halfY, 0, RAIL_TOP, WALL_BOUNCE),
      ...[1, -1].flatMap((s) => [
        at(FIELD_HALF_X, halfX, s * GOAL_HALF_Y, s * Math.min(endHalfY, FIELD_HALF_Y), RAIL_TOP),
        ...(endHalfY < FIELD_HALF_Y ? [at(FIELD_HALF_X, endX, s * endHalfY, s * FIELD_HALF_Y, RAIL_TOP)] : []),
      ]),
      block(side * BACK_X, side * halfX, -GOAL_HALF_Y, GOAL_HALF_Y, 0, RAIL_TOP, GOAL_BACK_BOUNCE),
      ...bar(side),
      ...behindGoal(at),
      ...scorePosts(side, scoreX, RAIL_TOP, scoreHeight + SCORE_POST_TOP - SCORE_HEIGHT),
    ];
  });
  return { ...shape, solids: withScore(solids), ground, bottom: 0, scoreX, scoreHeight };
}

/**
 * The stands of the stadium, two rows to a step and as high as the heads of the fans. A step has a
 * long block on every side, and a square one that fills the round corner.
 */
const stands = (at: Both): Solid[] =>
  [0, 1, 2, 3, 4].flatMap((k) => {
    const out = k * 64;
    const top = 60 + k * 34;
    return [
      at(782 + out, 1090, -354, 354, top),
      ...[1, -1].flatMap((s) => [
        at(0, 670, s * (466 + out), s * 774, top),
        at(728 + out * 0.7, 1000, s * (412 + out * 0.7), s * 700, top),
      ]),
    ];
  });

/** Deep in the fog under the roof, where a ball cannot be seen any more, not even when it bounces. */
const FOG_FLOOR = -1800;
const OVER_GOAL = BAR_BOTTOM + BAR_THICKNESS;

export const ARENAS: Readonly<Record<ArenaId, Arena>> = {
  /** A table in a room. Past its edges, the ball falls to the floor. */
  standard: {
    solids: withScore(
      [1, -1].flatMap((side) => [
        block(-TABLE_HALF_X, TABLE_HALF_X, side * FIELD_HALF_Y, side * TABLE_HALF_Y, TABLE_BOTTOM, RAIL_TOP, WALL_BOUNCE),
        // The end of the table on either side of the goal. Its inner edges are the posts.
        ...[1, -1].map((s) =>
          block(side * FIELD_HALF_X, side * TABLE_HALF_X, s * GOAL_HALF_Y, s * FIELD_HALF_Y, TABLE_BOTTOM, RAIL_TOP, WALL_BOUNCE),
        ),
        block(side * BACK_X, side * TABLE_HALF_X, -GOAL_HALF_Y, GOAL_HALF_Y, TABLE_BOTTOM, RAIL_TOP, GOAL_BACK_BOUNCE),
        ...bar(side),
        ...scorePosts(side, SCORE_X, RAIL_TOP, SCORE_POST_TOP),
      ]),
    ),
    halfY: TABLE_HALF_Y,
    halfX: TABLE_HALF_X,
    endHalfY: TABLE_HALF_Y,
    endX: TABLE_HALF_X,
    ground: ROOM_FLOOR,
    bottom: TABLE_BOTTOM,
    scoreX: SCORE_X,
    scoreHeight: SCORE_HEIGHT,
  },
  /** A fence, and a farmhouse with a sloped roof behind either goal. */
  backyard: onGround({ halfY: 362, halfX: 838, endHalfY: 202, endX: 618 }, (at) => [
    at(FIELD_HALF_X, 838, -202, 202, 145, OVER_GOAL),
    at(645, 810, -202, 202, 174, 145),
    at(690, 766, -202, 202, 204, 174),
  ]),
  /** A stone wall with a tower at each corner, and a gatehouse with two more behind either goal. */
  castle: onGround({ halfY: 377, halfX: 818, endHalfY: 176, endX: 635 }, (at) => [
    at(FIELD_HALF_X, 760, -176, 176, 162, OVER_GOAL),
    // The battlements over the gate.
    at(601, 619, -163, 163, 178, 162),
    ...[1, -1].flatMap((s) => [
      at(723, 813, s * 133, s * 223, 200),
      at(738, 798, s * 148, s * 208, 260, 200),
      at(606, 690, s * 344, s * 428, 124),
    ]),
  ]),
  /** Advertising boards, open goals with a scoreboard behind them, and stands all around. */
  stadium: onGround({ halfY: 374, halfX: 700, endHalfY: 112, endX: 626 }, (at) => [
    // The scoreboard leans back.
    at(716, 744, -190, 190, 136, 108),
    at(740, 772, -190, 190, 164, 108),
    ...stands(at),
  ], { scoreX: 722, scoreHeight: 152 }),
  /** A roof with low blocks around the pitch, between two skyscrapers. Past its edges, the ball falls into the fog. */
  cyberpunk: onGround({ halfY: 380, halfX: 844, endHalfY: 183, endX: 636 }, (at) => [
    at(FIELD_HALF_X, 844, -183, 183, 128, OVER_GOAL),
    at(698, 836, -120, 120, 540, 128),
    // The edge of the roof and what is under it.
    ...[1, -1].flatMap((s) => [
      at(0, 650, s * 380, s * 418, 0, FOG_FLOOR),
      at(636, 650, s * 183, s * 380, 0, FOG_FLOOR),
    ]),
    // Not under the goal, where the ball rolls on the pitch.
    at(BACK_X, 844, -183, 183, 0, FOG_FLOOR),
  ], { scoreX: 642, scoreHeight: 152, ground: FOG_FLOOR }),
  /** A school sports hall: vaulting boxes, open goals, and behind them mats under a basket. A ball can go through the rim. */
  gym: onGround({ halfY: 377, halfX: 700, endHalfY: 112, endX: 627 }, (at) => [
    at(706, 850, -186, 186, 96),
    // The board of the basket, its arm and its stand.
    at(786, 800, -78, 78, 311, 213),
    at(800, 862, -8, 8, 256, 218),
    at(862, 878, -8, 8, 253),
    at(881, 947, -41, 41, 47),
    // The walls of the hall.
    at(1080, 1140, -780, 780, 520),
    ...[1, -1].map((s) => at(0, 1080, s * 720, s * 780, 520)),
  ], { scoreX: 726, scoreHeight: 128 }),
};

/** Whether a ball at this place has left the arena, or lies on the ground beside it. */
export const isOutside = ({ halfX, halfY, endX, endHalfY }: Arena, x: number, y: number): boolean =>
  Math.abs(y) > halfY || Math.abs(x) > halfX || (Math.abs(x) > endX && Math.abs(y) > endHalfY);

/** Puts the rows of score cubes where they are at this score, as the arena shows them. */
export function placeScore({ solids, scoreX, scoreHeight }: Arena, team1: number, team2: number): void {
  for (let team = 0; team < 2; team++) {
    const x = team === 0 ? -scoreX : scoreX;
    const left = team === 0 ? 1 : -1;
    const scored = team === 0 ? team1 : team2;
    for (let row = 0; row < 2; row++) {
      const count = row === 0 ? scored : MAX_SCORE - scored;
      const side = row === 0 ? left : -left;
      const length = Math.max(0, count * (SCORE_CUBE + SCORE_GAP) - SCORE_GAP);
      const outer = (side * SCORE_SPAN) / 2;
      const inner = outer - side * length;
      const solid = solids[solids.length - SCORE_BLOCKS + team * 2 + row];
      solid.x0 = x - SCORE_CUBE / 2;
      solid.x1 = x + SCORE_CUBE / 2;
      solid.y0 = Math.min(outer, inner);
      solid.y1 = Math.max(outer, inner);
      solid.z0 = scoreHeight - SCORE_CUBE / 2;
      solid.z1 = count > 0 ? scoreHeight + SCORE_CUBE / 2 : solid.z0;
    }
  }
}
