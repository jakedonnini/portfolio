/**
 * TypeScript port of Jake Donnini's inverse kinematics for the 7-joint Franka
 * Emika Panda, so it can run live in a web page.
 *
 * Ported from, with the same names and the same order of operations:
 *   lib/calculateFK.py        -> forward
 *   lib/calcJacobian.py       -> calcJacobian
 *   lib/calcAngDiff.py        -> calcAngDiff
 *   lib/IK_position_null.py   -> inverse (pseudoinverse method)
 *
 * test.ts checks it against the Python, iteration by iteration.
 * Matrices are flat and row-major. Lengths are metres, angles are radians.
 */
export type Mat4 = number[];

export const LOWER = [-2.8973, -1.7628, -2.8973, -3.0718, -2.8973, -0.0175, -2.8973];
export const UPPER = [2.8973, 1.7628, 2.8973, -0.0698, 2.8973, 3.7525, 2.8973];
const CENTER = LOWER.map((l, i) => l + (UPPER[i] - l) / 2);
const PI = Math.PI;

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const c = new Array<number>(16);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) c[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + a[i * 4 + 3] * b[12 + j];
  return c;
}

/** One Denavit-Hartenberg transform. */
function Ai(a: number, alpha: number, d: number, theta: number): Mat4 {
  const ct = Math.cos(theta), st = Math.sin(theta), ca = Math.cos(alpha), sa = Math.sin(alpha);
  return [ct, -st * ca, st * sa, a * ct, st, ct * ca, -ct * sa, a * st, 0, sa, ca, d, 0, 0, 0, 1];
}

const l1 = 0.141, l2 = 0.192, l3 = 0.195, l4 = 0.121, l5 = 0.0825, l6 = 0.0825;
const l7 = 0.125, l8 = 0.259, l9 = 0.088, l10 = 0.051, l11 = 0.159, l12 = 0.015;
const OFFSET = [l1, l3, l7, -l12, l10].map((d) => Ai(0, 0, d, 0));

/** Frames of the seven joints, then the end effector. Each joint turns about its frame's z axis. */
export function forward(q: number[]): Mat4[] {
  const T01 = Ai(0, PI / 2, l1 + l2, q[0]);
  const T02 = multiply(T01, Ai(0, -PI / 2, 0, -q[1]));
  const T03 = multiply(T02, Ai(l6, PI / 2, l3 + l4, q[2]));
  const T04 = multiply(T03, Ai(-l5, -PI / 2, 0, q[3]));
  const T05 = multiply(T04, Ai(0, PI / 2, l7 + l8, q[4]));
  const T06 = multiply(T05, Ai(l9, PI / 2, 0, q[5]));
  const T0e = multiply(T06, Ai(0, 0, l10 + l11, q[6] - PI / 4));
  return [OFFSET[0], T01, multiply(T02, OFFSET[1]), T03, multiply(T04, OFFSET[2]), multiply(T05, OFFSET[3]), multiply(T06, OFFSET[4]), T0e];
}

/** 6 x 7: linear velocity rows, then angular velocity rows, in the world frame. */
export function calcJacobian(T: Mat4[]): number[][] {
  const J = Array.from({ length: 6 }, () => new Array<number>(7));
  const e = T[7];
  for (let i = 0; i < 7; i++) {
    const t = T[i], s = i === 1 ? -1 : 1; // The second joint turns the other way.
    const zx = s * t[2], zy = s * t[6], zz = s * t[10];
    const dx = e[3] - t[3], dy = e[7] - t[7], dz = e[11] - t[11];
    J[0][i] = zy * dz - zz * dy;
    J[1][i] = zz * dx - zx * dz;
    J[2][i] = zx * dy - zy * dx;
    J[3][i] = zx;
    J[4][i] = zy;
    J[5][i] = zz;
  }
  return J;
}

/** Axis of the rotation from the current to the desired orientation, with length sin(angle). */
export function calcAngDiff(des: Mat4, curr: Mat4): [number, number, number] {
  const R = (i: number, j: number) => curr[i * 4] * des[j * 4] + curr[i * 4 + 1] * des[j * 4 + 1] + curr[i * 4 + 2] * des[j * 4 + 2];
  return [-(R(2, 1) - R(1, 2)) / 2, -(R(0, 2) - R(2, 0)) / 2, -(R(1, 0) - R(0, 1)) / 2];
}

export function distanceAndAngle(G: Mat4, H: Mat4): [distance: number, angle: number] {
  const distance = Math.hypot(G[3] - H[3], G[7] - H[7], G[11] - H[11]);
  let trace = 0;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) trace += G[k * 4 + i] * H[k * 4 + i];
  return [distance, Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2)))];
}

