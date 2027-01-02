import * as THREE from 'three';
import { RODS } from '../../../core/index.ts';
import { type ArenaLook, cheerAt, glowing, randomFrom } from './scenery.ts';
import { cone } from './pieces.ts';
import { InkScenery } from './ink-scenery.ts';
import { MARKS } from './printer.ts';
import {
  AQUA, balcony, ball, bead, BLUE, bowlSign, catSign, circle, column, cooler, CREAM, cube, DARK, DEEP, dish, few,
  type G, INDIGO, type Kit, LEMON, letter, LEVELS, LIME, line, MAGENTA, mast, neon, NEONS, ORANGE, PALE, pictures,
  PINK, pipe, PLUM, PUFFS, RED, tank, TEAL, TOP, tube, VIOLET, walls, wide,
} from './cyberpunk-parts.ts';

// Cyberpunk as a comic drawing: a roof between two crooked skyscrapers, with shops for walls, over a city in a
// sea of clouds. What is solid is as large as in src/core/arena.ts.

// ---- The roof with the pitch.
function roof(s: InkScenery, k: Kit): void {
  s.loose().add(k.deck, cube, '#8078d8', 0, -11.5, 0, [1300, 20, 836], {}, [5, 3.2]);
  for (const q of [1, -1]) s.box(k.hazard, 1306, 16, 9, 0, -8, q * 419, '#ffffff', { rx: 0 }, 60);
  const posts = [-614, ...RODS.map(({ x }) => x), 614], paint = [VIOLET, MAGENTA, TEAL, INDIGO, PLUM, BLUE];
  for (const q of [1, -1]) {
    for (let i = 0; i + 1 < posts.length; i++) {
      const [a, b] = [posts[i] + 17, posts[i + 1] - 17], [mid, w] = [(a + b) / 2, b - a];
      const color = paint[(i + (q > 0 ? 0 : 2)) % paint.length];
      s.home().thing().box(i % 2 ? k.metal : k.brick, w + 4, 86, 34, mid, 43, q * 358, color, {}, 110).box(k.plain, w + 6, 8, 42, mid, 88, q * 358, PALE);
      if (w < 90) continue;
      // On the roofs, low enough to see the pitch over them.
      s.loose();
      if (i % 3 === 0) for (const u of [-24, 14]) s.thing().box(k.plain, 28, 11, 24, mid + u, 97, q * 358, '#cdd3fa').add(k.fan, cube, '#ffffff', mid + u, 103, q * 358, [20, 1.6, 20]);
      else if (i % 3 === 1) s.thing().add(k.plain, few, ORANGE, mid, 96, q * 352, [4, w - 12, 4], { rz: Math.PI / 2 }).add(k.plain, few, AQUA, mid, 96, q * 363, [3, w - 12, 3], { rz: Math.PI / 2 });
      else s.thing().box(k.plain, 50, 10, 24, mid, 96, q * 358, TEAL).box(k.plain, 30, 4, 14, mid, 102, q * 358, DARK);
      // On the outside, a street of little shops.
      s.at(mid, 0, q * 375, q > 0 ? 0 : Math.PI);
      if (i % 2) {
        s.thing().box(k.plain, 96, 38, 8, 0, 60, 4, DARK).box(k.plain, 102, 5, 11, 0, 80, 5, PALE).box(k.plain, 102, 5, 11, 0, 40, 5, PALE);
        const c = NEONS[((i - 1) / 2 + (q > 0 ? 0 : 1)) % 3];
        for (const u of [-1, 0, 1]) letter(s, k, u * 29, 60, 10, 24, c);
        s.thing().box(k.plain, 36, 34, 14, -20, 17, 12, RED).loose().box(k.neon, 20, 18, 3, -24, 21, 20, CREAM);
        for (const u of [18, 38]) s.loose().add(k.plain, few, u < 20 ? TEAL : ORANGE, u, 11, 14, [8, 22, 8]);
      } else {
        s.loose().box(k.neon, 78, 34, 3, 0, 26, 2, i % 4 ? '#ffb648' : '#ff8fc0');
        s.thing(); for (const u of [-39, -13, 13, 39]) s.box(k.plain, 5, 38, 6, u, 26, 3, DARK); s.box(k.plain, 90, 9, 12, 0, 6, 7, PALE);
        const cloth = new THREE.BoxGeometry(100, 26, 4);
        s.loose().add(i % 4 ? k.sea : k.awning, cloth, '#ffffff', 0, 57, 15, [1, 1, 1], { rx: -0.95 });
      }
    }
    s.home();
    for (const { x } of RODS) {
      s.thing().box(k.metal, 38, 98, 40, x, 49, q * 358, INDIGO, {}, 90).box(k.plain, 46, 9, 46, x, 101, q * 359, PALE);
      for (const v of [1, -1]) s.add(k.plain, wide, DARK, x, 77, q * 358 + v * 21, [15, 4, 15], { rx: Math.PI / 2 });
    }
    for (const e of [1, -1]) {
      s.thing().box(k.metal, 44, 104, 44, e * 618, 52, q * 358, PLUM, {}, 90).box(k.plain, 50, 9, 50, e * 618, 107, q * 358, PALE);
      if (e < 0 || q > 0) s.loose().add(k.neon, ball, RED, e * 618, 119, q * 358, [11, 11, 11]);
      s.thing().box(k.brick, 34, 86, 172, e * 618, 43, q * 256, e > 0 ? TEAL : MAGENTA, {}, 110).box(k.plain, 42, 8, 172, e * 618, 88, q * 256, PALE);
    }
  }
  // Someone is watching from the corner.
  s.at(616, 111, -356, -0.7, 1.05).thing();
  const fur = '#ff9d4a';
  s.add(k.plain, ball, fur, 0, 17, 0, [15, 18, 17]).add(k.plain, ball, fur, 0, 42, 6, [15, 13, 13]);
  for (const u of [1, -1]) s.add(k.plain, cone, fur, u * 9, 56, 5, [6, 13, 5], { rz: -u * 0.2 }).add(k.plain, ball, CREAM, u * 7, 3, 14, [5, 4, 7]);
  s.add(k.plain, tube([[0, 0], [16, -4], [26, 6], [24, 22]], 4.5, false, true), fur, 6, 6, -12);
  s.loose(); for (const u of [1, -1]) s.add(k.neon, bead, LIME, u * 6, 43, 17.6, [3.6, 4.2, 2.4]);
  s.home();
}

