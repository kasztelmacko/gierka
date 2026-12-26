import {
  BALL_R,
  BAR_BOTTOM,
  BAR_R,
  BAR_THICKNESS,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  FOOT_EDGE,
  FOOT_HALF_THICKNESS,
  FOOT_HALF_WIDTH,
  FOOT_SHOULDER,
  FOOT_TOP,
  GOAL_BACK_BOUNCE,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  HEAD_HEIGHT,
  HEAD_R,
  LEG_LENGTH,
  MAX_SCORE,
  NECK_EDGE,
  NECK_HALF_THICKNESS,
  NECK_HALF_WIDTH,
  NET_BOUNCE,
  RAIL_TOP,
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
  TOE_HALF_THICKNESS,
  TORSO_BOTTOM,
  TORSO_EDGE,
  TORSO_HALF_THICKNESS,
  TORSO_HALF_WIDTH,
  TORSO_TOP,
  WALL_BOUNCE,
} from './constants.ts';
import { sqrt } from './math.ts';

/** Distance from the ball to a shape. The normal points from the shape to the ball. */
export interface Contact {
  /** Gap in mm, negative when overlapping. */
  gap: number;
  nx: number;
  ny: number;
  nz: number;
  /** Velocity of the touching point per radian of rod rotation. */
  spinX: number;
  spinZ: number;
}

export const createContact = (): Contact => ({ gap: 0, nx: 0, ny: 0, nz: 0, spinX: 0, spinZ: 0 });

function writeContact(
  out: Contact,
  gap: number,
  na: number,
  nc: number,
  ny: number,
  qa: number,
  qc: number,
  sinA: number,
  cosA: number,
): void {
  out.gap = gap;
  out.nx = na * sinA + nc * cosA;
  out.ny = ny;
  out.nz = nc * sinA - na * cosA;
  out.spinX = qa * cosA - qc * sinA;
  out.spinZ = qa * sinA + qc * cosA;
}

/** A box with evenly rounded edges, fixed to a rod. Its length runs along the leg. */
interface Part {
  readonly top: number;
  readonly bottom: number;
  readonly thickness: number;
  readonly width: number;
  readonly edge: number;
}

/**
 * Front half of the foot's side view before its edges are rounded, from the top to the
 * toe: distance along the leg and distance in front of its middle. The back mirrors it.
 */
export const FOOT_PROFILE: readonly (readonly [along: number, across: number])[] = [
  [LEG_LENGTH - FOOT_TOP + FOOT_EDGE, NECK_HALF_THICKNESS - FOOT_EDGE],
  [LEG_LENGTH - FOOT_SHOULDER, FOOT_HALF_THICKNESS - FOOT_EDGE],
  [LEG_LENGTH - FOOT_EDGE, TOE_HALF_THICKNESS - FOOT_EDGE],
];

/** One side of the profile, with the direction it faces. */
interface Side {
  readonly a: number;
  readonly c: number;
  readonly da: number;
  readonly dc: number;
  readonly length: number;
}

const FOOT_SIDES: readonly Side[] = (() => {
  const line = [[FOOT_PROFILE[0][0], 0], ...FOOT_PROFILE, [FOOT_PROFILE[FOOT_PROFILE.length - 1][0], 0]];
  return line.slice(1).map(([a1, c1], i) => {
    const [a, c] = line[i];
    const length = sqrt((a1 - a) * (a1 - a) + (c1 - c) * (c1 - c));
    return { a, c, da: (a1 - a) / length, dc: (c1 - c) / length, length };
  });
})();

const NECK: Part = {
  top: 0,
  bottom: LEG_LENGTH - FOOT_TOP + 2 * FOOT_EDGE,
  thickness: NECK_HALF_THICKNESS,
  width: NECK_HALF_WIDTH,
  edge: NECK_EDGE,
};
const TORSO: Part = {
  top: TORSO_TOP,
  bottom: TORSO_BOTTOM,
  thickness: TORSO_HALF_THICKNESS,
  width: TORSO_HALF_WIDTH,
  edge: TORSO_EDGE,
};
/** The head is a ball: a box without size, rounded by its radius. */
const HEAD: Part = {
  top: -HEAD_HEIGHT - HEAD_R,
  bottom: -HEAD_HEIGHT + HEAD_R,
  thickness: HEAD_R,
  width: HEAD_R,
  edge: HEAD_R,
};
const BOXES: readonly Part[] = [NECK, TORSO, HEAD];
export const PART_COUNT = 1 + BOXES.length;
/** The first parts are the leg: the foot and the neck. */
export const LEG_PARTS = 2;

