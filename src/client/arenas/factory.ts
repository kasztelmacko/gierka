import * as THREE from 'three';
import { RODS } from '../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, GOAL_SECONDS, groundMesh, patch, pitchPaint, randomFrom, Scenery, surface, Swarm, WALL_ORDER } from './scenery.ts';

// An old factory. Steel sheet between riveted beams holds the rows, and the goals are the loading
// doors of two brick halls. After a goal the factory runs for a moment: gears, belts and steam.
// The walls, the halls and the chimneys are solid in src/core/arena.ts.

const BRICK = ['#a9634b', '#9c5843', '#b46f55', '#a25d49'];
const SHEET = ['#6f8d98', '#688590'];
const BEAM = '#46535c';
const RIVET = '#6d7c86';
const DARK = '#2f363c';
const YELLOW = '#eeb63c';
const GLASS = '#bfe0e6';
const CARTON = ['#c99a63', '#bd8d57', '#d3a670'];
const DOOR_FLOOR = '#5a5552';
const DOOR_BACK = '#241f20';
const LIT = new THREE.Color('#ffd98c');
const LAMP = 7000;

/** Half the width of a hall, and the height of its flat front roof. */
const HALL = 252;
const ROOF = 160;

/** The belts run between two machines, and the cartons lie this far apart. */
const BELT_Z = 485;
const BELT_END = 560;
const STEP = 140;

function gearShape(teeth: number, r: number, deep: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    for (const [at, size] of [[0, 0.8], [0.22, 1], [0.5, 1], [0.72, 0.8]]) {
      const a = ((i + at) / teeth) * Math.PI * 2;
      shape.lineTo(Math.cos(a) * r * size, Math.sin(a) * r * size);
    }
  }
  shape.holes.push(new THREE.Path().absarc(0, 0, r * 0.28, 0, Math.PI * 2, true));
  return new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -deep / 2);
}

