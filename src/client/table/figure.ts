import * as THREE from 'three';
import { FOOT_PROFILE } from '../../core/collision.ts';
import {
  FOOT_EDGE,
  FOOT_HALF_WIDTH,
  FOOT_TOP,
  HEAD_HEIGHT,
  HEAD_R,
  LEG_LENGTH,
  NECK_EDGE,
  NECK_HALF_THICKNESS,
  NECK_HALF_WIDTH,
  TORSO_BOTTOM,
  TORSO_EDGE,
  TORSO_HALF_THICKNESS,
  TORSO_HALF_WIDTH,
  TORSO_TOP,
} from '../../core/index.ts';
import { LOOK, mix } from '../../net/palette.ts';
import { roundedBox } from './shapes.ts';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The belt and the shoes of a figure in this colour. */
export const trimOf = (hex: string): string =>
  luminance(hex) < 0.45 ? mix(hex, LOOK.light, 0.82) : mix(hex, LOOK.dark, 0.72);

let footShape: THREE.BufferGeometry | undefined;

/** The wedge of the foot with its rounded edges, hanging from the bar. Every figure shares it. */
function footGeometry(): THREE.BufferGeometry {
  if (footShape) return footShape;
  const front = FOOT_PROFILE.map(([along, across]) => new THREE.Vector2(across, -along));
  // Anticlockwise from the top of the front, so that the outside is on the right.
  const core = [...front.map((p) => new THREE.Vector2(-p.x, p.y)), ...front.reverse()];
  const facing = core.map((p, i) => {
    const next = core[(i + 1) % core.length];
    return Math.atan2(p.x - next.x, next.y - p.y);
  });
  const steps = 5;
  const outline: { p: THREE.Vector2; angle: number }[] = [];
  core.forEach((p, i) => {
    const from = facing[(i + core.length - 1) % core.length];
    const turn = (facing[i] - from + 4 * Math.PI) % (2 * Math.PI);
    for (let k = 0; k <= steps; k++) outline.push({ p, angle: from + (turn * k) / steps });
  });

  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const innerWidth = FOOT_HALF_WIDTH - FOOT_EDGE;
  const rings = 2 * (steps + 1);
  for (let r = 0; r < rings; r++) {
    const side = r <= steps ? -1 : 1;
    const tilt = ((r <= steps ? r - steps : r - steps - 1) / steps) * (Math.PI / 2);
    for (const { p, angle } of outline) {
      const nx = Math.cos(angle) * Math.cos(tilt);
      const ny = Math.sin(angle) * Math.cos(tilt);
      const nz = Math.sin(tilt);
      normal.push(nx, ny, nz);
      position.push(p.x + FOOT_EDGE * nx, p.y + FOOT_EDGE * ny, side * innerWidth + FOOT_EDGE * nz);
    }
  }
  const n = outline.length;
  for (let r = 0; r + 1 < rings; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i;
      const b = r * n + ((i + 1) % n);
      index.push(a, b, b + n, a, b + n, a + n);
    }
  }
  // The flat sides.
  const last = (rings - 1) * n;
  for (let i = 1; i + 1 < n; i++) index.push(0, i + 1, i, last, last + i, last + i + 1);

  footShape = new THREE.BufferGeometry();
  footShape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  footShape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  footShape.setIndex(index);
  return footShape;
}

/** Hangs a figure on a row, at z along its bar. */
export function addFigure(parent: THREE.Group, z: number, plastic: THREE.Material, trim: THREE.Material): void {
  const part = (mesh: THREE.Mesh, y: number, material = plastic) => {
    mesh.material = material;
    mesh.castShadow = true;
    mesh.position.set(0, y, z);
    parent.add(mesh);
  };
  const width = NECK_HALF_WIDTH * 2;
  const depth = NECK_HALF_THICKNESS * 2;
  const neck = LEG_LENGTH - FOOT_TOP + 2 * FOOT_EDGE;
  // The foot and the neck match the shapes the physics uses.
  part(new THREE.Mesh(footGeometry()), 0);
  part(roundedBox(depth, neck, width, NECK_EDGE, plastic), -neck / 2);
  part(roundedBox(depth + 1.6, 4, width + 1.6, 1.2, trim), -LEG_LENGTH + FOOT_TOP + 1, trim);
  part(roundedBox(TORSO_HALF_THICKNESS * 2, TORSO_BOTTOM - TORSO_TOP, TORSO_HALF_WIDTH * 2, TORSO_EDGE, plastic), -(TORSO_TOP + TORSO_BOTTOM) / 2);
  part(roundedBox(20.6, 5, 34.6, 1.4, trim), -TORSO_BOTTOM + 7, trim);
  part(new THREE.Mesh(new THREE.SphereGeometry(HEAD_R, 20, 14)), HEAD_HEIGHT);
}
