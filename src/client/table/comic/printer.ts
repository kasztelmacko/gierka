import * as THREE from 'three';
import { INK, spread } from './ink-scenery.ts';

// Draws the scene like a comic. First come the plain colours, with the number of the thing and of the
// part in each pixel, and the light and the shadows on white. From those, one last step makes ink lines
// between things, two flat tones of light and a pale distance. The rows, the players and the ball have
// a thin line in a dark shade of their own colour instead, and three tones.

/** Numbers of what moves in play. Those of the scenery are below 2. */
export const PLAY = 2;

/** Layers of what is drawn on top, as in the other arenas: the cards on the pitch, which throw a shadow, and marks. */
export const CARDS = 1;
export const MARKS = 2;

const VERTEX = `
  uniform vec2 own; uniform mat3 uvTurn;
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
  uniform sampler2D map; uniform vec3 paint;
  varying vec2 vUv; varying vec2 vId; varying vec3 vN; varying vec3 vC;
  void main() {
    vec3 c = vC * paint;
    #ifdef PICTURE
      c *= texture(map, vUv).rgb;
    #endif
    oColor = vec4(c, vId.x);
    oNormal = vec4(normalize(vN) * 0.5 + 0.5, vId.y);
  }`;

const SCREEN = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const LINES = `
  uniform sampler2D tC, tN, tD, tL;
  uniform vec2 size; uniform float unit, near, far; uniform mat4 toWorld; uniform mat3 turn; uniform vec3 toSun;
  uniform vec3 haze, dark, farInk;
  varying vec2 vUv;
  // One divided by the distance.
  float w(vec2 p) { return (far - texture2D(tD, p).x * (far - near)) / (far * near); }
  float h(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }
  float cloud(vec2 p) {
    vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(p), h(p + vec2(1, 0)), f.x), mix(h(p + vec2(0, 1)), h(p + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 px = 1.0 / size;
    vec4 c = texture2D(tC, vUv), n = texture2D(tN, vUv);
    float depth = texture2D(tD, vUv).x, wc = w(vUv), dist = 1.0 / wc, bare = step(0.9999, depth);
    vec4 world = toWorld * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); world /= world.w;
    // The pen is pressed harder here and there, and more for what is near.
    float press = (0.72 + 0.62 * cloud(world.xz * 0.028 + world.y * 0.05)) * clamp(1450.0 / dist, 0.5, 1.45) * unit;
    bool play = c.a > 1.5;
    float thick = 0.0, thin = 0.0, edge = 0.0;
    vec3 paint = c.rgb;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      vec2 dir = vec2(cos(a), sin(a)) * px;
      // Where something in play is in front, its line is drawn on what is behind.
      vec2 e = vUv + dir * unit * 1.9;
      vec4 ce = texture2D(tC, e);
      if (ce.a > 1.5 && (!play || (abs(ce.a - c.a) > 0.004 && w(e) > wc * 1.0015))) { edge = 1.0; paint = ce.rgb; }
      if (play) continue;
      vec2 p = vUv + dir * press * 1.5, q = vUv + dir * press * 0.62;
      vec4 cp = texture2D(tC, p), cq = texture2D(tC, q);
      if (cp.a > 1.5 || cq.a > 1.5) continue;
      if (abs(cp.a - c.a) > 0.0006) thick = 1.0;
      if (abs(cq.a - c.a) < 0.0006) {
        vec4 nq = texture2D(tN, q);
        if (abs(nq.a - n.a) > 0.0006 || dot(nq.xyz * 2.0 - 1.0, n.xyz * 2.0 - 1.0) < 0.62) thin = 1.0;
        else if (abs(2.0 * wc - w(q) - w(vUv - dir * press * 0.62)) * dist * dist > 16.0) thin = 1.0;
      }
    }
    float light = texture2D(tL, vUv).r, lit = smoothstep(0.30, 0.36, light);
    float away = smoothstep(1500.0, 3300.0, dist);
    vec3 col = mix(c.rgb * vec3(0.44, 0.42, 0.74) + vec3(0.012, 0.01, 0.045), c.rgb * vec3(1.05, 1.02, 0.97), lit);
    // A little warmer to the top left, as if painted over with a wide brush.
    col *= mix(vec3(0.93, 0.95, 1.08), vec3(1.06, 1.03, 0.96), clamp(0.5 + (vUv.y - vUv.x) * 0.5, 0.0, 1.0));
    col = mix(col, haze, away * 0.62);
    vec3 pen = mix(dark, farInk, smoothstep(1300.0, 3000.0, dist));
    col = mix(col, mix(pen, col * 0.4, 0.3), thin * (0.92 - away * 0.35));
    col = mix(col, pen, thick * (1.0 - away * 0.3));
    col = mix(col, haze, bare);
    if (play) {
      // The top, the side and the shadow.
      float top = smoothstep(0.74, 0.78, dot(normalize(turn * (n.xyz * 2.0 - 1.0)), toSun)) * lit;
      col = mix(c.rgb * vec3(0.36, 0.31, 0.6) + vec3(0.008, 0.007, 0.03), c.rgb * vec3(0.86, 0.8, 0.86), lit);
      col = mix(col, min(c.rgb * 1.1 + 0.029, vec3(1.0)), top);
    }
    if (edge > 0.5) col = paint * vec3(0.075, 0.05, 0.12) + vec3(0.008, 0.006, 0.02);
    gl_FragColor = vec4(col, 1.0);
  }`;