/** The house under the roof, and the walls of the skyscrapers below it. */
function below(s: InkScenery, k: Kit): void {
  s.home().loose().add(k.homes, walls(1290, 960, 826, 420, 0.17), '#7a63dc', 0, -981, 0);
  for (const e of [1, -1]) s.add(k.offices, walls(196, 990, 364, 380, 0.4), e > 0 ? '#a5508f' : '#3f8fb4', e * 748, -990, 0);
  for (const q of [1, -1]) {
    s.at(0, 0, q * 414, q > 0 ? 0 : Math.PI);
    [-430, 40, 455].forEach((x, i) => column(s, k, x, -165, 14, 4, 46, NEONS[(i + (q > 0 ? 0 : 1)) % 3], i % 2 ? AQUA : ORANGE));
    for (const [x, y] of [[-250, -86], [-250, -236], [250, -160], [-590, -160], [600, -90]]) balcony(s, k, x, y, 0, 104, railing(x));
    for (const [x, y] of [[-130, -70], [170, -70], [-130, -200], [330, -260], [-330, -300], [540, -230]]) cooler(s, k, x, y, 0, 1.15);
    for (const [x, c] of [[-350, TEAL], [130, ORANGE], [372, MAGENTA]] as const) pipe(s, k, x, -700, -20, 10, 9, c);
  }
  s.home();
}
/** The colour of a balcony. */
const railing = (x: number) => [TEAL, MAGENTA, ORANGE, PLUM][Math.abs(Math.round(x / 10)) % 4];

