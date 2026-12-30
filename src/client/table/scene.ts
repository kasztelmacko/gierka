import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  type ArenaId,
  ARENAS,
  attackSign,
  BALL_R,
  BAR_BOTTOM,
  BAR_R,
  BAR_THICKNESS,
  CORNER_X,
  CORNER_Y,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  FOOT_EDGE,
  FOOT_HALF_WIDTH,
  FOOT_TOP,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  isOutside,
  HEAD_HEIGHT,
  HEAD_R,
  LEG_LENGTH,
  MAX_SCORE,
  NECK_EDGE,
  NECK_HALF_THICKNESS,
  NECK_HALF_WIDTH,
  POS_ONE,
  R,
  RAD_PER_UNIT,
  RAIL_TOP,
  RAIL_WIDTH,
  ROD_HEIGHT,
  RODS,
  rodBase,
  S,
  SCORE_CUBE,
  SCORE_GAP,
  SCORE_POST,
  SCORE_POST_TOP,
  SCORE_HEIGHT,
  SCORE_POST_Y,
  SCORE_SPAN,
  TABLE_BOTTOM,
  TABLE_HALF_X,
  TABLE_HALF_Y,
  type Team,
  TEAM_RODS,
  team_1,
  team_2,
  TICK_RATE,
  toMm,
  TORSO_BOTTOM,
  TORSO_EDGE,
  TORSO_HALF_THICKNESS,
  TORSO_HALF_WIDTH,
  TORSO_TOP,
  TURN,
} from '../../core/index.ts';
import { FOOT_PROFILE } from '../../core/collision.ts';
import { type BallLook, DEFAULT_TEAM_COLORS } from '../../net/look.ts';
import { type Seat, WHOLE } from '../../net/seats.ts';
import type { HeldRod } from '../input/rod-controls.ts';
import { backyard } from './arenas/backyard.ts';
import { castle } from './arenas/castle.ts';
import { cyberpunk } from './arenas/cyberpunk.ts';
import { gym } from './arenas/gym.ts';
import { type ArenaLook, type ArenaScenery, GOAL_SECONDS } from './arenas/scenery.ts';
import { stadium } from './arenas/stadium.ts';
import { ballGeometry, ballTexture } from './ball-look.ts';
import { calm, fall, glide } from './motion.ts';
import { ENEMY_ROW, LOOK, mix } from '../../net/palette.ts';
import { eyesAbovePitch, USUAL_HEIGHT } from '../settings/player-height.ts';
import { DEFAULT_ROW_COLORS, type RowColors } from '../settings/row-colors.ts';

// The scene is in millimetres. Simulation (x, y, z up) maps to three.js (x, z, y),
// so team_1 stands at +z and team_2 at -z, each with the enemy goal on the right.

/** Rounding of the table's edges, and of its corners seen from above. */
const TABLE_EDGE = 9;
const TABLE_CORNER = 34;
/** The plates where a row goes through a wall. They fill the wall's flat part and barely stand out. */
const PLATE_SIZE = 36;
const PLATE_CORNER = 9;
const PLATE_OUT = 2;
/** Where the goalie stands: at the defence row, far enough from the goal to see its whole line. */
const BACK_ROWS_X = 375;
/** Rounding of the pitch markings and tiles. */
const MARK_CORNER = 26;
const TILES_X = 12;
const TILES_Y = 7;
/**
 * The table is drawn first and the ball's outline second, only where the table is in front of
 * the ball. Everything else comes later, so what stands in front of the table covers the outline.
 */
const TABLE_ORDER = -2;
const OUTLINE_ORDER = -1;
const SCORE_EDGE = 2.6;
const SCORE_SLIDE_MS = 280;

/** Where the camera is before and after a match, when the players stand on the field, and what it looks at. */
export const FIELD_EYE = new THREE.Vector3(-300, 830, 1130);
const FIELD_AIM = new THREE.Vector3(0, 45, 0);
/** What it keeps in view to each side of that and above it, in mm. */
const FIELD_HALF_WIDTH = 715;
const FIELD_HALF_HEIGHT = 400;
/** From the field to the place at the table. The countdown before the first ball is longer. */
const FLIGHT_MS = 1200;
/** The rows come down one after another, once the cards are gone. */
const ROWS_AFTER_MS = 250;
const ROW_AFTER_MS = 70;
/** From the table back to the pitch, so long that the last row is in its place at first. */
const BACK_MS = 1400;

