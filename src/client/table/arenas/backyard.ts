import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, groundMesh, patch, pitchPaint, randomFrom, Scenery, surface, Swarm, WALL_ORDER } from './scenery.ts';

// A lawn behind the house. The fence is the wall that holds the rows, and a farmhouse stands behind
// either goal. Its walls and roof are solid in src/core/arena.ts, the things on the lawn are not.

const PLANKS = ['#efcf9a', '#e6c188', '#f4d9aa', '#dfb87c'];
const RED = ['#d9574a', '#cf4d41', '#e06355'];
const SHINGLES = ['#5f7f97', '#56758c', '#6a8ba3'];
const CREAM = '#fff3da';
const IRON = '#5b4632';
const FLOOR = '#c98a45';
const LIT = new THREE.Color('#ffe48a');

/** The pond, front left. */
const POND = { x: -560, z: 480 };

/** A flat flower, seen from above. */
function bloom(petals: number, radius: number, depth: number): THREE.BufferGeometry {
  const outline = Array.from({ length: petals * 8 }, (_, i) => {
    const a = (i / (petals * 8)) * Math.PI * 2;
    const k = radius * (0.72 + 0.28 * Math.abs(Math.cos((a * petals) / 2)) ** 0.6);
    return new THREE.Vector2(Math.cos(a) * k, Math.sin(a) * k);
  });
  return new THREE.ExtrudeGeometry(new THREE.Shape(outline), {
    depth, bevelSize: 1, bevelThickness: 1, bevelSegments: 1,
  }).rotateX(-Math.PI / 2);
}

