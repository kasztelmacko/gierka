import * as THREE from 'three';
import { type ArenaId, FIELD_HALF_X, FIELD_HALF_Y, team_1, team_2 } from '../../core/index.ts';
import { comicBackyard } from './comic/backyard.ts';
import { comicCastle } from './comic/castle.ts';
import { comicClub } from './comic/club.ts';
import { comicCyberpunk } from './comic/cyberpunk.ts';
import { MOVING, UNSHADED } from './comic/printer.ts';
import { type ArenaLook, type ArenaScenery, GOAL_SECONDS } from './comic/scenery.ts';
import { comicStadium } from './comic/stadium.ts';
import { pitchTexture } from './pitch.ts';
import { addScoreSticks, scoreBox } from './score-board.ts';

/** How the arenas look. */
const THEMES: Readonly<Record<ArenaId, ArenaLook>> = {
  standard: comicClub,
  backyard: comicBackyard,
  castle: comicCastle,
  stadium: comicStadium,
  cyberpunk: comicCyberpunk,
};

/** An arena that has been built. It is kept, so that coming back to it takes no time. */
export class ArenaView {
  readonly theme: ArenaLook;
  readonly root: THREE.Group;
  private readonly scenery: ArenaScenery;
  /** The map changes here when the effect of a goal starts or ends. */
  readonly goalBoxes: readonly THREE.Box3[];
  /** And here when a goal is counted, for each team. */
  readonly scoreBoxes: readonly THREE.Box3[];

  constructor(arena: ArenaId) {
    this.theme = THEMES[arena];
    const { paint, floor, football } = this.theme;
    this.scenery = this.theme.build();
    this.root = this.scenery.root;
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_HALF_X * 2, FIELD_HALF_Y * 2),
      new THREE.MeshLambertMaterial({ map: pitchTexture(paint, floor, football) }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    this.root.add(pitch);
    addScoreSticks(this.root, arena, paint);
    this.celebrate(1, Infinity);
    // Most effects cannot be seen between goals, so nothing is missing from the map while they are on.
    this.goalBoxes = this.scenery.moving.filter((thing) => thing.visible).map((thing) => new THREE.Box3().setFromObject(thing));
    this.scoreBoxes = [team_1, team_2].map((team) => scoreBox(arena, team));
  }

  /**
   * Shows the goal effect at that end, so many seconds after the goal, and returns how bright the lights are. While it
   * lasts, what is a part of it is drawn like the rows, and not with the rest of the arena.
   */
  celebrate(end: number, since: number): number {
    const { scenery } = this;
    const on = since < GOAL_SECONDS;
    scenery.celebrate(end, since);
    for (const thing of scenery.moving) {
      thing.traverse((part) => part.layers.set(!on ? 0 : part.castShadow ? MOVING : UNSHADED));
    }
    for (const thing of scenery.changing) {
      if (on) thing.layers.enable(UNSHADED);
      else thing.layers.disable(UNSHADED);
    }
    return on ? (scenery.flash?.(since) ?? 1) : 1;
  }
}
