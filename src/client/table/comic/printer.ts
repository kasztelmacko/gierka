import * as THREE from 'three';
import type { ArenaLook } from './scenery.ts';
import { INK, spread } from './ink-scenery.ts';
import { BLUR, COPY, FRAGMENT, GLOWS, LINE_REACH, MAP, MOVES, NEAR, NEAR_BLOCK, NEAR_SLACK, PLAYERS, SCREEN, VERTEX } from './printer-shaders.ts';

// Draws the scene like a comic, in two steps.
//
// The map stands still and so does the camera, so the map is drawn once and kept: its plain colours, with
// the number of the thing and of the part in each pixel, and the light of the sun with all shadows. From
// those come ink lines between things, two flat tones of light and a pale distance. At night, neon and lit
// windows shine by themselves with a halo around them, and what is deep below is lost in mist.
//
// When a small part of the map changes, such as a score cube, only the places around it are drawn again.
//
// In each frame, only the rows, the players and the ball are drawn on that picture, with the shadows they
// throw. They have a thin line in a dark shade of their own colour, and three tones. After a goal, what moves
// or changes in the arena is drawn there too, but it looks like the map.

/** Numbers of what moves in play. Those of the map are below 2. */
export const PLAY = 2;
/** Added to the numbers of a part of the arena while it is drawn with what moves in play. */
const LOOSE = 4;

/** Layers of what is drawn on top: the cards on the pitch, which throw a shadow, and marks. */
export const CARDS = 1;
export const MARKS = 2;
/** The layer of what moves in play. */
export const MOVING = 3;
/** The same for what throws no shadow. */
export const UNSHADED = 4;

/** The most pixels to draw. Lines are smooth because they are drawn finer than the screen, if it is not too large. */
const MOST_PIXELS = 3840 * 2160;
/** How much finer than the screen, from the best look to the fastest. A slow computer goes down step by step. */
const FINER = [2, 1.5, 1.25];
/** While the camera flies or cards fall, the map is drawn again in every frame, and nobody sees fine lines. */
const FINER_IN_MOTION = 1;
/** A frame that took longer than this, in ms, is late. More than this many of so many are a step down, but not a single hitch. */
const LATE_MS = 20;
const MOST_LATE = 2;
const FRAMES_TO_JUDGE = 60;
/** What is drawn again around a part of the map that changed, in units of the pen: its lines, and what they are found from. */
const PATCH_LINES = 4;
const PATCH_PARTS = 8;
/** How far below the pitch the shadow of such a part may fall, in mm. */
const SHADOW_DEPTH = 700;
/** With this light, the edge of the shadow on a round thing is where LINES expects it. */
const SUN = 3;

/** Half the size of the shadows of what moves, in mm, which reaches over all rows and their grips. */
const SHADOW_BOX = [1100, 900] as const;
const SHADOW_PIXELS = 2048;

/** Lets only this place of a picture change, and so many pixels around it. */
function cut(picture: THREE.WebGLRenderTarget, { min, max }: THREE.Box2, around: number): void {
  const [x, y] = [Math.max(0, Math.floor(min.x - around)), Math.max(0, Math.floor(min.y - around))];
  picture.scissor.set(x, y, Math.max(0, Math.ceil(max.x + around) - x), Math.max(0, Math.ceil(max.y + around) - y));
  picture.scissorTest = true;
}

const target = (count: number, type: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter, depthBuffer = true) =>
  new THREE.WebGLRenderTarget(1, 1, { count, type, minFilter: filter, magFilter: filter, depthBuffer });

/** A part of the map that changes by itself. */
export interface Patch {
  /** Tells one state of it from another. */
  readonly state: string;
  readonly box: THREE.Box3;
}

