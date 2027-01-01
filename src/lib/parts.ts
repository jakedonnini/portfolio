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

/**
 * A socket-head screw with its washer, head radius 1, facing +z from z = 0. Returned by material:
 * bright metal, the dark socket, and the stripe of paint that shows nobody has turned it since.
 */
export function screw(turn = 0) {
  const metal: THREE.BufferGeometry[] = [], flat = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2);
  // Washer, then a head with a knurled side, a chamfer and a slightly sunken top.
  metal.push(flat(turned([[1.1, 0], [1.52, 0.02], [1.56, 0.08], [1.56, 0.18], [1.5, 0.24], [0.9, 0.24]], 40)));
  const knurl = new THREE.Shape(), teeth = 36;
  for (let i = 0; i < teeth * 2; i++) { const a = (i / (teeth * 2)) * Math.PI * 2, k = i % 2 ? 0.955 : 1; knurl.lineTo(Math.cos(a) * k, Math.sin(a) * k); }
  knurl.holes.push(new THREE.Path().absarc(0, 0, 0.9, 0, Math.PI * 2, true) as THREE.Path); // Hollow, to leave room for the socket.
  const side = new THREE.ExtrudeGeometry(knurl, { depth: 0.62, bevelEnabled: false });
  side.translate(0, 0, 0.24);
  metal.push(side.toNonIndexed());
  metal.push(flat(turned([[0.955, 0.86], [0.95, 0.88], [0.82, 1.02], [0.8, 1.02]], 40)));
  // The top is a ring with a six-sided hole.
  const top = new THREE.Shape(), hole = new THREE.Path();
  top.absarc(0, 0, 0.805, 0, Math.PI * 2, false);
  for (let i = 0; i <= 6; i++) { const a = turn - (i / 6) * Math.PI * 2; hole[i ? "lineTo" : "moveTo"](Math.cos(a) * 0.52, Math.sin(a) * 0.52); }
  top.holes.push(hole);
  metal.push(new THREE.ShapeGeometry(top, 20).translate(0, 0, 1.02));
  // Each wall faces back towards the middle of the hole.
  const walls: THREE.BufferGeometry[] = [], wall = () => new THREE.PlaneGeometry(0.52, 0.5).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = turn + ((i + 0.5) / 6) * Math.PI * 2, d = 0.52 * Math.cos(Math.PI / 6);
    walls.push(wall().applyMatrix4(new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(d, 0, 0.77))));
  }
  walls.push(new THREE.CircleGeometry(0.52, 6, turn).translate(0, 0, 0.53));
  const stripe = new THREE.BoxGeometry(0.62, 0.15, 0.03).translate(1.72, 0, 0.02), onHead = new THREE.BoxGeometry(0.24, 0.15, 0.03).translate(0.68, 0, 1.025), onWasher = new THREE.BoxGeometry(0.5, 0.15, 0.03).translate(1.26, 0, 0.245);
  const mark = mergeGeometries([stripe, onHead, onWasher]).rotateZ(turn * 1.7 + 0.5);
  const plain = (g: THREE.BufferGeometry) => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (!["position", "normal", "uv"].includes(k)) o.deleteAttribute(k); return o; };
  return { metal: mergeGeometries(metal.map(plain)), socket: mergeGeometries(walls.map(plain)), mark };
}
