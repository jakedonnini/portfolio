import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** A turned part around the y axis, from [radius, height] pairs. Every edge is a crisp machined corner. */
export function turned(profile: [number, number][], segments = 48) {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [a, b] = [profile[i], profile[i + 1]];
    parts.push(new THREE.LatheGeometry([new THREE.Vector2(...a), new THREE.Vector2(...b)], segments));
  }
  return mergeGeometries(parts);
}

/** A ring of hex bolt heads around the y axis, sitting on height `y` and facing up or down. */
export function bolts(count: number, ring: number, y: number, size = 0.004, up = 1) {
  return mergeGeometries(Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return new THREE.CylinderGeometry(size * 0.92, size, size * 1.1, 6).rotateY(a).translate(Math.cos(a) * ring, y + up * size * 0.5, Math.sin(a) * ring);
  }));
}

/** Turn a part made around the y axis to lie along `dir`. */
export const along = (g: THREE.BufferGeometry, dir: THREE.Vector3) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
