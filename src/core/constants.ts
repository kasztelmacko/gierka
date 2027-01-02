import { CONFIG } from '../config.ts';
import { PI } from './math.ts';

// The sizes of the table and the numbers that the physics needs, in its own units. What balances the
// game comes from config.ts.

const { match, row, ball, bounce, trap } = CONFIG;

/** Bump whenever a change alters simulation results. */
export const PHYSICS_VERSION = 47;

/**
 * Ticks per second. Within a tick a rod turns at an even rate while the arc of the leg speeds
 * the ball up, so the ball leaves a little faster than the mouse. Shorter ticks make that
 * error smaller.
 */
export const TICK_RATE = 480;

/** Converts mm/s to mm/tick. */
const perTick = (v: number) => v / TICK_RATE;
/** Converts mm/s^2 to mm/tick^2. */
const perTick2 = (a: number) => a / (TICK_RATE * TICK_RATE);
/** Converts m/s to mm/tick. */
export const speedPerTick = (metres: number) => perTick(metres * 1000);

// Lengths are millimetres. x runs from the team_1 goal (-) to the team_2 goal (+),
// y across the table, z up from the pitch. The pitch, the rows and the length of the leg
// follow real full-size tables: rows 150 apart, the keeper 75 from the goal line, the bars
// 77 above the pitch and the sole 73 below them, so facing feet pass without touching.
export const FIELD_HALF_X = 600;
export const FIELD_HALF_Y = 340;
export const GOAL_HALF_Y = 100;
export const GOAL_DEPTH = 90;

export const BALL_R = 17.5;
/** Top speed of the ball, and of a foot. */
export const BALL_MAX_SPEED = speedPerTick(ball.maxSpeed);

export const ROD_HEIGHT = 77;
/** Rod axis down to the height of the ball's centre: the arm that sets kick speed. */
export const BALL_ARM = ROD_HEIGHT - BALL_R;
/** Rod axis to the sole of the foot. */
export const LEG_LENGTH = 73;
/**
 * The foot is a wedge, as on professional tables: seen from the side it is thickest at
 * its shoulder and tapers to a narrow toe, so its front and back faces look slightly down.
 * The sizes are estimates from a photo.
 */
export const FOOT_HALF_WIDTH = 11;
/** At the shoulder, the thickest place. */
export const FOOT_HALF_THICKNESS = 8.5;
export const TOE_HALF_THICKNESS = 3;
/** Heights above the sole: of the shoulder, and of the top, where the foot meets the neck. */
export const FOOT_SHOULDER = 26;
export const FOOT_TOP = 32;
/** Rounding of every edge of the foot, in mm. */
export const FOOT_EDGE = 2.5;
/** The thinner part of the leg between the torso and the foot. */
export const NECK_HALF_WIDTH = 8.5;
export const NECK_HALF_THICKNESS = 5;
export const NECK_EDGE = 1.4;

/** Width of the side rails and height of their top above the pitch. */
export const RAIL_WIDTH = 58;
export const RAIL_TOP = 104;
/** Outer edges of the table. Past them, the ball falls to the floor of the room. */
export const TABLE_HALF_X = FIELD_HALF_X + GOAL_DEPTH + 68;
export const TABLE_HALF_Y = FIELD_HALF_Y + RAIL_WIDTH;
export const TABLE_BOTTOM = -150;
export const ROOM_FLOOR = -850;
/** The crossbar, and the net that closes the goal at the same height. */
export const BAR_THICKNESS = 8;
export const BAR_BOTTOM = RAIL_TOP - 14 - BAR_THICKNESS / 2;

/** Radius of the steel bar of a row. */
export const BAR_R = 6.5;
/** The torso, as distances along the leg from the bar. Negative is above the bar. */
export const TORSO_TOP = -17;
export const TORSO_BOTTOM = 26;
export const TORSO_HALF_WIDTH = 17;
export const TORSO_HALF_THICKNESS = 10;
export const TORSO_EDGE = 2.4;
export const HEAD_R = 12.5;
export const HEAD_HEIGHT = 29;

