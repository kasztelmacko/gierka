import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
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
  ROOM_FLOOR,
  S,
  SCORE_CUBE,
  SCORE_GAP,
  SCORE_HEIGHT,
  SCORE_POST,
  SCORE_POST_TOP,
  SCORE_POST_Y,
  SCORE_SPAN,
  SCORE_X,
  type SimState,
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
} from '../core/index.ts';
import { FOOT_PROFILE } from '../core/collision.ts';
import type { HeldRod } from './input/rod-controls.ts';
import { DEFAULT_TEAM_COLORS } from './settings.ts';

// The scene is in millimetres. Simulation (x, y, z up) maps to three.js (x, z, y),
// so team_1 stands at +z and team_2 at -z, each with the enemy goal on the right.

const PICKED_COLOR = 0xffa526;
const PREVIOUS_COLOR = 0x35c6ff;
const ENEMY_HELD_COLOR = 0xff4d8d;
const BAR_COLOR = 0xc9ced4;
/** The two greens of the pitch stripes. The goal floors have the first one. */
const PITCH_GREENS = ['#1a7a40', '#17713a'] as const;
const OUTLINE_COLOR = 0xf8e9b5;
/**
 * The table is drawn first and the ball's outline second, only where the table is in front of
 * the ball. Everything else comes later, so what stands in front of the table covers the outline.
 */
const TABLE_ORDER = -2;
const OUTLINE_ORDER = -1;
const SCORE_EDGE = 2.6;
const SCORE_UNUSED = 0x4a4f55;
const SCORE_SLIDE_MS = 280;

