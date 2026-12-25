import * as THREE from 'three';
import {
  attackSign,
  BALL_R,
  BLACK,
  CORNER_X,
  CORNER_Y,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  FOOT_HALF_THICKNESS,
  FOOT_HALF_WIDTH,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  LEG_LENGTH,
  R,
  RAD_PER_UNIT,
  ROD_HEIGHT,
  RODS,
  rodBase,
  S,
  type SimState,
  type Team,
  TEAM_RODS,
  toMm,
  TURN,
} from '../core/index.ts';
import type { HeldRod } from './input/rod-controls.ts';
import { ENEMY_ROD, LAB_FIGURE, LAB_ROD } from './lab.ts';

// The scene is in millimetres. Simulation (x, y, z up) maps to three.js (x, z, y),
// so black stands at +z and green at -z, each with the enemy goal on the right.

const RAIL = 58;
const RAIL_TOP = 104;
const PICKED_COLOR = 0xffa526;
const PREVIOUS_COLOR = 0x35c6ff;
const BAR_COLOR = 0xc9ced4;
const TRAIL_POINTS = 40;
const PATH_POINTS = 960;

const standard = (color: number, roughness = 0.6, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

interface RodView {
  readonly root: THREE.Group;
  readonly spinner: THREE.Group;
  readonly bar: THREE.MeshStandardMaterial;
  readonly grip: THREE.MeshStandardMaterial;
  readonly label: THREE.Sprite;
  readonly shown: boolean;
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

/** A filled badge with a white rim marks the selected rod, a plain ring any other. */
function labelTexture(text: string, color: string, selected: boolean): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.fillStyle = selected ? color : '#14171b';
  g.strokeStyle = selected ? '#ffffff' : color;
  g.lineWidth = 9;
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = selected ? '#0c0f12' : color;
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

export class TableScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 50, 6000);
  private readonly rods: RodView[] = [];
  private readonly ball: THREE.Mesh;
  private readonly trail: THREE.Line;
  private readonly path: THREE.Line;
  private readonly labels = new Map<string, THREE.Texture>();
  private lastBall = { x: 0, y: 0 };
  private readonly sun = new THREE.DirectionalLight(0xfff3df, 2.6);
  private team: Team = BLACK;
  private readonly hitArrow = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(),
    40,
    0xffd24a,
    16,
    10,
  );
  private readonly hitLabel = new THREE.Sprite(
    new THREE.SpriteMaterial({ depthTest: false, transparent: true }),
  );

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.background = new THREE.Color(0x23272d);
    this.addLights();
    this.addTable();
    RODS.forEach((_, i) => {
      const view = this.addRod(i);
      view.root.visible = view.shown;
      this.rods.push(view);
    });
    this.hitArrow.visible = false;
    this.hitLabel.visible = false;
    this.hitLabel.scale.set(90, 28, 1);
    this.scene.add(this.hitArrow, this.hitLabel);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 32, 20),
      new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35 }),
    );
    this.ball.castShadow = true;
    this.scene.add(this.ball);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3),
    );
    this.trail = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }),
    );
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);

    const pathGeometry = new THREE.BufferGeometry();
    pathGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(PATH_POINTS * 3), 3),
    );
    pathGeometry.setDrawRange(0, 0);
    this.path = new THREE.Line(
      pathGeometry,
      new THREE.LineBasicMaterial({ color: 0x7ec8ff, transparent: true, opacity: 0.9 }),
    );
    this.path.frustumCulled = false;
    this.scene.add(this.path);

    this.setTeam(BLACK);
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
    c.left = -760;
    c.right = 760;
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
    const endWidth = GOAL_DEPTH + 40;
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
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HALF_Y * 2),
        standard(side < 0 ? 0x3a3d42 : 0x4f9a1c, 0.9),
      );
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

  private addFigure(parent: THREE.Group, team: Team, z: number, plastic: THREE.Material): void {
    const trim = standard(team === BLACK ? 0xe8e8e8 : 0x0f3d12, 0.5);
    const part = (mesh: THREE.Mesh, y: number, material = plastic) => {
      mesh.material = material;
      mesh.castShadow = true;
      mesh.position.set(0, y, z);
      parent.add(mesh);
    };
    const width = FOOT_HALF_WIDTH * 2;
    const depth = FOOT_HALF_THICKNESS * 2;
    // The foot is exactly the box the physics uses.
    part(box(depth, 30, width, plastic), -LEG_LENGTH + 15);
    part(box(depth - 2, LEG_LENGTH - 48, width - 5, plastic), -30 - (LEG_LENGTH - 48) / 2);
    part(box(depth + 0.6, 4, width + 0.6, trim), -LEG_LENGTH + 32, trim);
    part(box(20, 50, 34, plastic), -8);
    part(box(20.6, 5, 34.6, trim), -26, trim);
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

    const grip = standard(team === BLACK ? 0x1b1c1f : 0x55c41a, 0.7);
    const gripMesh = new THREE.Mesh(new THREE.CylinderGeometry(15, 13, 110, 20), grip);
    gripMesh.rotation.x = Math.PI / 2;
    gripMesh.position.z = near * (barEnd + 50);
    gripMesh.castShadow = true;
    spinner.add(gripMesh);

    const plastic = standard(team === BLACK ? 0x17181b : 0x7df02a, 0.38);
    const shown = index === LAB_ROD || index === ENEMY_ROD;
    if (index === LAB_ROD) {
      this.addFigure(spinner, team, (LAB_FIGURE - (count - 1) / 2) * spacing, plastic);
    } else if (index === ENEMY_ROD) {
      this.addFigure(spinner, team, 0, plastic);
    } else {
      for (let i = 0; i < count; i++) {
        this.addFigure(spinner, team, (i - (count - 1) / 2) * spacing, plastic);
      }
    }
    const rubber = standard(0x2a2c30, 0.9);
    const bumperSpan = index === LAB_ROD ? 25 : ((count - 1) / 2) * spacing + 25;
    for (const side of [1, -1]) {
      const bumper = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 10, 16), rubber);
      bumper.rotation.x = Math.PI / 2;
      bumper.position.z = side * bumperSpan;
      spinner.add(bumper);
    }

    const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false }));
    label.scale.setScalar(46);
    label.position.set(0, 62, near * (wall - 26));
    label.visible = false;
    // The label belongs to the rod's place at the table, so it does not slide along.
    const anchor = new THREE.Group();
    anchor.position.copy(root.position);
    anchor.add(label);
    this.scene.add(root, anchor);
    anchor.visible = shown;
    return { root, spinner, bar, grip, label, shown };
  }

  private label(text: string, color: number, selected: boolean): THREE.Texture {
    const css = `#${color.toString(16).padStart(6, '0')}`;
    const key = text + css + selected;
    let texture = this.labels.get(key);
    if (!texture) this.labels.set(key, (texture = labelTexture(text, css, selected)));
    return texture;
  }

  /** Puts the camera where that team's player stands. */
  setTeam(team: Team): void {
    this.team = team;
    this.resize();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keeps the full length of the table in view on narrower windows.
    const halfWidth = 0.6;
    const halfHeight = Math.max(halfWidth / this.camera.aspect, 0.335);
    this.camera.fov = (2 * Math.atan(halfHeight) * 180) / Math.PI;
    const near = attackSign(this.team);
    this.camera.position.set(0, 1090, near * 800);
    this.camera.lookAt(0, 0, near * 105);
    this.camera.updateProjectionMatrix();
  }

  /** Marks the picked rod, which glows along its length, and the rod picked before it. */
  setHeld(held: readonly HeldRod[]): void {
    this.rods.forEach((view, index) => {
      const slot = TEAM_RODS[this.team].indexOf(index);
      const mine = held.find((h) => h.slot === slot);
      view.label.visible = false;
      if (!view.shown) return;
      if (slot < 0) {
        view.bar.emissive.setHex(0);
        view.grip.emissive.setHex(0);
        return;
      }
      const color = mine ? (mine.selected ? PICKED_COLOR : PREVIOUS_COLOR) : 0x8d949c;
      const material = view.label.material;
      const selected = mine?.selected ?? false;
      const texture = this.label(String(slot + 1), color, selected);
      if (material.map !== texture) {
        material.map = texture;
        material.needsUpdate = true;
      }
      material.opacity = mine ? 1 : 0.55;
      view.label.scale.setScalar(selected ? 68 : 46);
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
    this.hitArrow.position.set(x, BALL_R + 28, y);
    this.hitLabel.position.set(x, BALL_R + 52, y);
    this.renderer.render(this.scene, this.camera);
  }

  /** Draws the velocity the last hit would have given the ball. Speed is in m/s. */
  showHit(vx: number, vy: number, speed: number): void {
    const length = Math.hypot(vx, vy);
    if (length === 0 || speed <= 0) {
      this.hitArrow.visible = false;
      this.hitLabel.visible = false;
      return;
    }
    this.hitArrow.visible = true;
    this.hitLabel.visible = true;
    this.hitArrow.setDirection(new THREE.Vector3(vx / length, 0, vy / length));
    this.hitArrow.setLength(Math.min(260, Math.max(12, speed * 48)), 16, 8);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 80;
    const g = canvas.getContext('2d')!;
    g.fillStyle = 'rgba(12,15,18,0.72)';
    g.fillRect(0, 0, 256, 80);
    g.fillStyle = '#ffd24a';
    g.font = '700 42px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${speed.toFixed(2)} m/s`, 128, 42);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.hitLabel.material.map?.dispose();
    this.hitLabel.material.map = texture;
    this.hitLabel.material.needsUpdate = true;
  }

  /** Adds the ball's position after a tick to the fading trail. */
  pushTrail(s: SimState): void {
    const attribute = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = attribute.array as Float32Array;
    p.copyWithin(3, 0);
    p[0] = toMm(s[S.ballX]);
    p[1] = BALL_R;
    p[2] = toMm(s[S.ballY]);
    attribute.needsUpdate = true;
  }

  /** Starts the trail afresh after the ball was placed somewhere. */
  resetTrail(s: SimState): void {
    for (let i = 0; i < TRAIL_POINTS; i++) this.pushTrail(s);
  }

  /** Draws where the ball would go, including wall and figure bounces. Points are mm. */
  showPath(points: readonly (readonly [number, number])[]): void {
    const count = Math.min(points.length, PATH_POINTS);
    const attribute = this.path.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = attribute.array as Float32Array;
    for (let i = 0; i < count; i++) {
      p[i * 3] = points[i][0];
      p[i * 3 + 1] = BALL_R;
      p[i * 3 + 2] = points[i][1];
    }
    attribute.needsUpdate = true;
    this.path.geometry.setDrawRange(0, count);
  }

  clearPath(): void {
    this.path.geometry.setDrawRange(0, 0);
  }

  /** Millimetres on the table that cover one CSS pixel along x and along y. */
  mmPerPixel(ballX: number, ballY: number): { x: number; y: number } {
    const el = this.renderer.domElement;
    const w = el.clientWidth || 1;
    const h = el.clientHeight || 1;
    const project = (x: number, y: number) => {
      const v = new THREE.Vector3(x, BALL_R, y).project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
    };
    const origin = project(ballX, ballY);
    const alongX = project(ballX + 10, ballY);
    const alongY = project(ballX, ballY + 10);
    const pxX = Math.hypot(alongX.x - origin.x, alongX.y - origin.y);
    const pxY = Math.hypot(alongY.x - origin.x, alongY.y - origin.y);
    return { x: pxX > 0 ? 10 / pxX : 1, y: pxY > 0 ? 10 / pxY : 1 };
  }
}
