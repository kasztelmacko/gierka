import type * as THREE from 'three';
import { patch, randomFrom, type Scenery } from '../arenas/scenery.ts';
import { type G, BACK, bush, cover, FRONT, outside, patches, road, Shade, shapes, Spot, Surroundings, tree, WIDE } from './kit.ts';

// Around the stadium: a running track, a club house, shelters and two more pitches. Nobody watches.

const { cyl, cone, globe } = shapes;
const LEAVES = ['#4f9a4e', '#5dab58', '#458c46', '#6bb863'];

/** A small football pitch, painted on the ground. */
function pitch(g: G, x: number, z: number, w: number, d: number): void {
  g.save();
  g.translate(x, z);
  for (let i = 0; i < 10; i++) (g.fillStyle = i % 2 ? '#4a9e5a' : '#3f9150'), g.fillRect(-w / 2 + (i * w) / 10, -d / 2, w / 10 + 1, d);
  g.strokeStyle = '#f3f8f1';
  g.lineWidth = 7;
  const [a, b] = [w / 2 - 34, d / 2 - 34];
  g.strokeRect(-a, -b, a * 2, b * 2);
  g.beginPath();
  g.moveTo(0, -b);
  g.lineTo(0, b);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, d * 0.14, 0, 7);
  g.stroke();
  for (const s of [1, -1]) g.strokeRect(s > 0 ? a - w * 0.13 : -a, -d * 0.24, w * 0.13, d * 0.48);
  g.restore();
}
function goals(s: Scenery, x: number, z: number, w: number): void {
  for (const q of [1, -1]) {
    const at = x + q * (w / 2 - 34);
    for (const v of [-62, 62]) s.add(cyl, '#f4f6f8', at, 32, z + v, { size: [4, 64, 4] }), s.add(cyl, '#c9d2da', at + q * 24, 30, z + v, { rz: q * 0.62, size: [2, 76, 2] });
    s.add(cyl, '#f4f6f8', at, 64, z, { rx: Math.PI / 2, size: [4, 130, 4] });
  }
}

export function trackGround(g: G): void {
  const r = randomFrom(12);
  g.fillStyle = '#5fae57';
  g.fillRect(-1400, -1000, 2800, 2000);
  for (let i = 0; i < 80; i++) patch(g, r.span(-1400, 1400), r.span(-1000, 1000), r.span(90, 240), i % 2 ? '126,200,106' : '72,146,68', 0.3);
  const oval = (grow: number) => (g.beginPath(), g.roundRect(-1000 - grow, -560 - grow, 2000 + grow * 2, 1120 + grow * 2, 560 + grow));
  oval(252);
  g.fillStyle = '#c75f46';
  g.fill();
  g.save();
  g.clip();
  for (let i = 0; i < 90; i++) patch(g, r.span(-1250, 1250), r.span(-820, 820), r.span(60, 160), i % 2 ? '222,126,98' : '168,72,54', 0.16);
  g.restore();
  g.strokeStyle = '#f7ece2';
  g.lineWidth = 5;
  for (let i = 0; i <= 5; i++) oval(4 + i * 49), g.stroke();
  // The grass goes on up to the track, mown in the same stripes as the pitch.
  g.save();
  oval(0);
  g.clip();
  for (let k = -10; k < 10; k++) (g.fillStyle = k % 2 ? '#3d8a49' : '#36803f'), g.fillRect(k * 100, -560, 100, 1120);
  g.restore();
  // The start, with its numbers.
  g.fillStyle = '#f7ece2';
  g.fillRect(-330, -812, 8, 246);
  g.font = '46px "Jersey 25", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 5; i++) g.fillText(String(i + 1), -292, -588 - i * 49);
}

