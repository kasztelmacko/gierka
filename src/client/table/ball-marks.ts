import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { BALL_R, FIELD_HALF_X, FIELD_HALF_Y, S, TICK_RATE, toMm } from '../../core/index.ts';
import { MENU } from '../../net/palette.ts';
import type { BallHit } from '../sound/hit-finder.ts';
import { MARKS } from './comic/printer.ts';
import { calm } from './motion.ts';

// What the ball leaves behind for a moment, as in a comic: short lines around a hard hit, dust behind a fast ball and a
// star over a post. They lie flat over the pitch and beside the way of the ball, so that the ball stays easy to follow.
//
// The graphics card moves and fades them by itself. All are one mesh on top of the finished picture, so the arena and the
// lines of the printer are not drawn again for them, and nothing at all is drawn while there are none.

const { hitFrom, hitFull, dustFrom, dustFull, dustEvery, lines, dust, star } = CONFIG.marks;

/** The most at once. After that, the oldest make place. */
const MOST = 96;
/** Further than this in one frame, in mm, the ball was put somewhere else. */
const JUMP = 200;
/** A ball this far above the pitch, in mm, raises no dust. */
const LIFTED = 1;
const DUST_HEIGHT = 2;
/** It is drawn over whatever is in front, and seems to be at the ball. */
const STAR_HEIGHT = 50;

const LINE = 0;
const PUFF = 1;
const STAR = 2;

interface Mark {
  readonly kind: typeof LINE | typeof PUFF | typeof STAR;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way it points and moves. */
  readonly angle: number;
  /** Half its length and width, in mm. */
  readonly long: number;
  readonly wide: number;
  /** How far it moves, in mm. */
  readonly way: number;
  /** How long it is seen, in seconds. */
  readonly life: number;
}