/** The skyscraper over a goal. Its door is the goal. */
function tower(s: InkScenery, k: Kit, end: number): void {
  const right = end > 0;
  const [skin, body, base, second] = right ? [k.homes, '#b85aa6', MAGENTA, TEAL] : [k.offices, '#3f93bd', TEAL, PLUM];
  const at = (x: number) => end * x;
  // The ground floor.
  s.home();
  for (const q of [1, -1]) {
    s.thing().box(k.brick, 238, 118, 74, at(721), 59, q * 139, base, {}, 130);
    s.thing().box(k.plain, 10, 106, 14, at(601), 53, q * 110, PALE);
    s.loose().add(k.neon, few, PINK, at(595.5), 50, q * 109, [3, 96, 3]);
    // Paper lanterns beside the door.
    for (const y of [82, 54]) s.thing().add(k.neon, ball, y > 60 ? RED : '#ff9a3c', at(592), y, q * 146, [11, 13, 12]).add(k.plain, few, DARK, at(592), y + 13, q * 146, [6, 4, 6]).add(k.plain, few, DARK, at(592), y - 13, q * 146, [6, 4, 6]);
    s.loose().box(k.plain, 14, 5, 40, at(594), 102, q * 146, PALE);
  }
  s.thing().box(k.plain, 200, 22, 210, at(716), 108, 0, second);
  s.thing().box(k.plain, 20, 98, 206, at(701), 49, 0, DARK).box(k.plain, 16, 118, 210, at(832), 59, 0, base);
  s.loose().add(k.neon, few, PINK, at(595.5), 100, 0, [3, 222, 3], { rx: Math.PI / 2 });
  s.loose().box(k.plain, 256, 8, 368, at(716), 121, 0, PALE).add(k.deck, cube, '#6a5fd0', at(716), TOP - 1, 0, [242, 3, 352], {}, [1, 1.4]);
  // The tower itself, a little narrower towards the top.
  const [low, high] = [LEVELS[2], 500];
  s.loose().add(skin, walls(136, low - TOP, 236, 250, right ? 0.2 : 0.6), body, at(768), TOP, 0);
  s.add(skin, walls(114, high - low, 200, 250, right ? 0.7 : 0.3), body, at(772), low, 0);
  s.thing().box(k.plain, 152, 12, 252, at(768), low, 0, PALE).box(k.plain, 130, 12, 216, at(772), high, 0, PALE);
  LEVELS.forEach((y, i) => {
    const [w, d] = i < 2 ? [136, 236] : i === 2 ? [150, 250] : [114, 200];
    const c = i % 2 ? AQUA : PINK, x = at(i < 3 ? 768 : 772);
    for (const q of [1, -1]) {
      s.loose().add(k.rings[right ? 1 : 0][i], cube, c, x, y, q * (d / 2 + 4), [w + 12, 5, 5]);
      s.add(k.rings[right ? 1 : 0][i], cube, c, x + (q * (w / 2 + 4)), y, 0, [5, 5, d + 12]);
    }
  });
  // Signs on the front: a cat or a bowl of noodles, between two columns of letters.
  s.at(at(698), 278, 0, (-end * Math.PI) / 2);
  s.thing().add(k.plain, wide, DARK, 0, 0, 0, [62, 8, 62], { rx: Math.PI / 2 }).add(k.neon, tube(circle(61, 30), 3.4, false), right ? AQUA : PINK, 0, 0, 6);
  if (right) catSign(s, k, 8, 0.92);
  else bowlSign(s, k, 8, 0.86);
  for (const u of [1, -1]) column(s, k, u * 92, -20, 2, 4, 30, u > 0 ? LEMON : right ? PINK : AQUA, ORANGE);
  // The two sides of it, one of which faces the lobby.
  for (const q of [1, -1]) {
    s.at(at(768), 0, q * 118, q > 0 ? 0 : Math.PI);
    const near = q * end;
    column(s, k, near * -36, 300, 8, 4, 38, right ? LEMON : PINK, right ? AQUA : LEMON);
    balcony(s, k, near * 34, 236, 0, 62, right ? TEAL : MAGENTA);
    balcony(s, k, near * -14, 158, 0, 88, right ? ORANGE : PLUM);
    cooler(s, k, near * 38, 312, 0, 1.1);
    pipe(s, k, near * 60, TOP, 330, 7, 6, right ? TEAL : ORANGE);
    s.home();
    // The foot of the tower, on the outside.
    s.at(at(745), 0, q * 178, q > 0 ? 0 : Math.PI);
    s.loose().box(k.neon, 88, 50, 4, 0, 52, 1, right ? '#ffb648' : '#7fe9f0');
    s.thing(); for (const u of [-44, -15, 15, 44]) s.box(k.plain, 6, 54, 7, u, 52, 3, DARK); s.box(k.plain, 100, 8, 12, 0, 24, 6, PALE);
    s.loose().add(right ? k.awning : k.sea, new THREE.BoxGeometry(112, 32, 4), '#ffffff', 0, 88, 15, [1, 1, 1], { rx: -0.95 });
    cooler(s, k, near * 78, 56, 0, 0.9);
  }
  s.home();
  // On top.
  tank(s, k, at(790), high + 6, 52, 46, right ? ORANGE : LEMON);
  s.thing().box(k.metal, 70, 46, 72, at(766), high + 29, -46, second).box(k.plain, 80, 8, 82, at(766), high + 54, -46, PALE);
  mast(s, k, at(750), high + 58, -30, 120);
  dish(s, k, at(780), high + 58, -62, 34, end * 0.6 + 0.4);
}

