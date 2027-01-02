import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  type ArenaId, ARENAS, MAX_SCORE, RAIL_TOP, SCORE_CUBE, SCORE_GAP, SCORE_HEIGHT, SCORE_POST, SCORE_POST_TOP, SCORE_POST_Y, SCORE_SPAN,
  type Team, team_1, team_2,
} from '../../core/index.ts';
import { MOVING } from './comic/printer.ts';
import type { Paint } from './comic/scenery.ts';
import { colored, roundedBox } from './shapes.ts';

// The cubes behind the goals that count the score, and the sticks they slide on.

const SCORE_EDGE = 2.6;
const SCORE_SLIDE_MS = 280;

interface ScoreCube {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshLambertMaterial;
  readonly team: Team;
  readonly index: number;
}

/** The sticks behind the goals that the score cubes slide on. */
export function addScoreSticks(root: THREE.Group, arena: ArenaId, paint: Paint): void {
  const { scoreX, scoreHeight } = ARENAS[arena];
  const material = colored(paint.bar);
  const postHeight = SCORE_POST_TOP - RAIL_TOP;
  const postTop = scoreHeight + SCORE_POST_TOP - SCORE_HEIGHT;
  for (const end of [1, -1]) {
    const x = end * scoreX;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, SCORE_POST_Y * 2, 12), material);
    stick.rotation.x = Math.PI / 2;
    stick.position.set(x, scoreHeight, 0);
    stick.castShadow = true;
    root.add(stick);
    for (const side of [1, -1]) {
      const post = roundedBox(SCORE_POST, postHeight, SCORE_POST, 2.5, material);
      post.position.set(x, postTop - postHeight / 2, side * SCORE_POST_Y);
      root.add(post);
    }
  }
}

/** Around all cubes of a team. */
export function scoreBox(arena: ArenaId, team: Team): THREE.Box3 {
  const { scoreX, scoreHeight } = ARENAS[arena];
  const at = new THREE.Vector3((team === team_1 ? -1 : 1) * scoreX, scoreHeight, 0);
  return new THREE.Box3().setFromCenterAndSize(at, new THREE.Vector3(SCORE_CUBE, SCORE_CUBE, SCORE_SPAN));
}

export class ScoreBoard {
  private readonly cubes: ScoreCube[] = [];
  private readonly shown = [0, 0];
  private readonly slide = [1, 1];
  private lastSet = 0;

  constructor(scene: THREE.Scene) {
    const geometry = new RoundedBoxGeometry(SCORE_CUBE, SCORE_CUBE, SCORE_CUBE, 3, SCORE_EDGE);
    for (const team of [team_1, team_2] as const) {
      for (let index = 0; index < MAX_SCORE; index++) {
        const material = colored();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
        this.cubes.push({ mesh, material, team, index });
      }
    }
  }

  /** The score of a team, and whether a cube is on its way. */
  stateOf(team: Team): string {
    return `${this.shown[team]} ${this.slide[team] < 1}`;
  }

  /** Slides one cube across the goal rod when a team scores, and returns that team. */
  set(team1: number, team2: number): Team | null {
    const next = [team1, team2];
    const now = performance.now();
    const dt = this.lastSet === 0 ? 0 : now - this.lastSet;
    this.lastSet = now;
    let scorer: Team | null = null;
    for (const team of [team_1, team_2] as const) {
      if (next[team] > this.shown[team]) {
        // More than one at once is the score of a match that was already on.
        if (next[team] === this.shown[team] + 1) scorer = team;
        this.shown[team] = next[team];
        this.slide[team] = 0;
      } else if (next[team] < this.shown[team]) {
        this.shown[team] = next[team];
        this.slide[team] = 1;
      } else if (this.slide[team] < 1) {
        this.slide[team] = Math.min(1, this.slide[team] + dt / SCORE_SLIDE_MS);
      }
    }
    return scorer;
  }

  /** Scored cubes pack toward the defending player's left; unused cubes stay packed on the right. */
  private slotAt(team: Team, scored: boolean, slot: number, unused = MAX_SCORE - this.shown[team]): number {
    const step = SCORE_CUBE + SCORE_GAP;
    const left = team === team_1 ? 1 : -1;
    if (scored) return left * (SCORE_SPAN / 2 - SCORE_CUBE / 2 - slot * step);
    return -left * (SCORE_SPAN / 2 - SCORE_CUBE / 2 - (unused - 1 - slot) * step);
  }

  /** Puts all cubes where they belong in this arena, in the colours of the teams. */
  place(arena: ArenaId, colors: readonly [string, string], scoreUnused: string): void {
    const { scoreX, scoreHeight } = ARENAS[arena];
    for (const cube of this.cubes) {
      const score = this.shown[cube.team];
      const scored = cube.index < score;
      const sliding = scored && cube.index === score - 1 && this.slide[cube.team] < 1;
      const slot = scored ? cube.index : cube.index - score;
      const target = this.slotAt(cube.team, scored, slot);
      let z = target;
      if (sliding) {
        const from = this.slotAt(cube.team, false, 0, MAX_SCORE - score + 1);
        const t = this.slide[cube.team];
        const eased = 1 - (1 - t) * (1 - t);
        z = from + (target - from) * eased;
      }
      const x = (cube.team === team_1 ? -1 : 1) * scoreX;
      cube.mesh.position.set(x, scoreHeight, z);
      cube.mesh.layers.set(sliding ? MOVING : 0);
      cube.material.color.set(scored ? colors[cube.team] : scoreUnused);
    }
  }
}
