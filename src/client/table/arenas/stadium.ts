import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, groundMesh, patch, pitchPaint, randomFrom, Scenery, WALL_ORDER } from './scenery.ts';

// Football stadium. Advertising boards hold the rows, the goals are white frames with a net, and a bowl of
// seated fans goes around it all. The stands are cut where the rows are, so the handles slide through the
// gangways. After a goal the net bulges, the boards say so, and the fans of the team that scored jump.

const WHITE = '#f4f6f8';
const POST = '#39465a';
const CONCRETE = ['#5b6e88', '#627690'];
const SEAT = '#2c62a8';
const NAVY = '#17305a';
const FLAG = '#e8553d';
/** What the fans wear: quiet colours, so nobody is mistaken for a figure on the pitch. */
const SHIRTS = ['#b3c0d0', '#9fb0c6', '#8499b5', '#6b86ab', '#4a6896', '#3d5273', '#8f9fb0'];
const SKIN = ['#e9c3a0', '#d9a982', '#b57f5a', '#8a5a3d', '#f0d0b2'];
const HAIR = ['#3a2c25', '#5b4030', '#8a6a45', '#23232b', '#a9a29a'];

// The bowl: a rounded rectangle, and its rows. A ball lands on the simpler steps in src/core/arena.ts.
const BOWL_X = 790;
const BOWL_Z = 474;
const BOWL_CORNER = 190;
const ROWS = 9;
const ROW_DEPTH = 32;
const ROW_RISE = 17;
const FIRST_ROW = 26;
/** Half of the gap in the stands under each row. */
const GANGWAY = 22;

type Point = { x: number; z: number; nx: number; nz: number };

const rowTop = (row: number) => FIRST_ROW + row * ROW_RISE;

/** From the last row of figures around one end of the bowl to the same place on the other side. */
function endPath(end: number): Point[] {
  const [cx, cz] = [BOWL_X - BOWL_CORNER, BOWL_Z - BOWL_CORNER];
  const last = RODS[RODS.length - 1].x + GANGWAY;
  const points: Point[] = [{ x: end * last, z: BOWL_Z, nx: 0, nz: 1 }];
  for (const s of [1, -1]) {
    for (let k = 0; k <= 12; k++) {
      const a = ((s > 0 ? k : 12 - k) / 12) * (Math.PI / 2);
      const [nx, nz] = [end * Math.sin(a), s * Math.cos(a)];
      points.push({ x: end * cx + nx * BOWL_CORNER, z: s * cz + nz * BOWL_CORNER, nx, nz });
    }
  }
  points.push({ x: end * last, z: -BOWL_Z, nx: 0, nz: -1 });
  return points;
}

const outward = (p: Point, off: number) => [p.x + p.nx * off, p.z + p.nz * off];

/** A solid step along the path, from that far out to that far out. */
function step(path: Point[], from: number, to: number, low: number, top: number): THREE.BufferGeometry {
  const position: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], facing: number[]) => {
    const [u, v] = [b.map((n, i) => n - a[i]), c.map((n, i) => n - a[i])];
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const out = normal[0] * facing[0] + normal[1] * facing[1] + normal[2] * facing[2] > 0;
    for (const p of out ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) position.push(...p);
  };
  const at = (p: Point, off: number, y: number) => {
    const [x, z] = outward(p, off);
    return [x, y, z];
  };
  for (let i = 0; i + 1 < path.length; i++) {
    const [p, q] = [path[i], path[i + 1]];
    quad(at(p, from, top), at(q, from, top), at(q, to, top), at(p, to, top), [0, 1, 0]);
    quad(at(p, from, low), at(q, from, low), at(q, from, top), at(p, from, top), [-p.nx - q.nx, 0, -p.nz - q.nz]);
    quad(at(p, to, low), at(q, to, low), at(q, to, top), at(p, to, top), [p.nx + q.nx, 0, p.nz + q.nz]);
  }
  for (const [p, q] of [[path[0], path[1]], [path[path.length - 1], path[path.length - 2]]]) {
    quad(at(p, from, low), at(p, to, low), at(p, to, top), at(p, from, top), [p.x - q.x, 0, p.z - q.z]);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.computeVertexNormals();
  return shape;
}