// ---- The city.
function city(s: InkScenery, k: Kit): void {
  const { r } = s, step = 360, skins = ['#8a63d8', '#a5508f', '#3f86b4', '#5a55c4', '#b0559a', '#3c8f9f'];
  for (let i = -8; i <= 8; i++) for (let j = -9; j <= 6; j++) {
    const [x, z] = [i * step + r.span(-55, 55), j * step + r.span(-55, 55)], [w, d] = [r.span(160, 240), r.span(160, 240)];
    const away = Math.hypot(x, z);
    if (away > 3300 || (Math.abs(x) < 900 + w / 2 && Math.abs(z) < 500 + d / 2)) continue;
    let top = away > 1750 && r.next() < 0.36 ? r.span(-60, 330) : -r.span(away < 1300 ? 330 : 200, 700);
    // Room for the train.
    if (Math.abs(z - TRACK_Z) < d / 2 + 90) top = Math.min(top, -230);
    const c = r.pick(skins), tile = r.pick([330, 400, 470]);
    s.home().loose().add(k.city, walls(w, top - DEEP, d, tile, r.next()), c, x, DEEP, z);
    s.thing().box(k.plain, w + 16, 14, d + 16, x, top, z, PALE, {}, 160, 2).box(k.plain, w - 8, 3, d - 8, x, top + 7, z, r.pick([PLUM, INDIGO, TEAL]));
    if (r.next() < 0.45) {
      const n = r.pick(NEONS);
      s.loose();
      for (const q of [1, -1]) s.add(k.neon, cube, n, x, top - 16, z + q * (d / 2 + 5), [w + 14, 7, 7]).add(k.neon, cube, n, x + q * (w / 2 + 5), top - 16, z, [7, 7, d + 14]);
    }
    s.thing().box(k.metal, w * 0.42, 40, d * 0.36, x + w * 0.18, top + 26, z - d * 0.16, r.pick([MAGENTA, TEAL, VIOLET])).box(k.plain, w * 0.46, 7, d * 0.4, x + w * 0.18, top + 48, z - d * 0.16, PALE);
    if (r.next() < 0.6) tank(s, k, x - w * 0.24, top + 8, z + d * 0.18, 34, r.pick([ORANGE, LEMON, AQUA]));
    if (r.next() < 0.4) mast(s, k, x + w * 0.2, top + 50, z - d * 0.2, r.span(70, 130));
    // Large signs that can be seen from the roof.
    if (r.next() < 0.45) {
      const color = r.pick(NEONS);
      s.at(x, 0, z + d / 2, 0);
      if (r.next() < 0.5) column(s, k, r.span(-0.2, 0.2) * w, top - 160, 10, 4, 50, color, ORANGE);
      else { s.thing().box(k.plain, 150, 76, 10, 0, top + 74, -30, DARK).box(k.plain, 8, 60, 8, -50, top + 24, -30, PALE).box(k.plain, 8, 60, 8, 50, top + 24, -30, PALE); for (const u of [-1, 0, 1]) letter(s, k, u * 46, top + 74, -23, 38, color); }
      s.home();
    }
  }
}

