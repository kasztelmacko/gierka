import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// What the table, the rows and the score are built with.

export const standard = (color: string, roughness = 0.6, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export function roundedBox(w: number, h: number, d: number, radius: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, radius), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * Makes one mesh of all parts that look the same. Every mesh costs the processor time in each
 * frame, twice with its shadow, and slow computers cannot keep up with hundreds of them.
 * The parts must not move against each other, and their materials must not have a texture.
 */
export function joinParts(group: THREE.Group): void {
  const alike = new Map<string, THREE.Mesh[]>();
  for (const mesh of group.children as THREE.Mesh[]) {
    const { uuid } = mesh.material as THREE.Material;
    const key = [uuid, mesh.castShadow, mesh.receiveShadow].join();
    alike.set(key, [...(alike.get(key) ?? []), mesh]);
  }
  group.clear();
  for (const parts of alike.values()) {
    const shapes = parts.map((mesh) => {
      mesh.updateMatrix();
      const { index, attributes } = mesh.geometry;
      const shape = new THREE.BufferGeometry().setIndex(index);
      shape.setAttribute('position', attributes.position).setAttribute('normal', attributes.normal);
      return (index ? shape.toNonIndexed() : shape.clone()).applyMatrix4(mesh.matrix);
    });
    const joined = new THREE.Mesh(mergeVertices(mergeGeometries(shapes)), parts[0].material);
    joined.castShadow = parts[0].castShadow;
    joined.receiveShadow = parts[0].receiveShadow;
    joined.renderOrder = parts[0].renderOrder;
    group.add(joined);
  }
}
