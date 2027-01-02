import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  type ArenaId,
  ARENAS,
  attackSign,
  BALL_R,
  BAR_R,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  isOutside,
  MAX_SCORE,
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
  type Team,
  TEAM_RODS,
  team_1,
  team_2,
  TICK_RATE,
  toMm,
} from '../../core/index.ts';
import { type BallLook, DEFAULT_TEAM_COLORS } from '../../net/look.ts';
import { type Seat, WHOLE } from '../../net/seats.ts';
import type { HeldRod, Strength } from '../input/rod-controls.ts';
import { TITLE_FONT } from '../ui/fonts.ts';
import { type ArenaLook, type ArenaScenery, GOAL_SECONDS, type Paint } from './comic/scenery.ts';
import { ballGeometry, ballTexture, outlineMaterial } from './ball-look.ts';
import { addFigure, trimOf } from './figure.ts';
import { calm, fall, glide } from './motion.ts';
import { pitchTexture } from './pitch.ts';
import { comicBackyard } from './comic/backyard.ts';
import { comicCastle } from './comic/castle.ts';
import { comicClub } from './comic/club.ts';
import { comicCyberpunk } from './comic/cyberpunk.ts';
import { comicStadium } from './comic/stadium.ts';
import { CARDS, ComicPrinter, MARKS, MOVING, PLAY, UNSHADED } from './comic/printer.ts';
import { FILL_STEPS, labelTexture } from './row-label.ts';
import { colored, joinParts, roundedBox } from './shapes.ts';
import { ENEMY_ROW, LOOK, mix } from '../../net/palette.ts';
import { eyesAbovePitch, USUAL_HEIGHT } from '../settings/player-height.ts';
import { DEFAULT_ROW_COLORS, type RowColors } from '../settings/row-colors.ts';

// The scene is in millimetres. Simulation (x, y, z up) maps to three.js (x, z, y),
// so team_1 stands at +z and team_2 at -z, each with the enemy goal on the right.

/** So low that its hard shadows can be seen. */
const SUN_AT = [-420, 1500, 560] as const;
/** Where the goalie stands: at the defence row, far enough from the goal to see its whole line. */
const BACK_ROWS_X = 375;
/** Before everything else, which covers the outline where it stands in front. */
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