/** Ball against the wedge of the foot, in the foot's own directions. */
function footContact(along: number, across: number, dy: number, sinA: number, cosA: number, out: Contact): void {
  const face = across < 0 ? -1 : 1;
  const c = across * face;
  const innerY = FOOT_HALF_WIDTH - FOOT_EDGE;
  const qy = dy < -innerY ? -innerY : dy > innerY ? innerY : dy;
  let nearest = Infinity;
  let qa = 0;
  let qc = 0;
  // How far the ball's centre is outside the side it is least inside of.
  let out2d = -Infinity;
  let side = FOOT_SIDES[0];
  for (const s of FOOT_SIDES) {
    const a0 = along - s.a;
    const c0 = c - s.c;
    const outside = c0 * s.da - a0 * s.dc;
    if (outside > out2d) {
      out2d = outside;
      side = s;
    }
    const run = a0 * s.da + c0 * s.dc;
    const at = run < 0 ? 0 : run > s.length ? s.length : run;
    const pa = s.a + s.da * at;
    const pc = s.c + s.dc * at;
    const d2 = (along - pa) * (along - pa) + (c - pc) * (c - pc);
    if (d2 < nearest) {
      nearest = d2;
      qa = pa;
      qc = pc;
    }
  }
  if (out2d <= 0) {
    qa = along;
    qc = c;
  }
  let na = along - qa;
  let nc = c - qc;
  let ny = dy - qy;
  const dist = sqrt(na * na + nc * nc + ny * ny);
  let gap: number;
  if (dist > 1e-9) {
    na /= dist;
    nc /= dist;
    ny /= dist;
    gap = dist - FOOT_EDGE - BALL_R;
  } else {
    // The centre is inside: leave through the nearest side.
    const exitY = innerY - Math.abs(dy);
    if (-out2d <= exitY) {
      na = -side.dc;
      nc = side.da;
      ny = 0;
      qa = along - out2d * na;
      qc = c - out2d * nc;
      gap = out2d - FOOT_EDGE - BALL_R;
    } else {
      na = nc = 0;
      ny = dy < 0 ? -1 : 1;
      gap = -exitY - FOOT_EDGE - BALL_R;
    }
  }
  qa += na * FOOT_EDGE;
  qc += nc * FOOT_EDGE;
  writeContact(out, gap, na, nc * face, ny, qa, qc * face, sinA, cosA);
}

/**
 * Ball against one part of a figure: 0 the foot, 1 the neck, 2 the torso, 3 the head.
 * (dx, dy, dz) is the ball centre relative to the point where the figure sits on the bar.
 */
export function partContact(
  index: number,
  dx: number,
  dy: number,
  dz: number,
  sinA: number,
  cosA: number,
  out: Contact,
): void {
  const along = dx * sinA - dz * cosA;
  const across = dx * cosA + dz * sinA;
  if (index === 0) {
    footContact(along, across, dy, sinA, cosA, out);
    return;
  }
  const { top, bottom, thickness, width, edge } = BOXES[index - 1];
  const innerA0 = top + edge;
  const innerA1 = bottom - edge;
  const innerC = thickness - edge;
  const innerY = width - edge;
  let qa = along < innerA0 ? innerA0 : along > innerA1 ? innerA1 : along;
  let qc = across < -innerC ? -innerC : across > innerC ? innerC : across;
  const qy = dy < -innerY ? -innerY : dy > innerY ? innerY : dy;
  let na = along - qa;
  let nc = across - qc;
  let ny = dy - qy;
  const dist = sqrt(na * na + nc * nc + ny * ny);
  let gap: number;
  if (dist > 1e-9) {
    na /= dist;
    nc /= dist;
    ny /= dist;
    gap = dist - edge - BALL_R;
  } else {
    const exitA = Math.min(along - innerA0, innerA1 - along);
    const exitC = innerC - Math.abs(across);
    const exitY = innerY - Math.abs(dy);
    na = 0;
    nc = 0;
    ny = 0;
    if (exitA <= exitC && exitA <= exitY) na = along < (innerA0 + innerA1) / 2 ? -1 : 1;
    else if (exitC <= exitY) nc = across < 0 ? -1 : 1;
    else ny = dy < 0 ? -1 : 1;
    gap = -Math.min(exitA, exitC, exitY) - edge - BALL_R;
    if (na !== 0) qa = na < 0 ? innerA0 : innerA1;
    if (nc !== 0) qc = nc * innerC;
  }
  qa += na * edge;
  qc += nc * edge;
  writeContact(out, gap, na, nc, ny, qa, qc, sinA, cosA);
}

/** Ball against the round steel bar of a row. */
export function barContact(dx: number, dz: number, out: Contact): void {
  const d = sqrt(dx * dx + dz * dz);
  out.gap = d - BAR_R - BALL_R;
  out.nx = d > 0 ? dx / d : 0;
  out.ny = 0;
  out.nz = d > 0 ? dz / d : 1;
  out.spinX = -BAR_R * out.nz;
  out.spinZ = BAR_R * out.nx;
}

/** A block of the table that does not move. */
export interface Solid {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  bounce: number;
}

