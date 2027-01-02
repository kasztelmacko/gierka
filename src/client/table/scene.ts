import * as THREE from 'three';
import { type ArenaId, ARENAS, attackSign, BALL_R, isOutside, POS_ONE, S, type Team, TICK_RATE, toMm } from '../../core/index.ts';
import { type BallLook, DEFAULT_TEAM_COLORS } from '../../net/look.ts';
import { LOOK } from '../../net/palette.ts';
import type { Seat } from '../../net/seats.ts';
import type { RowTime } from '../../net/world.ts';
import type { HeldRod, Strength } from '../input/rod-controls.ts';
import type { RowColors } from '../settings/row-colors.ts';
import { ArenaView } from './arena-view.ts';
import type { BallHit } from '../sound/hit-finder.ts';
import { BallMarks } from './ball-marks.ts';
import { ballGeometry, ballTexture, outlineMaterial } from './ball-look.ts';
import { CARDS, ComicPrinter, MARKS, MOVING, PLAY } from './comic/printer.ts';
import { GOAL_SECONDS } from './comic/scenery.ts';
import { Rows } from './rows.ts';
import { ScoreBoard } from './score-board.ts';
import { colored } from './shapes.ts';
import { ShotWord } from './shot-word.ts';
import { type Margins, TableCamera } from './table-camera.ts';

// The scene is in millimetres. Simulation (x, y, z up) maps to three.js (x, z, y),
// so team_1 stands at +z and team_2 at -z, each with the enemy goal on the right.

/** So low that its hard shadows can be seen. */
const SUN_AT = [-420, 1500, 560] as const;
/** Before everything else, which covers the outline where it stands in front. */
const OUTLINE_ORDER = -1;