const VERTEX = `
  attribute vec4 start, shape; attribute vec2 kind;
  uniform float now;
  varying vec2 vAt; varying vec2 vSize; varying float vAge; varying float vKind;
  void main() {
    float age = (now - start.w) / shape.w;
    vKind = kind.x; vAge = age; vSize = shape.yz;
    // Room for the smooth edge.
    vAt = position.xy * (shape.yz + 2.0);
    vec2 dir = vec2(cos(shape.x), sin(shape.x));
    float gone = 1.0 - (1.0 - age) * (1.0 - age);
    vec2 flat2 = start.xy + dir * (kind.y * gone + vAt.x) + vec2(-dir.y, dir.x) * vAt.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(flat2.x, start.z, flat2.y, 1.0);
    // The star stands over everything.
    if (vKind > 1.5) gl_Position.z = -0.99 * gl_Position.w;
    if (age < 0.0 || age >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;

const FRAGMENT = `
  const float SPIKE = 0.39269908;
  uniform vec3 paper, ink, gold;
  varying vec2 vAt; varying vec2 vSize; varying float vAge; varying float vKind;
  void main() {
    // How far outside of the shape this is, in mm.
    float d;
    float left = 1.0 - vAge;
    if (vKind < 0.5) {
      // Thin at the hit, and eaten up from there.
      float from = mix(-vSize.x, vSize.x, vAge * vAge), to = vSize.x - vSize.y;
      float along = clamp(vAt.x, min(from, to), to);
      d = length(vAt - vec2(along, 0.0)) - vSize.y * mix(0.4, 1.0, (along + vSize.x) / (2.0 * vSize.x)) * sqrt(left);
    } else if (vKind < 1.5) {
      // A little cloud of three balls, which swells and then shrinks to nothing.
      float r = vSize.x * min(1.0, 0.5 + vAge * 2.5) * (1.0 - smoothstep(0.35, 1.0, vAge));
      d = length(vAt - r * vec2(0.3, 0.05)) - 0.66 * r;
      d = min(d, length(vAt + r * vec2(0.42, 0.22)) - 0.5 * r);
      d = min(d, length(vAt + r * vec2(0.2, -0.45)) - 0.44 * r);
    } else {
      float size = min(1.0, vAge * 7.0) * (1.0 - smoothstep(0.65, 1.0, vAge));
      // Eight straight spikes: the distance to one side of one of them, and the others are the same.
      float turn = mod(atan(vAt.y, vAt.x), 2.0 * SPIKE) - SPIKE, r = vSize.x * size;
      vec2 p = length(vAt) * vec2(cos(turn), abs(sin(turn))), low = vec2(r * 0.52, 0.0), tip = r * vec2(cos(SPIKE), sin(SPIKE));
      vec2 side = normalize(tip - low);
      d = dot(p - low, vec2(side.y, -side.x));
    }
    float soft = max(fwidth(d), 0.001);
    float shown = 1.0 - smoothstep(-soft, 0.0, d);
    if (shown < 0.01) discard;
    float edge = vKind < 0.5 ? 1.3 : vKind < 1.5 ? 1.2 : 2.6;
    vec3 fill = vKind > 1.5 ? gold : paper;
    gl_FragColor = vec4(mix(fill, ink, smoothstep(-edge - soft, -edge, d)), shown * (vKind > 0.5 && vKind < 1.5 ? 0.8 : 1.0));
    #include <colorspace_fragment>
  }`;

const shareOf = (speed: number, from: number, full: number) => Math.min(1, Math.max(0, (speed - from) / (full - from)));

export class BallMarks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  /** From 0 for none to 1. */
  strength = 0;
  private readonly start = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly shape = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly kind = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2);
  private next = 0;
  /** When the last of them is gone. */
  private over = -Infinity;
  /** Where the ball was in the last frame, and how far it rolled since the last dust. */
  private last: readonly [x: number, y: number] | null = null;
  private rolled = 0;

  constructor() {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    geometry.setAttribute('start', this.start);
    geometry.setAttribute('shape', this.shape);
    geometry.setAttribute('kind', this.kind);
    geometry.instanceCount = MOST;
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        now: { value: 0 }, paper: { value: new THREE.Color(MENU.light) },
        ink: { value: new THREE.Color(MENU.ink) }, gold: { value: new THREE.Color(MENU.second) },
      },
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(MARKS);
    this.mesh.visible = false;
  }

  hit({ surface, speed, at: [x, y, z], push }: BallHit): void {
    const hard = shareOf(speed, hitFrom, hitFull);
    // In a goal there is the effect of the arena.
    if (hard === 0 || Math.abs(x) > FIELD_HALF_X) return;
    if (surface === 'ground') {
      // A figure that hits the ball from above also pushes it against the pitch, which is no landing.
      if (Math.hypot(...push) > 0.5) return;
      this.ring(x, y, hard);
      return;
    }
    const [px, py] = push;
    const away = Math.atan2(py, px);
    const flat = Math.hypot(px, py);
    // Where they touched.
    const [cx, cy] = [x - px * BALL_R, y - py * BALL_R];
    if (surface === 'post') this.add({ kind: STAR, x: cx, y: cy, z: STAR_HEIGHT, angle: Math.random(), long: 24 + 14 * hard, wide: 24 + 14 * hard, way: 0, life: star });
    // To both sides of the way of the ball, which stays free.
    const each = hard > 0.45 ? 2 : 1;
    for (const side of [-1, 1]) for (let i = 0; i < each; i++) {
      const angle = away + side * (0.95 + i * 0.5 + (Math.random() - 0.5) * 0.2);
      const long = (9 + 10 * hard) * (i === 0 ? 1 : 0.7);
      const from = BALL_R * 0.55 + long;
      // A ball that is hit from above has no side, so the lines stay low.
      this.add({ kind: LINE, x: cx + Math.cos(angle) * from, y: cy + Math.sin(angle) * from, z: flat > 0.3 ? z : DUST_HEIGHT, angle, long, wide: 2.8 + 1.5 * hard, way: 10 + 16 * hard, life: lines });
    }
  }

  /** Dust all around a ball that falls on the pitch. */
  private ring(x: number, y: number, hard: number): void {
    const first = Math.random();
    for (let i = 0; i < 5; i++) {
      const angle = ((i + first) / 5) * 2 * Math.PI;
      this.puff(x + Math.cos(angle) * BALL_R, y + Math.sin(angle) * BALL_R, angle, 8 + 4 * hard, 8 + 12 * hard);
    }
  }

  private puff(x: number, y: number, angle: number, size: number, way: number): void {
    this.add({ kind: PUFF, x, y, z: DUST_HEIGHT, angle, long: size, wide: size, way, life: dust });
  }

  /** To be called for each frame with what it shows, or null if there is no ball in play. */
  follow(state: ArrayLike<number> | null): void {
    const now = performance.now() / 1000;
    this.mesh.material.uniforms.now.value = now;
    this.mesh.visible = now < this.over;
    const { last } = this;
    this.last = null;
    if (!state || state[S.goalTimer] > 0) return;
    const [x, y] = [toMm(state[S.ballX]), toMm(state[S.ballY])];
    if (Math.abs(x) > FIELD_HALF_X || Math.abs(y) > FIELD_HALF_Y) return;
    this.last = [x, y];
    const [vx, vy] = [toMm(state[S.ballVX]), toMm(state[S.ballVY])];
    const fast = shareOf((Math.hypot(vx, vy) * TICK_RATE) / 1000, dustFrom, dustFull);
    if (!last || fast === 0 || toMm(state[S.ballZ]) - BALL_R > LIFTED) return;
    const way = Math.hypot(x - last[0], y - last[1]);
    if (way > JUMP) return;
    const back = Math.atan2(-vy, -vx);
    // At even distances, however many frames there are.
    for (this.rolled += way; this.rolled >= dustEvery; ) {
      this.rolled -= dustEvery;
      const behind = this.rolled + BALL_R;
      const aside = (Math.random() - 0.5) * BALL_R;
      const [c, s] = [Math.cos(back), Math.sin(back)];
      this.puff(x + c * behind - s * aside, y + s * behind + c * aside, back, 6 + 5 * fast, 6);
    }
  }

  preview(): void {
    this.hit({ surface: 'row', speed: 4, after: 4, at: [0, 0, BALL_R], push: [1, 0] });
  }

  private add({ kind, x, y, z, angle, long, wide, way, life }: Mark): void {
    const { strength } = this;
    if (strength === 0 || calm) return;
    const now = performance.now() / 1000;
    const size = 0.6 + 0.8 * strength;
    const i = this.next;
    this.next = (i + 1) % MOST;
    this.start.setXYZW(i, x, y, z, now);
    this.shape.setXYZW(i, angle, long * size, wide * size, life);
    this.kind.setXY(i, kind, way * size);
    for (const part of [this.start, this.shape, this.kind]) part.needsUpdate = true;
    this.over = Math.max(this.over, now + life);
  }
}
