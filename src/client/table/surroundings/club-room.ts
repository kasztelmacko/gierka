import * as THREE from 'three';
import { ROOM_FLOOR, TABLE_BOTTOM } from '../../../core/index.ts';
import { LOOK, mix } from '../../../net/palette.ts';
import { randomFrom } from '../arenas/scenery.ts';
import { farGround, Shade, shapes, Spot, Surroundings } from './kit.ts';

// Around the standard table: it stands in a club room with a sofa, pinball machines, a pool table and a bar.

const { cyl, globe, cube } = shapes;
/** From the floor to the table. */
const LEGS = TABLE_BOTTOM - ROOM_FLOOR;

export function clubRoom(): THREE.Group {
  const root = new THREE.Group();
  const r = randomFrom(5);
  const s = new Surroundings();
  const shade = new Shade();
  const { light: CREAM, dark: NAVY } = LOOK;
  const [ROSE, WINE, GREEN, WOOD] = ['#ef476f', '#881b34', '#5b9c6b', '#a87b52'];
  const at = (x: number, z: number, turn = 0) => new Spot(s, x, z, turn, 1, ROOM_FLOOR);

  // Legs under the table.
  const t = at(0, 0);
  for (const u of [-560, 560]) {
    for (const v of [-340, 340]) t.box(86, LEGS, 86, u, 0, v, mix(CREAM, NAVY, 0.12)).box(96, 26, 96, u, 0, v, NAVY);
    t.box(50, 50, 640, u, 190, 0, mix(CREAM, NAVY, 0.2));
  }
  shade.add(0, 0, 1000, 680);

  // A corner sofa with a low table.
  shade.add(-820, -1700, 1000, 420);
  const sofa = at(-820, -1760);
  sofa.box(1500, 200, 520, 0, 50, 0, WINE).box(1500, 460, 150, 0, 50, -240, mix(WINE, '#000000', 0.15));
  for (const u of [-690, 690]) sofa.box(140, 340, 540, u, 50, 0, mix(WINE, '#000000', 0.08));
  for (const u of [-420, 0, 420]) sofa.box(405, 90, 420, u, 240, 40, mix(WINE, ROSE, 0.22));
  sofa.box(260, 230, 90, -480, 320, -110, CREAM, 0.2, -0.3).box(260, 230, 90, 470, 320, -110, LOOK.second, -0.2, -0.3);
  shade.add(-820, -1130, 480, 240);
  const low = at(-820, -1130);
  low.box(820, 50, 400, 0, 260, 0, WOOD);
  for (const u of [-350, 350]) for (const v of [-150, 150]) low.box(50, 260, 50, u, 0, v, mix(WOOD, '#000000', 0.25));
  low.put(cyl, ROSE, -200, 360, 20, [42, 100, 42]).put(cyl, CREAM, -60, 355, -80, [42, 90, 42]).box(260, 24, 190, 190, 310, 20, CREAM, 0.3).put(cyl, '#e9b93f', 190, 342, 20, [80, 14, 80]);

  // Pinball machines, whose colourful tops can be seen from above.
  [[ROSE, 480], ['#1d9db2', 1010], ['#e9b93f', 1540]].forEach(([color, x], i) => {
    const c = color as string;
    shade.add(x as number, -1420, 330, 520);
    const p = at(x as number, -1420, -0.05 * i);
    for (const u of [-185, 185]) for (const v of [-420, 420]) p.box(36, 640, 36, u, 0, v, '#c9ced0');
    const tilt = 0.09;
    p.box(440, 210, 940, 0, 590, 0, NAVY, 0, tilt).box(24, 40, 960, -216, 785, 0, c, 0, tilt).box(24, 40, 960, 216, 785, 0, c, 0, tilt);
    p.box(410, 10, 900, 0, 797, 0, mix(c, NAVY, 0.45), 0, tilt).box(450, 60, 40, 0, 730, 478, c);
    const on = (shape: THREE.BufferGeometry, k: string, u: number, v: number, size: [number, number, number], turn = 0) => p.put(shape, k, u, 812 - v * tilt, v, size, turn, tilt);
    for (const [u, v] of [[-90, -210], [90, -230], [0, -90]]) on(cyl, CREAM, u, v, [62, 26, 62]), on(cyl, c, u, v, [44, 44, 44]);
    for (const [u, v, k] of [[-150, 40, '#83d483'], [150, 20, '#83d483'], [-150, -330, ROSE], [150, -340, '#e9b93f'], [0, -350, CREAM]] as const) on(cyl, k, u, v, [26, 22, 26]);
    for (const q of [-1, 1]) on(cube, CREAM, q * 72, 330, [116, 22, 24], -q * 0.45), on(cube, c, q * 160, 210, [20, 24, 190], q * 0.35);
    on(globe, '#f7f8ff', 60, 120, [20, 20, 20]);
    p.box(470, 640, 130, 0, 830, -470, NAVY).box(420, 330, 14, 0, 940, -402, mix(c, '#ffffff', 0.3));
  });

  // A pool table on the right.
  shade.add(1960, -480, 900, 640, 0.3);
  const pool = at(1960, -480, 0.3);
  pool.box(1500, 130, 860, 0, 620, 0, WOOD).box(1330, 30, 690, 0, 725, 0, '#2f8f6b');
  for (const u of [-640, 640]) for (const v of [-330, 330]) pool.box(120, 620, 120, u, 0, v, mix(WOOD, '#000000', 0.25));
  for (const u of [-665, 0, 665]) for (const v of [-345, 345]) pool.put(cyl, '#1b1714', u, 752, v, [46, 10, 46]);
  const BALLS = [ROSE, '#e9b93f', '#236ead', '#da5717', '#4a1468', '#0a5f38', '#f7f8ff', '#1b1714', '#c61f29', '#1d9db2'];
  BALLS.forEach((c, i) => {
    const row = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2);
    pool.put(globe, c, 300 + row * 58, 782, (i - (row * (row + 1)) / 2 - row / 2) * 64, [30, 30, 30]);
  });
  pool.put(globe, '#f7f8ff', -380, 782, 30, [30, 30, 30]).put(cyl, CREAM, -40, 776, 210, [9, 900, 9], 0.1, 0, Math.PI / 2);

  // A bar on the left, with stools.
  shade.add(-2230, -700, 330, 800);
  const bar = at(-2280, -700);
  bar.box(420, 960, 1500, 0, 0, 0, mix(NAVY, CREAM, 0.16)).box(520, 60, 1580, 20, 960, 0, CREAM);
  for (let i = 0; i < 6; i++) bar.box(20, 700, 190, 214, 130, -600 + i * 240, mix(NAVY, CREAM, 0.26));
  for (const [v, c] of [[-480, ROSE], [-400, '#83d483'], [160, CREAM]] as const) bar.put(cyl, c, 60, 1080, v, [34, 130, 34]);
  for (const v of [-480, 0, 480]) {
    shade.add(-1830, -700 + v, 150, 130);
    at(-1830, -700 + v).put(cyl, mix(NAVY, CREAM, 0.4), 0, 12, 0, [140, 24, 140]).put(cyl, mix(NAVY, CREAM, 0.4), 0, 320, 0, [22, 620, 22]).put(cyl, ROSE, 0, 650, 0, [150, 70, 150]);
  }

  // Bean bags, plants and a lamp.
  for (const [x, z, c] of [[-1450, 420, '#e9b93f'], [1420, 760, ROSE], [-1250, 1150, '#1d9db2']] as const) {
    shade.add(x, z, 330, 290);
    at(x, z).put(globe, c, 0, 130, 0, [270, 170, 250]).put(globe, c, -50, 270, -50, [190, 170, 180]);
  }
  for (const [x, z, k] of [[230, -1880, 1], [-1800, -1850, 1.15], [2650, -1500, 1.1], [1330, -760, 0.7]]) {
    shade.add(x, z, 230 * k, 200 * k);
    const p = new Spot(s, x, z, r.next() * 6, k, ROOM_FLOOR);
    p.put(cyl, CREAM, 0, 130, 0, [130, 260, 130]).put(cyl, '#4d3626', 0, 262, 0, [112, 8, 112]);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4;
      const out = 60 + (i % 4) * 42;
      p.put(globe, i % 2 ? GREEN : mix(GREEN, '#000000', 0.18), Math.cos(a) * out, 420 + (i % 5) * 88, Math.sin(a) * out, [54, 190, 26], -a, 0, -0.55);
    }
  }
  // The walls: panels below, paint above, and pictures.
  const WALL = mix(NAVY, CREAM, 0.2);
  const back = at(0, -2080);
  back.box(6000, 1900, 40, 0, 0, -20, WALL).box(6000, 60, 60, 0, 0, 0, CREAM);
  for (const x of [-1300, -820, -340]) back.box(340, 420, 24, x, 700, 16, CREAM).box(290, 370, 26, x, 725, 18, x === -820 ? ROSE : x < -1000 ? '#1d9db2' : '#e9b93f').put(globe, CREAM, x, 910, 30, [86, 86, 14]);
  for (const q of [-1, 1]) at(q * 2900, 0).box(40, 1900, 4400, 0, 0, 0, mix(WALL, NAVY, 0.25)).box(60, 60, 4400, -q * 10, 0, 0, CREAM);

  root.add(farGround(6000, 4400, 0, 0, ROOM_FLOOR, (g) => {
    g.fillStyle = '#5d4636';
    g.fillRect(-3000, -2200, 6000, 4400);
    for (let z = -2200; z < 2200; z += 130) {
      for (let x = -3000 - r.span(0, 700); x < 3000; ) {
        const long = r.span(600, 1100);
        g.fillStyle = r.pick(['#7b5c45', '#745641', '#83634a', '#6e523e']);
        g.fillRect(x, z, long - 7, 124);
        x += long;
      }
    }
    // The rug.
    const rug = (grow: number, color: string) => ((g.fillStyle = color), g.beginPath(), g.roundRect(-1180 - grow, -840 - grow, 2360 + grow * 2, 1680 + grow * 2, 150 + grow), g.fill());
    rug(70, CREAM);
    rug(44, '#0f5468');
    rug(-40, mix('#0f5468', CREAM, 0.2));
    rug(-64, '#0f5468');
    g.fillStyle = mix('#0f5468', CREAM, 0.12);
    for (let i = -4; i <= 4; i++) for (let k = -3; k <= 3; k++) if ((i + k) % 2) g.beginPath(), g.roundRect(i * 240 - 100, k * 240 - 100, 200, 200, 44), g.fill();
    // The sun does not reach down here.
    shade.paint(g, '20,16,20', 0.5, true);
  }, 0.4));
  s.into(root);
  // The sun would light a part of the room only, and the painted shadows are enough.
  root.traverse((part) => {
    part.castShadow = part.receiveShadow = false;
  });
  return root;
}
