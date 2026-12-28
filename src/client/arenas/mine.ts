import * as THREE from 'three';
import { RODS } from '../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, groundMesh, patch, pitchPaint, type Random, randomFrom, Scenery, surface, Swarm, WALL_ORDER } from './scenery.ts';

// A gold mine. Stacked logs are the wall that holds the rows, and the goals are cave mouths in two
// rock hills. The hills are solid in src/core/arena.ts, the track and what stands beside it is not.

const GOLD = ['#ffc62e', '#ffd658', '#f7b21f'];
const WOOD = ['#b98350', '#a87343', '#c69060', '#9d6b3e'];
const STONES = ['#7f7289', '#75687f', '#8a7d92'];
const IRON = '#4d4650';
const CAVE_FLOOR = '#3b2720';
const CAVE_BACK = '#150d10';
const LIT = new THREE.Color('#ffd45e');
const LANTERN = 9000;

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
/** Uneven like rock, from -1 to 1. */
const rough = (x: number, y: number, z: number): number =>
  (Math.sin(x * 0.021 + z * 0.013 + 1.3) + Math.sin(z * 0.034 - y * 0.027 + 0.4) +
    Math.sin(x * 0.047 + y * 0.039 + z * 0.019) + Math.sin(z * 0.071 + x * 0.053)) / 4;

/** A round lump with dents. */
function lump(kind: number, wide: number, high: number): THREE.BufferGeometry {
  const shape = new THREE.SphereGeometry(1, wide, high);
  const p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.16 * Math.sin(x * 3.1 + kind) + 0.13 * Math.sin(y * 4.3 + kind * 2) + 0.12 * Math.sin(z * 3.7 + kind * 3);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  shape.computeVertexNormals();
  return shape;
}

/** The track: a loop with round corners that runs through both hills. */
const TRACK = { x: 742, z: 462, corner: 120 };
const STRAIGHT = 2 * (TRACK.x - TRACK.corner);
const ACROSS = 2 * (TRACK.z - TRACK.corner);
const BEND = (Math.PI / 2) * TRACK.corner;
const TRACK_LENGTH = 2 * (STRAIGHT + ACROSS + 2 * BEND);

/** The place and heading that far along the track. */
function onTrack(along: number): { x: number; z: number; turn: number } {
  const { x: X, z: Z, corner: r } = TRACK;
  const half = TRACK_LENGTH / 2;
  const second = along % TRACK_LENGTH >= half;
  const d = along % half;
  let [x, z, turn] = [-X + r + d, Z, 0];
  if (d >= STRAIGHT + BEND + ACROSS) {
    const a = (d - STRAIGHT - BEND - ACROSS) / r;
    [x, z, turn] = [X - r + r * Math.cos(a), -Z + r - r * Math.sin(a), Math.PI / 2 + a];
  } else if (d >= STRAIGHT + BEND) [x, z, turn] = [X, Z - r - (d - STRAIGHT - BEND), Math.PI / 2];
  else if (d >= STRAIGHT) {
    const a = (d - STRAIGHT) / r;
    [x, z, turn] = [X - r + r * Math.sin(a), Z - r + r * Math.cos(a), a];
  }
  return second ? { x: -x, z: -z, turn: turn + Math.PI } : { x, z, turn };
}

