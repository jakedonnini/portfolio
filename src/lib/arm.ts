import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { bake } from "./bake";
import { forward, inverse, LOWER, UPPER, type Mat4 } from "./ik";

const { lerp } = THREE.MathUtils;

/**
 * A 7-joint arm with the Franka Panda's dimensions. Jake's IK solver (ik.ts) works out the
 * joint angles every frame; this file only draws the links where the solver says they are.
 */
export function createArm(base: THREE.Vector3) {
  const white = new THREE.MeshPhysicalMaterial({ color: "#eeece8", roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: "#191b1f", roughness: 0.42, metalness: 0.6 });
  const orange = new THREE.MeshStandardMaterial({ color: "#ff5216", roughness: 0.45 });
  const steel = new THREE.MeshStandardMaterial({ color: "#b4b8be", roughness: 0.28, metalness: 1 });
  const lamp = new THREE.MeshBasicMaterial({ color: "#ffb26b" });

  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.z = z;
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  /** A softly bevelled disc around the z axis. */
  const disc = (r: number, h: number) => {
    const b = Math.min(0.01, h / 4);
    const pts = [[0, -h / 2], [r - b, -h / 2], [r, -h / 2 + b], [r, h / 2 - b], [r - b, h / 2], [0, h / 2]].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 48).rotateX(Math.PI / 2);
  };

  // The solver's world has z up; the scene has y up.
  const root = new THREE.Group();
  root.position.copy(base);
  root.rotation.x = -Math.PI / 2;

  const links = Array.from({ length: 8 }, () => { const g = new THREE.Group(); g.matrixAutoUpdate = false; root.add(g); return g; });
  const rest = forward([0, 0, 0, -1, 0, 1, 0]).map((m) => new THREE.Matrix4().set(...(m as Parameters<THREE.Matrix4["set"]>)));
  add(root, disc(0.085, 0.03), dark, 0.015);
  add(root, disc(0.07, 0.09), white, 0.07);

  const fingers: { f: THREE.Group; s: number }[] = [];
  links.forEach((link, i) => {
    const inv = rest[i].clone().invert();
    // The previous joint's centre and axis do not move in this link's frame.
    const from = new THREE.Vector3().setFromMatrixPosition(i ? rest[i - 1] : new THREE.Matrix4().makeTranslation(0, 0, 0.1)).applyMatrix4(inv);
    const axis = new THREE.Vector3(0, 0, 1).transformDirection(i ? rest[i - 1] : new THREE.Matrix4()).transformDirection(inv);
    const len = from.length(), r = i < 4 ? 0.054 : i < 6 ? 0.047 : 0.04;
    const along = from.clone().negate().normalize();
    if (i < 7 && len > 0.02) {
      const s = Math.sign(axis.dot(along)) || 1;
      const mid = Math.abs(axis.dot(along)) > 0.5 ? from.clone().addScaledVector(axis, s * len * 0.55) : from.clone().multiplyScalar(0.5);
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, mid, new THREE.Vector3()], false, "centripetal"), 28, r, 32);
      add(link, tube, white);
    }
    if (i === 7) {
      // A two-finger gripper. Its fingers close along the tool's y axis, either side of a card.
      add(link, disc(0.043, 0.03), white, -0.14);
      add(link, disc(0.046, 0.01), orange, -0.121);
      add(link, disc(0.041, 0.008), lamp, -0.113).castShadow = false;
      add(link, new RoundedBoxGeometry(0.066, 0.15, 0.05, 3, 0.012), dark, -0.085);
      for (const s of [-1, 1]) {
        const f = new THREE.Group();
        link.add(f);
        add(f, new RoundedBoxGeometry(0.03, 0.02, 0.07, 2, 0.005), steel, -0.03).position.y = s * 0.012;
        add(f, new RoundedBoxGeometry(0.034, 0.008, 0.03, 2, 0.003), orange, -0.006).position.y = s * 0.003;
        fingers.push({ f, s });
      }
      return;
    }
    const across = Math.abs(along.z) < 0.5; // A hinge, as opposed to a joint that rolls along the link.
    const w = across ? r * 2.5 : r * 1.3;
    add(link, disc(r * 1.16, w), white);
    for (const s of [-1, 1]) {
      add(link, disc(r * 1.12, 0.008), dark, s * (w / 2 + 0.003));
      if (!across) continue;
      add(link, disc(r * 0.84, 0.01), orange, s * (w / 2 + 0.01));
      add(link, disc(r * 0.34, 0.01), steel, s * (w / 2 + 0.016));
    }
    if (!across) add(link, disc(r * 1.18, 0.01), orange);
  });

  fingers.forEach(({ f }) => bake(f));
  links.forEach((l) => bake(l, fingers.map(({ f }) => f)));

  let q = [-0.6, 0, 0, -Math.PI / 2, 0, Math.PI / 2, Math.PI / 4];
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  const stats = { error: 0, limit: 9 };

  /** Ask the solver to bring the tool to `p`, pointing along the z axis of `rot`. Returns the miss distance. */
  function reach(p: THREE.Vector3, rot: THREE.Quaternion, grip: number, steps = 6) {
    for (const { f, s } of fingers) f.position.y = s * lerp(0.042, 0.017, grip);
    x.set(1, 0, 0).applyQuaternion(rot);
    y.set(0, 1, 0).applyQuaternion(rot);
    z.set(0, 0, 1).applyQuaternion(rot);
    const dx = p.x - base.x, dy = p.y - base.y, dz = p.z - base.z;
    const target: Mat4 = [x.x, y.x, z.x, dx, -x.z, -y.z, -z.z, -dz, x.y, y.y, z.y, dy, 0, 0, 0, 1];
    q = inverse(target, q, { alpha: steps > 50 ? 0.2 : 0.5, maxSteps: steps, damping: 0.02 }).q;
    const T = forward(q);
    links.forEach((l, i) => { l.matrix.set(...(T[i] as Parameters<THREE.Matrix4["set"]>)); l.matrixWorldNeedsUpdate = true; });
    stats.error = Math.hypot(T[7][3] - dx, T[7][7] + dz, T[7][11] - dy);
    stats.limit = Math.min(...q.map((v, i) => Math.min(v - LOWER[i], UPPER[i] - v)));
    return stats.error;
  }
  return { root, reach, lamp, stats };
}
