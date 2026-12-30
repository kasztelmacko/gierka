import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BAR_BOTTOM,
  BAR_THICKNESS,
  FIELD_HALF_X,
  FIELD_HALF_Y,
  GOAL_DEPTH,
  GOAL_HALF_Y,
  RAIL_TOP,
  RAIL_WIDTH,
  ROD_HEIGHT,
  RODS,
  TABLE_BOTTOM,
  TABLE_HALF_X,
  TABLE_HALF_Y,
} from '../../core/index.ts';
import { LOOK } from '../../net/palette.ts';
import { WALL_ORDER } from './arenas/scenery.ts';
import { joinParts, roundedBox, standard } from './shapes.ts';

/** Rounding of the table's edges, and of its corners seen from above. */
const TABLE_EDGE = 9;
const TABLE_CORNER = 34;
/** The plates where a row goes through a wall. They fill the wall's flat part and barely stand out. */
const PLATE_SIZE = 36;
const PLATE_CORNER = 9;
const PLATE_OUT = 2;

/** The body of the table in one piece, with the pitch and the goals cut out and rounded edges. */
function tableGeometry(): THREE.BufferGeometry {
  const corner = TABLE_CORNER;
  const x = TABLE_HALF_X;
  const y = TABLE_HALF_Y;
  const body = new THREE.Shape();
  body.moveTo(-x + corner, -y);
  body.lineTo(x - corner, -y).absarc(x - corner, -y + corner, corner, -Math.PI / 2, 0, false);
  body.lineTo(x, y - corner).absarc(x - corner, y - corner, corner, 0, Math.PI / 2, false);
  body.lineTo(-x + corner, y).absarc(-x + corner, y - corner, corner, Math.PI / 2, Math.PI, false);
  body.lineTo(-x, -y + corner).absarc(-x + corner, -y + corner, corner, Math.PI, Math.PI * 1.5, false);
  const goal = FIELD_HALF_X + GOAL_DEPTH;
  body.holes.push(
    new THREE.Path(
      [
        [FIELD_HALF_X, FIELD_HALF_Y],
        [FIELD_HALF_X, GOAL_HALF_Y],
        [goal, GOAL_HALF_Y],
        [goal, -GOAL_HALF_Y],
        [FIELD_HALF_X, -GOAL_HALF_Y],
        [FIELD_HALF_X, -FIELD_HALF_Y],
        [-FIELD_HALF_X, -FIELD_HALF_Y],
        [-FIELD_HALF_X, -GOAL_HALF_Y],
        [-goal, -GOAL_HALF_Y],
        [-goal, GOAL_HALF_Y],
        [-FIELD_HALF_X, GOAL_HALF_Y],
        [-FIELD_HALF_X, FIELD_HALF_Y],
      ].map(([px, py]) => new THREE.Vector2(px, py)),
    ),
  );
  const solid = new THREE.ExtrudeGeometry(body, {
    depth: RAIL_TOP - TABLE_BOTTOM - 2 * TABLE_EDGE,
    bevelThickness: TABLE_EDGE,
    bevelSize: TABLE_EDGE,
    // Rounds the edges off, so that the walls stay where the ball meets them.
    bevelOffset: -TABLE_EDGE,
    bevelSegments: 5,
    curveSegments: 10,
  });
  solid.translate(0, 0, TABLE_BOTTOM + TABLE_EDGE).rotateX(-Math.PI / 2);
  return toCreasedNormals(solid, 0.6);
}

/** A rounded square that goes through a whole wall and shows as a flat plate on both sides. */
function plateGeometry(): THREE.BufferGeometry {
  const edge = 1;
  const half = PLATE_SIZE / 2;
  const mid = half - PLATE_CORNER;
  const square = new THREE.Shape();
  square.moveTo(-mid, -half);
  square.lineTo(mid, -half).absarc(mid, -mid, PLATE_CORNER, -Math.PI / 2, 0, false);
  square.lineTo(half, mid).absarc(mid, mid, PLATE_CORNER, 0, Math.PI / 2, false);
  square.lineTo(-mid, half).absarc(-mid, mid, PLATE_CORNER, Math.PI / 2, Math.PI, false);
  square.lineTo(-half, -mid).absarc(-mid, -mid, PLATE_CORNER, Math.PI, Math.PI * 1.5, false);
  const depth = RAIL_WIDTH + 2 * PLATE_OUT;
  const solid = new THREE.ExtrudeGeometry(square, {
    depth: depth - 2 * edge,
    bevelThickness: edge,
    bevelSize: edge,
    bevelOffset: -edge,
    bevelSegments: 2,
    curveSegments: 8,
  });
  return toCreasedNormals(solid.translate(0, 0, edge - depth / 2), 0.6);
}

/** Builds the standard table with its goals. The other arenas have their own. */
export function addTable(root: THREE.Group): void {
  const add = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    root.add(mesh);
  };
  const flat = (width: number, depth: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    return mesh;
  };

  const table = new THREE.Mesh(tableGeometry(), standard(LOOK.frame));
  table.castShadow = table.receiveShadow = true;
  table.renderOrder = WALL_ORDER;
  root.add(table);

  const plate = plateGeometry();
  const plateMaterial = standard(LOOK.plate);
  const plates = new THREE.Group();
  for (const { x } of RODS) {
    for (const side of [1, -1]) {
      const mesh = new THREE.Mesh(plate, plateMaterial);
      mesh.receiveShadow = true;
      mesh.renderOrder = WALL_ORDER;
      mesh.position.set(x, ROD_HEIGHT, side * (FIELD_HALF_Y + RAIL_WIDTH / 2));
      plates.add(mesh);
    }
  }
  joinParts(plates);
  root.add(plates);

  const frame = standard(LOOK.goal, 0.4);
  const net = new THREE.MeshStandardMaterial({ color: LOOK.goal, transparent: true, opacity: 0.18 });
  for (const side of [1, -1]) {
    const middle = side * (FIELD_HALF_X + GOAL_DEPTH / 2);
    add(flat(GOAL_DEPTH, GOAL_HALF_Y * 2, standard(LOOK.pitch, 0.85)), middle, 0.5, 0);
    const height = RAIL_TOP - 14;
    for (const s of [1, -1]) {
      add(roundedBox(8, height, 8, 2.5, frame), side * FIELD_HALF_X, height / 2, s * (GOAL_HALF_Y + 4));
    }
    add(roundedBox(8, 8, GOAL_HALF_Y * 2 + 16, 2.5, frame), side * FIELD_HALF_X, height, 0);
    const roof = new THREE.BoxGeometry(GOAL_DEPTH, BAR_THICKNESS / 2, GOAL_HALF_Y * 2);
    add(new THREE.Mesh(roof, net), middle, BAR_BOTTOM + (BAR_THICKNESS * 3) / 4, 0);
  }
}
