import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { bake } from "./bake";
import { forward, homingTask, inverse, LOWER, manipulability, UPPER, type Mat4 } from "./ik";
import { along, bolts, turned } from "./parts";
import { wear } from "./surfaces";

const { lerp } = THREE.MathUtils;
/** Drawn a little larger than a real Panda. The solver works in the arm's own metres. */
const SCALE = 1.15;
/** The whole arm pivots on a hinge at the satellite's end plate: this far up, in radians, waiting and presenting. */
const WAITING = THREE.MathUtils.degToRad(55), PRESENTING = THREE.MathUtils.degToRad(70);
/** From the hinge to the arm's base. */
const NECK = 0.075;
/**
 * Home posture: ready above the deck with the elbow high. Found by running every card move from
 * thousands of postures and keeping the one that stays furthest from singularities and joint limits.
 */
const HOME = [0.2, -1.141, 0.455, -2.121, 1.072, 1.606, -0.952];

/** A 7-joint arm with the Franka Panda's joints. Jake's IK solver (ik.ts) works out the angles every frame. */
export function createArm() {
  const rough = wear();
  const paint = new THREE.MeshStandardMaterial({ color: "#b4b5b0", roughness: 0.8, roughnessMap: rough, metalness: 0.05 });
  const alloy = new THREE.MeshStandardMaterial({ color: "#84898f", roughness: 0.62, roughnessMap: rough, metalness: 1 });
  const black = new THREE.MeshStandardMaterial({ color: "#1d1f23", roughness: 0.62, roughnessMap: rough, metalness: 0.75 });
  const steel = new THREE.MeshStandardMaterial({ color: "#d3d6da", roughness: 0.26, metalness: 1 });
  const cable = new THREE.MeshStandardMaterial({ color: "#0e0f11", roughness: 0.8 });
  const lamp = new THREE.MeshBasicMaterial({ color: "#ffb26b" });

  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, at?: THREE.Vector3) => {
    const o = new THREE.Mesh(g, m);
    if (at) o.position.copy(at);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const Z = new THREE.Vector3(0, 0, 1), v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  /** A motor housing around the joint's z axis, with a bolted cover at each end. */
  const housing = (link: THREE.Object3D, r: number, w: number, capped: boolean) => {
    const h = w / 2, c = 0.004;
    add(link, along(turned([[0, -h], [r - c, -h], [r, -h + c], [r, -h * 0.5], [r - 0.003, -h * 0.5 + 0.002], [r - 0.003, h * 0.5 - 0.002], [r, h * 0.5], [r, h - c], [r - c, h], [0, h]]), Z), alloy);
    for (const s of [-1, 1]) {
      const y = s * h;
      if (capped) {
        add(link, along(turned([[r * 0.9, y], [r * 0.9, y + s * 0.008], [r * 0.84, y + s * 0.011], [r * 0.58, y + s * 0.011], [r * 0.56, y + s * 0.006], [r * 0.34, y + s * 0.006], [r * 0.32, y + s * 0.013], [0, y + s * 0.013]].map(([a, b]) => [a, b] as [number, number]) , 48), Z), black).material = blackBoth;
        add(link, along(bolts(10, r * 0.71, y + s * 0.011, r * 0.05, s), Z), steel);
      } else add(link, along(bolts(12, r * 0.93, y, r * 0.05, s), Z), steel);
    }
  };
  const blackBoth = black.clone();
  blackBoth.side = THREE.DoubleSide;

  const root = new THREE.Group(), hinge = new THREE.Vector3(), turnBasis = new THREE.Matrix4(), axis = new THREE.Vector3(), side = new THREE.Vector3();
  let lean = -1;
  /** Swing the hinge. The solver works from the arm's base, so it makes up for the movement by itself. */
  function pivot(angle: number) {
    if (angle === lean) return;
    lean = angle;
    axis.set(Math.cos(angle), Math.sin(angle), 0);
    root.quaternion.setFromRotationMatrix(turnBasis.makeBasis(Z, side.crossVectors(axis, Z), axis));
    root.position.copy(hinge).addScaledVector(axis, NECK);
  }
  root.scale.setScalar(SCALE);

  const links = Array.from({ length: 8 }, () => { const g = new THREE.Group(); g.matrixAutoUpdate = false; root.add(g); return g; });
  const rest = forward([0, 0, 0, -1, 0, 1, 0]).map((m) => new THREE.Matrix4().set(...(m as Parameters<THREE.Matrix4["set"]>)));
  // Base: the hinge's motor, a neck, a bolted flange, then the first motor.
  const base = new THREE.Group(), motor = new THREE.Group(), low = -NECK / SCALE;
  root.add(base);
  base.add(motor);
  motor.position.z = low;
  motor.rotation.y = Math.PI / 2;
  housing(motor, 0.041, 0.1, false);
  add(motor, along(turned([[0.0425, -0.03], [0.0425, 0.03]]), Z), paint);
  add(base, along(turned([[0.03, low + 0.02], [0.036, -0.03], [0.05, -0.016], [0.07, -0.013], [0.07, 0]]), Z), alloy);
  for (let i = 0; i < 4; i++) { const g = add(base, new THREE.BoxGeometry(0.03, 0.006, 0.026), alloy); g.position.set(Math.cos((i * Math.PI) / 2) * 0.045, Math.sin((i * Math.PI) / 2) * 0.045, -0.025); g.rotation.z = (i * Math.PI) / 2; }
  add(base, along(turned([[0, 0], [0.07, 0], [0.07, 0.01], [0.068, 0.012], [0.06, 0.012], [0.06, 0.1], [0, 0.1]]), Z), alloy);
  add(base, along(bolts(14, 0.0645, 0.012, 0.0036), Z), steel);
  add(base, along(turned([[0.0625, 0.048], [0.0625, 0.088]]), Z), paint);
  bake(base);

  const fingers: { f: THREE.Group; s: number }[] = [];
  links.forEach((link, i) => {
    const inv = rest[i].clone().invert();
    // The previous joint's centre does not move in this link's frame.
    const from = new THREE.Vector3().setFromMatrixPosition(i ? rest[i - 1] : new THREE.Matrix4().makeTranslation(0, 0, 0.1)).applyMatrix4(inv);
    const len = from.length(), dir = from.clone().negate().normalize(), r = i < 4 ? 0.05 : i < 6 ? 0.043 : 0.037;

    if (i < 7 && len > 0.02) {
      // Leave the previous motor along its axis if it rolls, then run a straight boom to this one.
      const t = r * 0.8, a = from.clone(), b = v(0, 0, 0);
      const boom = turned([[t, 0], [t, len]], 40), d = along(boom, dir);
      add(link, d, paint, a);
      if (len > 0.1) {
        for (const k of [0.3, 0.72]) add(link, along(turned([[t, -0.007], [t + 0.0035, -0.006], [t + 0.0035, 0.006], [t, 0.007]], 40), dir), alloy, a.clone().lerp(b, k));
        // A cable run, clipped to the outside of the boom.
        const out = new THREE.Vector3().crossVectors(dir, Math.abs(dir.z) > 0.7 ? v(1, 0, 0) : Z).normalize();
        for (const k of [-0.006, 0.006]) {
          const q = new THREE.Vector3().crossVectors(dir, out).multiplyScalar(k), P = (f: number, o: number) => a.clone().lerp(b, f).addScaledVector(out, o).add(q);
          add(link, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([P(0.06, t * 0.7), P(0.2, t + 0.006), P(0.5, t + 0.007), P(0.8, t + 0.006), P(0.94, t * 0.7)]), 20, 0.0042, 8), cable);
        }
      }
    }
    if (i === 7) {
      // A two-jaw gripper. Its jaws close along the tool's y axis, either side of a card.
      add(link, along(turned([[0, -0.158], [0.04, -0.158], [0.04, -0.14], [0.034, -0.137], [0.034, -0.128], [0, -0.128]]), Z), alloy);
      add(link, along(bolts(8, 0.0355, -0.14, 0.0028), Z), steel);
      add(link, new RoundedBoxGeometry(0.06, 0.13, 0.05, 2, 0.004), black, v(0, 0, -0.103));
      add(link, new RoundedBoxGeometry(0.064, 0.05, 0.034, 2, 0.003), alloy, v(0, 0, -0.1));
      for (const s of [-1, 1]) {
        add(link, new THREE.BoxGeometry(0.01, 0.12, 0.006), steel, v(s * 0.016, 0, -0.076));
        // Wrist camera and its lamp.
        add(link, new THREE.CylinderGeometry(0.008, 0.008, 0.03, 20).rotateX(Math.PI / 2), black, v(0.04, s * 0.014, -0.1));
        const f = new THREE.Group();
        link.add(f);
        add(f, new RoundedBoxGeometry(0.046, 0.022, 0.018, 2, 0.002), alloy, v(0, s * 0.012, -0.066));
        add(f, new RoundedBoxGeometry(0.03, 0.01, 0.052, 2, 0.002), alloy, v(0, s * 0.011, -0.034));
        add(f, new THREE.BoxGeometry(0.032, 0.006, 0.026), cable, v(0, s * 0.003, -0.006));
        fingers.push({ f, s });
      }
      add(link, new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 16).rotateX(Math.PI / 2), lamp, v(0.04, 0, -0.084)).castShadow = false;
      return;
    }
    const bends = Math.abs(dir.z) < 0.5; // As opposed to a joint that rolls along the boom.
    housing(link, r * 1.12, bends ? r * 2.3 : r * 1.25, bends);
  });

  fingers.forEach(({ f }) => bake(f));
  links.forEach((l) => bake(l, fingers.map(({ f }) => f)));

  let q = [...HOME];
  const secondary = homingTask(HOME), goal = new THREE.Matrix4(), toArm = new THREE.Matrix4(), turn = new THREE.Quaternion(), local = new THREE.Vector3(), ONE = v(1, 1, 1);
  /** What the solver did in the latest frame. `time` is a running average, in milliseconds. */
  let single = true;
  const stats = { error: 0, limit: 9, manipulability: 0, steps: 0, time: 0, tool: [0, 0, 0] };

  /** Ask the solver to bring the tool to `p`, pointing along the z axis of `rot`. Returns the miss distance. */
  function reach(p: THREE.Vector3, rot: THREE.Quaternion, grip: number, steps = 6) {
    pivot(lerp(WAITING, PRESENTING, THREE.MathUtils.smoothstep(p.z, 0.18, 0.56)));
    for (const { f, s } of fingers) f.position.y = s * lerp(0.036, 0.0118, grip);
    root.updateMatrix();
    local.copy(p).applyMatrix4(toArm.copy(root.matrix).invert());
    goal.compose(local, turn.copy(root.quaternion).invert().multiply(rot), ONE);
    const target = goal.clone().transpose().elements as unknown as Mat4; // three.js is column-major, the solver row-major.
    const began = performance.now(), answer = inverse(target, q, { alpha: steps > 50 ? 0.2 : 0.5, maxSteps: steps, damping: 0.02, secondary });
    const took = performance.now() - began;
    q = answer.q;
    stats.steps = answer.steps;
    // A long solve, as for reduced motion, stands by itself; the short ones of every frame are averaged.
    stats.time += (took - stats.time) * (steps > 50 || single ? 1 : 0.03);
    single = steps > 50;
    const T = forward(q);
    links.forEach((l, i) => { l.matrix.set(...(T[i] as Parameters<THREE.Matrix4["set"]>)); l.matrixWorldNeedsUpdate = true; });
    stats.error = Math.hypot(T[7][3] - target[3], T[7][7] - target[7], T[7][11] - target[11]) * SCALE;
    stats.tool = [T[7][3], T[7][7], T[7][11]];
    stats.limit = Math.min(...q.map((a, i) => Math.min(a - LOWER[i], UPPER[i] - a)));
    stats.manipulability = manipulability(q);
    return stats.error;
  }
  return {
    root, reach,
    /** Move the hinge to a new place on the satellite. */
    attach(at: THREE.Vector3) { hinge.copy(at); lean = -1; },
    home: HOME,
    get lean() { return lean; },
    lamp, stats, get joints() { return q; },
  };
}