const COPY = `
  uniform sampler2D page, tC, tD; uniform bool seeBall; varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(page, vUv).rgb, 1.0);
    #include <colorspace_fragment>
    // The outline of a hidden ball is only for walls, so it must not see the rows and the players.
    gl_FragDepth = seeBall && texture2D(tC, vUv).a > 1.5 ? 1.0 : texture2D(tD, vUv).x;
  }`;

/** The most pixels to draw. Lines are smooth because they are drawn finer than the screen, if it is not too large. */
const MOST_PIXELS = 3840 * 2160;
/** With this light, the edge of the shadow on a round thing is where LINES expects it. */
const SUN = 3;

const target = (count: number, filter: THREE.MagnificationTextureFilter, depthBuffer = true) =>
  new THREE.WebGLRenderTarget(1, 1, { count, type: THREE.HalfFloatType, minFilter: filter, magFilter: filter, depthBuffer });

export class ComicPrinter {
  private readonly plain = new WeakMap<THREE.Material, THREE.ShaderMaterial>();
  private readonly colors = target(2, THREE.NearestFilter);
  private readonly light = target(1, THREE.LinearFilter);
  private readonly page = target(1, THREE.LinearFilter, false);
  private readonly white = new THREE.MeshLambertMaterial();
  private readonly paper = new THREE.Scene();
  private readonly sheet: THREE.Mesh;
  private readonly eye = new THREE.OrthographicCamera();
  private readonly lines: THREE.ShaderMaterial;
  private readonly copy: THREE.ShaderMaterial;
  private count = 0;