/** Places along the path, that far apart. */
function along(path: Point[], off: number, gap: number): Point[] {
  const places: Point[] = [];
  const lengths = path.slice(1).map((q, i) => {
    const [[ax, az], [bx, bz]] = [outward(path[i], off), outward(q, off)];
    return Math.hypot(bx - ax, bz - az);
  });
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const count = Math.floor(total / gap);
  let [piece, start] = [0, 0];
  for (let k = 0; k < count; k++) {
    const want = ((k + 0.5) * total) / count;
    while (want > start + lengths[piece]) start += lengths[piece++];
    const u = (want - start) / lengths[piece];
    const [p, q] = [path[piece], path[piece + 1]];
    const [[ax, az], [bx, bz]] = [outward(p, off), outward(q, off)];
    const [nx, nz] = [p.nx + (q.nx - p.nx) * u, p.nz + (q.nz - p.nz) * u];
    const long = Math.hypot(nx, nz);
    places.push({ x: ax + (bx - ax) * u, z: az + (bz - az) * u, nx: nx / long, nz: nz / long });
  }
  return places;
}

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

/** The adverts: simple shapes, no names. */
const ADVERTS: { back: string; draw(g: CanvasRenderingContext2D, w: number, h: number): void }[] = [
  {
    back: '#2a63ad',
    draw(g, w, h) {
      g.strokeStyle = '#e9eff6';
      g.lineWidth = 16;
      for (let x = -40; x < w + 40; x += 62) g.beginPath(), g.moveTo(x, h * 0.22), g.lineTo(x + 28, h / 2), g.lineTo(x, h * 0.78), g.stroke();
    },
  },
  {
    back: '#dfe5ec',
    draw(g, w, h) {
      g.fillStyle = '#1d3a6b';
      for (const u of [0.2, 0.5, 0.8]) {
        g.beginPath();
        for (let k = 0; k < 10; k++) {
          const [a, r] = [(k * Math.PI) / 5 - Math.PI / 2, h * (k % 2 ? 0.13 : 0.31)];
          g.lineTo(w * u + r * Math.cos(a), h * 0.52 + r * Math.sin(a));
        }
        g.fill();
      }
    },
  },
  {
    back: '#1d3a6b',
    draw(g, w, h) {
      g.fillStyle = '#dfe5ec';
      g.fillRect(0, h * 0.42, w, h * 0.16);
      g.beginPath();
      g.arc(w / 2, h / 2, h * 0.33, 0, 7);
      g.fill();
      g.fillStyle = '#1d3a6b';
      g.beginPath();
      for (let k = 0; k < 5; k++) g.lineTo(w / 2 + h * 0.15 * Math.sin(k * 1.2566), h / 2 - h * 0.15 * Math.cos(k * 1.2566));
      g.fill();
    },
  },
];

const BOARD_PIXELS = 246;

function paintGoal(g: CanvasRenderingContext2D, wide: number): void {
  g.fillStyle = '#10264a';
  g.fillRect(0, 0, wide, BOARD_PIXELS);
  g.fillStyle = '#ffffff';
  const font = (size: number) => `${size}px "Jersey 25", system-ui, sans-serif`;
  g.font = font(100);
  g.font = font(Math.min(200, (82 * wide) / g.measureText('GOAL!').width));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('GOAL!', wide / 2, BOARD_PIXELS / 2 + 8);
}

function paintAdvert(g: CanvasRenderingContext2D, wide: number, kind: number): void {
  const { back, draw } = ADVERTS[kind];
  g.fillStyle = back;
  g.fillRect(0, 0, wide, BOARD_PIXELS);
  draw(g, wide, BOARD_PIXELS);
}