const TRACK_Z = -1010;
function train(s: InkScenery, k: Kit): void {
  s.home().loose().box(k.plain, 6400, 30, 60, 0, -70, TRACK_Z, PALE, {}, 160, 3).box(k.plain, 6400, 10, 74, 0, -52, TRACK_Z, VIOLET);
  for (let x = -2900; x <= 2900; x += 580) s.thing().box(k.metal, 60, 900, 50, x, -535, TRACK_Z, INDIGO).box(k.plain, 110, 26, 84, x, -96, TRACK_Z, PALE);
  for (let i = 0; i < 5; i++) {
    const x = -760 + i * 296, last = i === 0 || i === 4;
    s.thing().box(k.plain, 284, 78, 66, x, -4, TRACK_Z, CREAM, {}, 160, 14).box(k.plain, 286, 14, 68, x, -24, TRACK_Z, PINK, {}, 160, 3).box(k.plain, 220, 10, 40, x, 38, TRACK_Z, PALE);
    s.loose();
    for (let u = -2; u <= 2; u++) if (!(last && Math.abs(u) === 2)) for (const q of [1, -1]) s.box(k.neon, 40, 26, 3, x + u * 52, 12, TRACK_Z + q * 33.5, LEMON);
    if (last) { const e = i ? 1 : -1; s.box(k.plain, 70, 34, 69, x + e * 110, 10, TRACK_Z, DARK, {}, 160, 8).add(k.neon, bead, CREAM, x + e * 142, -18, TRACK_Z + 22, [6, 8, 8]); }
  }
}

function car(s: InkScenery, k: Kit, x: number, y: number, z: number, ry: number, color: string, size = 1): void {
  s.at(x, y, z, ry, size).thing();
  s.add(k.plain, ball, color, 0, 0, 0, [88, 24, 42]).add(k.plain, ball, DARK, -8, 15, 0, [46, 25, 31]).box(k.plain, 40, 5, 30, -10, 39, 0, color).box(k.plain, 12, 26, 6, -76, 18, 0, PALE);
  for (const [u, v] of [[50, 36], [50, -36], [-50, 36], [-50, -36]]) s.thing().add(k.plain, wide, PALE, u, -8, v, [21, 14, 21]).add(k.neon, wide, AQUA, u, -16, v, [15, 5, 15]);
  s.loose();
  for (const q of [1, -1]) s.add(k.neon, bead, CREAM, 80, 0, q * 16, [8, 7, 9]).add(k.neon, bead, RED, -83, 2, q * 18, [6, 5, 9]);
  s.home();
}

function clouds(s: InkScenery, k: Kit): void {
  const { r } = s;
  for (let i = 0; i < 64; i++) {
    const a = r.span(0, 6.283), far = r.span(1000, 3100), size = r.span(90, 190), x = far * Math.cos(a), z = far * Math.sin(a) - 200, y = r.span(-640, -380);
    s.thing();
    const c = r.pick(['#8d7be8', '#b58cf0', '#7aa0f0']);
    for (let n = 0; n < 6; n++) { const u = (n - 2.5) / 2.5, q = size * (1.15 - 0.6 * Math.abs(u)) * r.span(0.85, 1.1); s.add(k.plain, r.pick(PUFFS), c, x + u * size * 1.9, y + q * 0.35, z + r.span(-0.3, 0.3) * size, [q, q * 0.72, q], { ry: r.next() * 6 }); }
  }
  s.loose();
}

/** The pitch: plates of metal with a few scratches. */
function floor(g: G): void {
  const r = randomFrom(31), [w, h] = [80, 68];
  for (let i = 0; i < 15; i++) for (let j = 0; j < 10; j++) {
    g.fillStyle = (i + j) % 2 ? '#7f7bbb' : '#736eb0';
    g.fillRect(i * w - 600, j * h - 340, w + 0.5, h + 0.5);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const [x, y] = [Math.round(r.span(-7, 7)) * w, Math.round(r.span(-4, 4)) * h];
    const c = i % 2 ? '#5f5a9e' : '#958fce';
    if (i % 3) line(g, 2, c, [[x + 14, y + 12], [x + 30, y + 12], [x + 36, y + 18]]);
    else { g.fillStyle = c; for (const [a, b] of [[8, 8], [72, 8], [8, 60], [72, 60]]) { g.beginPath(); g.arc(x + a, y + b, 2.4, 0, 7); g.fill(); } }
  }
}

const GATE = new THREE.Color('#4a3f94');
const LIT = new THREE.Color('#ffe45a');

