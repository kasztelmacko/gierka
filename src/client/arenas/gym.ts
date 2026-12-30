import * as THREE from 'three';
import { FIELD_HALF_X, FIELD_HALF_Y, RODS } from '../../core/index.ts';
import { type ArenaLook, cheerAt, groundMesh, patch, pitchPaint, randomFrom, Scenery, WALL_ORDER } from './scenery.ts';

// School sports hall. The pitch is on the parquet between the painted lines of other sports. Wooden vaulting
// boxes hold the rows, and the goals are striped handball goals with a net. Behind each lies a pile of mats under
// a basket. After a goal the net bulges, the board lights up and a basketball drops through the basket.

const WOOD = ['#d0a468', '#c69a5f'];
const WOOD_DARK = '#8d6238';
const LEATHER = '#8a5238';
const PAD = '#3b5684';
const PAD_LIGHT = '#5674a6';
const WHITE = '#f3f1ea';
const RED = '#c8433c';
const STEEL = '#6d7885';
const MATS = ['#3f6ea3', '#4b8a68', '#3f6ea3'];
const SLOT = '#4d3626';
const ORANGE = '#d4783c';

const HALL_X = 1080;
const HALL_Z = 720;
const MAT_TOP = 96;
/** The middle of the rim, and its radius. */
const RIM_X = 752;
const RIM_Y = 226;
const RIM = 27;
const BALL = 17;

function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Rows of boards of different lengths, this far to every side. */
function parquet(
  g: CanvasRenderingContext2D, halfX: number, halfZ: number, { pick, span }: Pick<ReturnType<typeof randomFrom>, 'pick' | 'span'>,
): void {
  g.fillStyle = '#a77c52';
  g.fillRect(-halfX, -halfZ, halfX * 2, halfZ * 2);
  for (let z = -halfZ; z < halfZ; z += 20) {
    for (let x = -halfX - span(0, 120); x < halfX; ) {
      const long = span(90, 170);
      g.fillStyle = pick(['#a87d53', '#a3784e', '#ad8258', '#a0754c']);
      g.fillRect(x, z, long - 1.5, 18.8);
      x += long;
    }
  }
}

