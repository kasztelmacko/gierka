import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, patch, pitchPaint, randomFrom, Scenery, WALL_ORDER } from './scenery.ts';

// Cyberpunk. The pitch is on a roof between two higher skyscrapers, over a city that fades into fog. Low blocks
// hold the rows, with their neon signs on the outside, away from the pitch. The goals are the entrances of the
// two skyscrapers, with the score over the door. After a goal light climbs the tower floor by floor, the signs
// get brighter and a hologram of a ball turns in front of it.

const STEEL = '#39425a';
const STEEL_DARK = '#2a3146';
const STEEL_LIGHT = '#566180';
const BLOCK = '#3b4460';
const PODIUM = '#38395a';
const EDGE = '#6b6a90';
const GLASS = '#222845';
const WARM = ['#ffd9a0', '#ffe6bd', '#f7c98c'];
/** The signs keep clear of the orange and cyan of the rows in hand. */
const ROSE = '#ff6f8f';
const MINT = '#7fe3b8';
const LILAC = '#c9a6ff';
const GATE_FLOOR = '#3a2f4a';
const GATE_BACK = '#251f35';
const LIT = new THREE.Color('#ffc4dc');
const LAMP = 1500;
/** How bright the signs and windows are during play. */
const QUIET = 0.72;

/** The skyscraper over a goal: how far its front is from the middle, half of its width, and its floors. */
const FRONT = 700;
const HALF = 118;
const DEEP = 136;
const ROOF = 126;
const LEVELS = [ROOF, 186, 256, 326, 400, 480];

/** The roof reaches this far from the middle, and the skyscrapers go on from there. */
const ROOF_X = 650;
const ROOF_Z = 418;
/** Where the fog starts to hide what is below, and where nothing can be seen any more. */
const FOG_TOP = 40;
const FOG_FLOOR = -900;
const FOG = '#4a5078';
const SKY = '#262c4a';
/** How far from the middle the city starts to fade into the sky, and where it is gone. */
const NEAR = 1500;
const FAR = 3300;

/** Lets a material fade into the fog below, and into the sky far away. */
function misty<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fogBelow = { value: new THREE.Color(FOG) };
    shader.uniforms.skyBehind = { value: new THREE.Color(SKY) };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vPlace;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 fogBelow;\nuniform vec3 skyBehind;\nvarying vec3 vPlace;\nvoid main() {')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor.rgb = mix(fogBelow, gl_FragColor.rgb, smoothstep(${FOG_FLOOR.toFixed(1)}, ${FOG_TOP.toFixed(1)}, vPlace.y));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, skyBehind, smoothstep(${NEAR.toFixed(1)}, ${FAR.toFixed(1)}, length(vPlace.xz)));`);
  };
  return material;
}