/** A soft round light. */
function haloPicture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, strength] of [[0, 0.5], [0.45, 0.6], [0.7, 0.2], [1, 0]]) light.addColorStop(at, `rgba(255, 255, 255, ${strength})`);
  g.fillStyle = light;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function build() {
  const root = new THREE.Group();
  const kit = pictures();
  const near = new InkScenery(randomFrom(19));
  const far = new InkScenery(randomFrom(47));
  roof(near, kit);
  below(near, kit);
  for (const end of [1, -1]) tower(near, kit, end);
  city(far, kit);
  train(far, kit);
  clouds(far, kit);
  car(far, kit, -960, 40, 400, 0.9, ORANGE);
  car(far, kit, 1010, 60, -470, 2.6, PINK, 1.1);
  car(far, kit, 260, 110, -760, 0.2, LEMON, 0.9);
  car(far, kit, 1230, -170, 330, 1.2, AQUA, 1.1);
  car(far, kit, -1250, 60, -620, -0.3, LIME, 1.1);
  near.into(root);
  far.into(root);

  // The light of the streets, under everything.
  const streets = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), new THREE.MeshLambertMaterial({ color: '#7d4fc0' }));
  streets.rotation.x = -Math.PI / 2;
  streets.position.y = DEEP;
  root.add(streets);

  // At a goal the tower lights up floor by floor, and a ball of light turns over the door.
  kit.city.userData.power.setScalar(0.7);
  const gates = [1, -1].map((end) => {
    const mesh = glowing(92, 204);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(end * 647, 1, 0);
    root.add(mesh);
    return { end, mesh, rings: kit.rings[end > 0 ? 1 : 0] as THREE.MeshLambertMaterial[] };
  });
  const holo = new THREE.Group();
  const shine = neon() as THREE.MeshLambertMaterial;
  shine.vertexColors = false;
  shine.color.set(AQUA);
  for (const turn of [[0, 0], [1.05, 0], [2.1, 0], [Math.PI / 2, 1]]) holo.add(new THREE.Mesh(new THREE.TorusGeometry(52, 3, 6, 36), shine).rotateY(turn[1] ? 0 : turn[0]).rotateX(turn[1] ? Math.PI / 2 : 0));
  holo.visible = false;
  // Its halo, because only the lights of the map get one by themselves.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloPicture(), color: AQUA, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.layers.set(MARKS);
  halo.visible = false;
  root.add(holo, halo);
  for (const m of [kit.homes, kit.offices]) m.userData.power.setScalar(0.92);
  const rings = kit.rings.flat();

  return {
    root,
    moving: [holo],
    changing: [...gates.map(({ mesh }) => mesh), ...root.children.filter((o) => o instanceof THREE.Mesh && rings.includes(o.material))],
    flash: (since: number) => 1 + 0.5 * cheerAt(since),
    celebrate(end: number, since: number) {
      const cheer = cheerAt(since);
      for (const { end: own, mesh, rings } of gates) {
        const share = own === end ? cheer : 0;
        mesh.material.color.copy(GATE).lerp(LIT, share);
        rings.forEach((ring, i) => ring.color.setScalar(0.85 + 2 * share * Math.min(1, Math.max(0, since * 7 - i))));
      }
      holo.visible = cheer > 0;
      holo.position.set(end * 630, 236, 0);
      holo.rotation.set(0.3, since * 2.4, 0.2);
      holo.scale.setScalar(0.6 + 0.4 * cheer);
      halo.visible = holo.visible;
      halo.position.copy(holo.position);
      halo.scale.setScalar(230 * holo.scale.x);
      halo.material.opacity = 0.55 * cheer;
    },
  };
}

export const comicCyberpunk: ArenaLook = {
  paint: { pitch: '#7a75b6', pitchCorner: '#a9a3e0', lines: '#fff2fb', bar: '#d3d4ea', bumper: '#2a2350', scoreUnused: '#d8d2fa', hiddenBall: '#fff2fb' },
  ink: '#fff2fb',
  sky: '#4a3a9c',
  bounce: '#7f88ab',
  floor,
  comic: { farInk: '#33277c', night: { low: '#7d4fc0', deep: [-120, -820] } },
  build,
};