export class ComicPrinter {
  private readonly plain = new WeakMap<THREE.Material, THREE.ShaderMaterial>();
  /** The map while it is drawn, and in each frame what moves. */
  private readonly colors = target(2, THREE.HalfFloatType, THREE.NearestFilter);
  private readonly light = target(1, THREE.UnsignedByteType, THREE.LinearFilter);
  /** The finished map in the sun and in the shade, and its depth. */
  private readonly map = target(3, THREE.UnsignedByteType, THREE.NearestFilter, false);
  private readonly page = target(1, THREE.UnsignedByteType, THREE.LinearFilter, false);
  private readonly shadow = new THREE.WebGLRenderTarget(SHADOW_PIXELS, SHADOW_PIXELS, { depthTexture: new THREE.DepthTexture(SHADOW_PIXELS, SHADOW_PIXELS, THREE.UnsignedIntType) });
  private readonly sunEye = new THREE.OrthographicCamera(-SHADOW_BOX[0], SHADOW_BOX[0], SHADOW_BOX[1], -SHADOW_BOX[1], 300, 3000);
  private readonly white = new THREE.MeshLambertMaterial();
  private readonly paper = new THREE.Scene();
  private readonly sheet: THREE.Mesh;
  private readonly eye = new THREE.OrthographicCamera();
  private readonly drawMap: THREE.ShaderMaterial;
  private readonly drawGlow: THREE.ShaderMaterial;
  private readonly blur: THREE.ShaderMaterial;
  /** The halo of the lights, narrow and wide. */
  private readonly glow = [0, 1].map(() => target(1, THREE.HalfFloatType, THREE.LinearFilter, false));
  private readonly wide = [0, 1].map(() => target(1, THREE.HalfFloatType, THREE.LinearFilter, false));
  /** The squares of the screen with something that moves, and those around them. Lines are looked for only there. */
  private readonly moves = target(1, THREE.UnsignedByteType, THREE.NearestFilter, false);
  private readonly near = target(1, THREE.UnsignedByteType, THREE.NearestFilter, false);
  private readonly drawMoves: THREE.ShaderMaterial;
  private readonly drawNear: THREE.ShaderMaterial;
  private readonly drawPlayers: THREE.ShaderMaterial;
  /** The step in FINER, and how long the last frames took. */
  private step = 0;
  private lastDraw = 0;
  /** Whether the last frame drew the whole map. */
  private redrawn = false;
  private judged = 0;
  private late = 0;
  private readonly copy: THREE.ShaderMaterial;
  /** What the kept map looks like, and from where. */
  private kept = '';
  private keptPatches: readonly string[] = [];
  /** Whether its pictures are as good as new, because their size changed. */
  private empty = true;
  /** Whether it was drawn in the middle of a goal, whose light must not stay in it. */
  private festive = false;
  /** Where the camera was in the last frame, what it saw, and whether either has changed since. */
  private readonly lastView = new THREE.Matrix4();
  private lastLook = '';
  private inMotion = false;
  private readonly view = new THREE.Matrix4();
  private count = 0;

