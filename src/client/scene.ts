import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  attackSign,
  BALL_R,
  team_1,
  CORNER_X,
  CORNER_Y,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  FOOT_EDGE,
  FOOT_HALF_THICKNESS,
  FOOT_HALF_WIDTH,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  LEG_LENGTH,
  MAX_SCORE,
  R,
  RAD_PER_UNIT,
  ROD_HEIGHT,
  RODS,
  rodBase,
  S,
  type SimState,
  type Team,
  TEAM_RODS,
  team_2,
  toMm,
  TURN,
} from '../core/index.ts';
import type { HeldRod } from './input/rod-controls.ts';

// The scene is in millimetres. Simulation (x, y, z up) maps to three.js (x, z, y),
// so team_1 stands at +z and team_2 at -z, each with the enemy goal on the right.

const RAIL = 58;
const RAIL_TOP = 104;
const PICKED_COLOR = 0xffa526;
const PREVIOUS_COLOR = 0x35c6ff;
const ENEMY_HELD_COLOR = 0xff4d8d;
const BAR_COLOR = 0xc9ced4;
const SCORE_CUBE = 22;
const SCORE_GAP = 3;
const SCORE_EDGE = 2.6;
const SCORE_UNUSED = 0x4a4f55;
const SCORE_SLIDE_MS = 280;
const SCORE_PACK = MAX_SCORE * SCORE_CUBE + (MAX_SCORE - 1) * SCORE_GAP;
const SCORE_SPAN = SCORE_PACK + 70;
const SCORE_SHELF = 28;
const SCORE_X = FIELD_HALF_X + GOAL_DEPTH + 26;
const SCORE_Y = RAIL_TOP + 24;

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
  readonly root: THREE.Group;
  readonly material: THREE.MeshStandardMaterial;
  readonly label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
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
    g.fillStyle = i % 2 ? '#17713a' : '#1a7a40';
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