function build() {
  const root = new THREE.Group();
  const { next, pick, span } = randomFrom(411);
  const wall = new Scenery();
  const hall = new Scenery();
  const round = new THREE.CylinderGeometry(1, 1, 1, 18);
  const globe = new THREE.SphereGeometry(1, 20, 14);

  root.add(groundMesh(HALL_X * 2, HALL_Z * 2, 0, (g) => {
    parquet(g, HALL_X, HALL_Z, { pick, span });
    // Light from the windows.
    for (const s of [1, -1]) {
      for (let i = -2; i <= 2; i++) {
        g.fillStyle = 'rgba(255,238,200,0.13)';
        g.beginPath();
        for (const [x, z] of [[-70, 400], [70, 400], [130, 640], [-10, 640]]) g.lineTo(s * (i * 380 + x), s * z);
        g.fill();
      }
    }
    // The lines of the other sports go on around the pitch.
    const line = (color: string, w: number, draw: () => void) => {
      g.strokeStyle = color;
      g.lineWidth = w;
      g.beginPath();
      draw();
      g.stroke();
    };
    line('#e9e3d2', 9, () => g.rect(-940, -545, 1880, 1090));
    line('#3f72a8', 8, () => g.rect(-1000, -610, 2000, 1220));
    for (const s of [1, -1]) {
      line('#c9544a', 8, () => {
        g.moveTo(s * 940, -330);
        g.lineTo(s * 860, -330);
        g.ellipse(s * 860, 0, 330, 330, 0, -Math.PI / 2, Math.PI / 2, s > 0);
        g.lineTo(s * 940, 330);
      });
      line('#5a9a72', 8, () => {
        for (const x of [-300, 300]) g.moveTo(x, s * 380), g.lineTo(x, s * 545);
      });
      line('#e9e3d2', 9, () => (g.moveTo(0, s * 380), g.lineTo(0, s * 545)));
    }
    for (let i = 0; i < 26; i++) patch(g, span(-HALL_X, HALL_X), span(-HALL_Z, HALL_Z), span(120, 260), i % 2 ? '255,226,180' : '92,60,36', 0.12);
  }));

  /** A vaulting box: wooden frames on top of each other, with handholds, and leather on top. It lies along x or z. */
  const vault = (x: number, z: number, long: number, deep: number, alongZ: boolean) => {
    const box = (w: number, h: number, d: number, y: number, color: string) =>
      alongZ ? wall.box(d, h, w, x, y, z, color) : wall.box(w, h, d, x, y, z, color);
    for (let k = 0; k < 4; k++) {
      box(long, 18.6, deep - k * 1.2, 9.6 + k * 19.4, WOOD[k % 2]);
      if (long < 60) continue;
      for (const u of long > 150 ? [-0.28, 0.28] : [0]) {
        for (const s of [1, -1]) {
          const [along, out] = [u * long, s * ((deep - k * 1.2) / 2 + 0.2)];
          wall.box(alongZ ? 1.4 : 24, 6, alongZ ? 24 : 1.4, x + (alongZ ? out : along), 10.6 + k * 19.4, z + (alongZ ? along : out), SLOT);
        }
      }
    }
    box(long - 2, 14, deep - 2, 85, LEATHER);
  };
  /** A post in a soft cover. */
  const post = (x: number, z: number, w: number, d: number) => {
    wall.box(w, 98, d, x, 49, z, PAD);
    wall.box(w + 3, 7, d + 3, x, 99, z, PAD_LIGHT);
    wall.box(w + 1.5, 5, d + 1.5, x, 22, z, WHITE);
  };

  const posts = [-614, ...RODS.map(({ x }) => x), 614];
  for (const s of [1, -1]) {
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, b] = [posts[i] + 17, posts[i + 1] - 17];
      vault((a + b) / 2, s * 358, b - a - 1, 35, false);
    }
    for (const { x } of RODS) {
      post(x, s * 358, 37, 38);
      for (const q of [1, -1]) wall.add(round, WHITE, x, 77, s * 358 + q * 19.5, { rx: Math.PI / 2, size: [14, 3, 14] });
    }
  }

  const plain = new THREE.BoxGeometry(1, 1, 1);
  const circle = new THREE.Shape().absarc(0, 0, RIM + 2.4, 0, Math.PI * 2, false);
  circle.holes.push(new THREE.Path().absarc(0, 0, RIM - 1.6, 0, Math.PI * 2, true));
  const hoop = new THREE.ExtrudeGeometry(circle, { depth: 4, bevelEnabled: false, curveSegments: 28 });
  const mesh = (color: string, size: number) =>
    picture(64, 64, (g) => {
      g.strokeStyle = color;
      g.lineWidth = size;
      g.strokeRect(0, 0, 64, 64);
    });
  const seams = picture(256, 128, (g) => {
    g.fillStyle = ORANGE;
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = '#3a2a26';
    g.lineWidth = 5;
    g.beginPath();
    for (const x of [32, 96, 160, 224]) g.moveTo(x, 0), g.lineTo(x, 128);
    g.moveTo(0, 64);
    g.lineTo(256, 64);
    g.stroke();
  });

  const ends = [1, -1].map((end) => {
    const at = (x: number) => end * x;
    for (const s of [1, -1]) {
      vault(at(613), s * 228, 212, 26, true);
      post(at(614), s * 357, 40, 40);
    }

    // The goal, with its stripes.
    const stripe = (x: number, y: number, z: number, w: number, h: number, d: number, k: number) =>
      wall.add(plain, k % 2 ? WHITE : RED, x, y, z, { size: [w, h, d] });
    for (const s of [1, -1]) {
      for (let k = 0; k < 5; k++) stripe(at(607), 9 + k * 18, s * 107, 14, 18, 14, k);
      wall.add(round, STEEL, at(690), 45, s * 106, { size: [2.6, 90, 2.6] });
      for (const y of [2, 91]) wall.add(round, STEEL, at(648), y, s * 106, { rz: Math.PI / 2, size: [2.6, 84, 2.6] });
    }
    for (let k = 0; k < 11; k++) stripe(at(607), 96, (k - 5) * (228 / 11), 14, 14, 228 / 11, k);
    for (const y of [2, 91]) wall.add(round, STEEL, at(690), y, 0, { rx: Math.PI / 2, size: [2.6, 212, 2.6] });
    const net = (w: number, h: number, parts = 1) => {
      const map = mesh('#ffffff', 8);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(Math.round(w / 12), Math.round(h / 12));
      const material = new THREE.MeshBasicMaterial({ map, color: '#f3efe6', transparent: true, opacity: 0.7, alphaTest: 0.05, side: THREE.DoubleSide, depthWrite: false });
      return new THREE.Mesh(new THREE.PlaneGeometry(w, h, parts, parts), material);
    };
    const back = net(212, 90, 14);
    back.rotation.y = (-end * Math.PI) / 2;
    back.position.set(at(690), 45, 0);
    const roof = net(84, 212);
    roof.rotation.x = -Math.PI / 2;
    roof.position.set(at(648), 91, 0);
    root.add(back, roof);
    for (const s of [1, -1]) {
      const side = net(84, 90);
      side.position.set(at(648), 45, s * 106);
      root.add(side);
    }

    // The pile of mats, which also carries the score.
    MATS.forEach((color, k) => {
      const [off, turn] = [[0, 4, -3][k], [0, 0.012, -0.01][k]];
      hall.box(142, 30, 372, at(778 + off), 16 + k * 32, off, color, { ry: turn });
      hall.box(144, 3, 374, at(778 + off), 16 + k * 32, off, WHITE, { ry: turn });
      for (const z of [-90, 90]) hall.box(3, 9, 34, at(778 + off - 72), 16 + k * 32, z, PAD, { ry: turn });
    });

    // The basket on its stand behind the mats.
    hall.box(120, 14, 96, at(891), 8, 0, STEEL);
    hall.box(66, 34, 82, at(914), 30, 0, PAD);
    hall.box(16, 250, 16, at(870), 128, 0, PAD);
    for (const y of [222, 252]) hall.box(74, 7, 7, at(834), y, 0, STEEL);
    hall.box(6, 92, 150, at(792), 262, 0, WHITE);
    for (const s of [1, -1]) {
      hall.box(2, 40, 4, at(788.4), 254, s * 25, RED);
      hall.box(2, 4, 54, at(788.4), 254 + s * 19, 0, RED);
    }
    hall.box(16, 5, 20, at(782), RIM_Y, 0, RED);
    hall.add(hoop, RED, at(RIM_X), RIM_Y + 2, 0, { rx: Math.PI / 2 });
    const basketMap = mesh('#ffffff', 12);
    basketMap.wrapS = basketMap.wrapT = THREE.RepeatWrapping;
    basketMap.repeat.set(12, 4);
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(RIM - 1, RIM * 0.66, 42, 20, 4, true),
      new THREE.MeshBasicMaterial({ map: basketMap, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    basket.position.set(at(RIM_X), RIM_Y - 22, 0);
    root.add(basket);
    // The edge of the board, which lights up.
    const light = new THREE.MeshBasicMaterial({ color: STEEL });
    for (const s of [1, -1]) {
      for (const size of [[8, 5, 160], [8, 97, 5]]) {
        const edge = new THREE.Mesh(plain, light);
        edge.scale.set(size[0], size[1], size[2]);
        edge.position.set(at(792), 262 + (size[2] > 9 ? s * 48.5 : 0), size[2] > 9 ? 0 : s * 77.5);
        root.add(edge);
      }
    }
    const dropped = new THREE.Mesh(new THREE.SphereGeometry(BALL, 24, 16), new THREE.MeshStandardMaterial({ map: seams, roughness: 0.8 }));
    dropped.castShadow = true;
    dropped.visible = false;
    root.add(dropped);
    return { end, back: back.geometry.attributes.position as THREE.BufferAttribute, light, basket, dropped };
  });

  // Along the long walls: benches, lower than the handles.
  for (const s of [1, -1]) {
    for (const x of [-430, 0, 430]) {
      hall.box(330, 7, 30, x, 31, s * 655, WOOD[0]);
      hall.box(318, 9, 5, x, 14, s * 655, WOOD_DARK);
      for (const u of [-130, 130]) hall.box(9, 27, 34, x + u, 14, s * 655, WOOD_DARK);
    }

    // Two corners with a vaulting buck and a springboard, two with a rack of balls.
    const [bx, bz] = [s * 880, s * 470];
    hall.box(112, 34, 40, bx, 104, bz, LEATHER);
    for (const u of [-38, 38]) for (const v of [-13, 13]) hall.box(7, 92, 7, bx + u * 1.1, 45, bz + v * 1.5, WOOD[0], { rz: -Math.sign(u) * 0.1, rx: Math.sign(v) * 0.12 });
    hall.box(104, 5, 56, bx - s * 130, 15, bz, WOOD[0], { rz: s * 0.17 });
    hall.box(104, 5, 56, bx - s * 130, 4, bz, WOOD_DARK);

    const [rx, rz] = [-s * 880, s * 480];
    for (const y of [24, 70]) {
      for (const v of [-13, 13]) hall.box(150, 5, 5, rx, y, rz + v, STEEL);
      for (let i = 0; i < 4; i++) {
        const color = pick(['#8c4f33', '#5d7fa3', '#d9d2c0', '#8c4f33']);
        hall.add(globe, color, rx + (i - 1.5) * 36, y + 17, rz, { ry: next() * 3, size: [16.5, 16.5, 16.5] });
      }
    }
    for (const u of [-77, 77]) for (const v of [-15, 15]) hall.box(6, 96, 6, rx + u, 48, rz + v, STEEL);
  }

  // The walls of the hall, only seen from the inside, so that one can also look in from anywhere.
  const paint = (w: number, windows: boolean) =>
    picture(w, 520, (g) => {
      g.fillStyle = '#e8dfc6';
      g.fillRect(0, 0, w, 520);
      // The lower half in oil paint, as in every school.
      g.fillStyle = '#86a894';
      g.fillRect(0, 300, w, 220);
      g.fillStyle = '#5f8371';
      g.fillRect(0, 296, w, 7);
      g.fillStyle = WOOD_DARK;
      g.fillRect(0, 506, w, 14);
      if (!windows) return;
      for (let i = 0; i < 5; i++) {
        const x = w / 2 + (i - 2) * 380 - 140;
        g.fillStyle = '#f6f4ec';
        g.fillRect(x, 50, 280, 190);
        for (let k = 0; k < 4; k++) {
          for (let j = 0; j < 2; j++) {
            g.fillStyle = (k + j + i) % 3 ? '#bcdcea' : '#cfe8f1';
            g.fillRect(x + 8 + k * 67.5, 58 + j * 90, 61, 84);
          }
        }
      }
    });
  const side = (w: number, x: number, z: number, turn: number, windows: boolean) => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, 520), new THREE.MeshBasicMaterial({ map: paint(w, windows), color: windows ? '#ffffff' : '#e6e0d8' }));
    plane.position.set(x, 258, z);
    plane.rotation.y = turn;
    root.add(plane);
  };
  for (const s of [1, -1]) {
    side(HALL_X * 2, 0, s * HALL_Z, s > 0 ? Math.PI : 0, true);
    side(HALL_Z * 2, s * HALL_X, 0, (-s * Math.PI) / 2, false);
    // Wall bars on the end walls.
    for (const z of [-520, -390, -260, 260, 390, 520]) {
      for (const q of [-58, 58]) hall.box(16, 262, 7, s * (HALL_X - 12), 132, z + q, WOOD[1]);
      for (let k = 0; k < 13; k++) hall.add(round, WOOD[0], s * (HALL_X - 18), 18 + k * 19, z, { rx: Math.PI / 2, size: [3, 116, 3] });
    }
    // A clock over the basket.
    hall.add(round, WHITE, s * (HALL_X - 4), 420, 0, { rz: Math.PI / 2, size: [44, 6, 44] });
    hall.add(round, SLOT, s * (HALL_X - 3), 420, 0, { rz: Math.PI / 2, size: [48, 5, 48] });
    hall.box(3, 30, 5, s * (HALL_X - 9), 433, 0, SLOT);
    hall.box(3, 5, 24, s * (HALL_X - 9), 420, s * 10, SLOT);
  }

  wall.into(root, WALL_ORDER);
  hall.into(root);

  const [dim, lit] = [new THREE.Color(STEEL), new THREE.Color('#ff5a4a')];
  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      for (const { end: own, back, light, basket, dropped } of ends) {
        const on = own === end && cheer > 0;
        const push = on ? 22 * Math.exp(-since * 3) * Math.sin(Math.min(1, since * 9) * (Math.PI / 2)) : 0;
        for (let i = 0; i < back.count; i++) {
          const [u, v] = [back.getX(i) / 106, back.getY(i) / 45];
          back.setZ(i, -push * (1 - u * u) * (1 - v * v));
        }
        back.needsUpdate = true;
        light.color.copy(dim).lerp(lit, on ? cheer : 0);
        // Down through the basket onto the mats, then a bounce to the side.
        dropped.visible = on;
        const [top, rest] = [RIM_Y + 130, MAT_TOP + BALL];
        const fall = Math.sqrt((2 * (top - rest)) / 1500);
        const later = since - fall;
        dropped.position.set(
          own * RIM_X,
          later < 0 ? top - 750 * since * since : Math.max(rest, rest + 430 * later - 750 * later * later),
          later < 0 ? 0 : -own * later * 150,
        );
        dropped.rotation.set(-own * since * 5, own * 0.6, 0);
        const through = on ? Math.max(0, 1 - Math.abs(since - 0.42) * 5) : 0;
        basket.scale.set(1 + through * 0.12, 1 + through * 0.18, 1 + through * 0.12);
      }
    },
  };
}

export const gym: ArenaLook = {
  paint: {
    ...pitchPaint('#a77c52', '#a77c52', '#c39a70'),
    lines: '#f7f1e2', bar: '#d3d8dc', bumper: '#3a3230', scoreUnused: '#a9b3bd', hiddenBall: '#fff6e6',
  },
  ink: '#fff8ea',
  sky: '#d9d2bd',
  bounce: '#b08d68',
  sun: '#fff6e4',
  floor: (g) => parquet(g, FIELD_HALF_X, FIELD_HALF_Y, randomFrom(412)),
  build,
};
