import * as THREE from 'three';
import type { ArenaLook } from './scenery.ts';
import { INK, spread } from './ink-scenery.ts';

// Draws the scene like a comic, in two steps.
//
// The map stands still and so does the camera, so the map is drawn once and kept: its plain colours, with
// the number of the thing and of the part in each pixel, and the light of the sun with all shadows. From
// those come ink lines between things, two flat tones of light and a pale distance. At night, neon and lit
// windows shine by themselves with a halo around them, and what is deep below is lost in mist.
//
// In each frame, only the rows, the players and the ball are drawn on that picture, with the shadows they
// throw. They have a thin line in a dark shade of their own colour, and three tones. After a goal, what moves
// or changes in the arena is drawn there too, but it looks like the map.

/** Numbers of what moves in play. Those of the map are below 2. */
export const PLAY = 2;
/** Added to the numbers of a part of the arena while it is drawn with what moves in play. */
const LOOSE = 4;

/** Layers of what is drawn on top, as in the other arenas: the cards on the pitch, which throw a shadow, and marks. */
export const CARDS = 1;
export const MARKS = 2;
/** The layer of what moves in play. */
export const MOVING = 3;
/** The same for what throws no shadow. */
export const UNSHADED = 4;

const VERTEX = `
  uniform vec2 own; uniform float loose; uniform mat3 uvTurn;
  #ifdef PARTS
    attribute vec2 ids;
  #endif
  varying vec2 vUv; varying vec2 vId; varying vec3 vN; varying vec3 vC;
  void main() {
    vUv = (uvTurn * vec3(uv, 1.0)).xy;
    vId = own;
    #ifdef PARTS
      vId = ids;
    #endif
    vId.x += loose;
    vC = vec3(1.0);
    #ifdef USE_COLOR
      vC = color;
    #endif
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = mat3(instanceMatrix) * n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vC *= instanceColor.rgb;
    #endif
    vN = normalMatrix * n;
    gl_Position = projectionMatrix * modelViewMatrix * p;
  }`;

const FRAGMENT = `
  layout(location = 0) out vec4 oColor;
  layout(location = 1) out vec4 oNormal;
  uniform sampler2D map, lights; uniform vec3 paint, power;
  varying vec2 vUv; varying vec2 vId; varying vec3 vN; varying vec3 vC;
  void main() {
    vec3 c = vC * paint;
    #ifdef PICTURE
      c *= texture(map, vUv).rgb;
    #endif
    oColor = vec4(c, vId.x);
    // What gives light has a part number below 0. A printed picture, which has no shadow on it, has one above 2.
    float glow = 1.0;
    #ifdef GLOW
      glow = -1.0;
    #endif
    #ifdef LIGHTS
      vec3 e = texture(lights, vUv).rgb;
      if (max(e.r, max(e.g, e.b)) > 0.12) { oColor.rgb = e * power; glow = -1.0; }
    #endif
    #ifdef PRINTED
      glow = 1.0;
      oNormal = vec4(normalize(vN) * 0.5 + 0.5, vId.y + 2.0);
      return;
    #endif
    oNormal = vec4(normalize(vN) * 0.5 + 0.5, vId.y * glow);
  }`;

const SCREEN = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** How much of the air is in front of something: far away, and deep below. */
const AIR = `
  uniform vec2 deep, air;
  float farAir(float dist) { return smoothstep(air.x, air.y, dist); }
  float lowAir(float y) { return deep.x > deep.y ? 1.0 - smoothstep(deep.y, deep.x, y) : 0.0; }`;

