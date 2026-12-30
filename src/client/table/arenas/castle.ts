import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, groundMesh, patch, pitchPaint, randomFrom, Scenery, surface, Swarm, WALL_ORDER } from './scenery.ts';

// A castle. Its curtain wall holds the rows, and the goals are the gates of two gatehouses, with the
// score on their battlements. A moat goes around it all. The walls, the gatehouses and the towers are
// solid in src/core/arena.ts.

const STONE = ['#cfc5b3', '#c4b9a6', '#d8cfbe', '#bbb09e'];
const DARK_STONE = ['#a89d8d', '#9d9283', '#b2a797'];
const ROOF = ['#7a4b8c', '#6f4380', '#865599'];
const WOOD = '#8a5f3c';
const IRON = '#4a4752';
const GOLD = '#f2c14e';
const GATE_FLOOR = '#6b5a4c';
const GATE_BACK = '#2a2226';
const LIT = new THREE.Color('#ffdc85');
const TORCH = 7000;

/** Height of the crossbar's top, where the front of the gatehouse begins. */
const GATE_TOP = 94;
const ROOF_TOP = 160;

function build() {
  const root = new THREE.Group();
  const { next, pick, span } = randomFrom(23);
  const wall = new Scenery();
  const yard = new Scenery(true);

  /** A rectangle with round corners around the middle. */
  const ring = (g: CanvasRenderingContext2D, x: number, z: number, corner: number, color: string) => {
    g.beginPath();
    g.roundRect(-x, -z, x * 2, z * 2, corner);
    g.fillStyle = color;
    g.fill();
  };
  root.add(groundMesh(2800, 2000, 0, (g) => {
    g.fillStyle = '#86b765';
    g.fillRect(-1400, -1000, 2800, 2000);
    for (let i = 0; i < 150; i++) {
      patch(g, span(-1400, 1400), span(-1000, 1000), span(90, 260), i % 2 ? '160,205,120' : '104,158,82', 0.32);
    }
    ring(g, 1022, 586, 150, '#c9b48a');
    ring(g, 1010, 574, 140, '#5fb0c9');
    ring(g, 996, 560, 128, '#4a9fbd');
    ring(g, 940, 504, 100, '#5fb0c9');
    ring(g, 926, 490, 90, '#c9b48a');
    ring(g, 914, 478, 80, '#b9a98c');
    for (let i = 0; i < 500; i++) {
      const [x, z] = [span(-900, 900), span(-464, 464)];
      g.fillStyle = pick(['#c6b79b', '#ad9d81', '#bfaf92']);
      g.beginPath();
      g.ellipse(x, z, span(5, 13), span(4, 9), next() * 3, 0, 7);
      g.fill();
    }
  }));

  /** Rows of blocks between two points along x or z, shifted by half a block in every other row. */
  const course = (from: number, to: number, y: number, h: number, deep: number, at: number, along: 'x' | 'z', shift: boolean) => {
    const count = Math.max(1, Math.round((to - from) / 58));
    const w = (to - from) / count;
    const edges = shift && count > 1 ? [from, ...Array.from({ length: count }, (_, i) => from + (i + 0.5) * w), to] : Array.from({ length: count + 1 }, (_, i) => from + i * w);
    for (let i = 0; i + 1 < edges.length; i++) {
      const [mid, length] = [(edges[i] + edges[i + 1]) / 2, Math.round(edges[i + 1] - edges[i]) - 1];
      if (along === 'x') wall.box(length, h - 1, deep, mid, y + h / 2, at, pick(STONE));
      else wall.box(deep, h - 1, length, at, y + h / 2, mid, pick(STONE));
    }
  };
  /** A round tower of blocks, up to that height. */
  const tower = (x: number, z: number, r: number, top: number) => {
    const count = Math.round((2 * Math.PI * r) / 27);
    const rows = Math.round(top / 27);
    const [w, h] = [Math.round((2 * Math.PI * r) / count) + 1, top / rows];
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < count; i++) {
        const a = ((i + (row % 2) / 2) / count) * Math.PI * 2;
        wall.box(w, h - 1, 16, x + (r - 8) * Math.sin(a), (row + 0.5) * h, z + (r - 8) * Math.cos(a), pick(STONE), { ry: a });
      }
    }
    wall.add(new THREE.CylinderGeometry(r - 10, r - 10, 4, 24), DARK_STONE[0], x, top - 4, z);
  };
  const crown = (x: number, z: number, r: number, y: number, count: number) => {
    wall.add(new THREE.CylinderGeometry(r + 5, r, 10, 24), DARK_STONE[1], x, y, z);
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count) * Math.PI * 2;
      wall.box(17, 18, 12, x + (r - 2) * Math.sin(a), y + 12, z + (r - 2) * Math.cos(a), pick(STONE), { ry: a });
    }
  };

  // The curtain wall, with a stone pier at every row.
  const piers = [-600, ...RODS.map(({ x }) => x), 600];
  for (const s of [1, -1]) {
    for (let i = 0; i + 1 < piers.length; i++) {
      const [a, b] = [piers[i], piers[i + 1]];
      for (let k = 0; k < 3; k++) course(a, b, k * 28, 28, 33, s * 357, 'x', k % 2 === 1);
      const room = b - a - 40;
      const count = Math.max(1, Math.round(room / 44));
      for (let k = 0; k < count; k++) wall.box(25, 21, 33, a + 20 + ((k + 0.5) * room) / count, 94, s * 357, pick(STONE));
    }
    for (const { x } of RODS) {
      wall.box(38, 100, 37, x, 50, s * 358.5, '#b3a795');
      wall.box(44, 9, 42, x, 100, s * 361, '#d8cfbe');
      for (const q of [1, -1]) wall.box(28, 28, 3, x, 77, s * 358.5 + q * 18.5, IRON);
    }
  }

  const gates = [1, -1].map((end) => {
    // The wall between the gatehouse and the corner towers.
    for (const s of [1, -1]) {
      const [from, to] = s > 0 ? [176, 345] : [-345, -176];
      for (let k = 0; k < 3; k++) course(from, to, k * 28, 28, 34, end * 618, 'z', k % 2 === 1);
      for (let k = 0; k < 3; k++) wall.box(34, 21, 26, end * 618, 94, s * (205 + k * 44), pick(STONE));
      tower(end * 648, s * 386, 48, 108);
      crown(end * 648, s * 386, 48, 108, 8);

      // The front and side of the gatehouse.
      for (let k = 0; k < 6; k++) {
        const h = ROOF_TOP / 6;
        course(...(s > 0 ? [100, 176] : [-176, -100]) as [number, number], k * h, h, 22, end * 612, 'z', k % 2 === 1);
        course(...(end > 0 ? [602, 760] : [-760, -602]) as [number, number], k * h, h, 18, s * 167, 'x', k % 2 === 1);
      }
      // The towers behind it, with the only tall roofs, away from the score and the pitch.
      const [x, z] = [end * 768, s * 178];
      tower(x, z, 50, 186);
      wall.add(new THREE.CylinderGeometry(56, 51, 12, 24), DARK_STONE[1], x, 190, z);
      for (let k = 0; k < 4; k++) {
        const [low, high] = [62 - k * 15, 62 - (k + 1) * 15 + 3];
        wall.add(new THREE.CylinderGeometry(Math.max(high, 1), low, 26, 20), ROOF[k % 3], x, 208 + k * 24, z, { ry: k * 0.16 });
      }
      wall.add(new THREE.CylinderGeometry(1.8, 1.8, 44, 6), IRON, x, 318, z);
      wall.add(new THREE.SphereGeometry(4.5, 10, 8), GOLD, x, 341, z);
      wall.box(34, 17, 2.5, x + 18, 328, z, GOLD);
      for (const y of [70, 130]) wall.box(4, 26, 9, x - end * 49, y, z, IRON);
    }
    // Over the gate: flat stones, and an arch that stands out of the wall.
    for (let k = 0; k < 2; k++) course(-100, 100, GATE_TOP + k * 33, 33, 22, end * 612, 'z', k % 2 === 1);
    for (let i = -4; i <= 4; i++) {
      const a = i * 0.215;
      wall.box(13, i === 0 ? 34 : 27, 25, end * 603, 6 + 112 * Math.cos(a * 0.62) + (i === 0 ? 4 : 0), 128 * Math.sin(a), pick(DARK_STONE), { rx: a * 0.75 });
    }
    // The roof, with the battlements that the score stands behind.
    wall.box(140, 8, 320, end * 690, ROOF_TOP - 2, 0, '#a3988a');
    for (let k = -3; k <= 3; k++) wall.box(18, 18, 26, end * 610, ROOF_TOP + 9, k * 50, pick(STONE));
    for (const s of [1, -1]) for (let k = 0; k < 2; k++) wall.box(26, 18, 16, end * (655 + k * 46), ROOF_TOP + 9, s * 170, pick(STONE));
    // The shield of the castle.
    wall.box(5, 30, 28, end * 598, 141, 0, ROOF[0]);
    wall.box(5, 20, 20, end * 598, 127, 0, ROOF[0], { rx: Math.PI / 4 });
    wall.box(6, 36, 6, end * 596.5, 134, 0, GOLD);
    wall.box(6, 6, 26, end * 596.5, 141, 0, GOLD);

    // The way out over the moat.
    for (let i = 0; i < 9; i++) yard.box(20, 9, 130, end * (922 + i * 21), 6, 0, i % 2 ? WOOD : '#7c5535');
    for (const s of [1, -1]) yard.box(190, 9, 9, end * 1006, 13, s * 62, '#6b4a30');

    const floor = glowing(92, 200);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(end * 647, 0.5, 0);
    const back = glowing(206, 96);
    back.rotation.y = (-end * Math.PI) / 2;
    back.position.set(end * 691, 48, 0);
    for (const s of [1, -1]) wall.box(88, 94, 4, end * 648, 47, s * 102, '#8d8274');

    // The portcullis waits in the wall above the gate, and only its points can be seen.
    const bars = new Scenery();
    for (let i = -5; i <= 5; i++) {
      bars.box(6, 84, 6, 0, 42, i * 18, IRON);
      bars.add(new THREE.ConeGeometry(4.6, 10, 4), IRON, 0, -4, i * 18, { rx: Math.PI });
    }
    for (const y of [16, 40, 64]) bars.box(5, 6, 196, 0, y, 0, IRON);
    const portcullis = new THREE.Group();
    bars.into(portcullis, WALL_ORDER);
    portcullis.position.x = end * 612;

    const flames = [1, -1].map((s) => {
      wall.box(16, 5, 5, end * 598, 106, s * 138, IRON);
      wall.add(new THREE.CylinderGeometry(6.5, 4, 15, 10), IRON, end * 591, 112, s * 138);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(6.5, 12, 10).scale(1, 1.6, 1), new THREE.MeshBasicMaterial({ color: '#ffc45c' }));
      flame.position.set(end * 591, 126, s * 138);
      return flame;
    });
    const light = new THREE.PointLight('#ffb960', TORCH, 420, 2);
    light.position.set(end * 560, 150, 0);
    root.add(floor, back, portcullis, light, ...flames);
    return { end, floor, back, portcullis, flames, light };
  });

  // Lily pads on the moat, and a few bushes beyond it.
  const pad = new THREE.CylinderGeometry(13, 13, 3, 18, 1, false, 0.35, Math.PI * 2 - 0.7);
  for (const [x, z] of [[-470, 520], [-435, 540], [-120, 528], [505, 538], [540, 515], [-300, -530], [330, -540], [365, -522]]) {
    yard.add(pad, pick(['#5f9f4e', '#6fae5a']), x, 0.5, z, { ry: next() * 6 });
  }
  yard.add(new THREE.SphereGeometry(5.5, 10, 8), '#f7d9e6', -455, 5, 528);
  yard.add(new THREE.SphereGeometry(5.5, 10, 8), '#f7d9e6', 520, 5, 528);
  const bush = new THREE.IcosahedronGeometry(1, 3);
  for (const [x, z] of [[-1130, -640], [-820, -700], [-250, -690], [420, -700], [900, -690], [1160, -560], [-1150, 560], [1140, 610]]) {
    for (let k = 0; k < 3; k++) {
      const r = span(26, 44);
      yard.add(bush, pick(['#5d9450', '#669e58', '#548a48']), x + (k - 1) * 40, r * 0.55, z + span(-14, 14), { size: [r, r * 0.85, r] });
    }
  }
  wall.into(root, WALL_ORDER);
  yard.into(root);

  const bits = Array.from({ length: 80 }, (_, i) => ({
    side: i % 2 ? 1 : -1, vx: span(-150, 150), up: span(200, 420), vz: span(-150, 150), turn: span(3, 9),
  }));
  const paper = new Swarm(new THREE.BoxGeometry(11, 2, 8), bits.map(() => pick([GOLD, '#fff6e0', ROOF[2], '#d9574a'])), surface('plain'));
  root.add(paper.mesh);

  return {
    root,
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      paper.mesh.visible = cheer > 0;
      for (const { end: own, floor, back, portcullis, flames, light } of gates) {
        const share = own === end ? cheer : 0;
        floor.material.color.set(GATE_FLOOR).lerp(LIT, share);
        back.material.color.set(GATE_BACK).lerp(LIT, share * 0.8);
        light.intensity = TORCH * (1 + 7 * share);
        for (const flame of flames) flame.scale.setScalar(1 + share * 0.9);
        // It falls behind the ball, and is up again before the ball comes back.
        const down = share > 0 ? Math.min(1, Math.max(0, (since - 0.12) / 0.16)) ** 2 * Math.min(1, Math.max(0, (1.45 - since) / 0.35)) : 0;
        portcullis.position.y = 10 + 74 * (1 - down);
      }
      if (cheer === 0) return;
      bits.forEach(({ side, vx, up, vz, turn }, i) => {
        paper.put(i, end * 768 + vx * since, 230 + up * since - 260 * since * since, side * 178 + vz * since, Math.min(1, cheer * 2), turn * since);
      });
    },
  };
}

export const castle: ArenaLook = {
  paint: {
    ...pitchPaint('#6c8f5f', '#759867', '#87aa79'),
    lines: '#fbf4e0', bar: '#c9ccd2', bumper: '#4a4350', scoreUnused: '#75697c',
  },
  ink: '#33293a',
  sky: '#a9d3e6',
  bounce: '#a9b27e',
  sun: '#fff4e0',
  build,
};