const standard = (color: number, roughness = 0.6, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function hexNumber(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}

function mixHex(hex: string, toward: number, amount: number): number {
  const from = hexNumber(hex);
  const mix = (shift: number) => {
    const a = (from >> shift) & 255;
    const b = (toward >> shift) & 255;
    return Math.round(a + (b - a) * amount);
  };
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
}

function luminance(hex: string): number {
  const n = hexNumber(hex);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

interface RodView {
  readonly root: THREE.Group;
  readonly spinner: THREE.Group;
  readonly bar: THREE.MeshStandardMaterial;
  readonly grip: THREE.MeshStandardMaterial;
  readonly plastic: THREE.MeshStandardMaterial;
  readonly trims: THREE.MeshStandardMaterial[];
  readonly team: Team;
  readonly label: THREE.Sprite;
}

interface ScoreCube {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly team: Team;
  readonly index: number;
}

function pitchTexture(): THREE.Texture {
  const scale = 1.6;
  const w = FIELD_HALF_X * 2 * scale;
  const h = FIELD_HALF_Y * 2 * scale;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    g.fillStyle = PITCH_GREENS[i % 2];
    g.fillRect((i * w) / 16, 0, w / 16 + 1, h);
  }
  g.translate(w / 2, h / 2);
  g.scale(scale, scale);
  g.fillStyle = 'rgba(255,255,255,0.07)';
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      g.beginPath();
      g.moveTo(sx * FIELD_HALF_X, sy * FIELD_HALF_Y);
      g.lineTo(sx * CORNER_X, sy * FIELD_HALF_Y);
      g.lineTo(sx * FIELD_HALF_X, sy * CORNER_Y);
      g.fill();
    }
  }
  g.strokeStyle = g.fillStyle = '#f4f7f2';
  g.lineWidth = 5;
  g.strokeRect(-FIELD_HALF_X + 14, -FIELD_HALF_Y + 14, FIELD_HALF_X * 2 - 28, FIELD_HALF_Y * 2 - 28);
  g.beginPath();
  g.moveTo(0, -FIELD_HALF_Y + 14);
  g.lineTo(0, FIELD_HALF_Y - 14);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 92, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 8, 0, Math.PI * 2);
  g.fill();
  for (const side of [1, -1]) {
    g.save();
    g.scale(side, 1);
    g.strokeRect(FIELD_HALF_X - 174, -190, 160, 380);
    g.strokeRect(FIELD_HALF_X - 84, -125, 70, 250);
    g.beginPath();
    g.arc(FIELD_HALF_X - 174, 0, 62, Math.PI / 2, (Math.PI * 3) / 2);
    g.stroke();
    g.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function ballTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#d3392f';
  for (let i = 0; i < 4; i++) g.fillRect(i * 32 + 10, 24, 12, 16);
  g.fillRect(0, 0, 128, 7);
  g.fillRect(0, 57, 128, 7);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A ring and a number mark a rod. Only the disc behind them is transparent. */
function labelTexture(text: string, color: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.fillStyle = 'rgba(20, 23, 27, 0.4)';
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 9;
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = color;
  g.font = '700 78px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 69);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function box(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function roundedBox(w: number, h: number, d: number, radius: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, radius), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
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
    uniforms: { color: { value: new THREE.Color(OUTLINE_COLOR) } },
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
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 50, 6000);
  private readonly rods: RodView[] = [];
  private readonly ball: THREE.Mesh;
  private readonly ballOutline: THREE.Mesh;
  private readonly labels = new Map<string, THREE.Texture>();
  private readonly scoreCubes: ScoreCube[] = [];
  private readonly scoreShown = [0, 0];
  private readonly scoreSlide = [1, 1];
  private lastScoreTick = 0;
  /** Simulated time last drawn, in ticks. */
  private lastTime = 0;
  private readonly sun = new THREE.DirectionalLight(0xfff3df, 2.6);
  private team: Team = team_1;
  private colors: [string, string] = [...DEFAULT_TEAM_COLORS];

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.background = new THREE.Color(0x23272d);
    this.addLights();
    this.addTable();
    RODS.forEach((_, i) => {
      this.rods.push(this.addRod(i));
    });

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 32, 20),
      new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35 }),
    );
    this.ball.castShadow = true;
    this.ballOutline = new THREE.Mesh(this.ball.geometry, outlineMaterial());
    this.ballOutline.renderOrder = OUTLINE_ORDER;
    this.ball.add(this.ballOutline);
    this.scene.add(this.ball);

    this.addScoreboard();
    this.setTeam(team_1);
    this.setTeamColors(this.colors);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private addLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4048, 1.5));
    const { sun } = this;
    sun.position.set(-350, 1500, 250);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera;
    c.left = -820;
    c.right = 820;
    c.top = 620;
    c.bottom = -620;
    c.near = 600;
    c.far = 2400;
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);
  }

  private addTable(): void {
    const frame = standard(0x111214, 0.45);
    const add = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
      if (mesh.material === frame) mesh.renderOrder = TABLE_ORDER;
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
    };

    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_HALF_X * 2, FIELD_HALF_Y * 2),
      new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.85 }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    this.scene.add(pitch);

    const bodyDepth = -TABLE_BOTTOM;
    const railH = RAIL_TOP + bodyDepth;
    const railY = RAIL_TOP - railH / 2;
    const endWidth = TABLE_HALF_X - FIELD_HALF_X;
    const fullLength = (FIELD_HALF_X + endWidth) * 2;
    for (const side of [1, -1]) {
      add(box(fullLength, railH, RAIL_WIDTH, frame), 0, railY, side * (FIELD_HALF_Y + RAIL_WIDTH / 2));
      const wall = FIELD_HALF_Y - GOAL_HALF_Y;
      const x = side * (FIELD_HALF_X + endWidth / 2);
      for (const s of [1, -1]) {
        add(box(endWidth, railH, wall, frame), x, railY, s * (GOAL_HALF_Y + wall / 2));
      }
      const back = box(endWidth - GOAL_DEPTH, railH, GOAL_HALF_Y * 2, frame);
      add(back, side * (FIELD_HALF_X + GOAL_DEPTH + (endWidth - GOAL_DEPTH) / 2), railY, 0);
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HALF_Y * 2),
        standard(hexNumber(PITCH_GREENS[0]), 0.85),
      );
      floor.rotation.x = -Math.PI / 2;
      add(floor, side * (FIELD_HALF_X + GOAL_DEPTH / 2), 0.5, 0);
      const white = standard(0xf2f4f1, 0.4);
      for (const s of [1, -1]) {
        add(box(8, RAIL_TOP - 14, 8, white), side * FIELD_HALF_X, (RAIL_TOP - 14) / 2, s * (GOAL_HALF_Y + 4));
      }
      add(box(8, 8, GOAL_HALF_Y * 2 + 16, white), side * FIELD_HALF_X, RAIL_TOP - 14, 0);
      const net = new THREE.MeshStandardMaterial({ color: 0xf2f4f1, transparent: true, opacity: 0.18 });
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(GOAL_DEPTH, BAR_THICKNESS / 2, GOAL_HALF_Y * 2),
        net,
      );
      add(roof, side * (FIELD_HALF_X + GOAL_DEPTH / 2), BAR_BOTTOM + (BAR_THICKNESS * 3) / 4, 0);
      for (const s of [1, -1]) {
        add(box(80, 700, 80, frame), side * (fullLength / 2 - 60), -bodyDepth - 350, s * (FIELD_HALF_Y - 10));
      }
    }

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), standard(0x3a3f47, 0.95));
    floor.rotation.x = -Math.PI / 2;
    add(floor, 0, ROOM_FLOOR, 0);
  }

  private addScoreboard(): void {
    const geometry = new RoundedBoxGeometry(SCORE_CUBE, SCORE_CUBE, SCORE_CUBE, 3, SCORE_EDGE);
    const rodMaterial = standard(0xc9ced4, 0.25, 0.75);
    const rodLength = SCORE_POST_Y * 2;
    const postHeight = SCORE_POST_TOP - RAIL_TOP;
    for (const team of [team_1, team_2] as const) {
      const x = (team === team_1 ? -1 : 1) * SCORE_X;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, rodLength, 12), rodMaterial);
      rod.rotation.x = Math.PI / 2;
      rod.position.set(x, SCORE_HEIGHT, 0);
      rod.castShadow = true;
      this.scene.add(rod);
      for (const side of [1, -1]) {
        const post = box(SCORE_POST, postHeight, SCORE_POST, rodMaterial);
        post.position.set(x, RAIL_TOP + postHeight / 2, side * SCORE_POST_Y);
        this.scene.add(post);
      }
      for (let index = 0; index < MAX_SCORE; index++) {
        const material = standard(SCORE_UNUSED, 0.45);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.scoreCubes.push({ mesh, material, team, index });
      }
    }
    this.placeScoreCubes();
  }

  /** Scored cubes pack toward the defending player's left; unused cubes stay packed on the right. */
  private scoreSlot(team: Team, scored: boolean, slot: number, unused = MAX_SCORE - this.scoreShown[team]): number {
    const step = SCORE_CUBE + SCORE_GAP;
    const left = team === team_1 ? 1 : -1;
    if (scored) return left * (SCORE_SPAN / 2 - SCORE_CUBE / 2 - slot * step);
    return -left * (SCORE_SPAN / 2 - SCORE_CUBE / 2 - (unused - 1 - slot) * step);
  }

  private placeScoreCubes(): void {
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
      const x = (cube.team === team_1 ? -1 : 1) * SCORE_X;
      cube.mesh.position.set(x, SCORE_HEIGHT, z);
      cube.material.color.setHex(scored ? this.scoreColor(cube.team) : SCORE_UNUSED);
    }
  }

  /** Slides one cube across the goal rod when that team scores. */
  setScore(team1: number, team2: number): void {
    const next = [Math.min(MAX_SCORE, Math.max(0, team1)), Math.min(MAX_SCORE, Math.max(0, team2))];
    const now = performance.now();
    const dt = this.lastScoreTick === 0 ? 0 : now - this.lastScoreTick;
    this.lastScoreTick = now;
    for (const team of [team_1, team_2] as const) {
      if (next[team] > this.scoreShown[team]) {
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

  private scoreColor(team: Team): number {
    const hex = this.colors[team];
    return luminance(hex) < 0.3 ? mixHex(hex, 0xffffff, 0.72) : hexNumber(hex);
  }

  private addFigure(
    parent: THREE.Group,
    z: number,
    plastic: THREE.Material,
    trims: THREE.MeshStandardMaterial[],
  ): void {
    const trim = standard(0xffffff, 0.5);
    trims.push(trim);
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

    const bar = standard(BAR_COLOR, 0.25, 0.75);
    const wall = FIELD_HALF_Y + RAIL_WIDTH;
    const barEnd = wall + travel + 12;
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(BAR_R, BAR_R, barEnd * 2, 16), bar);
    barMesh.rotation.x = Math.PI / 2;
    barMesh.castShadow = true;
    spinner.add(barMesh);

    // setTeamColors() paints the grip, the figures and their trim.
    const grip = standard(0xffffff, 0.7);
    const gripMesh = new THREE.Mesh(new THREE.CylinderGeometry(15, 13, 110, 20), grip);
    gripMesh.rotation.x = Math.PI / 2;
    gripMesh.position.z = near * (barEnd + 50);
    gripMesh.castShadow = true;
    spinner.add(gripMesh);

    const plastic = standard(0xffffff, 0.38);
    const trims: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < count; i++) {
      this.addFigure(spinner, (i - (count - 1) / 2) * spacing, plastic, trims);
    }
    const rubber = standard(0x2a2c30, 0.9);
    const bumperSpan = ((count - 1) / 2) * spacing + 25;
    for (const side of [1, -1]) {
      const bumper = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 10, 16), rubber);
      bumper.rotation.x = Math.PI / 2;
      bumper.position.z = side * bumperSpan;
      spinner.add(bumper);
    }

    const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
    label.scale.setScalar(46);
    label.position.set(0, 62, near * (wall - 26));
    label.visible = false;
    // The label belongs to the rod's place at the table, so it does not slide along.
    const anchor = new THREE.Group();
    anchor.position.copy(root.position);
    anchor.add(label);
    this.scene.add(root, anchor);
    return { root, spinner, bar, grip, plastic, trims, team, label };
  }

  private label(text: string, color: number): THREE.Texture {
    const css = `#${color.toString(16).padStart(6, '0')}`;
    const key = text + css;
    let texture = this.labels.get(key);
    if (!texture) this.labels.set(key, (texture = labelTexture(text, css)));
    return texture;
  }

  /** Puts the camera where that team's player stands. */
  setTeam(team: Team): void {
    this.team = team;
    this.resize();
  }

  /** Recolours figures, grips, trim and score cubes from the two team colours. */
  setTeamColors(colors: readonly [string, string]): void {
    this.colors = [colors[0], colors[1]];
    for (const view of this.rods) {
      const hex = this.colors[view.team];
      view.plastic.color.setHex(hexNumber(hex));
      view.grip.color.setHex(mixHex(hex, 0x000000, 0.22));
      const trim = luminance(hex) < 0.45 ? mixHex(hex, 0xffffff, 0.82) : mixHex(hex, 0x000000, 0.72);
      for (const material of view.trims) material.color.setHex(trim);
    }
    this.placeScoreCubes();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keeps the full length of the table in view on narrower windows.
    const halfWidth = 0.685;
    const halfHeight = Math.max(halfWidth / this.camera.aspect, 0.335);
    this.camera.fov = (2 * Math.atan(halfHeight) * 180) / Math.PI;
    const near = attackSign(this.team);
    this.camera.position.set(0, 1090, near * 800);
    this.camera.lookAt(0, 0, near * 105);
    this.camera.updateProjectionMatrix();
  }

  /** Marks the picked rod, the rod picked before it, and any held rod of the other team. */
  setHeld(held: readonly HeldRod[], state: SimState): void {
    this.rods.forEach((view, index) => {
      const slot = TEAM_RODS[this.team].indexOf(index);
      const mine = held.find((h) => h.slot === slot);
      if (slot < 0) {
        const enemyHeld = state[rodBase(index) + R.held] !== 0;
        view.label.visible = enemyHeld;
        if (!enemyHeld) {
          view.bar.color.setHex(BAR_COLOR);
          view.bar.emissive.setHex(0);
          view.grip.emissive.setHex(0);
          return;
        }
        const enemySlot = TEAM_RODS[this.team === team_1 ? team_2 : team_1].indexOf(index);
        const material = view.label.material;
        const texture = this.label(String(enemySlot + 1), ENEMY_HELD_COLOR);
        if (material.map !== texture) {
          material.map = texture;
          material.needsUpdate = true;
        }
        material.opacity = 1;
        view.label.scale.setScalar(56);
        view.bar.color.setHex(ENEMY_HELD_COLOR);
        view.bar.emissive.setHex(ENEMY_HELD_COLOR);
        view.bar.emissiveIntensity = 0.8;
        view.grip.emissive.setHex(ENEMY_HELD_COLOR);
        view.grip.emissiveIntensity = 0.9;
        return;
      }
      view.label.visible = true;
      const color = mine ? (mine.selected ? PICKED_COLOR : PREVIOUS_COLOR) : 0x8d949c;
      const material = view.label.material;
      const selected = mine?.selected ?? false;
      const texture = this.label(String(slot + 1), color);
      if (material.map !== texture) {
        material.map = texture;
        material.needsUpdate = true;
      }
      material.opacity = 1;
      view.label.scale.setScalar(46);
      view.bar.color.setHex(selected ? color : BAR_COLOR);
      view.bar.emissive.setHex(selected ? color : 0);
      view.bar.emissiveIntensity = 0.8;
      view.grip.emissive.setHex(mine ? color : 0);
      view.grip.emissiveIntensity = selected ? 0.9 : 0.3;
    });
  }

  /** Draws the state between two ticks. alpha 0 is the earlier one, 1 the later one. */
  render(before: SimState, after: SimState, alpha: number): void {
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
    this.ballOutline.visible = Math.abs(x) < TABLE_HALF_X && Math.abs(y) < TABLE_HALF_Y;
    this.renderer.render(this.scene, this.camera);
  }
}