/** What gives light, small and smooth, for the halo around it. */
const GLOWS = `
  uniform sampler2D tC, tN, tD; uniform vec2 size; uniform float near, far; uniform mat4 toWorld;
  varying vec2 vUv;
  ${AIR}
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      vec2 p = vUv + (vec2(float(i % 4), float(i / 4)) - 1.5) / size;
      if (texture2D(tN, p).a < 0.0) sum += min(texture2D(tC, p).rgb, vec3(1.6));
    }
    float depth = texture2D(tD, vUv).x;
    vec4 world = toWorld * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); world /= world.w;
    float dist = far * near / (far - depth * (far - near));
    gl_FragColor = vec4(sum / 16.0 * (1.0 - 0.75 * farAir(dist)) * (1.0 - 0.9 * lowAir(world.y)), 1.0);
  }`;
const BLUR = `
  uniform sampler2D page; uniform vec2 way; varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0); float all = 0.0;
    for (int i = -10; i <= 10; i++) { float k = exp(-float(i * i) / 36.0); sum += texture2D(page, vUv + way * float(i)).rgb * k; all += k; }
    gl_FragColor = vec4(sum / all, 1.0);
  }`;

const MAP = `
  layout(location = 0) out vec4 oSunny;
  layout(location = 1) out vec4 oShade;
  layout(location = 2) out vec4 oDepth;
  uniform sampler2D tC, tN, tD, tL;
  uniform vec2 size; uniform float unit, near, far; uniform mat4 toWorld;
  uniform vec3 haze, dark, farInk, low; uniform sampler2D tGlow, tWide; uniform float halo;
  varying vec2 vUv;
  ${AIR}
  // One divided by the distance.
  float w(vec2 p) { return (far - texture(tD, p).x * (far - near)) / (far * near); }
  float h(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }
  float cloud(vec2 p) {
    vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(p), h(p + vec2(1, 0)), f.x), mix(h(p + vec2(0, 1)), h(p + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 px = 1.0 / size;
    vec4 c = texture(tC, vUv), n = texture(tN, vUv);
    float depth = texture(tD, vUv).x, wc = w(vUv), dist = 1.0 / wc, bare = step(0.9999, depth);
    vec4 world = toWorld * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); world /= world.w;
    // The pen is pressed harder here and there, and more for what is near.
    float press = (0.72 + 0.62 * cloud(world.xz * 0.028 + world.y * 0.05)) * clamp(1450.0 / dist, 0.5, 1.45) * unit;
    float thick = 0.0, thin = 0.0;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      vec2 dir = vec2(cos(a), sin(a)) * px;
      vec2 p = vUv + dir * press * 1.5, q = vUv + dir * press * 0.62;
      if (abs(texture(tC, p).a - c.a) > 0.0006) thick = 1.0;
      if (abs(texture(tC, q).a - c.a) < 0.0006) {
        vec4 nq = texture(tN, q);
        if (abs(abs(nq.a) - abs(n.a)) > 0.0006 || dot(nq.xyz * 2.0 - 1.0, n.xyz * 2.0 - 1.0) < 0.62) thin = 1.0;
        else if (abs(2.0 * wc - w(q) - w(vUv - dir * press * 0.62)) * dist * dist > 16.0) thin = 1.0;
      }
    }
    float away = farAir(dist), under = lowAir(world.y) * (1.0 - smoothstep(2600.0, 5600.0, dist));
    bool glows = n.a < 0.0;
    // A line beside a light is drawn on the other thing, so that thin tubes stay whole.
    if (glows) thick = thin = 0.0;
    vec3 shine = (texture(tGlow, vUv).rgb * 0.5 + texture(tWide, vUv).rgb * 0.75) * halo;
    vec3 pen = mix(dark, farInk, smoothstep(1300.0, 3000.0, dist));
    // Once as it is, and once as it looks in the shadow of something that moves.
    vec3 tones[2];
    tones[1] = c.rgb * vec3(0.44, 0.42, 0.74) + vec3(0.012, 0.01, 0.045);
    tones[0] = mix(tones[1], c.rgb * vec3(1.05, 1.02, 0.97), smoothstep(0.30, 0.36, texture(tL, vUv).r));
    if (glows) tones[0] = tones[1] = c.rgb;
    if (n.a > 1.5) tones[0] = tones[1] = c.rgb * vec3(1.05, 1.02, 0.97);
    for (int i = 0; i < 2; i++) {
      // A little warmer to the top left, as if painted over with a wide brush.
      vec3 col = tones[i] * mix(vec3(0.93, 0.95, 1.08), vec3(1.06, 1.03, 0.96), clamp(0.5 + (vUv.y - vUv.x) * 0.5, 0.0, 1.0));
      col = mix(col, haze, max(away * 0.62, smoothstep(air.y, air.y * 1.697, dist)));
      col = mix(col, low, under);
      pen = mix(pen, low * 0.55, under);
      col = mix(col, mix(pen, col * 0.4, 0.3), thin * (0.92 - away * 0.35));
      col = mix(col, pen, thick * (1.0 - away * 0.3) * (1.0 - under * 0.6));
      col += shine * (glows ? 0.35 : 1.0);
      tones[i] = sqrt(clamp(mix(col, haze, bare), 0.0, 1.0));
    }
    // Also what can flash, and where there is a line.
    oSunny = vec4(tones[0], glows ? 0.0 : 1.0);
    oShade = vec4(tones[1], 1.0 - max(thin, thick));
    oDepth = vec4(depth);
  }`;