function block(
  xa: number,
  xb: number,
  ya: number,
  yb: number,
  z0: number,
  z1: number,
  bounce: number,
): Solid {
  return {
    x0: Math.min(xa, xb),
    x1: Math.max(xa, xb),
    y0: Math.min(ya, yb),
    y1: Math.max(ya, yb),
    z0,
    z1,
    bounce,
  };
}

const BACK_X = FIELD_HALF_X + GOAL_DEPTH;
const TABLE: readonly Solid[] = [1, -1].flatMap((side) => [
  block(-TABLE_HALF_X, TABLE_HALF_X, side * FIELD_HALF_Y, side * TABLE_HALF_Y, TABLE_BOTTOM, RAIL_TOP, WALL_BOUNCE),
  // The end of the table on either side of the goal. Its inner edges are the posts.
  ...[1, -1].map((s) =>
    block(side * FIELD_HALF_X, side * TABLE_HALF_X, s * GOAL_HALF_Y, s * FIELD_HALF_Y, TABLE_BOTTOM, RAIL_TOP, WALL_BOUNCE),
  ),
  block(side * BACK_X, side * TABLE_HALF_X, -GOAL_HALF_Y, GOAL_HALF_Y, TABLE_BOTTOM, RAIL_TOP, GOAL_BACK_BOUNCE),
  // The crossbar is hard, the net behind it is not.
  block(side * (FIELD_HALF_X - BAR_THICKNESS / 2), side * (FIELD_HALF_X + BAR_THICKNESS / 2), -GOAL_HALF_Y, GOAL_HALF_Y, BAR_BOTTOM, BAR_BOTTOM + BAR_THICKNESS, WALL_BOUNCE),
  block(side * (FIELD_HALF_X + BAR_THICKNESS / 2), side * BACK_X, -GOAL_HALF_Y, GOAL_HALF_Y, BAR_BOTTOM, BAR_BOTTOM + BAR_THICKNESS, NET_BOUNCE),
  // The posts that hold the scoreboard stick.
  ...[1, -1].map((s) =>
    block(side * SCORE_X - SCORE_POST / 2, side * SCORE_X + SCORE_POST / 2, s * SCORE_POST_Y - SCORE_POST / 2, s * SCORE_POST_Y + SCORE_POST / 2, RAIL_TOP, SCORE_POST_TOP, WALL_BOUNCE),
  ),
]);

/** Everything solid: the table, then the scored and unused cubes behind either goal. */
export const SOLIDS: Solid[] = [
  ...TABLE,
  ...[0, 1, 2, 3].map(() => block(0, 0, 0, 0, 0, 0, WALL_BOUNCE)),
];

/** Puts the rows of score cubes where they are at this score, as the table shows them. */
export function placeScore(team1: number, team2: number): void {
  for (let team = 0; team < 2; team++) {
    const x = team === 0 ? -SCORE_X : SCORE_X;
    const left = team === 0 ? 1 : -1;
    const scored = team === 0 ? team1 : team2;
    for (let row = 0; row < 2; row++) {
      const count = row === 0 ? scored : MAX_SCORE - scored;
      const side = row === 0 ? left : -left;
      const length = Math.max(0, count * (SCORE_CUBE + SCORE_GAP) - SCORE_GAP);
      const outer = (side * SCORE_SPAN) / 2;
      const inner = outer - side * length;
      const solid = SOLIDS[TABLE.length + team * 2 + row];
      solid.x0 = x - SCORE_CUBE / 2;
      solid.x1 = x + SCORE_CUBE / 2;
      solid.y0 = Math.min(outer, inner);
      solid.y1 = Math.max(outer, inner);
      solid.z0 = SCORE_HEIGHT - SCORE_CUBE / 2;
      solid.z1 = count > 0 ? SCORE_HEIGHT + SCORE_CUBE / 2 : solid.z0;
    }
  }
}

export function solidContact(solid: Solid, x: number, y: number, z: number, out: Contact): void {
  const { x0, x1, y0, y1, z0, z1 } = solid;
  out.spinX = 0;
  out.spinZ = 0;
  out.nx = x < x0 ? x - x0 : x > x1 ? x - x1 : 0;
  out.ny = y < y0 ? y - y0 : y > y1 ? y - y1 : 0;
  out.nz = z < z0 ? z - z0 : z > z1 ? z - z1 : 0;
  if (z1 <= z0) {
    out.gap = Infinity;
    return;
  }
  const d = sqrt(out.nx * out.nx + out.ny * out.ny + out.nz * out.nz);
  if (d > 0) {
    out.gap = d - BALL_R;
    out.nx /= d;
    out.ny /= d;
    out.nz /= d;
    return;
  }
  // The centre is inside: leave through the nearest side.
  const exit = Math.min(x - x0, x1 - x, y - y0, y1 - y, z1 - z);
  out.gap = -exit - BALL_R;
  if (exit === z1 - z) out.nz = 1;
  else if (exit === x - x0) out.nx = -1;
  else if (exit === x1 - x) out.nx = 1;
  else if (exit === y - y0) out.ny = -1;
  else out.ny = 1;
}