  /** `play` has a number from PLAY on for each material of what moves. What has the same one has no line in between. */
  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly play: ReadonlyMap<THREE.Material, number>,
    haze: string,
    farInk: string,
  ) {
    this.colors.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    const [tC, tN] = this.colors.textures;
    const tD = this.colors.depthTexture;
    this.lines = new THREE.ShaderMaterial({
      uniforms: {
        tC: { value: tC }, tN: { value: tN }, tD: { value: tD }, tL: { value: this.light.texture },
        size: { value: new THREE.Vector2() }, unit: { value: 1 }, near: { value: 1 }, far: { value: 2 },
        toWorld: { value: new THREE.Matrix4() }, turn: { value: new THREE.Matrix3() }, toSun: { value: new THREE.Vector3() },
        haze: { value: new THREE.Color(haze) }, dark: { value: new THREE.Color(INK) }, farInk: { value: new THREE.Color(farInk) },
      },
      vertexShader: SCREEN, fragmentShader: LINES, depthTest: false, depthWrite: false,
    });
    this.copy = new THREE.ShaderMaterial({
      uniforms: { page: { value: this.page.texture }, tC: { value: tC }, tD: { value: tD }, seeBall: { value: false } },
      vertexShader: SCREEN, fragmentShader: COPY, depthFunc: THREE.AlwaysDepth,
    });
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.lines);
    this.sheet.frustumCulled = false;
    this.paper.add(this.sheet);
  }

  /** The material that shows only the colour of another one. */
  private plainOf(mesh: THREE.Mesh, material: THREE.Material): THREE.ShaderMaterial {
    let plain = this.plain.get(material);
    if (plain) return plain;
    const { color, map, vertexColors } = material as THREE.MeshLambertMaterial;
    const id = spread(++this.count);
    const parts = mesh.geometry.hasAttribute('ids');
    plain = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, glslVersion: THREE.GLSL3, vertexColors, side: material.side,
      defines: { ...(map ? { PICTURE: 1 } : {}), ...(parts ? { PARTS: 1 } : {}) },
      uniforms: {
        map: { value: map }, paint: { value: color }, uvTurn: { value: map?.matrix ?? new THREE.Matrix3() },
        own: { value: new THREE.Vector2(this.play.get(material) ?? 0.05 + 0.95 * id, id) },
      },
    });
    this.plain.set(material, plain);
    return plain;
  }

  private resize(): [number, number] {
    const { width, height } = this.renderer.domElement;
    const finer = Math.min(2, Math.max(1, Math.sqrt(MOST_PIXELS / (width * height))));
    const [w, h] = [Math.round(width * finer), Math.round(height * finer)];
    if (this.page.width !== w || this.page.height !== h) for (const t of [this.colors, this.light, this.page]) t.setSize(w, h);
    return [w, h];
  }

  /** `seeBall` draws the outline of a hidden ball through walls, but not through rows and players. */
  draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight, seeBall: boolean): void {
    const { renderer } = this;
    const [w, h] = this.resize();
    const { background, fog } = scene;
    const strength = sun.intensity;
    const color = sun.color.clone();
    scene.background = scene.fog = null;

    // The light of the sun, and all shadows.
    const others = scene.children.filter((o) => o instanceof THREE.Light && o !== sun && o.visible);
    for (const light of others) light.visible = false;
    sun.intensity = SUN;
    sun.color.set(0xffffff);
    renderer.setClearColor(0xffffff, 0);
    renderer.setRenderTarget(this.light);
    scene.overrideMaterial = this.white;
    camera.layers.disable(MARKS);
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    for (const light of others) light.visible = true;
    sun.intensity = strength;
    sun.color.copy(color);

    // The colours and the numbers.
    renderer.shadowMap.autoUpdate = false;
    camera.layers.set(0);
    const meshes: [THREE.Mesh, THREE.Material][] = [];
    scene.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && o.layers.test(camera.layers)) meshes.push([o, o.material]);
    });
    for (const [mesh, material] of meshes) mesh.material = this.plainOf(mesh, material);
    renderer.setRenderTarget(this.colors);
    renderer.render(scene, camera);
    for (const [mesh, material] of meshes) mesh.material = material;

    const u = this.lines.uniforms;
    u.size.value.set(w, h);
    u.unit.value = Math.max(1, Math.min(h / 810, w / 1240));
    [u.near.value, u.far.value] = [camera.near, camera.far];
    u.toWorld.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    u.turn.value.setFromMatrix4(camera.matrixWorld);
    u.toSun.value.copy(sun.position).normalize();
    this.sheet.material = this.lines;
    renderer.setRenderTarget(this.page);
    renderer.render(this.paper, this.eye);
    this.copy.uniforms.seeBall.value = seeBall;
    this.sheet.material = this.copy;
    renderer.setRenderTarget(null);
    renderer.render(this.paper, this.eye);

    // The cards, the numbers of the rows and the outline of the ball.
    camera.layers.enable(CARDS);
    camera.layers.enable(MARKS);
    camera.layers.disable(0);
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = true;
    camera.layers.enable(0);
    renderer.shadowMap.autoUpdate = true;
    scene.background = background;
    scene.fog = fog;
  }
}