function build() {
  const root = new THREE.Group();
  const { next, pick, span } = randomFrom(77);
  const wall = new Scenery();
  const stands = new Scenery();

  root.add(groundMesh(2800, 2000, 0, (g) => {
    g.fillStyle = '#8e99a3';
    g.fillRect(-1400, -1000, 2800, 2000);
    for (let i = 0; i < 70; i++) patch(g, span(-1400, 1400), span(-1000, 1000), span(90, 240), i % 2 ? '170,180,190' : '112,124,136', 0.3);
    // The grass goes on up to the stands, mown in the same stripes as the pitch.
    g.beginPath();
    g.roundRect(-BOWL_X + 26, -BOWL_Z + 26, (BOWL_X - 26) * 2, (BOWL_Z - 26) * 2, BOWL_CORNER - 26);
    g.save();
    g.clip();
    for (let k = -8; k < 8; k++) {
      g.fillStyle = k % 2 ? '#3d8a49' : '#36803f';
      g.fillRect(k * 100, -BOWL_Z, 100, BOWL_Z * 2);
    }
    g.restore();
    g.strokeStyle = '#dfe5e8';
    g.lineWidth = 7;
    g.stroke();
  }));

  // The long walls: boards between the posts that hold the rows.
  const posts = [-612, ...RODS.map(({ x }) => x), 612];
  const boards: { kind: number; width: number; material: THREE.MeshBasicMaterial; quiet: THREE.Texture; goal: THREE.Texture }[] = [];
  const face = (kind: number, w: number, x: number, z: number, turn: number) => {
    // Only the simplest one fits on a short board.
    const own = w < 80 ? 0 : kind % ADVERTS.length;
    let board = boards.find((other) => other.kind === own && other.width === w);
    if (!board) {
      const wide = Math.round(w * 3);
      const quiet = picture(wide, BOARD_PIXELS, (g) => paintAdvert(g, wide, own));
      const goal = picture(wide, BOARD_PIXELS, (g) => paintGoal(g, wide));
      board = { kind: own, width: w, quiet, goal, material: new THREE.MeshBasicMaterial({ map: quiet }) };
      boards.push(board);
    }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 82), board.material);
    mesh.position.set(x, 45, z);
    mesh.rotation.y = turn;
    mesh.renderOrder = WALL_ORDER;
    root.add(mesh);
  };
  for (const s of [1, -1]) {
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, b] = [posts[i] + 17, posts[i + 1] - 17];
      const [mid, w] = [(a + b) / 2, b - a];
      wall.box(w, 90, 20, mid, 45, s * 351, NAVY);
      wall.box(w, 7, 26, mid, 92, s * 353, WHITE);
      face(s > 0 ? i : i + 1, w - 4, mid, s * 340.6, s > 0 ? Math.PI : 0);
      face(i + 2, w - 4, mid, s * 361.4, s > 0 ? 0 : Math.PI);
      // Struts behind the boards.
      for (const x of [a + 12, b - 12]) wall.box(5, 74, 5, x, 34, s * 376, POST, { rx: -s * 0.42 });
    }
    for (const { x } of RODS) {
      wall.box(36, 100, 34, x, 50, s * 357.5, POST);
      wall.box(40, 7, 38, x, 101, s * 359, WHITE);
      for (const q of [1, -1]) wall.box(27, 27, 3, x, 77, s * 357.5 + q * 18, WHITE);
    }
  }

  const upright = new THREE.CylinderGeometry(1, 1, 1, 14);
  const ends = [1, -1].map((end) => {
    for (const s of [1, -1]) {
      const [near, far] = [116, 340];
      const [mid, w] = [(near + far) / 2, far - near];
      wall.box(20, 90, w, end * 611, 45, s * mid, NAVY);
      wall.box(26, 7, w, end * 613, 92, s * mid, WHITE);
      face(s * end > 0 ? 0 : 1, w - 4, end * 600.6, s * mid, (-end * Math.PI) / 2);
      face(2, w - 4, end * 621.4, s * mid, (end * Math.PI) / 2);
      // The corner, with its flag.
      wall.box(34, 100, 34, end * 612, 50, s * 352, POST);
      wall.box(38, 7, 38, end * 612, 101, s * 352, WHITE);
      wall.add(upright, WHITE, end * 612, 136, s * 352, { size: [2.2, 66, 2.2] });
      wall.box(30, 20, 2.5, end * 628, 157, s * 352, FLAG);
      // The goal: posts, and what stretches the net.
      wall.add(upright, WHITE, end * 600, 47, s * 106, { size: [6.5, 94, 6.5] });
      wall.add(upright, WHITE, end * 690, 45, s * 106, { size: [2.6, 90, 2.6] });
      wall.add(upright, WHITE, end * 645, 91, s * 106, { rz: Math.PI / 2, size: [2.6, 90, 2.6] });
      wall.add(upright, WHITE, end * 645, 2, s * 106, { rz: Math.PI / 2, size: [2.6, 90, 2.6] });
      // The legs of the scoreboard.
      wall.box(12, 122, 12, end * 742, 61, s * 120, POST);
    }
    wall.add(upright, WHITE, end * 600, 93, 0, { rx: Math.PI / 2, size: [6.5, 224, 6.5] });
    for (const y of [2, 91]) wall.add(upright, WHITE, end * 690, y, 0, { rx: Math.PI / 2, size: [2.6, 212, 2.6] });
    // The scoreboard leans back, so its face can be read from above.
    wall.box(10, 66, 372, end * 744, 136, 0, NAVY, { rz: -end * 0.75 });
    wall.box(12, 5, 380, end * (744 + 33 * Math.sin(0.75)), 136 + 33 * Math.cos(0.75), 0, WHITE, { rz: -end * 0.75 });
    wall.box(12, 5, 380, end * (744 - 33 * Math.sin(0.75)), 136 - 33 * Math.cos(0.75), 0, WHITE, { rz: -end * 0.75 });

    // The net. The back is a fine sheet, so that a goal can push it out.
    const net = (w: number, h: number, segments = 1) => {
      const map = picture(128, 128, (g) => {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 15;
        g.strokeRect(0, 0, 128, 128);
      });
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(Math.round(w / 12), Math.round(h / 12));
      const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });
      return new THREE.Mesh(new THREE.PlaneGeometry(w, h, segments, segments), material);
    };
    const back = net(212, 90, 14);
    back.rotation.y = (-end * Math.PI) / 2;
    back.position.set(end * 690, 45, 0);
    const roof = net(90, 212);
    roof.rotation.x = -Math.PI / 2;
    roof.position.set(end * 645, 91, 0);
    root.add(back, roof);
    for (const s of [1, -1]) {
      const side = net(90, 90);
      side.position.set(end * 645, 45, s * 106);
      root.add(side);
    }
    return { end, back: back.geometry.attributes.position as THREE.BufferAttribute };
  });

  // The stands.
  const blocks: Point[][] = [1, -1].map(endPath);
  for (let i = 0; i + 1 < RODS.length; i++) {
    for (const s of [1, -1]) {
      blocks.push([RODS[i].x + GANGWAY, RODS[i + 1].x - GANGWAY].map((x) => ({ x, z: s * BOWL_Z, nx: 0, nz: s })));
    }
  }
  // The fans of a team sit in the half behind its own goal, in two groups that jump in turn.
  const crowd = [1, -1].map((side) => [0, 1].map(() => ({ side, fans: new Scenery(), group: new THREE.Group() })));
  const body = new THREE.CapsuleGeometry(8, 9, 2, 7);
  const head = new THREE.SphereGeometry(6.4, 8, 6);
  const hair = new THREE.SphereGeometry(6.9, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.45);
  const plain = new THREE.BoxGeometry(1, 1, 1);
  for (const path of blocks) {
    stands.add(step(path, -8, 0, 0, FIRST_ROW + 15), SEAT, 0, 0, 0);
    for (let row = 0; row < ROWS; row++) {
      const top = rowTop(row);
      stands.add(step(path, row * ROW_DEPTH, (row + 1) * ROW_DEPTH, 0, top), CONCRETE[row % 2], 0, 0, 0);
      for (const { x, z, nx, nz } of along(path, (row + 0.6) * ROW_DEPTH, 27)) {
        const ry = Math.atan2(nx, nz);
        if (next() < 0.2) {
          stands.add(plain, SEAT, x, top + 5, z, { ry, size: [19, 5, 15] });
          stands.add(plain, SEAT, x + nx * 7, top + 14, z + nz * 7, { ry, size: [19, 17, 4] });
          continue;
        }
        const { fans } = crowd[x > 0 ? 0 : 1][next() < 0.5 ? 0 : 1];
        const tall = span(-1, 3);
        fans.add(body, pick(SHIRTS), x, top + 11 + tall, z, { ry, size: [1.1, 1, 0.85] });
        fans.add(head, pick(SKIN), x, top + 29 + tall, z);
        fans.add(hair, pick(HAIR), x + nx * 0.8, top + 29.6 + tall, z + nz * 0.8);
      }
    }
    const rim = ROWS * ROW_DEPTH;
    stands.add(step(path, rim, rim + 12, 0, rowTop(ROWS) + 34), WHITE, 0, 0, 0);
  }

  // Floodlights over the corners.
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      const [x, z] = [sx * 1045, sz * 735];
      const ry = Math.atan2(-x, -z);
      stands.add(new THREE.CylinderGeometry(8, 15, 430, 12), '#d3dae1', x, 215, z);
      stands.box(170, 92, 12, x, 452, z, POST, { ry });
      for (let i = 0; i < 5; i++) {
        for (let k = 0; k < 3; k++) {
          const off = (i - 2) * 32;
          const [cos, sin] = [Math.cos(ry), Math.sin(ry)];
          stands.box(25, 22, 8, x + off * cos + 6 * sin, 452 + (k - 1) * 28, z - off * sin + 6 * cos, '#fffbe6', { ry });
        }
      }
    }
  }
  // The boards may have been drawn before the font was there.
  document.fonts.load('96px "Jersey 25"').then(() => {
    for (const { goal, width } of boards) {
      paintGoal((goal.image as HTMLCanvasElement).getContext('2d')!, Math.round(width * 3));
      goal.needsUpdate = true;
    }
  }, () => {});
  wall.into(root, WALL_ORDER);
  stands.into(root);
  for (const { fans, group } of crowd.flat()) {
    fans.into(group);
    for (const mesh of group.children) mesh.castShadow = false;
    root.add(group);
  }

  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      for (const { material, quiet, goal } of boards) material.map = cheer > 0 ? goal : quiet;
      // Team 1 sits behind the goal at -x and scores at +x.
      crowd.forEach((halves) => halves.forEach(({ side, group }, turn) => {
        group.position.y = cheer > 0 && side === -end ? 15 * cheer * Math.abs(Math.sin((since * 2.4 + turn / 2) * Math.PI)) : 0;
      }));
      for (const { end: own, back } of ends) {
        const push = own === end && cheer > 0 ? 26 * Math.exp(-since * 3) * Math.sin(Math.min(1, since * 9) * (Math.PI / 2)) : 0;
        for (let i = 0; i < back.count; i++) {
          const [u, v] = [back.getX(i) / 106, back.getY(i) / 45];
          back.setZ(i, -push * (1 - u * u) * (1 - v * v));
        }
        back.needsUpdate = true;
      }
    },
  };
}

export const stadium: ArenaLook = {
  paint: {
    ...pitchPaint('#3f9150', '#4a9e5a', '#5fae69'),
    lines: '#f6faf4', bar: '#d3dae1', bumper: '#2b3648', scoreUnused: '#7489ab',
  },
  football: true,
  ink: '#17305a',
  sky: '#9cc7e4',
  bounce: '#8fa88f',
  sun: '#fffaf0',
  build,
};