/** A flat layer of fog, painted on a canvas with the middle of the pitch at 0, 0. */
function fogLayer(y: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Mesh {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.scale(size / (2 * FAR), size / (2 * FAR));
  g.translate(FAR, FAR);
  draw(g);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * FAR, 2 * FAR), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

/** One side of a glass tower: its middle, the way it looks (0 for +z), its width, and its foot and top. */
type Face = { x: number; z: number; turn: number; w: number; from: number; to: number; shade: number };

/** The size of the picture of lit offices, which repeats over every tower. */
const OFFICES = 256;

/** Glass at night: thin floors, and windows that are mostly dark, lit in short runs. */
function offices(next: () => number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = OFFICES * 4;
  const g = canvas.getContext('2d')!;
  g.scale(4, 4);
  g.fillStyle = '#2c3560';
  g.fillRect(0, 0, OFFICES, OFFICES);
  for (let y = 0; y < OFFICES; y += 16) {
    let left = 0;
    let color = '';
    for (let x = 0; x < OFFICES; x += 8) {
      if (left-- <= 0) {
        left = Math.floor(next() * 5);
        const kind = next();
        color = kind < 0.6 ? '' : kind < 0.76 ? '#ffd9a0' : kind < 0.88 ? '#a9b8f0' : '#e79ac0';
      }
      g.globalAlpha = color ? 0.55 + 0.45 * next() : 0.25 + 0.5 * next();
      g.fillStyle = color || '#3a4576';
      g.fillRect(x + 0.7, y + 3, 6.6, 10.5);
    }
    g.globalAlpha = 1;
    g.fillStyle = '#1c2140';
    g.fillRect(0, y, OFFICES, 1.6);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

/** Draws these sides of towers in one piece. */
function glassMesh(faces: readonly Face[], map: THREE.Texture) {
  const [position, uv, color]: number[][] = [[], [], []];
  for (const { x, z, turn, w, from, to, shade } of faces) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    // Whole windows, and another part of the picture on every side.
    const first = Math.round((x * 3 + z * 7 + turn * 40) / 8) * 8;
    for (const [side, y] of [[-1, from], [1, from], [1, to], [-1, from], [1, to], [-1, to]]) {
      position.push(x + (side * w * cos) / 2, y, z - (side * w * sin) / 2);
      uv.push((first + (side * w) / 2) / OFFICES, y / OFFICES);
      color.push(shade, shade, shade);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return new THREE.Mesh(shape, misty(new THREE.MeshBasicMaterial({ map, vertexColors: true })));
}

/** Windows below the roof are darker, so that the rows in front of them stay easy to see. */
const BELOW = 0.5;

/** The four sides of a tower. */
const sides = (x: number, z: number, w: number, d: number, from: number, to: number, light = 1): Face[] =>
  [0, 1, 2, 3].map((k) => {
    const turn = (k * Math.PI) / 2;
    const out = (k % 2 ? w : d) / 2 + 0.6;
    return { x: x + out * Math.sin(turn), z: z + out * Math.cos(turn), turn, w: k % 2 ? d : w, from, to, shade: light * (k % 2 ? 1 : 0.8) };
  });

/** A block whose sides lean in, with its foot and its top given as [x0, x1, half of z, y]. */
function leaning(foot: number[], top: number[]): THREE.BufferGeometry {
  const ring = ([x0, x1, z, y]: number[]) => [[x0, y, -z], [x1, y, -z], [x1, y, z], [x0, y, z]];
  const [a, b] = [ring(foot), ring(top)];
  const position: number[] = [];
  const quad = (...p: number[][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) position.push(...p[i]);
  };
  for (let i = 0; i < 4; i++) {
    const k = (i + 1) % 4;
    quad(a[k], a[i], b[i], b[k]);
  }
  quad(b[3], b[2], b[1], b[0]);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.computeVertexNormals();
  return shape;
}

function build() {
  const root = new THREE.Group();
  const { next, pick, span } = randomFrom(2019);
  const wall = new Scenery();
  const city = new Scenery();
  const signs = new Scenery();
  /** What is too high to throw a shadow on the pitch. */
  const high = new Scenery();
  const map = offices(randomFrom(77).next);
  const plain = new THREE.BoxGeometry(1, 1, 1);
  const round = new THREE.CylinderGeometry(1, 1, 1, 20);
  const ball = new THREE.SphereGeometry(1, 20, 14);
  const circle = new THREE.Shape().absarc(0, 0, 46, 0, Math.PI * 2, false);
  circle.holes.push(new THREE.Path().absarc(0, 0, 41, 0, Math.PI * 2, true));
  const hoop = new THREE.ExtrudeGeometry(circle, { depth: 2, bevelEnabled: false, curveSegments: 40 });

  // The roof, and the building under it.
  wall.add(plain, '#3d465e', 0, -11.5, 0, { size: [ROOF_X * 2, 20, ROOF_Z * 2] });
  for (const s of [1, -1]) wall.box(ROOF_X * 2, 14, 8, 0, -4, s * (ROOF_Z - 2), STEEL_LIGHT);
  const glass: Face[] = sides(0, 0, ROOF_X * 2, ROOF_Z * 2, FOG_FLOOR, -14, BELOW);

  /**
   * A made-up letter of neon tubes on an upright board. The board's middle is at x, y, z and it looks
   * towards the angle `turn`, 0 for +z.
   */
  const letter = (x: number, y: number, z: number, turn: number, size: number, color: string) => {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const tube = (u: number, v: number, w: number, h: number) =>
      signs.add(plain, color, x + u * size * cos, y + v * size, z - u * size * sin, { ry: turn, size: [w * size, h * size, 2] });
    const t = 0.13;
    const rows = [0.42, 0, -0.42].filter(() => next() < 0.8);
    for (const v of rows.length > 1 ? rows : [0.42, -0.42]) tube(0, v, 0.86, t);
    for (const u of pick([[0], [-0.37, 0.37], [-0.37], [0.37, 0]])) tube(u, 0, t, 0.97);
    if (next() < 0.5) tube(pick([-0.2, 0.2]), pick([-0.2, 0.2]), t, 0.3);
  };

  // The long walls: low blocks seen from above, with what stands on roofs, and shops on the outside.
  const posts = [-614, ...RODS.map(({ x }) => x), 614];
  const colors = [ROSE, MINT, LILAC];
  for (const s of [1, -1]) {
    const out = s > 0 ? 0 : Math.PI;
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, b] = [posts[i] + 17, posts[i + 1] - 17];
      const [mid, w] = [(a + b) / 2, b - a];
      wall.box(w + 4, 86, 34, mid, 43, s * 358, i % 2 ? STEEL : BLOCK);
      wall.box(w + 4, 7, 6, mid, 89, s * 344, STEEL_LIGHT);
      wall.box(w + 4, 7, 6, mid, 89, s * 372, STEEL_LIGHT);
      // Panels on the side of the pitch, without any light.
      for (let k = 1; k < 4; k++) wall.box(2.5, 70, 2, a + (w * k) / 4, 44, s * 340.6, STEEL_DARK);
      if (w > 90) {
        if (i % 2) {
          wall.box(34, 13, 18, mid - 22, 92, s * 358, STEEL_LIGHT);
          for (const q of [-30, -14]) wall.add(round, STEEL_DARK, mid + q, 99, s * 358, { size: [6.5, 1.6, 6.5] });
        } else {
          for (const q of [-5, 5]) wall.add(round, STEEL_LIGHT, mid, 90, s * 358 + q, { rz: Math.PI / 2, size: [3, w - 8, 3] });
        }
        // Every other block has a sign, the rest a machine on the roof behind it.
        if (i % 2) {
          wall.box(84, 34, 5, mid, 58, s * 377, STEEL_DARK);
          const color = colors[((i - 1) / 2 + (s > 0 ? 0 : 1)) % 3];
          for (const q of [-1, 0, 1]) letter(mid + q * 26, 58, s * 380.5, out, 21, color);
        } else {
          wall.box(78, 40, 26, mid, 19, s * 396, STEEL_LIGHT);
          for (const q of [-19, 19]) wall.add(round, STEEL_DARK, mid + q, 39.5, s * 396, { size: [10.5, 1.6, 10.5] });
        }
      }
    }
    for (const { x } of RODS) {
      wall.box(38, 98, 40, x, 49, s * 358, STEEL_DARK);
      wall.box(42, 7, 44, x, 99, s * 358, STEEL_LIGHT);
      for (const q of [1, -1]) wall.add(round, STEEL_LIGHT, x, 77, s * 358 + q * 21, { rx: Math.PI / 2, size: [14, 4, 14] });
    }
  }

  /** Upright neon tubes on the corners of a tower. */
  const corners = (x: number, z: number, w: number, d: number, from: number, to: number, color: string) => {
    for (const a of [1, -1]) {
      for (const b of [1, -1]) {
        const [cx, cz] = [x + (a * w) / 2, z + (b * d) / 2];
        high.box(7, to - from, 7, cx, (from + to) / 2, cz, GLASS);
        signs.add(round, color, cx + a * 3.6, (from + to) / 2, cz + b * 3.6, { size: [1.7, to - from, 1.7] });
      }
    }
  };
  /** A neon tube around a tower. */
  const ring = (x: number, z: number, w: number, d: number, y: number, color: string) => {
    for (const s of [1, -1]) {
      signs.add(plain, color, x, y, z + s * (d / 2 + 3), { size: [w + 8, 3, 3] });
      signs.add(plain, color, x + s * (w / 2 + 3), y, z, { size: [3, 3, d + 8] });
    }
  };
  /** The top of a tower: a lower glass storey, a leaning crown and a mast. */
  const crown = (x: number, z: number, w: number, d: number, y: number, color: string) => {
    high.box(w + 10, 8, d + 10, x, y + 2, z, STEEL_LIGHT);
    high.add(leaning([-w * 0.4, w * 0.4, d * 0.4, 0], [-w * 0.3, w * 0.12, d * 0.24, 52]), STEEL, x, y + 4, z);
    ring(x, z, w * 0.8, d * 0.8, y + 9, color);
    high.add(round, STEEL_LIGHT, x - w * 0.09, y + 96, z, { size: [2.4, 90, 2.4] });
    signs.add(ball, ROSE, x - w * 0.09, y + 143, z, { size: [5, 5, 5] });
  };

  // The skyscrapers over the goals. Their floors light up one after another.
  const towers = [1, -1].map((end) => {
    const at = (x: number) => end * x;
    for (const s of [1, -1]) {
      // The wall beside the tower, and the post in the corner.
      const [near, far] = [170, 342];
      wall.box(34, 86, far - near, at(618), 43, (s * (near + far)) / 2, STEEL);
      for (const x of [604, 632]) wall.box(6, 7, far - near, at(x), 89, (s * (near + far)) / 2, STEEL_LIGHT);
      for (const z of [215, 255, 295]) wall.box(2, 70, 2.5, at(600.6), 44, s * z, STEEL_DARK);
      wall.box(44, 104, 44, at(618), 52, s * 358, STEEL_DARK);
      wall.box(48, 7, 48, at(618), 105, s * 358, STEEL_LIGHT);
      // Beside the gate.
      wall.box(238, ROOF - 6, 74, at(721), (ROOF - 6) / 2, s * 139, PODIUM);
      wall.box(8, 104, 12, at(602), 52, s * 110, EDGE);
      signs.add(plain, ROSE, at(597.2), 48, s * 110, { size: [2, 88, 4] });
      for (const z of [128, 142, 156]) wall.box(4, 100, 3, at(601.5), 56, s * z, EDGE);
    }
    wall.box(200, 24, 210, at(716), ROOF - 18, 0, PODIUM);
    wall.box(20, 98, 206, at(701), 49, 0, PODIUM);
    wall.box(16, ROOF - 6, 210, at(832), (ROOF - 6) / 2, 0, PODIUM);
    signs.add(plain, ROSE, at(597.2), 101, 0, { size: [2, 4, 224] });
    // The flat roof over the door, where the score is.
    wall.box(256, 9, 366, at(716), ROOF - 4, 0, EDGE);
    wall.box(244, 3, 354, at(716), ROOF + 0.5, 0, GLASS);

    const [middle, top] = [at(FRONT + DEEP / 2), LEVELS[LEVELS.length - 1]];
    high.box(DEEP, top - ROOF, HALF * 2, middle, (top + ROOF) / 2, 0, GLASS);
    const rows = LEVELS.slice(1).map((to, i) => {
      const mesh = glassMesh(sides(middle, 0, DEEP, HALF * 2, LEVELS[i], to), map);
      root.add(mesh);
      return mesh.material;
    });
    const tint = end > 0 ? MINT : LILAC;
    // The skyscraper goes on down into the fog.
    const [from, wide] = [ROOF_X + 1, 846 - ROOF_X];
    glass.push(...sides(at(from + wide / 2), 0, wide, 364, FOG_FLOOR, 2, BELOW));
    for (const s of [1, -1]) signs.add(round, tint, at(847), (FOG_FLOOR + ROOF) / 2, s * 183, { size: [2.4, ROOF - FOG_FLOOR, 2.4] });
    corners(middle, 0, DEEP, HALF * 2, ROOF, top, ROSE);
    ring(middle, 0, DEEP, HALF * 2, LEVELS[2], tint);
    ring(middle, 0, DEEP, HALF * 2, LEVELS[4], tint);
    crown(middle, 0, DEEP, HALF * 2, top, tint);
    // Signs up the front: a big neon sun between two columns of letters.
    const face = (-end * Math.PI) / 2;
    const front = at(FRONT - 4);
    high.box(6, 104, 112, front, 306, 0, GLASS);
    signs.add(hoop, ROSE, at(FRONT - 9), 306, 0, { ry: Math.PI / 2 });
    [[-24, 3.5], [-13, 5], [0, 6.5], [15, 8]].forEach(([y, h]) => {
      signs.add(plain, WARM[0], at(FRONT - 9), 306 + y, 0, { size: [2, h, 2 * Math.sqrt(33 * 33 - y * y)] });
    });
    for (const s of [1, -1]) {
      high.box(8, 178, 38, front, 270, s * 89, STEEL_DARK);
      for (let i = 0; i < 4; i++) letter(at(FRONT - 9.5), 204 + i * 44, s * 89, face, 29, s > 0 ? tint : ROSE);
    }

    const floor = glowing(92, 204);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(at(647), 0.5, 0);
    const back = glowing(206, 94);
    back.rotation.y = (-end * Math.PI) / 2;
    back.position.set(at(690.5), 47, 0);
    const light = new THREE.PointLight('#ff9fbe', LAMP, 440, 2);
    light.position.set(at(555), 150, 0);

    // The hologram: a ball of light lines, only there after a goal.
    const holo = new THREE.Group();
    const lines = new THREE.MeshBasicMaterial({ color: '#ffd3e4', wireframe: true, transparent: true, depthWrite: false });
    const haze = new THREE.MeshBasicMaterial({ color: '#ff8fb4', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const net = new THREE.Mesh(new THREE.IcosahedronGeometry(52, 2), lines);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(50, 22, 56, 28, 1, true), haze);
    beam.position.y = -44;
    holo.add(net, new THREE.Mesh(new THREE.SphereGeometry(50, 28, 18), haze), beam);
    holo.position.set(at(634), 262, 0);
    holo.visible = false;
    root.add(floor, back, light, holo);
    return { end, floor, back, light, rows, holo, net, lines, haze };
  });

  // Neon signs down the long sides of the building.
  for (const s of [1, -1]) {
    [-450, 0, 450].forEach((x, k) => {
      high.box(56, 250, 5, x, -160, s * (ROOF_Z + 3), STEEL_DARK);
      for (let i = 0; i < 4; i++) letter(x, -70 - i * 60, s * (ROOF_Z + 7), s > 0 ? 0 : Math.PI, 40, colors[(k + (s > 0 ? 1 : 2)) % 3]);
    });
  }

  // The city below: roofs at many depths, and a few towers on the horizon.
  const step = 340;
  for (let i = -8; i <= 8; i++) {
    for (let k = -8; k <= 8; k++) {
      const [x, z] = [i * step + span(-50, 50), k * step + span(-50, 50)];
      const [w, d] = [span(150, 230), span(150, 230)];
      const away = Math.hypot(x, z);
      if (away > FAR || (Math.abs(x) < 860 + w / 2 && Math.abs(z) < ROOF_Z + 60 + d / 2)) continue;
      const top = away > 1900 && next() < 0.3 ? span(-100, 260) : -span(away < 1400 ? 400 : 240, 760);
      const color = pick(colors);
      glass.push(...sides(x, z, w, d, FOG_FLOOR, top, BELOW));
      high.add(plain, STEEL, x, top, z, { size: [w + 8, 8, d + 8] });
      high.add(plain, STEEL_LIGHT, x + w * 0.14, top + 14, z - d * 0.12, { size: [w * 0.4, 24, d * 0.36] });
      high.add(round, STEEL_DARK, x - w * 0.24, top + 10, z + d * 0.22, { size: [w * 0.12, 14, w * 0.12] });
      if (next() < 0.4) ring(x, z, w + 4, d + 4, top - 4, color);
      if (next() < 0.2) {
        for (let n = 0; n < 3; n++) letter(x + (n - 1) * 46, top - 50, z + d / 2 + 3, 0, 36, color);
      }
    }
  }

  // The fog: a floor with the glow of the streets under it, and thinner layers between the roofs.
  const glows = ['255,111,143', '127,227,184', '201,166,255', '255,205,150'];
  const floorOfFog = fogLayer(FOG_FLOOR, (g) => {
    g.fillStyle = FOG;
    g.fillRect(-FAR, -FAR, 2 * FAR, 2 * FAR);
    for (let i = 0; i < 70; i++) patch(g, span(-2000, 2000), span(-2000, 2000), span(200, 460), pick(glows), 0.22);
    const fade = g.createRadialGradient(0, 0, NEAR, 0, 0, FAR);
    fade.addColorStop(0, `${SKY}00`);
    fade.addColorStop(0.5, `${SKY}80`);
    fade.addColorStop(1, SKY);
    g.fillStyle = fade;
    g.fillRect(-FAR, -FAR, 2 * FAR, 2 * FAR);
  });
  root.add(floorOfFog);
  [-620, -330].forEach((y, layer) => {
    const mist = fogLayer(y, (g) => {
      for (let i = 0; i < 60; i++) {
        const [a, far] = [span(0, Math.PI * 2), span(500, 2300)];
        patch(g, far * Math.cos(a), far * Math.sin(a), span(260, 620), i % 5 ? '98,106,150' : pick(glows), i % 5 ? 0.3 : 0.12);
      }
    });
    mist.renderOrder = layer + 1;
    root.add(mist);
  });

  // A flying car waits beside the roof, across from another.
  for (const q of [1, -1]) {
    const [cx, cz, turn] = [-q * 930, q * 330, q * 0.9];
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const part = (shape: THREE.BufferGeometry, color: string, u: number, y: number, v: number, size: [number, number, number], into = city) =>
      into.add(shape, color, cx + u * cos + v * sin, y, cz - u * sin + v * cos, { ry: turn, size });
    part(ball, '#8d9ab5', 0, 34, 0, [84, 19, 38]);
    part(ball, STEEL_DARK, -12, 46, 0, [40, 19, 26]);
    for (const s of [1, -1]) {
      for (const u of [46, -46]) {
        part(round, STEEL, u, 25, s * 35, [19, 16, 19]);
        part(round, LILAC, u, 15, s * 35, [14, 5, 14], signs);
      }
      part(ball, WARM[1], 76, 33, s * 14, [7, 5, 7], signs);
      part(ball, ROSE, -78, 35, s * 14, [5, 4, 8], signs);
    }
  }

  wall.into(root, WALL_ORDER);
  city.into(root);
  const above = new THREE.Group();
  high.into(above);
  for (const mesh of above.children as THREE.Mesh[]) {
    mesh.castShadow = false;
    misty(mesh.material as THREE.Material);
  }
  const windows = glassMesh(glass, map);
  root.add(above, windows);

  /** Draws these in their own colours, whatever the light. */
  function glow(lights: Scenery): THREE.MeshBasicMaterial {
    const material = misty(new THREE.MeshBasicMaterial({ vertexColors: true }));
    const group = new THREE.Group();
    lights.into(group);
    for (const mesh of group.children as THREE.Mesh[]) {
      mesh.material = material;
      mesh.castShadow = false;
    }
    root.add(group);
    return material;
  }
  const sign = glow(signs);

  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      sign.color.setScalar(QUIET + 0.5 * cheer);
      windows.material.color.setScalar(QUIET + 0.25 * cheer);
      for (const { end: own, floor, back, light, rows, holo, net, lines, haze } of towers) {
        const share = own === end ? cheer : 0;
        floor.material.color.set(GATE_FLOOR).lerp(LIT, share);
        back.material.color.set(GATE_BACK).lerp(LIT, share * 0.85);
        light.intensity = LAMP * (1 + 5 * share);
        // From the gate up, each row a little later.
        rows.forEach((row, i) => row.color.setScalar(QUIET + 0.7 * share * Math.min(1, Math.max(0, since * 6 - i * 0.8))));
        holo.visible = share > 0;
        lines.opacity = share;
        haze.opacity = share * 0.16;
        net.rotation.y = share > 0 ? since * 1.6 : 0;
        holo.scale.setScalar(0.7 + 0.3 * share);
      }
    },
  };
}

export const cyberpunk: ArenaLook = {
  paint: {
    ...pitchPaint('#7a7f9e', '#8388a7', '#9a9ebb'),
    lines: '#f3ecfa', bar: '#c9cfde', bumper: '#262c3f', scoreUnused: '#a39fbd', hiddenBall: '#f6f0ff',
  },
  ink: '#f6f0ff',
  sky: SKY,
  bounce: '#7f88ab',
  sun: '#eef0ff',
  build,
};