/** What the menu covers at each side of the screen, in pixels. */
export interface Margins {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface RodView {
  readonly root: THREE.Group;
  readonly spinner: THREE.Group;
  readonly grip: THREE.MeshLambertMaterial;
  readonly plastic: THREE.MeshLambertMaterial;
  readonly trim: THREE.MeshLambertMaterial;
  readonly bar: THREE.MeshLambertMaterial;
  readonly rubber: THREE.MeshLambertMaterial;
  readonly team: Team;
  readonly label: THREE.Sprite;
}

interface ScoreCube {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshLambertMaterial;
  readonly team: Team;
  readonly index: number;
}

/** How the arenas look. */
const THEMES: Readonly<Record<ArenaId, ArenaLook>> = {
  standard: comicClub,
  backyard: comicBackyard,
  castle: comicCastle,
  stadium: comicStadium,
  cyberpunk: comicCyberpunk,
};

/** An arena that has been built. It is kept, so that coming back to it takes no time. */
interface ArenaView {
  readonly paint: Paint;
  readonly root: THREE.Group;
  readonly scenery: ArenaScenery;
  /** The map changes here when the effect of a goal starts or ends. */
  readonly goalBoxes: readonly THREE.Box3[];
  /** And here when a goal is counted, for each team. */
  readonly scoreBoxes: readonly THREE.Box3[];
}

export class TableScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 50, 6000);
  private readonly rods: RodView[] = [];
  private readonly ball: THREE.Mesh;
  private readonly ballMaterial = colored();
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
  /** Light from below, in the colour of the ground. */
  private readonly bounce = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.3);
  /** From the front, for what stands upright. */
  private readonly front = new THREE.DirectionalLight(0xffffff, 0.9);
  private readonly arenas = new Map<ArenaId, ArenaView>();
  private readonly comic: ComicPrinter;
  /** What stands on the pitch before and after a match. */
  private readonly guests: THREE.Object3D[] = [];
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
    this.camera.layers.enableAll();
    this.addLights();
    RODS.forEach((_, i) => {
      this.rods.push(this.addRod(i));
    });

    this.ball = new THREE.Mesh(ballGeometry(BALL_R), this.ballMaterial);
    this.ball.castShadow = true;
    this.ballOutline = new THREE.Mesh(this.ball.geometry, outlineMaterial());
    this.ballOutline.renderOrder = OUTLINE_ORDER;
    this.ballOutline.layers.set(MARKS);
    this.ball.layers.set(MOVING);
    for (const { root } of this.rods) root.traverse((part) => part.layers.set(MOVING));
    this.ball.add(this.ballOutline);
    this.scene.add(this.ball);

    this.addScoreCubes();
    this.comic = new ComicPrinter(this.renderer, this.playNumbers());
    this.view = this.enter('standard');
    // The numbers are drawn again once their font has arrived.
    document.fonts.load(`92px ${TITLE_FONT}`).then(() => this.labels.clear(), () => {});
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private addLights(): void {
    // Together the lights show a surface that faces up in its own colour.
    const { sun, front } = this;
    front.position.set(0, 0, 1000);
    sun.position.set(...SUN_AT);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.camera.near = 300;
    sun.shadow.camera.far = 4200;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 1.5;
    this.scene.add(this.bounce, sun, front);
    for (const light of [this.bounce, sun, front]) light.layers.enableAll();
  }

  add(object: THREE.Object3D): void {
    this.guests.push(object);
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
    this.rods.forEach(({ root, label }, i) => {
      const falling = since - ROWS_AFTER_MS - i * ROW_AFTER_MS;
      root.visible = falling > 0 || (calm && !this.menu);
      root.position.y = ROD_HEIGHT + fall(falling);
      if (this.menu || flying) label.visible = false;
    });
    if (this.menu && this.margins) {
      const [from, to, share] = [this.margins, this.menu, glide(passed)];
      // It arrives for good once it is close, because the arena is drawn again whenever the camera moves.
      const between = (side: keyof Margins) => (Math.abs(to[side] - from[side]) < 0.2 ? to[side] : from[side] + (to[side] - from[side]) * share);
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
    this.showGoal(scenery, Infinity);

    this.bounce.groundColor.set(theme.bounce);
    // The shadows reach as far as there is something to cast them.
    const c = this.sun.shadow.camera;
    const [x, y] = theme.comic.reach ?? [2300, 1700];
    [c.left, c.right, c.top, c.bottom] = [-x, x, y, -y];
    c.updateProjectionMatrix();
    this.comic.enter(theme.sky, theme.comic);

    // setHeld() paints the bars.
    for (const { rubber } of this.rods) rubber.color.set(paint.bumper);
    (this.ballOutline.material as THREE.ShaderMaterial).uniforms.color.value.set(paint.hiddenBall ?? LOOK.hiddenBall);
    this.ink = theme.ink;
    this.labels.clear();
    return view;
  }

  /** The players of a row are one thing. Its bar, its grip and its bumpers are others, and so is the ball. */
  private playNumbers(): Map<THREE.Material, number> {
    const numbers = new Map<THREE.Material, number>([[this.ballMaterial, PLAY + 1.7]]);
    this.rods.forEach(({ plastic, trim, bar, grip, rubber }, i) => {
      for (const [k, material] of [plastic, bar, grip, rubber].entries()) numbers.set(material, PLAY + k * 0.3 + i / 50);
      numbers.set(trim, PLAY + i / 50);
    });
    return numbers;
  }

  private buildArena(arena: ArenaId, theme: ArenaLook): ArenaView {
    const { paint } = theme;
    const scenery = theme.build();
    const { root } = scenery;
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_HALF_X * 2, FIELD_HALF_Y * 2),
      new THREE.MeshLambertMaterial({ map: pitchTexture(paint, theme.floor, theme.football) }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    root.add(pitch);
    this.addScoreSticks(root, arena, paint);
    this.scene.add(root);
    this.showGoal(scenery, Infinity);
    // Most effects cannot be seen between goals, so nothing is missing from the map while they are on.
    const goalBoxes = scenery.moving.filter((thing) => thing.visible).map((thing) => new THREE.Box3().setFromObject(thing));
    const scoreBoxes = [team_1, team_2].map((team) => this.scoreBox(arena, team));
    return { paint, root, scenery, goalBoxes, scoreBoxes };
  }

  /** The sticks behind the goals that the score cubes slide on. */
  private addScoreSticks(root: THREE.Group, arena: ArenaId, paint: Paint): void {
    const { scoreX, scoreHeight } = ARENAS[arena];
    const material = colored(paint.bar);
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
        const material = colored();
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

  /** Around all cubes of a team. */
  private scoreBox(arena: ArenaId, team: Team): THREE.Box3 {
    const { scoreX, scoreHeight } = ARENAS[arena];
    const at = new THREE.Vector3((team === team_1 ? -1 : 1) * scoreX, scoreHeight, 0);
    return new THREE.Box3().setFromCenterAndSize(at, new THREE.Vector3(SCORE_CUBE, SCORE_CUBE, SCORE_SPAN));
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
      cube.mesh.layers.set(sliding ? MOVING : 0);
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

  private addRod(index: number): RodView {
    const { team, x, count, spacing, travel } = RODS[index];
    const near = attackSign(team);
    const root = new THREE.Group();
    root.position.set(x, ROD_HEIGHT, 0);
    const spinner = new THREE.Group();
    root.add(spinner);

    // enter(), setTeamColors() and setHeld() paint all of these.
    const [bar, grip, plastic, trim, rubber] = Array.from({ length: 5 }, () => colored());
    const wall = FIELD_HALF_Y + RAIL_WIDTH;
    const barEnd = wall + travel + 12;
    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(BAR_R, BAR_R, barEnd * 2, 16), bar);
    barMesh.rotation.x = Math.PI / 2;
    barMesh.castShadow = true;
    spinner.add(barMesh);

    const gripMesh = roundedBox(28, 28, 110, 6, grip);
    gripMesh.position.z = near * (barEnd + 50);
    spinner.add(gripMesh);

    for (let i = 0; i < count; i++) {
      addFigure(spinner, (i - (count - 1) / 2) * spacing, plastic, trim);
    }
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
    label.layers.set(MARKS);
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
    material.map = ballTexture(look, color);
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
   * team holds, without telling which of them is the primary one. The number of each of the
   * two empties as the hand there tires. The bars of the two in hand have the colours of their numbers,
   * and nobody else sees that.
   */
  setHeld(held: readonly HeldRod[], state: ArrayLike<number>, strength: Strength): void {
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
      const fill = mine ? strength[mine.primary ? 'mouse' : 'keys'] : 1;
      const texture = this.label(String(slot + 1), color, fill, mine?.primary ?? false);
      if (label.material.map !== texture) {
        label.material.map = texture;
        label.material.needsUpdate = true;
      }
    });
  }

  /** Shows the goal effect of the arena, and puts everything back once it is over. */
  private celebrate(): void {
    if (this.goalAt === -Infinity) return;
    const since = (performance.now() - this.goalAt) / 1000;
    this.showGoal(this.view.scenery, since);
    if (since >= GOAL_SECONDS) this.goalAt = -Infinity;
  }

  /** While the effect lasts, what is a part of it is drawn like the rows, and not with the rest of the arena. */
  private showGoal(scenery: ArenaScenery, since: number): void {
    const on = since < GOAL_SECONDS;
    scenery.celebrate(this.goalEnd, since);
    for (const thing of scenery.moving) {
      thing.traverse((part) => part.layers.set(!on ? 0 : part.castShadow ? MOVING : UNSHADED));
    }
    for (const thing of scenery.changing) {
      if (on) thing.layers.enable(UNSHADED);
      else thing.layers.disable(UNSHADED);
    }
    this.comic.flash(on ? (scenery.flash?.(since) ?? 1) : 1);
  }

  /** Everything that tells one state of the cards on the pitch from another. A changed card is a new object. */
  private guestState(): string {
    let state = '';
    for (const guest of this.guests) {
      guest.traverseVisible(({ id, position, scale }) => (state += `${id} ${position.y} ${scale.x},`));
    }
    return state;
  }

  showBall(there: boolean): void {
    this.ball.visible = there;
  }

  render(state: ArrayLike<number>): void {
    for (let rod = 0; rod < this.rods.length; rod++) {
      const b = rodBase(rod);
      this.rods[rod].root.position.z = toMm(state[b + R.y]);
      this.rods[rod].spinner.rotation.z = state[b + R.angle] * RAD_PER_UNIT;
    }

    const x = toMm(state[S.ballX]);
    const y = toMm(state[S.ballY]);
    // Turns the ball by its simulated spin, so sliding and backspin can be seen.
    const ticks = state[S.tick] - this.lastTime;
    this.lastTime = state[S.tick];
    // The view swaps y and z, which mirrors the direction of a rotation.
    const spin = new THREE.Vector3(-state[S.ballWX], -state[S.ballWZ], -state[S.ballWY]);
    const turn = (spin.length() / POS_ONE) * ticks;
    if (turn > 0 && ticks < TICK_RATE) {
      this.ball.quaternion.premultiply(
        new THREE.Quaternion().setFromAxisAngle(spin.normalize(), turn),
      );
    }
    this.ball.position.set(x, toMm(state[S.ballZ]), y);
    // A ball that fell off the table is out of play and needs no outline.
    this.ballOutline.visible = !isOutside(ARENAS[this.arena], x, y);
    this.celebrate();
    this.moveView(performance.now());
    // What can be seen through is drawn on top of the ink. All else is a part of the drawing.
    for (const guest of this.guests) guest.traverse((part) => part.layers.set(part instanceof THREE.Mesh && part.material.transparent ? CARDS : 0));
    const atTable = this.menu === null && this.margins === null;
    // The map changes while cards fall, and in a few places when a goal effect or the slide of a score cube starts or ends.
    const look = [this.arena, this.colors, this.guestState()].join();
    const { goalBoxes, scoreBoxes } = this.view;
    const goal = this.goalAt !== -Infinity;
    const patches = [
      // The goal beside the cubes shines during the effect, so this place is drawn again after it.
      ...scoreBoxes.map((box, team) => ({ box, state: `${this.scoreShown[team]} ${this.scoreSlide[team] < 1} ${goal}` })),
      ...goalBoxes.map((box) => ({ box, state: String(goal) })),
    ];
    this.comic.draw(this.scene, this.camera, this.sun, look, patches, goal, atTable);
  }
}