const standard = (color: string, roughness = 0.6, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The belt and the shoes of a figure in this colour. */
export const trimOf = (hex: string): string =>
  luminance(hex) < 0.45 ? mix(hex, LOOK.light, 0.82) : mix(hex, LOOK.dark, 0.72);

/** What the menu covers at each side of the screen, in pixels. */
export interface Margins {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface RodView {
  readonly root: THREE.Group;
  readonly spinner: THREE.Group;
  readonly grip: THREE.MeshStandardMaterial;
  readonly plastic: THREE.MeshStandardMaterial;
  readonly trim: THREE.MeshStandardMaterial;
  readonly bar: THREE.MeshStandardMaterial;
  readonly rubber: THREE.MeshStandardMaterial;
  readonly team: Team;
  readonly label: THREE.Sprite;
}

interface ScoreCube {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly team: Team;
  readonly index: number;
}

type Paint = typeof LOOK;

/** The arenas besides the standard one, which is the table built here. */
const THEMES: Readonly<Partial<Record<ArenaId, ArenaLook>>> = { backyard, castle, stadium, cyberpunk, gym };

/** An arena that has been built. It is kept, so that coming back to it takes no time. */
interface ArenaView {
  readonly paint: Paint;
  readonly root: THREE.Group;
  readonly scenery: ArenaScenery | null;
}

function pitchTexture(paint: Paint, football = false, floor?: ArenaLook['floor']): THREE.Texture {
  const scale = 2.5;
  const w = FIELD_HALF_X * 2;
  const h = FIELD_HALF_Y * 2;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const g = canvas.getContext('2d')!;
  g.scale(scale, scale);
  g.translate(w / 2, h / 2);
  g.fillStyle = paint.pitch;
  g.fillRect(-w / 2, -h / 2, w, h);

  const tileW = w / TILES_X;
  const tileH = h / TILES_Y;
  g.fillStyle = paint.pitchTile;
  for (let i = 0; i < TILES_X && !floor; i++) {
    if (football) {
      if (i % 2 === 0) g.fillRect(i * tileW - w / 2, -h / 2, tileW, h);
      continue;
    }
    for (let j = i % 2; j < TILES_Y; j += 2) {
      g.beginPath();
      g.roundRect(i * tileW - w / 2 + 2, j * tileH - h / 2 + 2, tileW - 4, tileH - 4, 14);
      g.fill();
    }
  }

  floor?.(g);

  g.fillStyle = paint.pitchCorner;
  // What the floor is made of goes on under the corners.
  if (floor) g.globalAlpha = 0.6;
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      g.beginPath();
      g.moveTo(sx * FIELD_HALF_X, sy * FIELD_HALF_Y);
      g.lineTo(sx * CORNER_X, sy * FIELD_HALF_Y);
      g.lineTo(sx * FIELD_HALF_X, sy * CORNER_Y);
      g.fill();
    }
  }

  g.globalAlpha = 1;
  g.strokeStyle = g.fillStyle = paint.lines;
  g.lineWidth = 6;
  const outline = (x: number, y: number, width: number, height: number, corner: number | number[]) => {
    g.beginPath();
    g.roundRect(x, y, width, height, corner);
    g.stroke();
  };
  const spot = (x: number, size: number) => {
    g.beginPath();
    g.roundRect(x - size / 2, -size / 2, size, size, size / 4);
    g.fill();
  };
  const edge = FIELD_HALF_X - 14;
  const side = FIELD_HALF_Y - 14;
  outline(-edge, -side, edge * 2, side * 2, MARK_CORNER);
  g.beginPath();
  g.moveTo(0, -side);
  g.lineTo(0, side);
  g.stroke();
  const arc = (x: number, half: number) => {
    g.beginPath();
    g.arc(x, 0, 88, Math.PI - half, Math.PI + half);
    g.stroke();
  };
  if (football) arc(0, Math.PI);
  else outline(-85, -85, 170, 170, MARK_CORNER * 1.6);
  spot(0, 20);
  for (const end of [1, -1]) {
    g.save();
    g.scale(end, 1);
    outline(edge - 160, -190, 160, 380, [MARK_CORNER, 0, 0, MARK_CORNER]);
    outline(edge - 70, -125, 70, 250, [MARK_CORNER, 0, 0, MARK_CORNER]);
    // The part of the circle around the spot that is outside of the box.
    if (football) arc(edge - 115, Math.acos(45 / 88));
    else outline(edge - 212, -58, 52, 116, [MARK_CORNER, 0, 0, MARK_CORNER]);
    spot(edge - 115, 12);
    g.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The body of the table in one piece, with the pitch and the goals cut out and rounded edges. */
function tableGeometry(): THREE.BufferGeometry {
  const corner = TABLE_CORNER;
  const x = TABLE_HALF_X;
  const y = TABLE_HALF_Y;
  const body = new THREE.Shape();
  body.moveTo(-x + corner, -y);
  body.lineTo(x - corner, -y).absarc(x - corner, -y + corner, corner, -Math.PI / 2, 0, false);
  body.lineTo(x, y - corner).absarc(x - corner, y - corner, corner, 0, Math.PI / 2, false);
  body.lineTo(-x + corner, y).absarc(-x + corner, y - corner, corner, Math.PI / 2, Math.PI, false);
  body.lineTo(-x, -y + corner).absarc(-x + corner, -y + corner, corner, Math.PI, Math.PI * 1.5, false);
  const goal = FIELD_HALF_X + GOAL_DEPTH;
  body.holes.push(
    new THREE.Path(
      [
        [FIELD_HALF_X, FIELD_HALF_Y],
        [FIELD_HALF_X, GOAL_HALF_Y],
        [goal, GOAL_HALF_Y],
        [goal, -GOAL_HALF_Y],
        [FIELD_HALF_X, -GOAL_HALF_Y],
        [FIELD_HALF_X, -FIELD_HALF_Y],
        [-FIELD_HALF_X, -FIELD_HALF_Y],
        [-FIELD_HALF_X, -GOAL_HALF_Y],
        [-goal, -GOAL_HALF_Y],
        [-goal, GOAL_HALF_Y],
        [-FIELD_HALF_X, GOAL_HALF_Y],
        [-FIELD_HALF_X, FIELD_HALF_Y],
      ].map(([px, py]) => new THREE.Vector2(px, py)),
    ),
  );
  const solid = new THREE.ExtrudeGeometry(body, {
    depth: RAIL_TOP - TABLE_BOTTOM - 2 * TABLE_EDGE,
    bevelThickness: TABLE_EDGE,
    bevelSize: TABLE_EDGE,
    // Rounds the edges off, so that the walls stay where the ball meets them.
    bevelOffset: -TABLE_EDGE,
    bevelSegments: 5,
    curveSegments: 10,
  });
  solid.translate(0, 0, TABLE_BOTTOM + TABLE_EDGE).rotateX(-Math.PI / 2);
  return toCreasedNormals(solid, 0.6);
}

/** A rounded square that goes through a whole wall and shows as a flat plate on both sides. */
function plateGeometry(): THREE.BufferGeometry {
  const edge = 1;
  const half = PLATE_SIZE / 2;
  const mid = half - PLATE_CORNER;
  const square = new THREE.Shape();
  square.moveTo(-mid, -half);
  square.lineTo(mid, -half).absarc(mid, -mid, PLATE_CORNER, -Math.PI / 2, 0, false);
  square.lineTo(half, mid).absarc(mid, mid, PLATE_CORNER, 0, Math.PI / 2, false);
  square.lineTo(-mid, half).absarc(-mid, mid, PLATE_CORNER, Math.PI / 2, Math.PI, false);
  square.lineTo(-half, -mid).absarc(-mid, -mid, PLATE_CORNER, Math.PI, Math.PI * 1.5, false);
  const depth = RAIL_WIDTH + 2 * PLATE_OUT;
  const solid = new THREE.ExtrudeGeometry(square, {
    depth: depth - 2 * edge,
    bevelThickness: edge,
    bevelSize: edge,
    bevelOffset: -edge,
    bevelSegments: 2,
    curveSegments: 8,
  });
  return toCreasedNormals(solid.translate(0, 0, edge - depth / 2), 0.6);
}

/** The filling of a row number sinks in this many steps. */
const FILL_STEPS = 16;

/** A rounded block with a number marks a rod. Only its filling is transparent, and it is as high as fill, from 0 to 1. */
function labelTexture(text: string, color: string, ink: string, fill: number, main: boolean): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.beginPath();
  g.roundRect(10, 10, 108, 108, 22);
  g.fillStyle = color;
  g.globalAlpha = 0.35;
  g.save();
  g.clip();
  g.fillRect(10, 10 + 108 * (1 - fill), 108, 108 * fill);
  g.restore();
  g.globalAlpha = 1;
  // A light border would not show on the light table. The primary row has the darkest one.
  g.strokeStyle = main ? ink : mix(color, ink, 0.35);
  g.lineWidth = 9;
  g.stroke();
  g.fillStyle = ink;
  g.font = '96px "Jersey 25", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function roundedBox(w: number, h: number, d: number, radius: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, radius), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * Makes one mesh of all parts that look the same. Every mesh costs the processor time in each
 * frame, twice with its shadow, and slow computers cannot keep up with hundreds of them.
 * The parts must not move against each other, and their materials must not have a texture.
 */
function joinParts(group: THREE.Group): void {
  const alike = new Map<string, THREE.Mesh[]>();
  for (const mesh of group.children as THREE.Mesh[]) {
    const { uuid } = mesh.material as THREE.Material;
    const key = [uuid, mesh.castShadow, mesh.receiveShadow].join();
    alike.set(key, [...(alike.get(key) ?? []), mesh]);
  }
  group.clear();
  for (const parts of alike.values()) {
    const shapes = parts.map((mesh) => {
      mesh.updateMatrix();
      const { index, attributes } = mesh.geometry;
      const shape = new THREE.BufferGeometry().setIndex(index);
      shape.setAttribute('position', attributes.position).setAttribute('normal', attributes.normal);
      return (index ? shape.toNonIndexed() : shape.clone()).applyMatrix4(mesh.matrix);
    });
    const joined = new THREE.Mesh(mergeVertices(mergeGeometries(shapes)), parts[0].material);
    joined.castShadow = parts[0].castShadow;
    joined.receiveShadow = parts[0].receiveShadow;
    joined.renderOrder = parts[0].renderOrder;
    group.add(joined);
  }
}

let footShape: THREE.BufferGeometry | undefined;

/** The wedge of the foot with its rounded edges, hanging from the bar. Every figure shares it. */
function footGeometry(): THREE.BufferGeometry {
  if (footShape) return footShape;
  const front = FOOT_PROFILE.map(([along, across]) => new THREE.Vector2(across, -along));
  // Anticlockwise from the top of the front, so that the outside is on the right.
  const core = [...front.map((p) => new THREE.Vector2(-p.x, p.y)), ...front.reverse()];
  const facing = core.map((p, i) => {
    const next = core[(i + 1) % core.length];
    return Math.atan2(p.x - next.x, next.y - p.y);
  });
  const steps = 5;
  const outline: { p: THREE.Vector2; angle: number }[] = [];
  core.forEach((p, i) => {
    const from = facing[(i + core.length - 1) % core.length];
    const turn = (facing[i] - from + 4 * Math.PI) % (2 * Math.PI);
    for (let k = 0; k <= steps; k++) outline.push({ p, angle: from + (turn * k) / steps });
  });

  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const innerWidth = FOOT_HALF_WIDTH - FOOT_EDGE;
  const rings = 2 * (steps + 1);
  for (let r = 0; r < rings; r++) {
    const side = r <= steps ? -1 : 1;
    const tilt = ((r <= steps ? r - steps : r - steps - 1) / steps) * (Math.PI / 2);
    for (const { p, angle } of outline) {
      const nx = Math.cos(angle) * Math.cos(tilt);
      const ny = Math.sin(angle) * Math.cos(tilt);
      const nz = Math.sin(tilt);
      normal.push(nx, ny, nz);
      position.push(p.x + FOOT_EDGE * nx, p.y + FOOT_EDGE * ny, side * innerWidth + FOOT_EDGE * nz);
    }
  }
  const n = outline.length;
  for (let r = 0; r + 1 < rings; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i;
      const b = r * n + ((i + 1) % n);
      index.push(a, b, b + n, a, b + n, a + n);
    }
  }
  // The flat sides.
  const last = (rings - 1) * n;
  for (let i = 1; i + 1 < n; i++) index.push(0, i + 1, i, last, last + i, last + i + 1);

  footShape = new THREE.BufferGeometry();
  footShape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  footShape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  footShape.setIndex(index);
  return footShape;
}

/** Draws the rim of the ball, and only the part of it that the table hides. */
function outlineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(LOOK.hiddenBall) } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalMatrix * normal;
        vView = -view.xyz;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        // 0 in the middle of the ball as seen from the camera, 1 on its rim.
        float facing = dot(normalize(vNormal), normalize(vView));
        float radius = sqrt(max(0.0, 1.0 - facing * facing));
        gl_FragColor = vec4(color, smoothstep(0.78, 0.86, radius));
        #include <colorspace_fragment>
      }
    `,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    // Blends without counting as transparent, which would draw it after everything else.
    blending: THREE.CustomBlending,
  });
}

export class TableScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 50, 6000);
  private readonly rods: RodView[] = [];
  private readonly ball: THREE.Mesh;
  /** Glows a little, so that the ball stays easy to follow in the shadow of a row. */
  private readonly ballMaterial = new THREE.MeshStandardMaterial({
    roughness: 0.5,
    emissive: 0xffffff,
    emissiveIntensity: 0.25,
  });
  private readonly ballOutline: THREE.Mesh;
  private readonly labels = new Map<string, THREE.Texture>();
  private readonly scoreCubes: ScoreCube[] = [];
  private readonly scoreShown = [0, 0];
  private readonly scoreSlide = [1, 1];
  private lastScoreTick = 0;
  /** Simulated time last drawn, in ticks. */
  private lastTime = 0;
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.9);
  /** Height of the camera above the pitch, in mm. */
  private eyes = eyesAbovePitch(USUAL_HEIGHT);
  private team: Team = team_1;
  /** The rows that this player can pick. */
  private slots: readonly number[] = WHOLE[0].slots;
  private colors = DEFAULT_TEAM_COLORS;
  private rowColors = DEFAULT_ROW_COLORS;
  private readonly sky = new THREE.Color();
  /** Light from below, in the colour of the ground. */
  private readonly bounce = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.3);
  /** From the front, for the walls of the arenas. The table does without. */
  private readonly front = new THREE.DirectionalLight(0xffffff, 0.9);
  private readonly arenas = new Map<ArenaId, ArenaView>();
  private arena: ArenaId = 'standard';
  private view: ArenaView;
  private ink = LOOK.dark;
  /** The end of the last goal, 1 or -1, and when it was. */
  private goalEnd = 1;
  private goalAt = -Infinity;
  /** What the menu covers while the field is shown before or after a match, or null at the table. */
  private menu: Margins | null = null;
  /** The same on its way there, so that the view does not jump. Null once the camera is at the table. */
  private margins: Margins | null = null;
  /** When the camera last set off to the table, and when it last flew back from there. */
  private leftField = -Infinity;
  private leftTable = -Infinity;
  private lastFrame = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene.background = this.sky;
    this.addLights();
    RODS.forEach((_, i) => {
      this.rods.push(this.addRod(i));
    });

    this.ball = new THREE.Mesh(ballGeometry(BALL_R), this.ballMaterial);
    this.ball.castShadow = true;
    this.ballOutline = new THREE.Mesh(this.ball.geometry, outlineMaterial());
    this.ballOutline.renderOrder = OUTLINE_ORDER;
    this.ball.add(this.ballOutline);
    this.scene.add(this.ball);

    this.addScoreCubes();
    this.view = this.enter('standard');
    // The numbers are drawn again once their font has arrived.
    document.fonts.load('96px "Jersey 25"').then(() => this.labels.clear(), () => {});
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private addLights(): void {
    // Together the lights show a surface that faces up in its own colour.
    const { sun, front } = this;
    front.position.set(0, 0, 1000);
    sun.position.set(-350, 1500, 250);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 600;
    sun.shadow.camera.far = 2400;
    sun.shadow.bias = -0.0006;
    this.scene.add(this.bounce, sun, front);
  }

  add(object: THREE.Object3D): void {
    this.scene.add(object);
  }

  /** Where a point of the scene is on the screen, in pixels. */
  onScreen(x: number, y: number, z: number): { x: number; y: number } {
    const at = new THREE.Vector3(x, y, z).project(this.camera);
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    return { x: ((at.x + 1) / 2) * w, y: ((1 - at.y) / 2) * h };
  }

  /**
   * Shows the empty pitch from the side, between what the menu covers. With null the rows drop in
   * and the camera flies to the place of the player. After a match it flies the same way back.
   */
  setField(margins: Margins | null, fly = false): void {
    const now = performance.now();
    if (this.menu && !margins) this.leftField = now;
    else if (!this.menu && margins) {
      this.margins = margins;
      this.leftTable = fly && !calm ? now : -Infinity;
    }
    this.menu = margins;
  }

  /** How long ago the camera left the field, in ms. On the way back this runs backwards. */
  private sinceField(now: number): number {
    return this.menu ? BACK_MS - (now - this.leftTable) : now - this.leftField;
  }

  /** Moves the camera between the field and the table, and the rows into their places. */
  private moveView(now: number): void {
    const passed = now - this.lastFrame;
    this.lastFrame = now;
    const since = this.sinceField(now);
    const flying = !this.menu && this.margins !== null;
    // Lights what stands upright, and leaves the ground as it is.
    this.front.visible = this.menu !== null || flying || THEMES[this.arena] !== undefined;
    this.rods.forEach(({ root, label }, i) => {
      const falling = since - ROWS_AFTER_MS - i * ROW_AFTER_MS;
      root.visible = falling > 0 || (calm && !this.menu);
      root.position.y = ROD_HEIGHT + fall(falling);
      if (this.menu || flying) label.visible = false;
    });
    if (this.menu && this.margins) {
      const [from, to, share] = [this.margins, this.menu, glide(passed)];
      const between = (side: keyof Margins) => from[side] + (to[side] - from[side]) * share;
      this.margins = { top: between('top'), right: between('right'), bottom: between('bottom') };
      this.resize();
    } else if (flying) {
      if (calm || since >= FLIGHT_MS) this.margins = null;
      this.resize();
    }
  }

  setArena(arena: ArenaId): void {
    if (arena === this.arena) return;
    this.view.root.visible = false;
    this.arena = arena;
    this.goalAt = -Infinity;
    this.view = this.enter(arena);
    this.setTeamColors(this.colors);
  }

  /** Shows an arena, and builds it if this is the first time. */
  private enter(arena: ArenaId): ArenaView {
    const theme = THEMES[arena];
    let view = this.arenas.get(arena);
    if (!view) this.arenas.set(arena, (view = this.buildArena(arena, theme)));
    const { paint, root, scenery } = view;
    root.visible = true;
    // It may have been left in the middle of a goal.
    scenery?.celebrate(1, Infinity);

    this.sky.set(theme?.sky ?? LOOK.room);
    this.bounce.groundColor.set(theme?.bounce ?? mix(LOOK.dark, LOOK.light, 0.4));
    this.sun.color.set(theme?.sun ?? 0xffffff);
    this.front.visible = theme !== undefined;
    // The shadows reach as far as there is something to cast them.
    const c = this.sun.shadow.camera;
    const [x, y] = theme ? [1080, 780] : [820, 620];
    [c.left, c.right, c.top, c.bottom] = [-x, x, y, -y];
    c.updateProjectionMatrix();

    // setHeld() paints the bars.
    for (const { rubber } of this.rods) rubber.color.set(paint.bumper);
    (this.ballOutline.material as THREE.ShaderMaterial).uniforms.color.value.set(paint.hiddenBall);
    this.ink = theme?.ink ?? LOOK.dark;
    this.labels.clear();
    return view;
  }

  private buildArena(arena: ArenaId, theme: ArenaLook | undefined): ArenaView {
    const paint: Paint = { ...LOOK, ...theme?.paint };
    const scenery = theme?.build() ?? null;
    const root = scenery?.root ?? new THREE.Group();
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_HALF_X * 2, FIELD_HALF_Y * 2),
      new THREE.MeshStandardMaterial({ map: pitchTexture(paint, theme?.football, theme?.floor), roughness: 0.85 }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    root.add(pitch);
    if (!scenery) this.addTable(root);
    this.addScoreSticks(root, arena, paint);
    this.scene.add(root);
    return { paint, root, scenery };
  }

  private addTable(root: THREE.Group): void {
    const add = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
      mesh.position.set(x, y, z);
      root.add(mesh);
    };
    const flat = (width: number, depth: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.receiveShadow = true;
      return mesh;
    };

    const table = new THREE.Mesh(tableGeometry(), standard(LOOK.frame));
    table.castShadow = table.receiveShadow = true;
    table.renderOrder = TABLE_ORDER;
    root.add(table);

    const plate = plateGeometry();
    const plateMaterial = standard(LOOK.plate);
    const plates = new THREE.Group();
    for (const { x } of RODS) {
      for (const side of [1, -1]) {
        const mesh = new THREE.Mesh(plate, plateMaterial);
        mesh.receiveShadow = true;
        mesh.renderOrder = TABLE_ORDER;
        mesh.position.set(x, ROD_HEIGHT, side * (FIELD_HALF_Y + RAIL_WIDTH / 2));
        plates.add(mesh);
      }
    }
    joinParts(plates);
    root.add(plates);

    const frame = standard(LOOK.goal, 0.4);
    const net = new THREE.MeshStandardMaterial({ color: LOOK.goal, transparent: true, opacity: 0.18 });
    for (const side of [1, -1]) {
      const middle = side * (FIELD_HALF_X + GOAL_DEPTH / 2);
      add(flat(GOAL_DEPTH, GOAL_HALF_Y * 2, standard(LOOK.pitch, 0.85)), middle, 0.5, 0);
      const height = RAIL_TOP - 14;
      for (const s of [1, -1]) {
        add(roundedBox(8, height, 8, 2.5, frame), side * FIELD_HALF_X, height / 2, s * (GOAL_HALF_Y + 4));
      }
      add(roundedBox(8, 8, GOAL_HALF_Y * 2 + 16, 2.5, frame), side * FIELD_HALF_X, height, 0);
      const roof = new THREE.BoxGeometry(GOAL_DEPTH, BAR_THICKNESS / 2, GOAL_HALF_Y * 2);
      add(new THREE.Mesh(roof, net), middle, BAR_BOTTOM + (BAR_THICKNESS * 3) / 4, 0);
    }
  }

  /** The sticks behind the goals that the score cubes slide on. */
  private addScoreSticks(root: THREE.Group, arena: ArenaId, paint: Paint): void {
    const { scoreX, scoreHeight } = ARENAS[arena];
    const material = standard(paint.bar);
    const postHeight = SCORE_POST_TOP - RAIL_TOP;
    const postTop = scoreHeight + SCORE_POST_TOP - SCORE_HEIGHT;
    for (const end of [1, -1]) {
      const x = end * scoreX;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, SCORE_POST_Y * 2, 12), material);
      stick.rotation.x = Math.PI / 2;
      stick.position.set(x, scoreHeight, 0);
      stick.castShadow = true;
      root.add(stick);
      for (const side of [1, -1]) {
        const post = roundedBox(SCORE_POST, postHeight, SCORE_POST, 2.5, material);
        post.position.set(x, postTop - postHeight / 2, side * SCORE_POST_Y);
        root.add(post);
      }
    }
  }

  private addScoreCubes(): void {
    const geometry = new RoundedBoxGeometry(SCORE_CUBE, SCORE_CUBE, SCORE_CUBE, 3, SCORE_EDGE);
    for (const team of [team_1, team_2] as const) {
      for (let index = 0; index < MAX_SCORE; index++) {
        const material = standard(LOOK.scoreUnused, 0.45);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.scoreCubes.push({ mesh, material, team, index });
      }
    }
  }

  /** Scored cubes pack toward the defending player's left; unused cubes stay packed on the right. */
  private scoreSlot(team: Team, scored: boolean, slot: number, unused = MAX_SCORE - this.scoreShown[team]): number {
    const step = SCORE_CUBE + SCORE_GAP;
    const left = team === team_1 ? 1 : -1;
    if (scored) return left * (SCORE_SPAN / 2 - SCORE_CUBE / 2 - slot * step);
    return -left * (SCORE_SPAN / 2 - SCORE_CUBE / 2 - (unused - 1 - slot) * step);
  }

  private placeScoreCubes(): void {
    const { scoreX, scoreHeight } = ARENAS[this.arena];
    const { scoreUnused } = this.view.paint;
    for (const cube of this.scoreCubes) {
      const score = this.scoreShown[cube.team];
      const scored = cube.index < score;
      const sliding = scored && cube.index === score - 1 && this.scoreSlide[cube.team] < 1;
      const slot = scored ? cube.index : cube.index - score;
      const target = this.scoreSlot(cube.team, scored, slot);
      let z = target;
      if (sliding) {
        const from = this.scoreSlot(cube.team, false, 0, MAX_SCORE - score + 1);
        const t = this.scoreSlide[cube.team];
        const eased = 1 - (1 - t) * (1 - t);
        z = from + (target - from) * eased;
      }
      const x = (cube.team === team_1 ? -1 : 1) * scoreX;
      cube.mesh.position.set(x, scoreHeight, z);
      cube.material.color.set(scored ? this.colors[cube.team] : scoreUnused);
    }
  }

  /** Slides one cube across the goal rod when that team scores. */
  setScore(team1: number, team2: number): void {
    const next = [team1, team2];
    const now = performance.now();
    const dt = this.lastScoreTick === 0 ? 0 : now - this.lastScoreTick;
    this.lastScoreTick = now;
    for (const team of [team_1, team_2] as const) {
      if (next[team] > this.scoreShown[team]) {
        // More than one at once is the score of a match that was already on.
        if (next[team] === this.scoreShown[team] + 1) [this.goalEnd, this.goalAt] = [attackSign(team), now];
        this.scoreShown[team] = next[team];
        this.scoreSlide[team] = 0;
      } else if (next[team] < this.scoreShown[team]) {
        this.scoreShown[team] = next[team];
        this.scoreSlide[team] = 1;
      } else if (this.scoreSlide[team] < 1) {
        this.scoreSlide[team] = Math.min(1, this.scoreSlide[team] + dt / SCORE_SLIDE_MS);
      }
    }
    this.placeScoreCubes();
  }

  private addFigure(
    parent: THREE.Group,
    z: number,
    plastic: THREE.Material,
    trim: THREE.Material,
  ): void {
    const part = (mesh: THREE.Mesh, y: number, material = plastic) => {
      mesh.material = material;
      mesh.castShadow = true;
      mesh.position.set(0, y, z);
      parent.add(mesh);
    };
    const width = NECK_HALF_WIDTH * 2;
    const depth = NECK_HALF_THICKNESS * 2;
    const neck = LEG_LENGTH - FOOT_TOP + 2 * FOOT_EDGE;
    // The foot and the neck match the shapes the physics uses.
    part(new THREE.Mesh(footGeometry()), 0);
    part(roundedBox(depth, neck, width, NECK_EDGE, plastic), -neck / 2);
    part(roundedBox(depth + 1.6, 4, width + 1.6, 1.2, trim), -LEG_LENGTH + FOOT_TOP + 1, trim);
    part(roundedBox(TORSO_HALF_THICKNESS * 2, TORSO_BOTTOM - TORSO_TOP, TORSO_HALF_WIDTH * 2, TORSO_EDGE, plastic), -(TORSO_TOP + TORSO_BOTTOM) / 2);
    part(roundedBox(20.6, 5, 34.6, 1.4, trim), -TORSO_BOTTOM + 7, trim);
    part(new THREE.Mesh(new THREE.SphereGeometry(HEAD_R, 20, 14)), HEAD_HEIGHT);
  }

  private addRod(index: number): RodView {
    const { team, x, count, spacing, travel } = RODS[index];
    const near = attackSign(team);
    const root = new THREE.Group();
    root.position.set(x, ROD_HEIGHT, 0);
    const spinner = new THREE.Group();
    root.add(spinner);

    const bar = standard(LOOK.bar);
    const wall = FIELD_HALF_Y + RAIL_WIDTH;
    const barEnd = wall + travel + 12;
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(BAR_R, BAR_R, barEnd * 2, 16), bar);
    barMesh.rotation.x = Math.PI / 2;
    barMesh.castShadow = true;
    spinner.add(barMesh);

    // setTeamColors() and setHeld() paint the grip, the figures and their trim.
    const grip = standard(LOOK.light, 0.7);
    const gripMesh = roundedBox(28, 28, 110, 6, grip);
    gripMesh.position.z = near * (barEnd + 50);
    spinner.add(gripMesh);

    const plastic = standard(LOOK.light, 0.38);
    const trim = standard(LOOK.light, 0.5);
    for (let i = 0; i < count; i++) {
      this.addFigure(spinner, (i - (count - 1) / 2) * spacing, plastic, trim);
    }
    const rubber = standard(LOOK.bumper, 0.9);
    const bumperSpan = ((count - 1) / 2) * spacing + 25;
    for (const side of [1, -1]) {
      const bumper = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 10, 16), rubber);
      bumper.rotation.x = Math.PI / 2;
      bumper.position.z = side * bumperSpan;
      spinner.add(bumper);
    }
    joinParts(spinner);

    const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
    // The label belongs to the rod's place at the table, so it does not slide along.
    label.position.set(x, ROD_HEIGHT + 62, near * (wall - 26));
    label.visible = false;
    this.scene.add(root, label);
    return { root, spinner, grip, plastic, trim, bar, rubber, team, label };
  }

  private label(text: string, color: string, fill: number, main: boolean): THREE.Texture {
    const level = Math.ceil(fill * FILL_STEPS) / FILL_STEPS;
    const key = `${text}${color}/${level}/${main}`;
    let texture = this.labels.get(key);
    if (!texture) this.labels.set(key, (texture = labelTexture(text, color, this.ink, level, main)));
    return texture;
  }

  /** Raises or lowers the camera to the eyes of a player this tall, in cm. */
  setPlayerHeight(height: number): void {
    this.eyes = eyesAbovePitch(height);
    this.resize();
  }

  /** Paints the two rows that this player holds, from the next setHeld() on. */
  setRowColors(colors: RowColors): void {
    this.rowColors = colors;
  }

  /** Puts the camera where the player with these rows of that team stands. */
  setSeat({ team, slots }: Seat): void {
    this.team = team;
    this.slots = slots;
    this.resize();
  }

  setBall(look: BallLook, color: string): void {
    const material = this.ballMaterial;
    material.map?.dispose();
    material.map = material.emissiveMap = ballTexture(look, color);
    material.needsUpdate = true;
  }

  /** Recolours figures, grips, trim and score cubes from the two team colours. */
  setTeamColors(colors: readonly [string, string]): void {
    this.colors = colors;
    for (const view of this.rods) {
      const hex = this.colors[view.team];
      view.plastic.color.set(hex);
      view.grip.color.set(mix(hex, LOOK.dark, 0.22));
      view.trim.color.set(trimOf(hex));
    }
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    if (w === 0 || h === 0) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const near = attackSign(this.team);
    // Whoever has only the back rows stands at the second one. The view is moved instead of turned, so
    // the rows still run straight up the screen, as the mouse does, and the table stays in view.
    const aside = this.slots.includes(3) ? 0 : -near * BACK_ROWS_X;
    this.camera.position.set(aside, this.eyes, near * 800);
    this.camera.lookAt(aside, 0, near * 105);
    const eye = this.camera.position.distanceTo(new THREE.Vector3(aside, 0, near * 105));
    // Keeps the full length of the table in view on narrower windows, and the table as large on
    // the screen for every height of the player.
    const halfWidth = 886 / eye;
    const halfHeight = Math.max(halfWidth / this.camera.aspect, 433 / eye);
    this.camera.fov = (2 * Math.atan(halfHeight) * 180) / Math.PI;
    const pixelsPerMm = h / (2 * halfHeight * eye);
    this.camera.setViewOffset(w, h, BACK_ROWS_X * pixelsPerMm * (aside === 0 ? 0 : 1), 0, w, h);
    if (this.margins) this.viewField(this.margins, w, h);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** Moves the camera from the player's place to its view of the field, or part of the way during the flight. */
  private viewField({ top, right, bottom }: Margins, w: number, h: number): void {
    const { camera } = this;
    const flown = Math.min(1, Math.max(0, this.sinceField(performance.now()) / FLIGHT_MS));
    const t = flown * flown * (3 - 2 * flown);
    const seat = { position: camera.position.clone(), turn: camera.quaternion.clone(), fov: camera.fov, x: camera.view!.offsetX };
    // At least a part of the screen is left for the pitch, however small the window is.
    const wide = Math.max(w - right, w * 0.3);
    const high = Math.max(h - top - bottom, h * 0.35);
    const distance = FIELD_EYE.distanceTo(FIELD_AIM);
    const half = Math.max((FIELD_HALF_WIDTH * h) / wide, (FIELD_HALF_HEIGHT * h) / high) / distance;
    camera.position.copy(FIELD_EYE);
    camera.lookAt(FIELD_AIM);
    camera.position.lerp(seat.position, t);
    camera.quaternion.slerp(seat.turn, t);
    const halfAtSeat = Math.tan((seat.fov * Math.PI) / 360);
    camera.fov = (2 * Math.atan(half + (halfAtSeat - half) * t) * 180) / Math.PI;
    camera.setViewOffset(w, h, (right / 2) * (1 - t) + seat.x * t, ((bottom - top) / 2) * (1 - t), w, h);
  }

  /**
   * Numbers the rows this player can pick, with colours for the two in hand, and those the other
   * team holds, without telling which of them is the primary one. The number of the secondary row
   * empties as the hand there tires. The bars of the two in hand have the colours of their numbers,
   * and nobody else sees that.
   */
  setHeld(held: readonly HeldRod[], state: ArrayLike<number>, strength: number): void {
    this.rods.forEach(({ label, team, bar }, index) => {
      const slot = TEAM_RODS[team].indexOf(index);
      const own = team === this.team;
      const inHand = state[rodBase(index) + R.held] !== 0;
      const mine = own ? held.find((h) => h.slot === slot) : undefined;
      let color = LOOK.notHeld;
      if (mine) color = this.rowColors[mine.primary ? 0 : 1];
      else if (!own && inHand) color = ENEMY_ROW;
      bar.color.set(mine ? color : this.view.paint.bar);

      label.visible = own ? this.slots.includes(slot) : inHand;
      // The far ones look smaller.
      label.scale.setScalar(own ? 46 : 56);
      const texture = this.label(String(slot + 1), color, mine && !mine.primary ? strength : 1, mine?.primary ?? false);
      if (label.material.map !== texture) {
        label.material.map = texture;
        label.material.needsUpdate = true;
      }
    });
  }

  /** Shows the goal effect of the arena, and puts everything back once it is over. */
  private celebrate(): void {
    const { scenery } = this.view;
    if (!scenery || this.goalAt === -Infinity) return;
    const since = (performance.now() - this.goalAt) / 1000;
    scenery.celebrate(this.goalEnd, since);
    if (since >= GOAL_SECONDS) this.goalAt = -Infinity;
  }

  /** Draws the state between two ticks. alpha 0 is the earlier one, 1 the later one. */
  render(before: ArrayLike<number>, after: ArrayLike<number>, alpha: number): void {
    const mix = (i: number) => before[i] + (after[i] - before[i]) * alpha;
    for (let rod = 0; rod < this.rods.length; rod++) {
      const b = rodBase(rod);
      this.rods[rod].root.position.z = toMm(mix(b + R.y));
      let turn = after[b + R.angle] - before[b + R.angle];
      if (turn > TURN / 2) turn -= TURN;
      if (turn < -TURN / 2) turn += TURN;
      this.rods[rod].spinner.rotation.z = (before[b + R.angle] + turn * alpha) * RAD_PER_UNIT;
    }

    const x = toMm(mix(S.ballX));
    const y = toMm(mix(S.ballY));
    // Turns the ball by its simulated spin, so sliding and backspin can be seen.
    const time = before[S.tick] + alpha;
    const ticks = time - this.lastTime;
    this.lastTime = time;
    // The view swaps y and z, which mirrors the direction of a rotation.
    const spin = new THREE.Vector3(-after[S.ballWX], -after[S.ballWZ], -after[S.ballWY]);
    const turn = (spin.length() / POS_ONE) * ticks;
    if (turn > 0 && ticks < TICK_RATE) {
      this.ball.quaternion.premultiply(
        new THREE.Quaternion().setFromAxisAngle(spin.normalize(), turn),
      );
    }
    this.ball.position.set(x, toMm(mix(S.ballZ)), y);
    // A ball that fell off the table is out of play and needs no outline.
    this.ballOutline.visible = !isOutside(ARENAS[this.arena], x, y);
    this.celebrate();
    this.moveView(performance.now());
    this.renderer.render(this.scene, this.camera);
  }
}