/** The score cubes stand on the end of the table behind each goal, where a high shot can hit them. */
export const SCORE_CUBE = 22;
export const SCORE_GAP = 3;
export const SCORE_X = FIELD_HALF_X + GOAL_DEPTH + 26;
export const SCORE_HEIGHT = RAIL_TOP + 24;
export const SCORE_SPAN = 10 * SCORE_CUBE + 9 * SCORE_GAP + 70;
/** A post on the table holds either end of the stick the cubes slide on. */
export const SCORE_POST = 10;
export const SCORE_POST_Y = SCORE_SPAN / 2 + SCORE_GAP + SCORE_POST / 2;
export const SCORE_POST_TOP = SCORE_HEIGHT + 8;

export type Team = 0 | 1;
export const team_1: Team = 0;
export const team_2: Team = 1;

interface RodSpec {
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
  { team: team_1, x: -525, ...goalkeeper },
  { team: team_1, x: -375, ...defence },
  { team: team_2, x: -225, ...attack },
  { team: team_1, x: -75, ...midfield },
  { team: team_2, x: 75, ...midfield },
  { team: team_1, x: 225, ...attack },
  { team: team_2, x: 375, ...defence },
  { team: team_2, x: 525, ...goalkeeper },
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
export const RAD_PER_UNIT = (2 * PI) / TURN;

/** Rods may turn past the top. The stored angle is wrapped back within two turns. */
export const ROD_MAX_ANGLE = 2 * TURN;
/** Foot speed at the ball's top speed, so a flick is not cut short of it. */
export const ROD_MAX_SPIN = Math.floor((BALL_MAX_SPEED / LEG_LENGTH / (2 * PI)) * TURN);
/** Slide commands are this many steps up to full speed, so a slow pass stays precise. */
export const SLIDE_INPUT_ONE = 10000;
/** A row can slide as fast as the ball is allowed to go. */
export const SLIDE_MAX = BALL_MAX_SPEED;

/**
 * Real quantities behind the motion. Masses are in balls (one ball is 27 g by
 * default, the usual weight of a match ball), so impulses read directly as ball speed.
 * The friction and bounce values are estimates for hard plastic on a table; no
 * published measurement for table football was found.
 */
const BALL_KG = ball.weight;
export const GRAVITY = perTick2(ball.gravity * 1000);
/** Solid sphere of mass 1. */
export const BALL_INERTIA = (2 / 5) * BALL_R * BALL_R;

/** Sliding friction of the ball on the pitch. It is what turns sliding into rolling. */
export const TABLE_FRICTION = ball.pitchFriction;
/** Rolling resistance of a rolling ball. By default 0.01 g, as for a pool ball on cloth. */
export const ROLL_FRICTION = perTick2(ball.rollFriction);
/** A ball slower than this does not brake in the strip between two rows, if it gets out in this many ticks. */
export const STRIP_SPEED = speedPerTick(ball.stripSpeed);
export const STRIP_TICKS = ball.stripTime * TICK_RATE;
/** Slowing of a ball that spins on the spot, in rad/tick^2, from a contact patch of about 1.5 mm. */
export const PIVOT_FRICTION = perTick2(20);
/** Air drag: half of air density * drag coefficient * area / mass, per mm travelled. */
export const AIR_DRAG = 1.0e-5;
/** The goal box catches the ball. Only used once the ball is over the goal line. */
export const GOAL_DRAG = 12 / TICK_RATE;

/** The corners are raised, as on real one-goalkeeper tables, so the ball never dies there. */
export const CORNER_X = 455;
export const CORNER_Y = 115;
export const CORNER_ACCEL = perTick2(ball.cornerPush * 1000);

/** Share of the closing speed returned by a hard impact. */
export const WALL_BOUNCE = bounce.wall;
/** Sideways, when the ball comes from the next figure of the row. */
export const FOOT_BOUNCE = bounce.footSide;
/** From the front or the back, where the thin leg bends and takes up much of a pass. */
export const FOOT_BOUNCE_FRONT = bounce.footFront;
/** The rod gives way when the ball hits the bar or a body, which takes much of the bounce. */
export const BODY_BOUNCE = bounce.body;
export const PITCH_BOUNCE = bounce.pitch;
export const NET_BOUNCE = 0.1;
/** The back of the goal catches the ball, so a goal does not roll out again. */
export const GOAL_BACK_BOUNCE = 0.05;
/** Closing speed absorbed without any bounce, so a ball can come to rest. */
export const BOUNCE_LOSS = perTick(50);
export const WALL_FRICTION = ball.wallFriction;
export const FOOT_FRICTION = ball.footFriction;

/** Shaft, handle and bumpers of a row, then one figure, in ball masses. */
export const SHAFT_MASS = row.barWeight / BALL_KG;
export const FIGURE_MASS = row.figureWeight / BALL_KG;
/** The shaft lies on the axis, so it adds little. A figure spreads its mass over the leg and torso. */
export const SHAFT_INERTIA = SHAFT_MASS * 8.5 * 8.5;
export const FIGURE_INERTIA = FIGURE_MASS * 42 * 42;
/** Bearing friction of a row nobody holds: a constant part and a part that grows with speed. */
export const FREE_SLIDE_FRICTION = perTick2(row.looseSlideFriction * 1000);
export const FREE_SPIN_FRICTION = perTick2(row.looseTurnFriction);
export const FREE_DRAG = 2 / TICK_RATE;

/**
 * The weight of a row in the hand: how quickly a held foot can speed up. A mouse
 * with a high DPI looks the same as a fast hand, so without this it would shoot harder. With
 * it, the hardest shot depends on how far the foot was wound up: with 125 m/s^2, about 5 m/s from 5 cm.
 * Slowing down and stopping are not limited, so the foot never runs past the hand.
 */
export const HAND_ACCEL = perTick2(row.acceleration * 1000);

/** How far a hand can wind a row up against a ball it has trapped, in mm at the sole. */
export const PRESS_TRAVEL = 1;
/** Impulse per tick on the trapped ball at that point. */
export const PRESS_LOAD = perTick2((trap.press / BALL_KG) * 1000);
/** Radius of the slight rounding that lets a ball slip out from between a figure and a wall. An estimate. */
export const PINCH_ROUNDING = 50;
/** A hand that turns the foot at least this fast onto a trapped ball breaks its grip. */
export const SLIP_SPEED = speedPerTick(trap.breakSpeed);

/** A ball that lies still this long where no figure can play it is out of play. */
export const STRANDED_TICKS = match.deadBall * TICK_RATE;

/** Slip at the ground below which the ball counts as rolling. */
export const ROLLING_SLIP = perTick(2.4);
/** Speed below which the ball counts as lying still. */
export const STILL_SPEED = perTick(4.8);
/** Speed left between a held foot and the ball it cannot push away, above which the rod is stopped. */
export const JAM_SPEED = perTick(0.24);

/** Time from a goal, or from the ball leaving play, to its return to its spot. */
export const GOAL_PAUSE_TICKS = match.pause * TICK_RATE;
/** The pause ends with a countdown from this number, each for this long. */
export const COUNT_FROM = match.countFrom;
export const COUNT_TICKS = match.countStep * TICK_RATE;
/** This long after a goal, or after the ball left play, the rows start to glide back to the middle, and they take this long. */
export const ROWS_STAY_TICKS = match.rowsStay * TICK_RATE;
export const ROWS_GLIDE_TICKS = match.rowsGlide * TICK_RATE;

/** A match ends at this score, then both sides go back to 0. */
export const MAX_SCORE = match.goalsToWin;