const PLAYERS = `
  uniform sampler2D tSunny, tShade, tMap, tC, tN, tD, tL, tShadow;
  uniform vec2 size; uniform float unit, near, far, shadowSize; uniform mat4 toWorld, toShadow; uniform mat3 turn; uniform vec3 toSun, ink; uniform float flash;
  varying vec2 vUv;
  float w(float depth) { return (far - depth * (far - near)) / (far * near); }
  float open(vec2 p, float z) { return step(z, texture2D(tShadow, p).x); }
  // 1 in the light, 0 in the shadow of a row, a player or the ball.
  float sunAt(vec3 world) {
    vec4 s = toShadow * vec4(world, 1.0);
    if (any(lessThan(s.xyz, vec3(0.0))) || any(greaterThan(s.xyz, vec3(1.0)))) return 1.0;
    vec2 at = s.xy * shadowSize - 0.5, f = fract(at), p = (floor(at) + 0.5) / shadowSize;
    float e = 1.0 / shadowSize;
    return mix(mix(open(p, s.z), open(p + vec2(e, 0.0), s.z), f.x), mix(open(p + vec2(0.0, e), s.z), open(p + vec2(e, e), s.z), f.x), f.y);
  }
  void main() {
    float still = texture2D(tMap, vUv).x, moving = texture2D(tD, vUv).x;
    vec4 c = texture2D(tC, vUv), n4 = texture2D(tN, vUv);
    // A part of the arena, which may be in the map as well, at the same place.
    bool loose = moving < 1.0 && c.a > 3.9, same = loose && abs(moving - still) < 1e-6;
    bool play = moving < still || same;
    float depth = min(still, moving), wc = w(depth);
    float edge = 0.0, thin = 0.0;
    vec3 paint = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      // Where something in play is in front, its line is drawn on what is behind.
      vec2 e = vUv + vec2(cos(a), sin(a)) / size * unit * 1.9;
      vec4 ce = texture2D(tC, e);
      if (ce.a < 1.5) continue;
      float de = texture2D(tD, e).x;
      if (de < texture2D(tMap, e).x && (!play || (abs(ce.a - c.a) > 0.004 && w(de) > wc * 1.0015))) { edge = ce.a > 3.9 ? 2.0 : 1.0; paint = ce.rgb; }
      if (play && loose && ce.a > 3.9) {
        vec4 ne = texture2D(tN, vUv + (e - vUv) * 0.4);
        if (abs(abs(ne.a) - abs(n4.a)) > 0.0006 || dot(ne.xyz * 2.0 - 1.0, n4.xyz * 2.0 - 1.0) < 0.62) thin = 1.0;
      }
    }
    // As in the map, a line beside a light is drawn on the other thing.
    if (edge > 1.5 && play && loose && n4.a < 0.0) edge = 0.0;
    vec3 col;
    if (edge > 1.5) col = sqrt(ink);
    else if (edge > 0.5) col = sqrt(paint * vec3(0.075, 0.05, 0.12) + vec3(0.008, 0.006, 0.02));
    else {
      vec4 world = toWorld * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); world /= world.w;
      if (play) {
        // The top, the side and the shadow.
        vec3 n = normalize(turn * (n4.xyz * 2.0 - 1.0));
        float lit = smoothstep(0.30, 0.36, texture2D(tL, vUv).r * sunAt(world.xyz + n * 2.0 + toSun * 2.0));
        if (loose) {
          // As in the map.
          vec3 sunny = c.rgb * vec3(1.05, 1.02, 0.97), shade = c.rgb * vec3(0.44, 0.42, 0.74) + vec3(0.012, 0.01, 0.045);
          col = n4.a < 0.0 ? c.rgb : n4.a > 1.5 ? sunny : mix(shade, sunny, lit);
          col *= mix(vec3(0.93, 0.95, 1.08), vec3(1.06, 1.03, 0.96), clamp(0.5 + (vUv.y - vUv.x) * 0.5, 0.0, 1.0));
          col = mix(col, mix(ink, col * 0.4, 0.3), n4.a < 0.0 || same ? 0.0 : thin * 0.92);
          col = sqrt(min(col, vec3(1.0)));
          if (same) col = mix(texture2D(tSunny, vUv).rgb, col, texture2D(tShade, vUv).a);
        } else {
          col = mix(c.rgb * vec3(0.36, 0.31, 0.6) + vec3(0.008, 0.007, 0.03), c.rgb * vec3(0.86, 0.8, 0.86), lit);
          col = mix(col, min(c.rgb * 1.1 + 0.029, vec3(1.0)), smoothstep(0.74, 0.78, dot(n, toSun)) * lit);
          col = sqrt(col);
        }
      } else {
        float lit = smoothstep(0.3, 0.7, sunAt(world.xyz + toSun * 2.0));
        vec4 sunny = texture2D(tSunny, vUv);
        col = mix(texture2D(tShade, vUv).rgb, sunny.rgb, lit);
        // The map keeps the roots of its colours.
        if (sunny.a < 0.5) col = min(col * sqrt(flash), vec3(1.0));
      }
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

const COPY = `
  uniform sampler2D page, tMap, tD, tC; uniform bool seeBall; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(page, vUv).rgb;
    gl_FragColor = vec4(c * c, 1.0);
    #include <colorspace_fragment>
    // The outline of a hidden ball is only for walls, so it must not see the rows and the players.
    float still = texture2D(tMap, vUv).x, moving = texture2D(tD, vUv).x;
    gl_FragDepth = seeBall && moving < still && texture2D(tC, vUv).a < 3.9 ? 1.0 : min(still, moving);
  }`;

/** The most pixels to draw. Lines are smooth because they are drawn finer than the screen, if it is not too large. */
const MOST_PIXELS = 3840 * 2160;
/** How much finer than the screen, from the best look to the fastest. A slow computer goes down step by step. */
const FINER = [2, 1.5, 1.25];
/** Slower than this, in ms for a frame, is a step down. The usual one of so many frames counts, not a single hitch. */
const SLOW_MS = 19;
const FRAMES_TO_JUDGE = 60;
/** With this light, the edge of the shadow on a round thing is where LINES expects it. */
const SUN = 3;

/** Half the size of the shadows of what moves, in mm, which reaches over all rows and their grips. */
const SHADOW_BOX = [1100, 900] as const;
const SHADOW_PIXELS = 2048;

const target = (count: number, type: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter, depthBuffer = true) =>
  new THREE.WebGLRenderTarget(1, 1, { count, type, minFilter: filter, magFilter: filter, depthBuffer });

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
  private readonly drawPlayers: THREE.ShaderMaterial;
  /** The step in FINER, and how long the last frames took. */
  private step = 0;
  private lastDraw = 0;
  private frameTimes: number[] = [];
  private readonly copy: THREE.ShaderMaterial;
  /** What the kept map looks like, and from where. */
  private kept = '';
  private readonly keptView = new THREE.Matrix4();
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
    this.drawPlayers = new THREE.ShaderMaterial({
      ...screen, fragmentShader: PLAYERS,
      uniforms: {
        ...view, tSunny, tShade, tMap, tC, tN, tD, tL, tShadow: { value: this.shadow.depthTexture }, shadowSize: { value: SHADOW_PIXELS },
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

  /** Goes a step down if the last frames were slow. */
  private judgeSpeed(): void {
    const now = performance.now();
    const took = now - this.lastDraw;
    this.lastDraw = now;
    // A hidden tab stands still, which says nothing about the computer.
    if (took > 250 || this.step === FINER.length - 1) return;
    this.frameTimes.push(took);
    if (this.frameTimes.length < FRAMES_TO_JUDGE) return;
    const usual = this.frameTimes.sort((a, b) => a - b)[FRAMES_TO_JUDGE / 2];
    this.frameTimes = [];
    if (usual > SLOW_MS) this.step++;
  }

  private resize(): [number, number] {
    const { width, height } = this.renderer.domElement;
    const finer = Math.min(FINER[this.step], Math.max(1, Math.sqrt(MOST_PIXELS / (width * height))));
    const [w, h] = [Math.round(width * finer), Math.round(height * finer)];
    if (this.page.width !== w || this.page.height !== h) {
      for (const t of [this.colors, this.light, this.map, this.page]) t.setSize(w, h);
      for (const t of this.glow) t.setSize(w >> 2, h >> 2);
      for (const t of this.wide) t.setSize(w >> 4, h >> 4);
      this.kept = '';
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

  /**
   * `look` tells one state of the map from another. The map is drawn again when it changes, or the camera moves.
   * `seeBall` draws the outline of a hidden ball through walls, but not through rows and players.
   */
  draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight, look: string, seeBall: boolean): void {
    const { renderer, sunEye } = this;
    this.judgeSpeed();
    const [w, h] = this.resize();
    const strength = sun.intensity;
    const color = sun.color.clone();
    const others = scene.children.filter((o) => o instanceof THREE.Light && o !== sun && o.visible);
    for (const light of others) light.visible = false;
    sun.intensity = SUN;
    sun.color.set(0xffffff);
    renderer.setClearColor(0xffffff, 0);

    const u = this.drawPlayers.uniforms;
    u.size.value.set(w, h);
    this.drawMap.uniforms.unit.value = u.unit.value = Math.max(1, Math.min(h / 810, w / 1240));
    for (const { uniforms } of [this.drawMap, this.drawPlayers]) [uniforms.near.value, uniforms.far.value] = [camera.near, camera.far];
    const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (look !== this.kept || !view.equals(this.keptView)) {
      this.kept = look;
      this.keptView.copy(view);
      // It throws its shadows once, and so do the cards.
      renderer.shadowMap.autoUpdate = true;
      this.drawParts(scene, camera, 0, CARDS, [0]);
      u.toWorld.value.copy(view).invert();
      if (this.drawMap.uniforms.halo.value) this.drawHalo();
      this.print(this.drawMap, this.map);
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
    u.toSun.value.copy(sun.position).normalize();
    this.print(this.drawPlayers, this.page);
    this.copy.uniforms.seeBall.value = seeBall;
    this.print(this.copy, null);

    // The cards, the numbers of the rows and the outline of the ball.
    for (const light of others) light.visible = true;
    sun.intensity = strength;
    sun.color.copy(color);
    camera.layers.set(CARDS);
    camera.layers.enable(MARKS);
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = true;
    camera.layers.enableAll();
    renderer.shadowMap.autoUpdate = true;
  }
}
