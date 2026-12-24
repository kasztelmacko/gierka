import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import {
  BALL_MAX_SPEED,
  BALL_R,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  FOOT_BOUNCE,
  FOOT_HALF_THICKNESS,
  FOOT_HALF_WIDTH,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  LEG_LENGTH,
  ROD_COUNT,
  ROD_HEIGHT,
  RODS,
  TICK_RATE,
  WALL_BOUNCE,
} from './constants.ts';
import { cos, sin, sqrt } from './math.ts';
import { getTune } from './tune.ts';

const MM = 0.001;
const WALL = 40;
const BALL_Z = BALL_R * MM;

type Body = RAPIER.RigidBody;

interface WorldBits {
  world: RAPIER.World;
  ball: Body;
  rods: Body[];
}

let bits: WorldBits | null = null;
let ready = false;

/** Loads Rapier's WebAssembly. Call this before the first simulation step. */
export async function initPhysics(): Promise<void> {
  if (ready) return;
  await RAPIER.init();
  ready = true;
}

function quatY(angle: number): { x: number; y: number; z: number; w: number } {
  // Game angle grows toward +x. A positive turn around Y moves local -Z toward -x,
  // so the Rapier angle is the opposite sign.
  const half = -angle / 2;
  return { x: 0, y: sin(half), z: 0, w: cos(half) };
}

function addBox(
  world: RAPIER.World,
  x: number,
  y: number,
  z: number,
  hx: number,
  hy: number,
  hz: number,
  bounce: number,
): void {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz).setRestitution(bounce).setFriction(0.2),
    body,
  );
}

function build(): WorldBits {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / TICK_RATE;

  const hx = FIELD_HALF_X * MM;
  const hy = FIELD_HALF_Y * MM;
  const wall = WALL * MM;
  addBox(world, 0, 0, -wall, hx + GOAL_DEPTH * MM + wall, hy + wall, wall, 0);

  addBox(world, 0, hy + wall, 0.05, hx + wall, wall, 0.08, WALL_BOUNCE);
  addBox(world, 0, -(hy + wall), 0.05, hx + wall, wall, 0.08, WALL_BOUNCE);

  const post = (GOAL_HALF_Y + FIELD_HALF_Y) / 2;
  const postHalf = (FIELD_HALF_Y - GOAL_HALF_Y) / 2;
  for (const sign of [-1, 1]) {
    addBox(world, sign * (hx + wall), post * MM, 0.05, wall, postHalf * MM, 0.08, WALL_BOUNCE);
    addBox(world, sign * (hx + wall), -post * MM, 0.05, wall, postHalf * MM, 0.08, WALL_BOUNCE);
    addBox(
      world,
      sign * (hx + GOAL_DEPTH * MM + wall),
      0,
      0.05,
      wall,
      GOAL_HALF_Y * MM,
      0.08,
      0.05,
    );
    addBox(
      world,
      sign * (hx + (GOAL_DEPTH * MM) / 2),
      GOAL_HALF_Y * MM + wall,
      0.05,
      (GOAL_DEPTH * MM) / 2,
      wall,
      0.08,
      WALL_BOUNCE,
    );
    addBox(
      world,
      sign * (hx + (GOAL_DEPTH * MM) / 2),
      -(GOAL_HALF_Y * MM + wall),
      0.05,
      (GOAL_DEPTH * MM) / 2,
      wall,
      0.08,
      WALL_BOUNCE,
    );
  }

  const ball = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(0, 0, BALL_Z)
      .setLinearDamping(0.4)
      .setCcdEnabled(true),
  );
  ball.setEnabledTranslations(true, true, false, true);
  world.createCollider(
    RAPIER.ColliderDesc.ball(BALL_R * MM).setRestitution(FOOT_BOUNCE).setFriction(0.25).setDensity(1),
    ball,
  );

  const rods: Body[] = [];
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const spec = RODS[rod];
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spec.x * MM, 0, ROD_HEIGHT * MM),
    );
    for (let i = 0; i < spec.count; i++) {
      const figY = (i - (spec.count - 1) / 2) * spec.spacing * MM;
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          FOOT_HALF_THICKNESS * MM,
          FOOT_HALF_WIDTH * MM,
          (LEG_LENGTH * MM) / 2,
        )
          .setTranslation(0, figY, -(LEG_LENGTH * MM) / 2)
          .setRestitution(FOOT_BOUNCE)
          .setFriction(0.25),
        body,
      );
    }
    rods.push(body);
  }

  return { world, ball, rods };
}