/** Everything that is drawn of the table, put together. */
export class TableScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly view = new TableCamera();
  private readonly rows = new Rows(this.scene);
  private readonly ball: THREE.Mesh;
  private readonly ballMaterial = colored();
  private readonly ballOutline: THREE.Mesh;
  private readonly score = new ScoreBoard(this.scene);
  private readonly marks = new BallMarks();
  private readonly word = new ShotWord();
  /** Simulated time last drawn, in ticks. */
  private lastTime = 0;
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.9);
  private colors = DEFAULT_TEAM_COLORS;
  /** Light from below, in the colour of the ground. */
  private readonly bounce = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.3);
  /** From the front, for what stands upright. */
  private readonly front = new THREE.DirectionalLight(0xffffff, 0.9);
  private readonly arenas = new Map<ArenaId, ArenaView>();
  private readonly comic: ComicPrinter;
  /** What stands on the pitch before and after a match. */
  private readonly guests: THREE.Object3D[] = [];
  private arena: ArenaId = 'standard';
  private arenaView: ArenaView;
  /** The end of the last goal, 1 or -1, and when it was. */
  private goalEnd = 1;
  private goalAt = -Infinity;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.addLights();

    this.ball = new THREE.Mesh(ballGeometry(BALL_R), this.ballMaterial);
    this.ball.castShadow = true;
    this.ballOutline = new THREE.Mesh(this.ball.geometry, outlineMaterial());
    this.ballOutline.renderOrder = OUTLINE_ORDER;
    this.ballOutline.layers.set(MARKS);
    this.ball.layers.set(MOVING);
    this.ball.add(this.ballOutline);
    this.scene.add(this.ball, this.marks.mesh, this.word.mesh);

    this.comic = new ComicPrinter(this.renderer, new Map([[this.ballMaterial, PLAY + 1.7], ...this.rows.inkNumbers()]));
    this.arenaView = this.enter('standard');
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
    const at = new THREE.Vector3(x, y, z).project(this.view.lens);
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    return { x: ((at.x + 1) / 2) * w, y: ((1 - at.y) / 2) * h };
  }

  /**
   * Shows the empty pitch from the side, between what the menu covers. With null the rows drop in
   * and the camera flies to the place of the player. After a match it flies the same way back.
   */
  setField(margins: Margins | null, fly = false): void {
    this.view.setField(margins, fly);
  }

  setArena(arena: ArenaId): void {
    if (arena === this.arena) return;
    this.arenaView.root.visible = false;
    this.arena = arena;
    this.goalAt = -Infinity;
    this.arenaView = this.enter(arena);
  }

  /** Shows an arena, and builds it if this is the first time. */
  private enter(arena: ArenaId): ArenaView {
    let view = this.arenas.get(arena);
    if (!view) {
      this.arenas.set(arena, (view = new ArenaView(arena)));
      this.scene.add(view.root);
    }
    const { theme, root } = view;
    root.visible = true;
    // It may have been left in the middle of a goal.
    this.comic.flash(view.celebrate(this.goalEnd, Infinity));

    this.bounce.groundColor.set(theme.bounce);
    // The shadows reach as far as there is something to cast them.
    const c = this.sun.shadow.camera;
    const [x, y] = theme.comic.reach ?? [2300, 1700];
    [c.left, c.right, c.top, c.bottom] = [-x, x, y, -y];
    c.updateProjectionMatrix();
    this.comic.enter(theme.sky, theme.comic);

    this.rows.enter(theme.paint, theme.ink);
    (this.ballOutline.material as THREE.ShaderMaterial).uniforms.color.value.set(theme.paint.hiddenBall ?? LOOK.hiddenBall);
    return view;
  }

  /** Slides one cube across the goal rod when that team scores. */
  setScore(team1: number, team2: number): void {
    const scorer = this.score.set(team1, team2);
    if (scorer !== null) [this.goalEnd, this.goalAt] = [attackSign(scorer), performance.now()];
    this.score.place(this.arena, this.colors, this.arenaView.theme.paint.scoreUnused);
  }

  /** Raises or lowers the camera to the eyes of a player this tall, in cm. */
  setPlayerHeight(height: number): void {
    this.view.setHeight(height);
    this.resize();
  }

  /** Paints the two rows that this player holds, from the next setHeld() on. */
  setRowColors(colors: RowColors): void {
    this.rows.setRowColors(colors);
  }

  /** Puts the camera where the player with these rows of that team stands. */
  setSeat(seat: Seat): void {
    this.view.setSeat(seat);
    this.rows.setSeat(seat);
    this.resize();
  }

  setBall(look: BallLook, color: string): void {
    const material = this.ballMaterial;
    material.map?.dispose();
    material.map = ballTexture(look, color);
    material.needsUpdate = true;
  }

  /** Recolours the rows and the score cubes. */
  setTeamColors(colors: readonly [string, string]): void {
    this.colors = colors;
    this.rows.setTeamColors(colors);
  }

  /** The rows that this player holds, how strong the hands still are, and how long a row has had the ball, if that is limited. */
  setHeld(held: readonly HeldRod[], state: ArrayLike<number>, strength: Strength, time: RowTime | null, limit: number): void {
    this.rows.show(held, state, strength, time, limit);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    if (w === 0 || h === 0) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) this.renderer.setSize(w, h, false);
    this.view.aim(w, h);
  }

  /** Shows the goal effect of the arena, and puts everything back once it is over. */
  private celebrate(): void {
    if (this.goalAt === -Infinity) return;
    const since = (performance.now() - this.goalAt) / 1000;
    this.comic.flash(this.arenaView.celebrate(this.goalEnd, since));
    if (since >= GOAL_SECONDS) this.goalAt = -Infinity;
  }

  /** Everything that tells one state of the cards on the pitch from another. A changed card is a new object. */
  private guestState(): string {
    let state = '';
    for (const guest of this.guests) {
      guest.traverseVisible(({ id, position, scale }) => (state += `${id} ${position.y} ${scale.x},`));
    }
    return state;
  }

  /** How strong the marks that the ball leaves are, from 0 for none to 1. */
  setMarks(strength: number): void {
    this.marks.strength = this.word.strength = strength;
  }

  showHit(hit: BallHit): void {
    this.marks.hit(hit);
    this.word.hit(hit);
  }

  /** What the marks look like: a hit on the ball that lies on its spot. */
  previewMarks(): void {
    this.marks.preview();
  }

  showBall(there: boolean): void {
    this.ball.visible = there;
  }

  render(state: ArrayLike<number>): void {
    this.rows.place(state);
    this.placeBall(state);
    this.marks.follow(this.ball.visible && this.view.atTable ? state : null);
    this.word.follow(this.view.lens, this.view.atTable);
    this.celebrate();
    const now = performance.now();
    this.rows.drop(this.view.sinceField(now), this.view.onField, this.view.atTable);
    if (this.view.move(now)) this.resize();
    this.draw();
  }

  private placeBall(state: ArrayLike<number>): void {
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
  }

  private draw(): void {
    // What can be seen through is drawn on top of the ink. All else is a part of the drawing.
    for (const guest of this.guests) guest.traverse((part) => part.layers.set(part instanceof THREE.Mesh && part.material.transparent ? CARDS : 0));
    // The map changes while cards fall, and in a few places when a goal effect or the slide of a score cube starts or ends.
    const look = [this.arena, this.colors, this.guestState()].join();
    const { goalBoxes, scoreBoxes } = this.arenaView;
    const goal = this.goalAt !== -Infinity;
    const patches = [
      // The goal beside the cubes shines during the effect, so this place is drawn again after it.
      ...scoreBoxes.map((box, team) => ({ box, state: `${this.score.stateOf(team as Team)} ${goal}` })),
      ...goalBoxes.map((box) => ({ box, state: String(goal) })),
    ];
    this.comic.draw(this.scene, this.view.lens, this.sun, look, patches, goal, this.view.atTable);
  }
}
