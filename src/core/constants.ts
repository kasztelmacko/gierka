import { PI } from './math.ts';

/** Bump whenever a change alters simulation results. */
export const PHYSICS_VERSION = 31;

export const TICK_RATE = 240;

/** Converts mm/s to mm/tick. */
const perTick = (v: number) => v / TICK_RATE;
/** Converts mm/s^2 to mm/tick^2. */
const perTick2 = (a: number) => a / (TICK_RATE * TICK_RATE);

// Lengths are millimetres. x runs from the team_1 goal (-) to the team_2 goal (+),
// y across the table, z up from the pitch.
export const FIELD_HALF_X = 560;
export const FIELD_HALF_Y = 340;
export const GOAL_HALF_Y = 100;
export const GOAL_DEPTH = 90;

export const BALL_R = 17.5;
export const BALL_MAX_SPEED = perTick(20000);

export const ROD_HEIGHT = 88;
/** Rod axis to the sole of the foot. */
export const LEG_LENGTH = 84;
export const FOOT_HALF_WIDTH = 11;
export const FOOT_HALF_THICKNESS = 6;
/** Slight rounding of every edge of the foot, in mm. */
export const FOOT_EDGE = 2;

export type Team = 0 | 1;
export const team_1: Team = 0;
export const team_2: Team = 1;

export interface RodSpec {
  readonly team: Team;
  readonly x: number;
  readonly count: number;
  readonly spacing: number;
  /** Maximum slide away from the centre, either way. */
  readonly travel: number;
}

const goalkeeper = { count: 1, spacing: 0, travel: 120 };
const defence = { count: 2, spacing: 240, travel: 200 };
const midfield = { count: 5, spacing: 120, travel: 80 };
const attack = { count: 3, spacing: 190, travel: 130 };

export const RODS: readonly RodSpec[] = [
  { team: team_1, x: -490, ...goalkeeper },
  { team: team_1, x: -350, ...defence },
  { team: team_2, x: -210, ...attack },
  { team: team_1, x: -70, ...midfield },
  { team: team_2, x: 70, ...midfield },
  { team: team_1, x: 210, ...attack },
  { team: team_2, x: 350, ...defence },
  { team: team_2, x: 490, ...goalkeeper },
];
export const ROD_COUNT = RODS.length;

/** Each team's rods in key order: goalkeeper, defence, midfield, attack. */
export const TEAM_RODS: readonly (readonly number[])[] = [
  [0, 1, 3, 5],
  [7, 6, 4, 2],
];

/** Direction of the goal a team attacks: +1 is +x. */
export const attackSign = (team: Team): 1 | -1 => (team === team_1 ? 1 : -1);

// Fixed-point scales of the stored state.
/** Units per mm (positions) and per mm/tick (velocities). */
export const POS_ONE = 65536;
/** Units per full turn of a rod. */
export const TURN = 1 << 24;
/** Spin inputs are coarser than the state so that they fit in 16 bits. */
export const SPIN_INPUT_SHIFT = 256;
export const SPIN_INPUT_TURN = TURN / SPIN_INPUT_SHIFT;
export const RAD_PER_UNIT = (2 * PI) / TURN;

export const degToAngle = (deg: number) => Math.floor((deg * TURN) / 360);

/** Rods may turn past the top. The stored angle is wrapped back within two turns. */
export const ROD_MAX_ANGLE = 2 * TURN;
/** Foot speed at the ball's top speed, so a flick is not cut short of it. */
export const ROD_MAX_SPIN = Math.floor((BALL_MAX_SPEED / LEG_LENGTH / (2 * PI)) * TURN);
/** Slide commands are this many steps up to full speed, so a slow pass stays precise. */
export const SLIDE_INPUT_ONE = 10000;
/** A row can slide as fast as the ball is allowed to go. */
export const SLIDE_MAX = BALL_MAX_SPEED;

export const ROLL_FRICTION = perTick2(130);
export const ROLL_DRAG = 0.25 / TICK_RATE;
export const GOAL_DRAG = 12 / TICK_RATE;

/** The corners are raised, as on real one-goalkeeper tables, so the ball never dies there. */
export const CORNER_X = 415;
export const CORNER_Y = 115;
export const CORNER_ACCEL = perTick2(500);

export const WALL_BOUNCE = 0.7;
/** Speed kept after a wall hit, on top of the bounce. A small loss. */
export const WALL_SPEED_KEEP = 0.94;
/** The back of the goal catches the ball, so a goal does not roll out again. */
export const GOAL_BACK_BOUNCE = 0.05;
export const FOOT_BOUNCE = 0.08;
/**
 * Closing speed below which a foot contact does not bounce, in mm/tick.
 * Gentle touches then match the contact instead of leaving faster than it.
 */
export const FOOT_BOUNCE_START = perTick(1200);
/** Closing speed at which a foot contact reaches full bounce, in mm/tick. */
export const FOOT_BOUNCE_FULL = perTick(3000);
/**
 * Closing speed, at the default mouse-to-ball of 0.15 mm, below which a contact
 * stays soft. The limit scales with the mouse-to-ball setting.
 */
export const FOOT_SOFT_SPEED = perTick(600);
/** Mouse-to-ball value those foot speeds are calibrated for, in mm per count. */
export const FOOT_SOFT_MOUSE_MM = 0.15;
/** Sliding Coulomb friction as a share of the normal impulse. */
export const FOOT_FRICTION = 0.36;
/** Static friction can cancel slip up to this share of the normal impulse. */
export const FOOT_STATIC_FRICTION = 0.92;
/** Resting contact load while the ball is pressed against a figure. */
export const FOOT_REST_LOAD = 2.15;
/** Extra contact load per millimetre of overlap. */
export const FOOT_PRESS_LOAD = 1.6;
/**
 * Table contact-patch resistance to yaw, in rad/tick removed per tick.
 * A point contact would leave yaw free; the patch lets the face keep driving the ball.
 */
export const TABLE_YAW_FRICTION = 0.11;
/** Smallest horizontal share used when pushing an overlapping ball out of a figure. */
export const PIN_NORMAL = 0.45;

/**
 * Row mass and inertia. These stay the same whether the handle is held or free.
 * Ball mass is 1. Lengths are mm, so inertia is mass times mm squared.
 */
export const BALL_MASS = 1;
/** Solid sphere. */
export const BALL_INERTIA = (2 / 5) * BALL_MASS * BALL_R * BALL_R;
export const ROD_MASS = 14;
/**
 * Shaft and handles sit on the axis, so they add little to the turn.
 * The figures hang off the axis, with their mass spread along the leg.
 */
export const ROD_INERTIA = 10 * 8 * 8 + (4 * LEG_LENGTH * LEG_LENGTH) / 3;

/** Held handle: high resistance to slide and turn, and firm damping. */
export const HELD_SLIDE_RESIST = 0.92;
export const HELD_SPIN_RESIST = 0.92;
export const HELD_DAMPING = 0.55;
/** Free handle: low resistance, so a hit can slide and turn the row. */
export const FREE_SLIDE_RESIST = 0.08;
export const FREE_SPIN_RESIST = 0.06;
export const FREE_DAMPING = 0.12;

export const SHOT_MIN_SPEED = perTick(1500);
export const SHOT_MERGE_TICKS = 30;

/** Time from a goal to the ball's return to its spot. */
export const GOAL_PAUSE_TICKS = 360;

/** A match ends at this score, then both sides go back to 0. */
export const MAX_SCORE = 10;