function ensure(): WorldBits {
  if (!ready) throw new Error('Rapier is not loaded');
  if (bits) bits.world.free();
  bits = build();
  bits.world.numSolverIterations = 8;
  bits.world.maxCcdSubsteps = 4;
  return bits;
}

export interface RodPose {
  y: number;
  angle: number;
}

/**
 * Places the ball and every body from the current state, moves the bodies to the
 * next pose, and lets Rapier resolve contacts and the ball velocity.
 */
export function stepRapier(
  ballX: number,
  ballY: number,
  ballVX: number,
  ballVY: number,
  from: readonly RodPose[],
  to: readonly RodPose[],
): { x: number; y: number; vx: number; vy: number } {
  const { world, ball, rods } = ensure();
  const toMs = TICK_RATE / 1000;
  const toMmTick = 1000 / TICK_RATE;

  ball.setTranslation({ x: ballX * MM, y: ballY * MM, z: BALL_Z }, true);
  ball.setLinvel({ x: ballVX * toMs, y: ballVY * toMs, z: 0 }, true);
  ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
  for (let rod = 0; rod < ROD_COUNT; rod++) {
    const spec = RODS[rod];
    const body = rods[rod];
    body.setTranslation({ x: spec.x * MM, y: from[rod].y * MM, z: ROD_HEIGHT * MM }, true);
    body.setRotation(quatY(from[rod].angle), true);
  }

  const substeps = 4;
  world.timestep = 1 / (TICK_RATE * substeps);

  for (let step = 1; step <= substeps; step++) {
    const u = step / substeps;
    for (let rod = 0; rod < ROD_COUNT; rod++) {
      const spec = RODS[rod];
      const body = rods[rod];
      const y = from[rod].y + (to[rod].y - from[rod].y) * u;
      const angle = from[rod].angle + (to[rod].angle - from[rod].angle) * u;
      body.setNextKinematicTranslation({ x: spec.x * MM, y: y * MM, z: ROD_HEIGHT * MM });
      body.setNextKinematicRotation(quatY(angle));
    }
    world.step();
  }

  const ratio = getTune().mouseBall;
  const p = ball.translation();
  const v = ball.linvel();
  let vx = ballVX + (v.x * toMmTick - ballVX) * ratio;
  let vy = ballVY + (v.y * toMmTick - ballVY) * ratio;
  const speed = sqrt(vx * vx + vy * vy);
  if (speed > BALL_MAX_SPEED) {
    vx *= BALL_MAX_SPEED / speed;
    vy *= BALL_MAX_SPEED / speed;
  }
  let x = p.x / MM;
  let y = p.y / MM;
  const maxY = FIELD_HALF_Y - BALL_R;
  const goalY = GOAL_HALF_Y - BALL_R;
  if (Math.abs(x) <= FIELD_HALF_X) {
    if (y > maxY) {
      y = maxY;
      if (vy > 0) vy = -vy * WALL_BOUNCE;
    } else if (y < -maxY) {
      y = -maxY;
      if (vy < 0) vy = -vy * WALL_BOUNCE;
    }
  } else if (Math.abs(y) > goalY) {
    y = y > 0 ? goalY : -goalY;
    vy = y > 0 ? -Math.abs(vy) * WALL_BOUNCE : Math.abs(vy) * WALL_BOUNCE;
  }
  return { x, y, vx, vy };
}
