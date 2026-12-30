import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, groundMesh, pitchPaint, Scenery, WALL_ORDER } from './scenery.ts';
import { fadeEdges } from '../surroundings/kit.ts';
import { trackGround, trainingGround } from '../surroundings/training-ground.ts';

// Football stadium. Advertising boards hold the rows, and the goals are white frames with a net. Around it is a
// training ground without any crowd. After a goal the net bulges and the boards say so.

const WHITE = '#f4f6f8';
const POST = '#39465a';
const NAVY = '#17305a';
const FLAG = '#e8553d';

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
  const wall = new Scenery();

  trainingGround(root);
  root.add(fadeEdges(groundMesh(2800, 2000, 0, trackGround)));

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

  // The boards may have been drawn before the font was there.
  document.fonts.load('96px "Jersey 25"').then(() => {
    for (const { goal, width } of boards) {
      paintGoal((goal.image as HTMLCanvasElement).getContext('2d')!, Math.round(width * 3));
      goal.needsUpdate = true;
    }
  }, () => {});
  wall.into(root, WALL_ORDER);

  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      for (const { material, quiet, goal } of boards) material.map = cheer > 0 ? goal : quiet;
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
  haze: true,
  bounce: '#8fa88f',
  sun: '#fffaf0',
  build,
};