function scoreTexture(text: string, color: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = color;
  g.font = '700 84px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 70);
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

export class TableScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 50, 6000);
  private readonly rods: RodView[] = [];
  private readonly ball: THREE.Mesh;
  private readonly labels = new Map<string, THREE.Texture>();
  private readonly goalFloors: THREE.MeshStandardMaterial[] = [];
  private readonly scoreCubes: ScoreCube[] = [];
  private readonly scoreShown = [0, 0];
  private readonly scoreSlide = [1, 1];
  private lastScoreTick = 0;
  private lastBall = { x: 0, y: 0 };
  private readonly sun = new THREE.DirectionalLight(0xfff3df, 2.6);
  private team: Team = team_1;
  private colors: [string, string] = ['#17181b', '#7df02a'];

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
    const add = (mesh: THREE.Object3D, x: number, y: number, z: number) => {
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

    const bodyDepth = 150;
    const railH = RAIL_TOP + bodyDepth;
    const railY = RAIL_TOP - railH / 2;
    const endWidth = GOAL_DEPTH + 40 + SCORE_SHELF;
    const fullLength = (FIELD_HALF_X + endWidth) * 2;
    for (const side of [1, -1]) {
      add(box(fullLength, railH, RAIL, frame), 0, railY, side * (FIELD_HALF_Y + RAIL / 2));
      const wall = FIELD_HALF_Y - GOAL_HALF_Y;
      const x = side * (FIELD_HALF_X + endWidth / 2);
      for (const s of [1, -1]) {
        add(box(endWidth, railH, wall, frame), x, railY, s * (GOAL_HALF_Y + wall / 2));
      }
      const back = box(endWidth - GOAL_DEPTH, railH, GOAL_HALF_Y * 2, frame);
      add(back, side * (FIELD_HALF_X + GOAL_DEPTH + (endWidth - GOAL_DEPTH) / 2), railY, 0);
      // The goal floor in the colour of the team that defends it.
      const floorMaterial = standard(side < 0 ? 0x3a3d42 : 0x4f9a1c, 0.9);
      this.goalFloors[side < 0 ? 0 : 1] = floorMaterial;
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HALF_Y * 2), floorMaterial);
      floor.rotation.x = -Math.PI / 2;
      add(floor, side * (FIELD_HALF_X + GOAL_DEPTH / 2), 0.5, 0);
      const white = standard(0xf2f4f1, 0.4);
      for (const s of [1, -1]) {
        add(box(8, RAIL_TOP - 14, 8, white), side * FIELD_HALF_X, (RAIL_TOP - 14) / 2, s * (GOAL_HALF_Y + 4));
      }
      add(box(8, 8, GOAL_HALF_Y * 2 + 16, white), side * FIELD_HALF_X, RAIL_TOP - 14, 0);
      for (const s of [1, -1]) {
        add(box(80, 700, 80, frame), side * (fullLength / 2 - 60), -bodyDepth - 350, s * (FIELD_HALF_Y - 10));
      }
    }

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), standard(0x3a3f47, 0.95));
    floor.rotation.x = -Math.PI / 2;
    add(floor, 0, -850, 0);
  }

  private addScoreboard(): void {
    const geometry = new RoundedBoxGeometry(SCORE_CUBE, SCORE_CUBE, SCORE_CUBE, 3, SCORE_EDGE);
    const rodMaterial = standard(0xc9ced4, 0.25, 0.75);
    const rodLength = SCORE_SPAN + 24;
    for (const team of [team_1, team_2] as const) {
      const x = (team === team_1 ? -1 : 1) * SCORE_X;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, rodLength, 12), rodMaterial);
      rod.rotation.x = Math.PI / 2;
      rod.position.set(x, SCORE_Y, 0);
      rod.castShadow = true;
      this.scene.add(rod);
      for (let index = 0; index < MAX_SCORE; index++) {
        const material = standard(SCORE_UNUSED, 0.45);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        const label = new THREE.Mesh(
          new THREE.PlaneGeometry(SCORE_CUBE * 0.7, SCORE_CUBE * 0.7),
          new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
        );
        label.rotation.x = -Math.PI / 2;
        label.position.y = SCORE_CUBE / 2 + 0.35;
        label.visible = false;
        const root = new THREE.Group();
        root.add(mesh, label);
        this.scene.add(root);
        this.scoreCubes.push({ root, material, label, team, index });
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
      cube.root.position.set(x, SCORE_Y, z);
      cube.material.color.setHex(scored ? this.scoreColor(cube.team) : SCORE_UNUSED);
      cube.label.visible = scored && cube.index === score - 1;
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
    this.paintScoreLabels();
  }

  private scoreColor(team: Team): number {
    const hex = this.colors[team];
    return luminance(hex) < 0.45 ? mixHex(hex, 0xffffff, 0.72) : hexNumber(hex);
  }

  private paintScoreLabels(): void {
    for (const cube of this.scoreCubes) {
      if (!cube.label.visible) continue;
      const shown = this.scoreColor(cube.team);
      const ink = luminance(`#${shown.toString(16).padStart(6, '0')}`) > 0.55 ? '#14171b' : '#f4f7f2';
      const texture = this.scoreLabel(String(this.scoreShown[cube.team]), ink);
      const material = cube.label.material;
      if (material.map !== texture) {
        material.map = texture;
        material.needsUpdate = true;
      }
    }
  }

  private scoreLabel(text: string, color: string): THREE.Texture {
    const key = `score:${text}:${color}`;
    let texture = this.labels.get(key);
    if (!texture) this.labels.set(key, (texture = scoreTexture(text, color)));
    return texture;
  }

  private addFigure(
    parent: THREE.Group,
    team: Team,
    z: number,
    plastic: THREE.Material,
    trims: THREE.MeshStandardMaterial[],
  ): void {
    const trim = standard(team === team_1 ? 0xe8e8e8 : 0x0f3d12, 0.5);
    trims.push(trim);
    const part = (mesh: THREE.Mesh, y: number, material = plastic) => {
      mesh.material = material;
      mesh.castShadow = true;
      mesh.position.set(0, y, z);
      parent.add(mesh);
    };
    const width = FOOT_HALF_WIDTH * 2;
    const depth = FOOT_HALF_THICKNESS * 2;
    // The foot matches the rounded box the physics uses.
    part(roundedBox(depth, 30, width, FOOT_EDGE, plastic), -LEG_LENGTH + 15);
    part(roundedBox(depth - 2, LEG_LENGTH - 48, width - 5, 1.4, plastic), -30 - (LEG_LENGTH - 48) / 2);
    part(roundedBox(depth + 0.6, 4, width + 0.6, 1.2, trim), -LEG_LENGTH + 32, trim);
    part(roundedBox(20, 50, 34, 2.4, plastic), -8);
    part(roundedBox(20.6, 5, 34.6, 1.4, trim), -26, trim);
    part(new THREE.Mesh(new THREE.SphereGeometry(12.5, 20, 14)), 29);
  }

  private addRod(index: number): RodView {
    const { team, x, count, spacing, travel } = RODS[index];
    const near = attackSign(team);
    const root = new THREE.Group();
    root.position.set(x, ROD_HEIGHT, 0);
    const spinner = new THREE.Group();
    root.add(spinner);

    const bar = standard(BAR_COLOR, 0.25, 0.75);
    const wall = FIELD_HALF_Y + RAIL;
    const barEnd = wall + travel + 12;
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, barEnd * 2, 16), bar);
    barMesh.rotation.x = Math.PI / 2;
    barMesh.castShadow = true;
    spinner.add(barMesh);

    const grip = standard(team === team_1 ? 0x1b1c1f : 0x55c41a, 0.7);
    const gripMesh = new THREE.Mesh(new THREE.CylinderGeometry(15, 13, 110, 20), grip);
    gripMesh.rotation.x = Math.PI / 2;
    gripMesh.position.z = near * (barEnd + 50);
    gripMesh.castShadow = true;
    spinner.add(gripMesh);

    const plastic = standard(team === team_1 ? 0x17181b : 0x7df02a, 0.38);
    const trims: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < count; i++) {
      this.addFigure(spinner, team, (i - (count - 1) / 2) * spacing, plastic, trims);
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

  /** Recolours figures, grips, trim and goal floors from the two team colours. */
  setTeamColors(colors: readonly [string, string]): void {
    this.colors = [colors[0], colors[1]];
    for (const view of this.rods) {
      const hex = this.colors[view.team];
      view.plastic.color.setHex(hexNumber(hex));
      view.grip.color.setHex(mixHex(hex, 0x000000, 0.22));
      const trim = luminance(hex) < 0.45 ? mixHex(hex, 0xffffff, 0.82) : mixHex(hex, 0x000000, 0.72);
      for (const material of view.trims) material.color.setHex(trim);
    }
    this.goalFloors.forEach((material, team) => {
      material.color.setHex(mixHex(this.colors[team]!, 0x1a1d22, 0.35));
    });
    this.placeScoreCubes();
    this.paintScoreLabels();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keeps the full length of the table in view on narrower windows.
    const halfWidth = 0.65;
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
    const dx = x - this.lastBall.x;
    const dy = y - this.lastBall.y;
    const moved = Math.hypot(dx, dy);
    if (moved > 0 && moved < 300) {
      const axis = new THREE.Vector3(dy / moved, 0, -dx / moved);
      this.ball.quaternion.premultiply(
        new THREE.Quaternion().setFromAxisAngle(axis, moved / BALL_R),
      );
    }
    this.lastBall = { x, y };
    this.ball.position.set(x, BALL_R, y);
    this.renderer.render(this.scene, this.camera);
  }
}