/**
 * Pseudoinverse, J+ = Jt (J Jt + damping² I)^-1. With no damping and a full-rank J
 * this equals np.linalg.pinv. A little damping keeps the joints calm near a singularity.
 */
function pinv(J: number[][], damping: number): number[][] {
  const A = J.map((row, i) => [...J.map((other, j) => row.reduce((s, v, k) => s + v * other[k], 0) + (i === j ? damping * damping : 0)), ...J.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < 6; c++) {
    let p = c;
    for (let r = c + 1; r < 6; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c] || 1e-12;
    for (let k = c; k < 12; k++) A[c][k] /= d;
    for (let r = 0; r < 6; r++) {
      const f = A[r][c];
      if (r !== c && f) for (let k = c; k < 12; k++) A[r][k] -= f * A[c][k];
    }
  }
  return Array.from({ length: 7 }, (_, i) => Array.from({ length: 6 }, (_, j) => { let s = 0; for (let k = 0; k < 6; k++) s += J[k][i] * A[k][6 + j]; return s; }));
}

/** Secondary task: ease every joint towards the middle of its range. */
export const jointCenteringTask = (q: number[], rate = 0.5) => q.map((v, i) => (-rate * 2 * (v - CENTER[i])) / (UPPER[i] - LOWER[i]));

/** Yoshikawa's manipulability, sqrt(det(J Jt)). It falls to zero at a singularity. */
export function manipulability(q: number[]): number {
  const J = calcJacobian(forward(q)), A = J.map((row) => J.map((other) => row.reduce((s, v, k) => s + v * other[k], 0)));
  let det = 1;
  for (let c = 0; c < 6; c++) {
    let p = c;
    for (let i = c + 1; i < 6; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    [A[c], A[p]] = [A[p], A[c]];
    det *= A[c][c];
    if (!A[c][c]) return 0;
    for (let i = c + 1; i < 6; i++) { const f = A[i][c] / A[c][c]; for (let k = c; k < 6; k++) A[i][k] -= f * A[c][k]; }
  }
  return Math.sqrt(Math.abs(det));
}

/**
 * Secondary task for a known job: ease towards a home posture chosen for it, while climbing
 * the manipulability gradient, which leads away from singularities.
 */
export const homingTask = (home: number[], rate = 0.5, gain = 1) => (q: number[]) => {
  const w = manipulability(q), h = 1e-3;
  return q.map((v, i) => {
    const nudged = [...q];
    nudged[i] += h;
    return (-rate * 2 * (v - home[i])) / (UPPER[i] - LOWER[i]) + (gain * (manipulability(nudged) - w)) / h;
  });
};

export interface Solution { q: number[]; success: boolean; steps: number; rollout: number[][] }
export interface Options { alpha?: number; maxSteps?: number; linearTol?: number; angularTol?: number; damping?: number; keepRollout?: boolean; secondary?: (q: number[]) => number[] }

/** Step the joints until the end effector reaches `target`, starting from `seed`. */
export function inverse(target: Mat4, seed: number[], { alpha = 0.2, maxSteps = 2000, linearTol = 1e-4, angularTol = 1e-3, damping = 0, keepRollout = false, secondary = jointCenteringTask }: Options = {}): Solution {
  const q = [...seed], rollout: number[][] = [];
  let steps = 0;
  for (; steps < maxSteps; steps++) {
    if (keepRollout) rollout.push([...q]);
    const T = forward(q), e = T[7];
    // Primary task: a velocity that carries the end effector to its target.
    const v = [target[3] - e[3], target[7] - e[7], target[11] - e[11], ...calcAngDiff(target, e)];
    const J = calcJacobian(T), Jp = pinv(J, damping);
    // Secondary task, projected into the null space so that it never disturbs the first.
    const center = secondary(q);
    const Jc = J.map((row) => row.reduce((s, x, k) => s + x * center[k], 0));
    const [distance, angle] = distanceAndAngle(e, target);
    if (distance < linearTol && angle < linearTol) break;
    for (let i = 0; i < 7; i++) {
      let ik = 0, held = 0;
      for (let k = 0; k < 6; k++) { ik += Jp[i][k] * v[k]; held += Jp[i][k] * Jc[k]; }
      q[i] += alpha * (ik + center[i] - held);
    }
  }
  const [distance, angle] = distanceAndAngle(forward(q)[7], target);
  const success = distance <= linearTol && angle <= angularTol && q.every((x, i) => x >= LOWER[i] && x <= UPPER[i]);
  return { q, success, steps, rollout };
}