/** A round rail along the whole track, that far to the side of its middle. */
function rail(aside: number): THREE.BufferGeometry {
  const [steps, sides, r] = [260, 6, 3];
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < steps; i++) {
    const { x, z, turn } = onTrack((i / steps) * TRACK_LENGTH);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const out = aside + r * Math.cos(a);
      position.push(x + out * Math.sin(turn), 8 + r * Math.sin(a), z + out * Math.cos(turn));
      const [here, next] = [i * sides, ((i + 1) % steps) * sides];
      const [a0, a1, b0, b1] = [here + k, here + ((k + 1) % sides), next + k, next + ((k + 1) % sides)];
      index.push(a0, b1, a1, a0, b0, b1);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

/** Rows of points up the face of a hill, over its top and down its back. */
const ROWS = 19;
const FACE_ROWS = 4;

/** Distance from the halfway line and height of the hill at that end. */
function hillPoint(end: number, row: number, z: number): [x: number, y: number] {
  const side = Math.abs(z);
  const beyond = Math.max(0, (side - 330) / 62);
  const round = Math.sqrt(Math.max(0, 1 - beyond * beyond));
  const face = 124 + 22 * (1 - smooth(90, 230, side)) + 12 * rough(end * 500, row * 60, z);
  // Makes room for the corner post.
  const x0 = 602 + (1 - round) * 60 + 42 * smooth(335, 342, side);
  if (row < FACE_ROWS) {
    const y = [0, 47, 94, face][row];
    const dent = smooth(108, 150, side) * (row ? 1 : 0.4) * (3 + 3 * rough(z * 2, y * 3, z));
    return [x0 + dent + (row === 3 ? 7 : 0), y * round];
  }
  const x = x0 + 14 + ((row - FACE_ROWS + 1) / (ROWS - FACE_ROWS)) * 400;
  const wild = 1 - (1 - smooth(120, 200, side)) * (1 - smooth(720, 770, x));
  const top = face + (170 - face) * smooth(602, 635, x) * (1 - 0.35 * wild) + 74 * smooth(700, 800, x);
  const y = (top + 26 * wild * rough(x * 1.7, 0, z * 1.5)) * (1 - smooth(840, 1010, x)) * round;
  // Its edges end below the ground.
  return [x, Math.max(-14, y - 12 * smooth(900, 1000, x) - 12 * (1 - round))];
}

function hill(end: number): THREE.Mesh {
  const zs: number[] = [];
  for (const [from, to, steps] of [[-392, -343, 4], [-343, -334, 1], [-334, -104, 9], [-104, 104, 8], [104, 334, 9], [334, 343, 1], [343, 392, 4]]) {
    for (let i = 0; i < steps; i++) zs.push(from + ((to - from) * i) / steps);
  }
  zs.push(392);
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const tint = new THREE.Color();
  for (let row = 0; row < ROWS; row++) {
    for (const z of zs) {
      const [x, y] = hillPoint(end, row, z);
      position.push(end * x, y, z);
      const n = rough(x * 2.2, y * 2, z * 2.2);
      tint.set('#75687f').lerp(new THREE.Color(n > 0 ? '#958799' : '#54495f'), Math.abs(n));
      tint.lerp(new THREE.Color('#a08a86'), 0.35 * smooth(120, 240, y));
      color.push(tint.r, tint.g, tint.b);
    }
  }
  const w = zs.length;
  for (let row = 0; row + 1 < ROWS; row++) {
    for (let i = 0; i + 1 < w; i++) {
      // The mouth of the cave.
      if (row < 2 && zs[i] > -104.5 && zs[i + 1] < 104.5) continue;
      const a = row * w + i;
      const b = a + w;
      if (end > 0) index.push(a, a + 1, b + 1, a, b + 1, b);
      else index.push(a, b + 1, a + 1, a, b, b + 1);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  const material = surface('rock');
  material.vertexColors = true;
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(shape, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.renderOrder = WALL_ORDER;
  return mesh;
}

/** Short veins of gold that follow the rock. */
function addVeins(rocks: Scenery, end: number, { next, pick, span }: Random): void {
  const nugget = lump(3, 7, 5);
  for (let vein = 0; vein < 13; vein++) {
    const onFace = vein < 5;
    let row = onFace ? span(0.7, 2.4) : span(4, 13);
    let z = span(140, 325) * (vein % 2 ? 1 : -1);
    if (vein > 8) [row, z] = [span(10, 13), span(-150, 150)];
    const [up, along] = [span(-0.25, 0.25), span(9, 15)];
    for (let i = 0; i < 5; i++) {
      const at = Math.min(14, Math.max(0.4, row + up * i));
      const side = z + along * i;
      if (Math.abs(side) > 335 || (onFace && Math.abs(side) < 135)) continue;
      const low = Math.floor(at);
      const [[x0, y0], [x1, y1]] = [hillPoint(end, low, side), hillPoint(end, low + 1, side)];
      const size = span(6, 12);
      rocks.add(nugget, pick(GOLD), end * (x0 + (x1 - x0) * (at - low) + (onFace ? 5 : 0)), y0 + (y1 - y0) * (at - low) + (onFace ? 0 : 2), side, {
        surface: 'gold', size: [size * (onFace ? 0.45 : 1), size, size], ry: onFace ? 0 : next() * 6,
      });
    }
  }
}

function build() {
  const root = new THREE.Group();
  const random = randomFrom(11);
  const { next, pick, span } = random;
  const wall = new Scenery();
  const yard = new Scenery();
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 14);
  const stone = lump(5, 10, 7);

  root.add(groundMesh(2700, 2000, 0, (g) => {
    g.fillStyle = '#94694c';
    g.fillRect(-1350, -1000, 2700, 2000);
    for (let i = 0; i < 170; i++) {
      patch(g, span(-1350, 1350), span(-1000, 1000), span(80, 240), i % 2 ? '190,134,88' : '112,72,52', 0.32);
    }
    // Gravel under the track.
    g.lineJoin = 'round';
    for (const [width, color] of [[86, '#7d5540'], [70, '#8d7468']] as const) {
      g.beginPath();
      for (let d = 0; d < TRACK_LENGTH; d += 20) {
        const { x, z } = onTrack(d);
        g.lineTo(x, z);
      }
      g.closePath();
      g.lineWidth = width;
      g.strokeStyle = color;
      g.stroke();
    }
    for (let i = 0; i < 2600; i++) {
      const { x, z, turn } = onTrack(next() * TRACK_LENGTH);
      const aside = span(-36, 36);
      g.fillStyle = pick(['#a58b7d', '#776057', '#b89c8a', '#6b554e']);
      g.beginPath();
      g.arc(x + aside * Math.sin(turn), z + aside * Math.cos(turn), span(1.5, 4), 0, 7);
      g.fill();
    }
  }));

  const log = (to: Scenery, x: number, y: number, z: number, r: number, length: number, axis: 'x' | 'y' | 'z', color = pick(WOOD)) => {
    const [rx, rz] = axis === 'x' ? [0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0] : [0, 0];
    to.add(cylinder, color, x, y, z, { rx, rz, size: [r, length, r] });
    // The lighter wood of its ends.
    to.add(cylinder, '#e8c08a', x, y, z, { rx, rz, size: [r * 0.8, length + 1.6, r * 0.8] });
  };

  // The long walls. Their top is as high as the wall that the ball meets.
  const posts = [-618, ...RODS.map(({ x }) => x), 618];
  for (const s of [1, -1]) {
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, b] = [posts[i], posts[i + 1]];
      for (let k = 0; k < 3; k++) log(wall, (a + b) / 2, 17.4 + k * 34.6, s * 357.4, 17.4, b - a - 4, 'x');
    }
    for (const x of posts) {
      wall.box(38, 104, 36, x, 48, s * 358, '#8a5a35');
      wall.box(43, 9, 39, x, 22, s * 358, IRON);
      wall.box(44, 9, 40, x, 100, s * 361, '#c08a55');
      if (Math.abs(x) < 600) for (const q of [1, -1]) wall.box(28, 28, 3, x, 77, s * 358 + q * 17.5, IRON);
    }
  }

  const caves = [1, -1].map((end) => {
    root.add(hill(end));
    addVeins(wall, end, random);
    const floor = glowing(92, 206);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(end * 647, 0.5, 0);
    const back = glowing(206, 96);
    back.rotation.y = (-end * Math.PI) / 2;
    back.position.set(end * 691, 48, 0);
    // The timber frame, with a piece of track in the cave.
    for (const s of [1, -1]) {
      wall.box(90, 94, 5, end * 648, 47, s * 105, '#3a2620');
      wall.box(88, 2, 5, end * 647, 2, s * 24, '#b9b4b8');
      log(wall, end * 611, 48, s * 112, 11, 100, 'y', '#a87343');
      log(wall, end * 617, 52, s * 134, 8, 112, 'y', '#8f6038');
    }
    for (let i = 0; i < 4; i++) wall.box(12, 1.5, 72, end * (612 + i * 22), 1, 0, '#7a5233');
    log(wall, end * 612, 99, 0, 13, 300, 'z', '#b98350');
    // Stones in an arch over the beam.
    for (let i = -4; i <= 4; i++) {
      wall.add(stone, pick(STONES), end * (628 + span(-2, 3)), 128 + 32 * (1 - (i / 4) ** 2), i * 35, {
        surface: 'rock', rx: next(), ry: next() * 6, size: [22, span(20, 25), 25],
      });
    }
    const glass = [1, -1].map((s) => {
      const z = s * 152;
      wall.box(14, 5, 5, end * 606, 143, z, IRON);
      for (const y of [115, 137]) wall.box(15, 5, 15, end * 600, y, z, IRON);
      for (const q of [1, -1]) for (const p of [1, -1]) wall.box(2.5, 22, 2.5, end * 600 + p * 6.5, 126, z + q * 6.5, IRON);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(8, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffd98a' }));
      lamp.position.set(end * 600, 126, z);
      return lamp;
    });
    const light = new THREE.PointLight('#ffb347', LANTERN, 420, 2);
    light.position.set(end * 570, 175, 0);
    root.add(floor, back, light, ...glass);

    // Where the track enters the hill.
    for (const s of [1, -1]) {
      const [x, z] = [end * TRACK.x, s * 389];
      const hole = new THREE.Mesh(new THREE.BoxGeometry(66, 74, 26), new THREE.MeshBasicMaterial({ color: '#1d1216' }));
      hole.position.set(x, 37, s * 376);
      root.add(hole);
      for (const q of [1, -1]) log(yard, x + q * 38, 40, z, 8.5, 84, 'y', '#a87343');
      log(yard, x, 85, z, 10, 104, 'x', '#b98350');
      for (let i = -2; i <= 2; i++) {
        yard.add(stone, pick(STONES), x + i * 22, 109 - i * i * 2.5, z - s * 8, { surface: 'rock', ry: next() * 6, size: [15, 13, 15] });
      }
    }
    return { end, floor, back, light };
  });

  // The track, and a few carts parked on it, low enough to fit under the rows.
  const sleepers = Math.round(TRACK_LENGTH / 34);
  for (let i = 0; i < sleepers; i++) {
    const { x, z, turn } = onTrack((i / sleepers) * TRACK_LENGTH);
    yard.box(13, 7, 62, x, 2, z, pick(['#7a5233', '#6d482d', '#87603d']), { ry: turn + span(-0.05, 0.05) });
  }
  for (const aside of [18, -18]) yard.add(rail(aside), '#c3bcc0', 0, 0, 0);
  const tub = new THREE.CylinderGeometry(Math.SQRT1_2, 0.8 * Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4);
  const wheel = new THREE.CylinderGeometry(8.5, 8.5, 5, 14).rotateX(Math.PI / 2);
  const nugget = lump(2, 7, 5);
  for (const [x, side, color, withRock] of [
    [212, 1, '#a5533c', false], [300, 1, '#a5533c', true], [388, 1, '#a5533c', false],
    [-256, -1, '#5d7f8c', false], [-344, -1, '#5d7f8c', false],
  ] as const) {
    const z = side * TRACK.z;
    yard.add(tub, color, x, 35, z, { surface: 'rock', size: [64, 28, 46] });
    yard.box(72, 7, 54, x, 48, z, color);
    yard.box(58, 5, 40, x, 50, z, '#3a2a26');
    yard.box(56, 6, 28, x, 20, z, IRON);
    yard.box(30, 5, 7, x + 44, 21, z, IRON);
    for (const wx of [-18, 18]) for (const wz of [-18, 18]) yard.add(wheel, '#38323a', x + wx, 19, z + wz);
    for (let k = 0; k < 20; k++) {
      const rock = withRock && k % 2 === 1;
      const size = span(7, 10);
      yard.add(nugget, rock ? '#857890' : pick(GOLD), x + ((k % 5) - 2) * 11 + span(-3, 3), 50 + span(-2, 2), z + (Math.floor(k / 5) - 1.5) * 10 + span(-2, 2), {
        surface: rock ? 'rock' : 'gold', size: [size, size, size], rx: next() * 6, ry: next() * 6,
      });
    }
  }

  // Barrels, between the grips of the rows.
  const belly = new THREE.SphereGeometry(27, 18, 10, 0, Math.PI * 2, 0.75, Math.PI - 1.5).scale(1, 1.25, 1);
  for (const [x, z] of [[-318, 548], [-268, 560], [590, -545], [-600, -550], [-655, -560]]) {
    yard.add(belly, '#a87343', x, 25, z);
    yard.add(cylinder, '#7a5233', x, 49, z, { size: [18, 2, 18] });
    for (const y of [13, 37]) yard.add(cylinder, IRON, x, y, z, { size: [26.2, 5, 26.2] });
  }
  wall.into(root, WALL_ORDER);
  yard.into(root);

  // The gold that spills out of the cave on a goal.
  const bits = Array.from({ length: 70 }, () => ({
    z: span(-85, 85), vx: span(90, 430), up: span(60, 330), vz: span(-150, 150), turn: span(2, 8), size: span(6, 12), wait: span(0, 0.35),
  }));
  const spill = new Swarm(nugget, bits.map(() => pick(GOLD)), surface('gold'));
  root.add(spill.mesh);

  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      spill.mesh.visible = cheer > 0;
      for (const { end: own, floor, back, light } of caves) {
        const share = own === end ? cheer : 0;
        floor.material.color.set(CAVE_FLOOR).lerp(LIT, share);
        back.material.color.set(CAVE_BACK).lerp(LIT, share);
        light.intensity = LANTERN * (1 + 9 * share);
      }
      if (cheer === 0) return;
      bits.forEach(({ z, vx, up, vz, turn, size, wait }, i) => {
        const u = Math.max(0, since - wait);
        const landed = (up + Math.sqrt(up * up + 4 * 420 * 40)) / 840;
        const flown = Math.min(u, landed) + (u > landed ? (1 - Math.exp(-(u - landed) * 4)) * 0.18 : 0);
        const y = u < landed ? Math.max(6, 46 + up * u - 420 * u * u) : 6;
        spill.put(i, end * (640 - vx * flown), y, z + vz * flown, u > 0 ? size * Math.min(1, cheer * 2) : 0, turn * flown);
      });
    },
  };
}

export const mine: ArenaLook = {
  paint: {
    ...pitchPaint('#648c89', '#6d9592', '#7ea8a4'),
    lines: '#fbeccb', bar: '#cfcac4', bumper: '#4a3328', scoreUnused: '#a08a78',
  },
  ink: '#2f1c12',
  sky: '#2a1d1f',
  bounce: '#b07a55',
  sun: '#ffe9c8',
  build,
};