export function trainingGround(root: THREE.Group): void {
  const r = randomFrom(64);
  const s = new Surroundings();
  const shade = new Shade();
  // The club house, with a terrace.
  shade.add(780, -1010, 420, 170);
  const h = new Spot(s, 780, -1020, -0.04);
  h.box(640, 128, 190, 0, 0, 0, '#f3efe6').box(660, 14, 230, 0, 128, 10, '#31506f').box(200, 56, 150, -170, 142, -10, '#f3efe6').box(216, 12, 170, -170, 198, -6, '#31506f').box(660, 10, 90, 0, 0, 130, '#c9a274');
  for (let i = 0; i < 7; i++) h.box(66, 62, 6, -258 + i * 86, 36, 95, i === 3 ? '#b4553c' : '#a9d3e6');
  for (let i = 0; i < 2; i++) h.box(70, 32, 6, -212 + i * 86, 152, 65, '#a9d3e6');
  for (const u of [-300, -100, 100, 300]) h.box(9, 128, 9, u, 0, 118, '#31506f');
  for (const [u, color] of [[-190, '#e9b93f'], [10, '#e8553d'], [210, '#e9b93f']] as const) h.box(5, 84, 5, u, 8, 190, '#e7edf2').put(cone, color, u, 98, 190, [54, 26, 54]).put(cyl, '#f3efe6', u, 38, 190, [26, 5, 26]);

  // Two shelters for the substitutes, outside the track.
  for (const x of [-620, -120]) {
    shade.add(x, -885, 150, 50);
    const p = new Spot(s, x, -885);
    p.box(230, 92, 6, 0, 0, -30, '#8fb6cf').box(240, 6, 78, 0, 92, 4, '#31506f').box(6, 92, 66, -114, 0, 0, '#8fb6cf').box(6, 92, 66, 114, 0, 0, '#8fb6cf');
    for (let i = 0; i < 6; i++) p.box(28, 7, 26, -82 + i * 33, 24, 0, x < -300 ? '#e8553d' : '#2f6db8').box(28, 30, 5, -82 + i * 33, 30, -14, x < -300 ? '#e8553d' : '#2f6db8');
  }
  // Hurdles in the bend, cones, and a net with balls.
  for (let i = 0; i < 5; i++) {
    const p = new Spot(s, 330, -588 - i * 49, Math.PI / 2);
    p.box(42, 8, 4, 0, 34, 0, i % 2 ? '#f4f6f8' : '#e8553d').box(4, 38, 4, -19, 0, 0, '#dfe5ec').box(4, 38, 4, 19, 0, 0, '#dfe5ec');
  }
  for (let i = 0; i < 6; i++) s.add(cone, '#ef8b2d', 760 + i * 32, 12, -400 + (i % 2) * 50, { size: [10, 26, 10] });
  for (const [x, z] of [[-800, -330], [-770, -352], [-742, -326], [-778, -300]]) s.add(globe, '#f6f7f5', x, 14, z, { size: [15, 15, 15] });

  goals(s, -760, -1500, 1300);
  goals(s, 760, -1720, 1300);
  for (let i = 0; i < 13; i++) tree(s, shade, r, -1900 + i * 175 + r.span(-20, 20), -2050 + r.span(-30, 30), r.span(170, 210), LEAVES);
  for (let k = 0; k < 9; k++) for (const q of [1, -1]) tree(s, shade, r, q * (1500 + r.span(-30, 30)), -1500 + k * 260, r.span(180, 230), LEAVES);
  for (let i = 0; i < 80; i++) {
    const [x, z] = [r.span(-WIDE, WIDE), r.span(-2500, 1100)];
    if (Math.abs(x) > 1650) tree(s, shade, r, x, z, r.span(170, 250), LEAVES);
  }
  for (const [x, z] of [[-1180, -900], [360, -900], [1240, -900], [-300, -950]]) bush(s, shade, r, x, z, r.span(28, 38), LEAVES);
  // Slim floodlights.
  for (const x of [-1240, 1260]) for (const z of [-720, 720]) {
    s.add(cyl, '#d3dae1', x, 190, z, { size: [7, 380, 7] });
    const p = new Spot(s, x, z, Math.atan2(-x, -z), 1, 380);
    p.box(120, 48, 10, 0, 0, 0, '#39465a');
    for (const u of [-40, 0, 40]) p.box(32, 34, 6, u, 7, 7, '#fffbe6');
  }
  root.add(outside((g) => {
    cover(g, '#5fae57');
    patches(g, r, 110, [-WIDE, WIDE, BACK, FRONT], ['126,200,106', '72,146,68'], 0.3);
    pitch(g, -760, -1500, 1240, 760);
    pitch(g, 760, -1720, 1240, 760);
    road(g, [[-WIDE, -960], [0, -950], [420, -930], [1200, -930], [WIDE, -980]], 70, '#d8c7a2', '#c4b28b');
    shade.paint(g);
  }));
  s.into(root);
}