function build() {
  const root = new THREE.Group();
  const { next, pick, span } = randomFrom(7);
  const lawn = new Scenery(true);
  const wall = new Scenery();

  root.add(groundMesh(2640, 1940, -50, (g) => {
    g.fillStyle = '#6fc256';
    g.fillRect(-1320, -1020, 2640, 1940);
    for (let i = 0; i < 150; i++) {
      patch(g, span(-1320, 1320), span(-1020, 920), span(90, 260), i % 2 ? '139,214,104' : '86,170,70', 0.34);
    }
    for (const [grow, color] of [[13, '#e3c88c'], [0, '#7fd3ee'], [-12, '#56bce2'], [-34, '#47aeda']] as const) {
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        const k = 1 + 0.07 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 5);
        g.lineTo(POND.x + (165 + grow) * k * Math.cos(a), POND.z + (72 + grow) * k * Math.sin(a));
      }
      g.fillStyle = color;
      g.fill();
    }
  }));

  // The fence. Its top is as high as the wall that the ball meets.
  const plank = (x: number, z: number, along: boolean) => {
    const h = 88 + span(-1.5, 1.5);
    const ry = along ? 0 : Math.PI / 2;
    const color = pick(PLANKS);
    wall.box(29, 92, 13, x, h - 46, z, color, { ry });
    wall.box(20.5, 20.5, 12, x, h, z, color, { ry, rz: Math.PI / 4 });
  };
  const post = (x: number, s: number) => {
    wall.box(36, 106, 36, x, 45, s * 358, '#b67a45');
    wall.box(42, 8, 40, x, 100, s * 361, '#d39c63');
  };
  for (const s of [1, -1]) {
    for (let x = -585; x <= 585; x += 30) if (!RODS.some((rod) => Math.abs(rod.x - x) < 16)) plank(x, s * 346.5, true);
    for (const y of [30, 72]) wall.box(1200, 13, 9, 0, y, s * 358, '#c58d55');
    for (const { x } of RODS) {
      post(x, s);
      for (const side of [1, -1]) wall.box(27, 27, 3, x, 77, s * 358 + side * 17.5, IRON);
    }
    for (const end of [1, -1]) {
      post(end * 618, s);
      for (let z = 215; z < 336; z += 30) plank(end * 606.5, s * z, false);
      for (const y of [30, 72]) wall.box(9, 13, 140, end * 617, y, s * 270, '#c58d55');
    }
  }

  // The farmhouses. The ball goes in through the barn door.
  const floors = [1, -1].map((end) => {
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) wall.box(12, 134, 25, end * 607, 67, s * (113 + i * 25), RED[i % 3]);
      for (let i = 0; i < 9; i++) {
        const up = (4 - Math.abs(i - 4)) * 17;
        wall.box(25, 134 + up, 12, end * (620 + i * 25), 67 + up / 2, s * 196, RED[i % 3]);
      }
      // The open doors, flat against the wall.
      const z = s * 149;
      wall.box(4, 88, 84, end * 602, 46, z, '#a8392f');
      for (const q of [1, -1]) {
        wall.box(4, 9, 86, end * 601, 46 + q * 40, z, CREAM);
        wall.box(4, 88, 9, end * 601, 46, z + q * 39, CREAM);
        wall.box(3, 9, 106, end * 601, 46, z, CREAM, { rx: q * 0.78 });
      }
      wall.box(12, 90, 8, end * 606, 45, s * 104, CREAM);
    }
    wall.box(12, 42, 200, end * 607, 115, 0, RED[0]);
    wall.box(8, 8, 390, end * 600, 90, 0, IRON);
    wall.box(12, 134, 384, end * 832, 67, 0, RED[1]);
    for (let i = 0; i <= 10; i++) {
      for (let k = 0; k < 10; k++) {
        const y = 138 + (5 - Math.abs(i - 5)) * 15;
        wall.box(32, 13, 43, end * (615 + i * 22), y, (k - 4.5) * 44 + (i % 2 ? 6 : -6), SHINGLES[(i * 2 + k) % 3]);
      }
    }
    wall.box(40, 80, 40, end * 700, 232, -130, '#b98a72');
    wall.box(50, 10, 50, end * 700, 274, -130, '#8d6552');
    const floor = glowing(90, 200);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(end * 645, 0.5, 0);
    root.add(floor);
    return { end, floor };
  });

  // A few tufts and flowers, a pond with two ducks, hay, and a hedge around it all.
  const free = (): [number, number] => {
    for (;;) {
      const [x, z] = [span(-1200, 1200), span(-900, 860)];
      const pond = ((x - POND.x) / 200) ** 2 + ((z - POND.z) / 105) ** 2 < 1;
      if (!pond && !(Math.abs(x) < 660 && Math.abs(z) < 400) && !(Math.abs(x) < 860 && Math.abs(z) < 230)) return [x, z];
    }
  };
  const blade = new THREE.ConeGeometry(3.4, 24, 6).translate(0, 12, 0);
  for (let i = 0; i < 100; i++) {
    const [x, z] = free();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + i;
      const size = span(0.7, 1.15);
      lawn.add(blade, pick(['#5fb248', '#83d162', '#54a542']), x + 3 * Math.cos(a), -2, z + 3 * Math.sin(a), {
        rx: 0.32 * Math.sin(a), rz: -0.32 * Math.cos(a), size: [size, size, size],
      });
    }
  }
  const [petals, heart, stalk] = [bloom(5, 12, 3), new THREE.SphereGeometry(4.6, 12, 8), new THREE.CylinderGeometry(1.6, 1.6, 18, 6)];
  for (let i = 0; i < 36; i++) {
    const [x, z] = free();
    lawn.add(stalk, '#4d9a3c', x, 7, z);
    lawn.add(petals, pick(['#ffffff', '#ff8fb1', '#ffd84d', '#b48cff']), x, 15, z, { ry: next() * 6 });
    lawn.add(heart, '#ffb52e', x, 19, z);
  }
  for (const [x, y, z, ry] of [[-850, 27, -400, 0.2], [-745, 27, -415, -0.1], [-800, 79, -408, 0.1]]) {
    lawn.box(96, 52, 62, x, y, z, '#f0cc62', { ry });
    lawn.box(6, 54, 64, x, y, z, '#b9853c', { ry });
  }
  for (let i = 0; i < 12; i++) {
    const a = i * 0.52 + 1.6;
    lawn.box(5, 42, 5, POND.x + 178 * Math.cos(a), 14, POND.z + 88 * Math.sin(a), '#4d9a3c', { rz: span(-0.12, 0.12) });
  }
  for (const [x, z, ry] of [[-620, 470, 1.1], [-520, 495, -0.7]]) {
    const part = (w: number, h: number, d: number, color: string, px: number, py: number, pz: number) =>
      lawn.box(w, h, d, x + px * Math.cos(ry) + pz * Math.sin(ry), py - 9, z - px * Math.sin(ry) + pz * Math.cos(ry), color, { ry });
    part(26, 22, 34, '#ffd84d', 0, 18, 0);
    part(14, 16, 10, '#ffd84d', 0, 28, -17);
    part(16, 18, 16, '#ffd84d', 0, 34, 14);
    part(8, 6, 10, '#ff9d2e', 0, 32, 25);
    for (const s of [1, -1]) {
      part(5, 14, 22, '#f2c232', s * 14, 19, -2);
      part(3, 4, 4, '#2b1a12', s * 8, 37, 18);
    }
  }
  for (let i = 0; i < 6; i++) lawn.box(424, 74, 74, -1050 + i * 420, 30, -780, i % 2 ? '#4a9a45' : '#469441');
  for (let i = 0; i < 4; i++) {
    for (const s of [1, -1]) lawn.box(74, 74, 414, s * 1240, 30, -600 + i * 410, i % 2 ? '#4a9a45' : '#469441');
  }
  wall.into(root, WALL_ORDER);
  lawn.into(root);

  const smoke = new Swarm(new THREE.SphereGeometry(15, 16, 12), Array(8).fill('#ffffff'), surface('plain'));
  smoke.mesh.castShadow = false;
  const straws = Array.from({ length: 60 }, () => ({
    z: span(-110, 110), vx: span(-0.15, 0.75), vy: span(0.5, 1), vz: span(-0.6, 0.6), turn: span(2, 9),
  }));
  const straw = new Swarm(new THREE.BoxGeometry(22, 5, 5), straws.map(() => pick(['#f5d674', '#e6bf52', CREAM])), surface('plain'));
  root.add(smoke.mesh, straw.mesh);

  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      smoke.mesh.visible = straw.mesh.visible = cheer > 0;
      for (const { end: own, floor } of floors) floor.material.color.set(FLOOR).lerp(LIT, own === end ? cheer : 0);
      if (cheer === 0) return;
      for (let i = 0; i < 8; i++) {
        const u = (since * 0.7 + i / 8) % 1;
        smoke.put(i, end * (700 + u * 70) + 9 * Math.sin(i * 2.4), 284 + u * 130, -130 - u * 80, Math.sin(u * Math.PI) * cheer * 1.6);
      }
      straws.forEach(({ z, vx, vy, vz, turn }, i) => {
        const y = 170 + vy * 420 * since - 420 * since * since;
        straw.put(i, end * (640 + vx * 260 * since), y, z + vz * 260 * since, Math.min(1, cheer * 2), turn * since);
      });
    },
  };
}

export const backyard: ArenaLook = {
  paint: {
    ...pitchPaint('#579460', '#609d69', '#72b07b'),
    lines: '#fbf3d6', bar: '#c9ced0', bumper: IRON, scoreUnused: '#a08a66',
  },
  ink: '#3d2413',
  sky: '#9ed8f2',
  bounce: '#8fbf6a',
  sun: '#ffffff',
  build,
};
