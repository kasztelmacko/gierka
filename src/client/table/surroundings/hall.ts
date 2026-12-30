import * as THREE from 'three';
import { randomFrom } from '../arenas/scenery.ts';
import { type G, shapes, Spot, Surroundings } from './kit.ts';

// Inside the walls of the gym: wooden stands, small courts with a net, and equipment. The stands are solid in
// src/core/arena.ts, the rest is not.

const { cyl, cone, globe, bead, cube, prism } = shapes;

export function hallLines(g: G): void {
  g.lineWidth = 9;
  // Smaller courts at both ends.
  for (const s of [1, -1]) {
    g.strokeStyle = '#4b8a68';
    g.strokeRect(s > 0 ? 1080 : -1600, -480, 520, 960);
    g.beginPath();
    g.moveTo(s * 1080, 0);
    g.lineTo(s * 1600, 0);
    g.stroke();
  }
}

export function bigHall(root: THREE.Group): void {
  const s = new Surroundings();
  const r = randomFrom(97);
  const [WOOD, DARK, STEEL, BLUE, WHITE, RED] = ['#d0a468', '#8d6238', '#6d7885', '#3f6ea3', '#f3f1ea', '#c8433c'];
  for (const q of [1, -1]) {
    // Pulled-out wooden stands along the walls, with nobody on them.
    for (const x of [-860, 0, 860]) {
      for (let k = 0; k < 5; k++) {
        const z = q * (820 + k * 50);
        s.box(780, 9, 48, x, 34 + k * 34, z, k % 2 ? '#c69a5f' : WOOD);
        s.add(cube, '#7a5a3d', x, 15 + k * 34, z + q * 21, { size: [776, 32, 5] });
        for (const u of [-388, 388]) s.add(cube, STEEL, x + u, (34 + k * 34) / 2, z, { size: [5, 30 + k * 34, 44] });
      }
      for (const u of [-130, 130]) for (let k = 0; k < 5; k++) s.add(cube, WHITE, x + u, 39.5 + k * 34, q * (820 + k * 50), { size: [58, 2, 46] });
    }
    // A net across each of the small courts.
    const x = q * 1340;
    for (const z of [-300, 300]) s.add(cyl, BLUE, x + z * 1.0, 78, 0, { size: [8, 156, 8] }), s.add(cyl, STEEL, x + z * 1.0, 4, 0, { size: [30, 8, 30] });
    const map = document.createElement('canvas');
    map.width = map.height = 32;
    const g = map.getContext('2d')!;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4;
    g.strokeRect(0, 0, 32, 32);
    const net = new THREE.CanvasTexture(map);
    net.wrapS = net.wrapT = THREE.RepeatWrapping;
    net.repeat.set(40, 5);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(600, 70), new THREE.MeshBasicMaterial({ map: net, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    mesh.position.set(x, 112, 0);
    root.add(mesh);
    s.add(cube, WHITE, x, 148, 0, { size: [600, 7, 4] });

    // Balance beams, a trolley full of balls, soft blocks and hoops in the corners.
    const beam = new Spot(s, q * 1220, -q * 640, 0.12);
    beam.box(400, 16, 20, 0, 74, 0, WOOD);
    for (const u of [-150, 150]) beam.box(12, 74, 12, u, 0, 0, STEEL).box(16, 8, 90, u, 0, 0, STEEL);
    const cage = new Spot(s, -q * 1180, -q * 640, 0.3);
    cage.box(150, 6, 96, 0, 16, 0, STEEL);
    for (const u of [-74, 74]) for (const v of [-46, 46]) cage.box(5, 84, 5, u, 14, v, STEEL);
    for (const y of [50, 94]) for (const v of [-46, 46]) cage.box(150, 4, 4, 0, y, v, STEEL);
    for (let i = 0; i < 24; i++) cage.put(bead, r.pick(['#d4783c', '#f3f1ea', '#e9b93f', '#3f6ea3', '#d4783c']), -52 + (i % 4) * 35, 36 + Math.floor(i / 8) * 28, i % 8 < 4 ? -22 : 20, [18, 18, 18]);
    const soft = new Spot(s, q * 1530, -q * 660, -0.4);
    soft.box(130, 70, 90, 0, 0, 0, '#4b8a68').box(90, 60, 90, 0, 70, 0, '#e9b93f').put(prism, RED, 130, 0, 0, [90, 70, 120], Math.PI / 2);
    for (let i = 0; i < 7; i++) s.add(cone, i % 2 ? '#e9b93f' : '#ef8b2d', -q * (960 + i * 30), 16, q * 640, { size: [13, 34, 13] });
    // Mats laid out for exercises.
    for (let i = 0; i < 3; i++) s.box(210, 12, 110, -q * (1180 + i * 225 - 40), 6, q * 640, i % 2 ? '#4b8a68' : BLUE);
    // A door in each long wall, between the stands.
    for (const x2 of [-430, 430]) s.box(74, 170, 8, x2, 85, q * 1056, '#5f8371'), s.box(7, 7, 9, x2 + 24, 84, q * 1052, WHITE);
    // Climbing ropes on a frame at both ends.
    const rope = q * 1650;
    s.box(12, 12, 700, rope, 330, 0, STEEL);
    for (const z of [-345, 345]) s.box(12, 330, 12, rope, 165, z, STEEL);
    for (const z of [-220, -75, 75, 220]) s.add(cyl, '#d9bd8b', rope, 180, z, { size: [6, 300, 6] }), s.add(globe, DARK, rope, 30, z, { size: [11, 13, 11] });
  }
  s.into(root);
}