  /** `play` has a number from PLAY on for each material of what moves. What has the same one has no line in between. */
  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly play: ReadonlyMap<THREE.Material, number>,
  ) {
    this.colors.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    const [tC, tN] = this.colors.textures.map((value) => ({ value }));
    const [tSunny, tShade, tMap] = this.map.textures.map((value) => ({ value }));
    [tMap.value.format, tMap.value.type] = [THREE.RedFormat, THREE.FloatType];
    const tD = { value: this.colors.depthTexture };
    const tL = { value: this.light.texture };
    // Both steps look from the same place.
    const view = { size: { value: new THREE.Vector2() }, unit: { value: 1 }, near: { value: 1 }, far: { value: 2 }, toWorld: { value: new THREE.Matrix4() } };
    const screen = { vertexShader: SCREEN, depthTest: false, depthWrite: false };
    this.drawMap = new THREE.ShaderMaterial({
      ...screen, fragmentShader: MAP, glslVersion: THREE.GLSL3,
      uniforms: {
        ...view, tC, tN, tD, tL, tGlow: { value: this.glow[0].texture }, tWide: { value: this.wide[0].texture }, halo: { value: 0 },
        haze: { value: new THREE.Color() }, dark: { value: new THREE.Color(INK) }, farInk: { value: new THREE.Color() },
        low: { value: new THREE.Color() }, deep: { value: new THREE.Vector2() }, air: { value: new THREE.Vector2() },
      },
    });
    this.drawGlow = new THREE.ShaderMaterial({ ...screen, fragmentShader: GLOWS, uniforms: { ...view, tC, tN, tD, deep: this.drawMap.uniforms.deep, air: this.drawMap.uniforms.air } });
    this.blur = new THREE.ShaderMaterial({ ...screen, fragmentShader: BLUR, uniforms: { page: { value: null }, way: { value: new THREE.Vector2() } } });
    this.drawMoves = new THREE.ShaderMaterial({ ...screen, fragmentShader: MOVES, uniforms: { tC } });
    this.drawNear = new THREE.ShaderMaterial({ ...screen, fragmentShader: NEAR, uniforms: { tMoves: { value: this.moves.texture }, reach: { value: 1 } } });
    this.drawPlayers = new THREE.ShaderMaterial({
      ...screen, fragmentShader: PLAYERS,
      uniforms: {
        ...view, tSunny, tShade, tMap, tC, tN, tD, tL, tNear: { value: this.near.texture }, tShadow: { value: this.shadow.depthTexture }, shadowSize: { value: SHADOW_PIXELS },
        toShadow: { value: new THREE.Matrix4() }, turn: { value: new THREE.Matrix3() }, toSun: { value: new THREE.Vector3() }, ink: { value: new THREE.Color(INK) }, flash: { value: 1 },
      },
    });
    this.copy = new THREE.ShaderMaterial({
      uniforms: { page: { value: this.page.texture }, tMap, tD, tC, seeBall: { value: false } },
      vertexShader: SCREEN, fragmentShader: COPY, depthFunc: THREE.AlwaysDepth,
    });
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copy);
    this.sheet.frustumCulled = false;
    this.paper.add(this.sheet);
  }

  /** Takes the air and the light of another arena. */
  enter(sky: string, { farInk, night, air = [1500, 3300] }: ArenaLook['comic']): void {
    const { haze, farInk: far, low, deep, halo, air: thick } = this.drawMap.uniforms;
    thick.value.set(...air);
    haze.value.set(sky);
    far.value.set(farInk);
    low.value.set(night?.low ?? sky);
    deep.value.set(...(night?.deep ?? [0, 0]));
    halo.value = night ? 1 : 0;
    this.kept = '';
  }

  /** Makes everything that gives light this many times as bright, until the next call. */
  flash(brightness: number): void {
    this.drawPlayers.uniforms.flash.value = brightness;
  }

  /** The material that shows only the colour of another one. */
  private plainOf(mesh: THREE.Mesh, material: THREE.Material): THREE.ShaderMaterial {
    const { color, map, vertexColors } = material as THREE.MeshLambertMaterial;
    let plain = this.plain.get(material);
    if (plain) {
      // The ball of the room may differ from the one this page started with.
      plain.uniforms.map.value = map;
      return plain;
    }
    const id = mesh.userData.ink ?? spread(++this.count);
    const parts = mesh.geometry.hasAttribute('ids');
    const { glow, lights, power, printed } = material.userData;
    plain = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, glslVersion: THREE.GLSL3, vertexColors, side: material.side,
      defines: { ...(map ? { PICTURE: 1 } : {}), ...(parts ? { PARTS: 1 } : {}), ...(glow ? { GLOW: 1 } : {}), ...(printed ? { PRINTED: 1 } : {}), ...(lights ? { LIGHTS: 1 } : {}) },
      uniforms: {
        loose: { value: 0 }, lights: { value: lights ?? null }, power: { value: power ?? null }, map: { value: map }, paint: { value: color }, uvTurn: { value: map?.matrix ?? new THREE.Matrix3() },
        // Below 0.05, where InkScenery has no numbers, so that there is a line between this and any thing there.
        own: { value: new THREE.Vector2(this.play.get(material) ?? 0.005 + 0.044 * id, id) },
      },
    });
    this.plain.set(material, plain);
    return plain;
  }

  /** Goes a step down if too many of the last frames were late. */
  private judgeSpeed(): void {
    const now = performance.now();
    const took = now - this.lastDraw;
    this.lastDraw = now;
    const { redrawn } = this;
    this.redrawn = false;
    // A hidden tab stands still, and a new map takes its time. Neither says anything about the usual frame.
    if (took > 250 || redrawn || this.step === FINER.length - 1) return;
    if (took > LATE_MS) this.late++;
    const slow = this.late > MOST_LATE;
    if (slow) this.step++;
    if (slow || ++this.judged === FRAMES_TO_JUDGE) this.judged = this.late = 0;
  }

  private resize(): [number, number] {
    const { width, height } = this.renderer.domElement;
    const finer = Math.min(this.inMotion ? FINER_IN_MOTION : FINER[this.step], Math.max(1, Math.sqrt(MOST_PIXELS / (width * height))));
    const [w, h] = [Math.round(width * finer), Math.round(height * finer)];
    if (this.page.width !== w || this.page.height !== h) {
      for (const t of [this.colors, this.light, this.map, this.page]) t.setSize(w, h);
      for (const t of this.glow) t.setSize(w >> 2, h >> 2);
      for (const t of this.wide) t.setSize(w >> 4, h >> 4);
      for (const t of [this.moves, this.near]) t.setSize(Math.ceil(w / NEAR_BLOCK), Math.ceil(h / NEAR_BLOCK));
      this.empty = true;
    }
    return [w, h];
  }

  private print(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.sheet.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.paper, this.eye);
  }

  /** The light around neon and lit windows: small pictures of them, made soft. */
  private drawHalo(): void {
    const { page, way } = this.blur.uniforms, unit = this.drawMap.uniforms.unit.value;
    const soft = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) => {
      page.value = from.texture;
      way.value.set((x * unit) / this.page.width, (y * unit) / this.page.height);
      this.print(this.blur, to);
    };
    this.print(this.drawGlow, this.glow[0]);
    soft(this.glow[0], this.wide[1], 11, 0);
    soft(this.wide[1], this.wide[0], 0, 11);
    soft(this.glow[0], this.glow[1], 1.7, 0);
    soft(this.glow[1], this.glow[0], 0, 1.7);
  }

  /** The light of the sun on what is in this layer and the other one, then the colours and numbers of what is in `shown`. */
  private drawParts(scene: THREE.Scene, camera: THREE.Camera, layer: number, other: number, shown: readonly number[]): void {
    const { renderer } = this;
    camera.layers.set(layer);
    camera.layers.enable(other);
    renderer.setRenderTarget(this.light);
    scene.overrideMaterial = this.white;
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    renderer.shadowMap.autoUpdate = false;

    camera.layers.disableAll();
    for (const one of shown) camera.layers.enable(one);
    const meshes: [THREE.Mesh, THREE.Material][] = [];
    scene.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && o.layers.test(camera.layers)) meshes.push([o, o.material]);
    });
    for (const [mesh, material] of meshes) {
      const plain = this.plainOf(mesh, material);
      plain.uniforms.loose.value = layer === MOVING && !this.play.has(material) ? LOOSE : 0;
      mesh.material = plain;
    }
    renderer.setRenderTarget(this.colors);
    renderer.render(scene, camera);
    for (const [mesh, material] of meshes) mesh.material = material;
  }

  /** Draws the whole map. */
  private drawWhole(scene: THREE.Scene, camera: THREE.Camera): void {
    this.drawParts(scene, camera, 0, CARDS, [0]);
    if (this.drawMap.uniforms.halo.value) this.drawHalo();
    this.print(this.drawMap, this.map);
  }

  /** Draws the map again around these boxes. The halo of the lights stays as it is. */
  private drawPatches(scene: THREE.Scene, camera: THREE.Camera, boxes: readonly THREE.Box3[], toSun: THREE.Vector3): void {
    const unit = this.drawMap.uniforms.unit.value;
    const places = boxes.map((box) => this.placeOf(box, toSun));
    const all = places.reduce((sum, place) => sum.union(place), new THREE.Box2());
    for (const t of [this.colors, this.light]) cut(t, all, PATCH_PARTS * unit);
    this.drawParts(scene, camera, 0, CARDS, [0]);
    for (const t of [this.colors, this.light]) t.scissorTest = false;
    for (const place of places) {
      cut(this.map, place, PATCH_LINES * unit);
      this.print(this.drawMap, this.map);
    }
    this.map.scissorTest = false;
  }

  /** Where a box and its shadow are on the screen, in pixels. */
  private placeOf({ min, max }: THREE.Box3, toSun: THREE.Vector3): THREE.Box2 {
    const place = new THREE.Box2();
    const { width, height } = this.page;
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
      for (const fallen of [0, (y + SHADOW_DEPTH) / toSun.y]) {
        const at = new THREE.Vector3(x, y, z).addScaledVector(toSun, -fallen).applyMatrix4(this.view);
        place.expandByPoint(new THREE.Vector2(((at.x + 1) / 2) * width, ((at.y + 1) / 2) * height));
      }
    }
    return place;
  }

  /**
   * `look` tells one state of the map from another. The map is drawn again when it changes, or the camera moves.
   * When only a patch changes, the map is drawn again around it. `goal` is true during the effect of a goal.
   * `seeBall` draws the outline of a hidden ball through walls, but not through rows and players.
   */
  draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight, look: string, patches: readonly Patch[], goal: boolean, seeBall: boolean): void {
    const { renderer, sunEye, view } = this;
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.inMotion = look !== this.lastLook || !view.equals(this.lastView);
    this.lastLook = look;
    this.lastView.copy(view);
    this.judgeSpeed();
    const [w, h] = this.resize();
    const strength = sun.intensity;
    const others = scene.children.filter((o) => o instanceof THREE.Light && o !== sun && o.visible);
    for (const light of others) light.visible = false;
    sun.intensity = SUN;
    renderer.setClearColor(0xffffff, 0);

    const u = this.drawPlayers.uniforms;
    u.size.value.set(w, h);
    this.drawMap.uniforms.unit.value = u.unit.value = Math.max(1, Math.min(h / 810, w / 1240));
    for (const { uniforms } of [this.drawMap, this.drawPlayers]) [uniforms.near.value, uniforms.far.value] = [camera.near, camera.far];
    u.toSun.value.copy(sun.position).normalize();
    const changed = patches.filter(({ state }, i) => state !== this.keptPatches[i]);
    const whole = look !== this.kept || this.inMotion || this.empty || (this.festive && !goal);
    if (whole || changed.length > 0) {
      // It throws its shadows once, and so do the cards. They stay the same when only the camera moves.
      renderer.shadowMap.autoUpdate = look !== this.kept || changed.length > 0;
      this.kept = look;
      this.keptPatches = patches.map(({ state }) => state);
      this.empty = false;
      u.toWorld.value.copy(view).invert();
      if (whole) {
        this.festive = goal;
        this.redrawn = true;
        this.drawWhole(scene, camera);
      } else this.drawPatches(scene, camera, changed.map(({ box }) => box), u.toSun.value);
    }

    // What moves throws its shadow into a picture of its own. The shadows of the map on it are still there.
    renderer.shadowMap.autoUpdate = false;
    sunEye.position.copy(sun.position);
    sunEye.lookAt(0, 0, 0);
    sunEye.layers.set(MOVING);
    renderer.setRenderTarget(this.shadow);
    scene.overrideMaterial = this.white;
    renderer.render(scene, sunEye);
    this.drawParts(scene, camera, MOVING, UNSHADED, [MOVING, UNSHADED]);
    u.toShadow.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(sunEye.projectionMatrix).multiply(sunEye.matrixWorldInverse);
    u.turn.value.setFromMatrix4(camera.matrixWorld);
    this.print(this.drawMoves, this.moves);
    this.drawNear.uniforms.reach.value = Math.ceil((LINE_REACH * u.unit.value + NEAR_SLACK) / NEAR_BLOCK);
    this.print(this.drawNear, this.near);
    this.print(this.drawPlayers, this.page);
    this.copy.uniforms.seeBall.value = seeBall;
    this.print(this.copy, null);

    // The cards, the numbers of the rows and the outline of the ball.
    for (const light of others) light.visible = true;
    sun.intensity = strength;
    camera.layers.set(CARDS);
    camera.layers.enable(MARKS);
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = true;
    camera.layers.enableAll();
    renderer.shadowMap.autoUpdate = true;
  }
}