function build() {
  const root = new THREE.Group();
  const { pick, span } = randomFrom(31);
  const wall = new Scenery();
  const yard = new Scenery();

  root.add(groundMesh(2800, 2000, 0, (g) => {
    g.fillStyle = '#918f8a';
    g.fillRect(-1400, -1000, 2800, 2000);
    for (let i = 0; i < 130; i++) {
      patch(g, span(-1400, 1400), span(-1000, 1000), span(90, 260), i % 2 ? '172,169,160' : '112,112,112', 0.3);
    }
    // The joints between slabs of concrete.
    g.strokeStyle = 'rgba(70,70,72,0.35)';
    g.lineWidth = 4;
    g.beginPath();
    for (let x = -1300; x <= 1300; x += 260) g.moveTo(x, -1000), g.lineTo(x, 1000);
    for (let z = -910; z <= 910; z += 260) g.moveTo(-1400, z), g.lineTo(1400, z);
    g.stroke();
    // The lines that people walk behind.
    g.strokeStyle = '#d9ad47';
    g.lineWidth = 12;
    for (const s of [1, -1]) {
      g.beginPath();
      g.roundRect(-700, s > 0 ? 412 : -558, 1400, 146, 18);
      g.stroke();
    }
  }));

  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 18);
  const rivet = new THREE.SphereGeometry(2.6, 8, 6);
  /** Steel sheet with ribs, along x or z. */
  const sheet = (from: number, to: number, at: number, out: number, along: boolean) => {
    const length = Math.round(to - from);
    const mid = (from + to) / 2;
    const put = (l: number, h: number, d: number, m: number, y: number, aside: number, color: string) =>
      along ? wall.box(l, h, d, m, y, at + out * aside, color) : wall.box(d, h, l, at + out * aside, y, m, color);
    put(length, 88, 14, mid, 46, 7, SHEET[1]);
    const count = Math.round(length / 21);
    for (let i = 0; i < count; i++) put(11, 86, 24, from + ((i + 0.5) * length) / count, 46, 12, SHEET[0]);
    put(length, 12, 32, mid, 98, 16, '#7b8a93');
    put(length, 10, 30, mid, 5, 15, BEAM);
  };
  const beam = (x: number, s: number) => {
    for (const q of [1, -1]) wall.box(9, 104, 40, x + q * 15, 52, s * 360, BEAM);
    wall.box(26, 102, 28, x, 51, s * 360, DARK);
    wall.box(44, 8, 44, x, 101, s * 362, '#b4bec3');
    for (const q of [1, -1]) for (const p of [1, -1]) wall.add(rivet, RIVET, x + q * 15, 105.5, s * 362 + p * 14);
  };
  const posts = [-618, ...RODS.map(({ x }) => x), 618];
  for (const s of [1, -1]) {
    for (let i = 0; i + 1 < posts.length; i++) sheet(posts[i] + 19, posts[i + 1] - 19, s * 341, s, true);
    for (const x of posts) beam(x, s);
    for (const { x } of RODS) for (const q of [1, -1]) wall.box(28, 28, 3, x, 77, s * 360 + q * 20, YELLOW);
  }

  /** Bricks along z on the front of a hall, or along x on its side. */
  const bricks = (from: number, to: number, y0: number, y1: number, at: number, along: boolean) => {
    const rows = Math.round((y1 - y0) / 16);
    const h = (y1 - y0) / rows;
    const count = Math.max(1, Math.round((to - from) / 38));
    const w = (to - from) / count;
    for (let row = 0; row < rows; row++) {
      const edges = row % 2 ? [from, ...Array.from({ length: count }, (_, i) => from + (i + 0.5) * w), to] : Array.from({ length: count + 1 }, (_, i) => from + i * w);
      for (let i = 0; i + 1 < edges.length; i++) {
        const length = Math.round(edges[i + 1] - edges[i]) - 1;
        const [m, y] = [(edges[i] + edges[i + 1]) / 2, y0 + (row + 0.5) * h];
        if (along) wall.box(length, h - 1, 14, m, y, at, pick(BRICK));
        else wall.box(14, h - 1, length, at, y, m, pick(BRICK));
      }
    }
  };
  const halls = [1, -1].map((end) => {
    const at = (x: number) => end * x;
    const alongX = (from: number, to: number): [number, number] => (end > 0 ? [from, to] : [-to, -from]);
    for (const s of [1, -1]) {
      bricks(...(s > 0 ? [106, HALL] : [-HALL, -106]) as [number, number], 0, ROOF, at(609), false);
      bricks(...alongX(616, 860), 0, ROOF, s * (HALL - 7), true);
      sheet(...(s > 0 ? [HALL, 341] : [-341, -HALL]) as [number, number], at(603), end, false);
      // The guides of the door, with warning stripes.
      for (let k = 0; k < 6; k++) wall.box(13, 15.5, 11, at(607), 8 + k * 15.6, s * 106, k % 2 ? DARK : YELLOW);
      wall.box(90, 94, 4, at(648), 47, s * 102, '#6d4638');
      // A window on either side.
      wall.box(5, 46, 62, at(601), 92, s * 192, BEAM);
      for (const p of [1, -1]) for (const y of [81, 103]) wall.box(5, 19, 26, at(599.5), y, s * 192 + p * 15, GLASS);
    }
    bricks(-106, 106, 110, ROOF, at(609), false);
    wall.box(24, 16, 226, at(608), 102, 0, BEAM);
    for (let k = -5; k <= 5; k++) wall.add(rivet, RIVET, at(595.5), 102, k * 20);
    // The door is rolled up, with its last slats showing.
    wall.add(cylinder, '#8b989f', at(628), 101, 0, { rx: Math.PI / 2, size: [12, 200, 12] });

    // A flat roof that the score stands on, then the teeth with their windows.
    wall.box(104, 10, HALL * 2 + 8, at(655), ROOF, 0, '#6b6f72');
    wall.box(12, 12, HALL * 2 + 12, at(606), ROOF + 8, 0, '#83888b');
    for (let k = 0; k < 3; k++) {
      const x = 707 + k * 52;
      const tooth = new THREE.Shape([[at(x), ROOF - 4], [at(x + 52), ROOF - 4], [at(x + 52), ROOF + 2], [at(x + 3), ROOF + 44], [at(x), ROOF + 44]].map(([a, b]) => new THREE.Vector2(a, b)));
      wall.add(new THREE.ExtrudeGeometry(tooth, { depth: HALL * 2, bevelEnabled: false }).translate(0, 0, -HALL), k % 2 ? '#5b6b75' : '#647580', 0, 0, 0);
      for (let i = 0; i < 9; i++) wall.box(4, 32, 48, at(x - 1), ROOF + 24, (i - 4) * 55, GLASS);
    }
    wall.box(12, ROOF, HALL * 2, at(860), ROOF / 2, 0, BRICK[1]);
    // The chimneys stand at the back, away from the score.
    for (const [x, z, r, top] of [[800, -172, 27, 300], [812, -104, 20, 250]]) {
      wall.add(new THREE.CylinderGeometry(r * 0.8, r, top - ROOF, 20), BRICK[0], at(x), (top + ROOF) / 2, z);
      for (const y of [top - 34, top - 4]) wall.add(new THREE.CylinderGeometry(r * 0.8 + 4, r * 0.8 + 4, 9, 20), '#7d4636', at(x), y, z);
      wall.add(cylinder, DARK, at(x), top + 1, z, { size: [r * 0.6, 2, r * 0.6] });
    }

    const floor = glowing(92, 202);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(at(647), 0.5, 0);
    const back = glowing(206, 96);
    back.rotation.y = (-end * Math.PI) / 2;
    back.position.set(at(691), 48, 0);

    // Two gears over the door that fit into each other.
    const gears = ([[-14, 23, 12, '#c98a3a'], [21, 15, 8, '#8f9aa1']] as const).map(([z, r, teeth, color], i) => {
      const gear = new THREE.Mesh(gearShape(teeth, r, 8), surface('plain', color));
      gear.rotation.y = Math.PI / 2;
      gear.position.set(at(596), 137, z);
      gear.castShadow = true;
      gear.renderOrder = WALL_ORDER;
      return { gear, turn: i === 0 ? 1 : -12 / 8 };
    });
    const beacons = [1, -1].map((s) => {
      wall.add(cylinder, DARK, at(597), 123, s * 192, { size: [9, 5, 9] });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(8, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.5, 1), new THREE.MeshBasicMaterial());
      beacon.position.set(at(597), 125, s * 192);
      return beacon;
    });
    const light = new THREE.PointLight('#ffb960', LAMP, 420, 2);
    light.position.set(at(555), 160, 0);
    root.add(floor, back, light, ...gears.map(({ gear }) => gear), ...beacons);
    return { end, floor, back, gears, beacons, light };
  });

  // The belts, each between two machines.
  for (const s of [1, -1]) {
    const z = s * BELT_Z;
    yard.box(BELT_END * 2, 8, 62, 0, 30, z, '#3a3f44');
    for (const q of [1, -1]) yard.box(BELT_END * 2, 13, 6, 0, 31, z + q * 34, '#71838d');
    for (let x = -480; x <= 480; x += 160) for (const q of [1, -1]) yard.box(9, 27, 9, x, 13, z + q * 32, BEAM);
    for (const end of [1, -1]) {
      yard.box(92, 88, 104, end * (BELT_END + 34), 44, z, '#5f7f7a');
      yard.box(98, 9, 110, end * (BELT_END + 34), 88, z, '#4e6a66');
      yard.box(6, 56, 66, end * (BELT_END - 12), 56, z, DARK);
      yard.add(cylinder, YELLOW, end * (BELT_END + 46), 96, z + 22, { size: [13, 10, 13] });
    }
  }
  // A few drums and crates.
  for (const [x, z, color] of [[-790, 470, '#4f7f94'], [-742, 500, '#4f7f94'], [780, -478, '#4f7f94'], [828, -500, '#b5563f']] as const) {
    yard.add(cylinder, color, x, 30, z, { size: [23, 60, 23] });
    for (const y of [2, 21, 40, 59]) yard.add(cylinder, '#3f626f', x, y, z, { size: [24.5, 3, 24.5] });
  }
  for (const [x, y, z, ry] of [[790, 32, 480, 0.12], [862, 32, 500, -0.15], [822, 91, 488, 0.05], [-800, 32, -490, 0.1]]) {
    yard.box(62, 58, 58, x, y, z, '#b58a55', { ry });
    for (const q of [1, -1]) yard.box(65, 9, 61, x, y + q * 23, z, '#94703f', { ry });
  }
  wall.into(root, WALL_ORDER);
  yard.into(root);

  const places = [1, -1].flatMap((s) => Array.from({ length: (BELT_END * 2) / STEP }, (_, i) => ({ s, x: -BELT_END + i * STEP })));
  const cartons = new Swarm(new THREE.BoxGeometry(50, 34, 42), places.map(() => pick(CARTON)), surface('plain'));
  const tape = new Swarm(new THREE.BoxGeometry(50.6, 34.6, 8), places.map(() => '#ecdcb4'), surface('plain'));
  cartons.mesh.visible = tape.mesh.visible = true;
  cartons.mesh.receiveShadow = true;
  const steam = new Swarm(new THREE.SphereGeometry(17, 16, 12), Array(14).fill('#ffffff'), surface('plain'));
  steam.mesh.castShadow = false;
  root.add(cartons.mesh, tape.mesh, steam.mesh);

  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      steam.mesh.visible = cheer > 0;
      // How far the machines have run. They stop where they began, one carton further.
      const u = cheer > 0 ? since / GOAL_SECONDS : 0;
      const run = u * u * (3 - 2 * u);
      for (const { end: own, floor, back, gears, beacons, light } of halls) {
        const share = own === end ? cheer : 0;
        floor.material.color.set(DOOR_FLOOR).lerp(LIT, share);
        back.material.color.set(DOOR_BACK).lerp(LIT, share * 0.8);
        light.intensity = LAMP * (1 + 7 * share);
        const flash = share * (0.5 + 0.5 * Math.cos(since * 14));
        for (const beacon of beacons) beacon.material.color.set('#c8622c').lerp(LIT, flash);
        for (const { gear, turn } of gears) gear.rotation.z = own === end ? turn * run * Math.PI : 0;
      }
      places.forEach(({ s, x }, i) => {
        for (const part of [cartons, tape]) part.put(i, s * (x + run * STEP), 51.5, s * BELT_Z, 1);
      });
      if (cheer === 0) return;
      for (let i = 0; i < 14; i++) {
        const small = i % 2;
        const rise = (since * 0.75 + i / 14) % 1;
        const [x, y, z] = small ? [812, 262, -104] : [800, 312, -172];
        steam.put(i, end * (x + rise * 60) + 8 * Math.sin(i * 2.4), y + rise * 130, z - rise * 40, Math.sin(rise * Math.PI) * cheer * (small ? 1.2 : 1.7));
      }
    },
  };
}

export const factory: ArenaLook = {
  paint: {
    ...pitchPaint('#69889b', '#7291a4', '#84a4b7'),
    lines: '#f6f0dc', bar: '#d3d7d9', bumper: '#39424a', scoreUnused: '#8d949a',
  },
  ink: '#232b31',
  sky: '#565b5f',
  bounce: '#9a948a',
  sun: '#fff3df',
  build,
};
