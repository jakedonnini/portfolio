import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { bake } from "./bake";
import { along, bolts, turned } from "./parts";
import { foilNormals, mirrorTiles, solarCells, wear } from "./surfaces";

/** Distance from the octagon's centre to a face, and the height of a face. */
export const APOTHEM = 0.24, FACE = 2 * APOTHEM * Math.tan(Math.PI / 8);
const RIM = APOTHEM / Math.cos(Math.PI / 8);

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * An eight-sided spacecraft lying along x. Face 0 looks at the camera; face 1, just below it,
 * carries the screen. One solar wing above turns to follow the Sun.
 */
export function createSatellite() {
  const group = new THREE.Group(), wrinkles = foilNormals(), rough = wear(), cells = solarCells();
  const foil = (color: string, roughness: number, scale: number) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, normalMap: wrinkles, normalScale: new THREE.Vector2(scale, scale) });
  const gold = foil("#c98a35", 0.3, 0.75), silver = foil("#c3c7cc", 0.34, 0.6), blackFoil = foil("#26272b", 0.42, 0.6);
  const alloy = new THREE.MeshStandardMaterial({ color: "#a4a9af", roughness: 0.5, roughnessMap: rough, metalness: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: "#1c1e22", roughness: 0.62, roughnessMap: rough, metalness: 0.7, side: THREE.DoubleSide });
  const paint = new THREE.MeshStandardMaterial({ color: "#cfd0cc", roughness: 0.75, roughnessMap: rough, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: "#d3d6da", roughness: 0.26, metalness: 1 });
  const cable = new THREE.MeshStandardMaterial({ color: "#101114", roughness: 0.8 });
  const mirror = new THREE.MeshStandardMaterial({ map: mirrorTiles(), roughness: 0.42, metalness: 0.55 });
  const lens = new THREE.MeshPhysicalMaterial({ color: "#05060a", roughness: 0.05, clearcoat: 1 });
  const solar = new THREE.MeshPhysicalMaterial({ map: cells, roughness: 0.38, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
  const rail = new THREE.MeshStandardMaterial({ color: "#b98d1f", roughness: 0.6, roughnessMap: rough });

  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const rod = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) => add(parent, along(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 14), b.clone().sub(a)), m, ...a.clone().lerp(b, 0.5).toArray());
  const box = (w: number, h: number, d: number, r = 0.002) => new RoundedBoxGeometry(w, h, d, 2, r);

  /** A thermal blanket: foil pulled in at its taped edges and slack in the middle. */
  const blanket = (w: number, h: number, seed: number) => {
    const g = new THREE.PlaneGeometry(w, h, Math.ceil(w * 130), Math.ceil(h * 130)), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), a = 1 - Math.abs((2 * x) / w) ** 6, b = 1 - Math.abs((2 * y) / h) ** 6;
      const slack = 0.0045 + 0.0022 * Math.sin(x * 47 + seed * 2) * Math.sin(y * 61 + seed) + 0.0014 * Math.sin(x * 103 - y * 88 + seed * 5);
      p.setZ(i, a * b * slack);
      uv.setXY(i, (x + seed * 0.37) / 0.22, (y + seed * 0.21) / 0.22);
    }
    g.computeVertexNormals();
    return g;
  };
  const taped = (face: THREE.Object3D, m: THREE.Material, x: number, w: number, h: number, seed: number) => {
    add(face, blanket(w, h, seed), m, x, 0, 0.002);
    // Kapton dots that pin the blanket down.
    const nx = Math.max(2, Math.round(w / 0.07));
    for (let i = 0; i < nx; i++) for (const s of [-1, 1]) add(face, new THREE.CylinderGeometry(0.0034, 0.0034, 0.002, 14).rotateX(Math.PI / 2), alloy, x - w / 2 + (w * (i + 0.5)) / nx, s * (h / 2 - 0.009), 0.0045);
  };

  const body = new THREE.Group(), wing = new THREE.Group();
  group.add(body, wing);

  /** Build the body `length` long, with the arm's flange at `mount`. */
  function build(length: number, mount: THREE.Vector3) {
    body.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    body.clear();
    const L = length / 2, h = FACE - 0.014;
    add(body, new THREE.CylinderGeometry(RIM - 0.004, RIM - 0.004, length - 0.006, 8, 1).rotateY(Math.PI / 8).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), dark);
    const faces = Array.from({ length: 8 }, (_, i) => {
      const f = new THREE.Group(), a = (i * Math.PI) / 4;
      f.rotation.x = a;
      f.position.set(0, -Math.sin(a) * APOTHEM, Math.cos(a) * APOTHEM);
      body.add(f);
      return f;
    });
    // Corner longerons, with a row of fasteners down each side.
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8, o = new THREE.Group();
      o.rotation.x = a;
      o.position.set(0, -Math.sin(a) * RIM, Math.cos(a) * RIM);
      body.add(o);
      for (const s of [-1, 1]) add(o, box(length, 0.012, 0.004, 0.001), alloy, 0, s * 0.0058, -0.0035).rotation.x = -s * (Math.PI / 8);
      const n = Math.round(length / 0.034);
      for (let k = 0; k < n; k++) for (const s of [-1, 1]) add(o, new THREE.CylinderGeometry(0.0018, 0.0018, 0.002, 6).rotateX(Math.PI / 2 - s * (Math.PI / 8)), steel, -L + (length * (k + 0.5)) / n, s * 0.0072, -0.0012);
    }

    // ----- faces -----
    const [front, , under, , , , , upper] = faces;
    // Front: an equipment panel between two blankets.
    const mid = 0.135, edge = (length - mid) / 2;
    for (const s of [-1, 1]) taped(front, gold, s * (mid / 2 + edge / 2), edge - 0.008, h, 2 + s);
    add(front, box(mid, h, 0.008), alloy, 0, 0, 0.001);
    for (const x of [-1, 1]) for (let k = 0; k < 5; k++) add(front, along(bolts(1, 0, 0, 0.0024), Z), steel, x * (mid / 2 - 0.006), -h / 2 + 0.012 + (k * (h - 0.024)) / 4, 0.005);
    add(front, new THREE.PlaneGeometry(0.1, 0.062), mirror, 0, 0.046, 0.0056);
    for (const x of [-0.029, 0.029]) { // Star trackers, tipped apart so they see different stars.
      const t = new THREE.Group();
      t.position.set(x, -0.032, 0.005);
      t.rotation.set(0.12, x * 9, 0);
      front.add(t);
      add(t, box(0.042, 0.042, 0.022), alloy, 0, 0, 0.01);
      add(t, along(turned([[0.0125, 0], [0.0165, 0.046], [0.0178, 0.046], [0.0178, 0.05], [0.0158, 0.05], [0.0112, 0.004]], 36), Z), dark, 0, 0, 0.02);
      add(t, new THREE.CircleGeometry(0.0118, 32), lens, 0, 0, 0.027);
    }
    add(front, box(0.034, 0.018, 0.016), dark, 0, -0.075, 0.01);
    // A cable run from the panel to the edge.
    for (const k of [0, 1, 2]) add(front, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(0.018, -0.077 + k * 0.004, 0.012), v(0.05, -0.08 + k * 0.004, 0.014), v(0.08, -0.07 + k * 0.004, 0.012), v(L - 0.02, -0.062 + k * 0.004, 0.011), v(L + 0.004, -0.05 + k * 0.004, -0.006)]), 40, 0.0019, 8), cable);
    // A handrail, for whoever has to service it.
    const hx = -mid / 2 - edge / 2;
    rod(front, v(hx, -0.06, 0.03), v(hx, 0.06, 0.03), 0.004, rail);
    for (const y of [-0.055, 0.055]) { rod(front, v(hx, y, 0), v(hx, y, 0.03), 0.0045, alloy); add(front, box(0.016, 0.02, 0.004, 0.001), alloy, hx, y, 0.008); }

    taped(upper, gold, 0, length - 0.014, h, 5);
    add(upper, box(0.062, 0.062, 0.006), paint, -0.02, 0, 0.01);
    add(upper, new THREE.CylinderGeometry(0.017, 0.017, 0.004, 32).rotateX(Math.PI / 2), alloy, -0.02, 0, 0.014);
    taped(under, silver, 0, length - 0.014, h, 8);
    for (const [i, m] of [[3, gold], [4, blackFoil], [5, gold], [6, gold]] as [number, THREE.Material][]) taped(faces[i], m, 0, length - 0.014, h, i + 11);

    // ----- ends -----
    const plate = () => new THREE.CylinderGeometry(RIM - 0.006, RIM - 0.006, 0.008, 8).rotateY(Math.PI / 8).rotateZ(Math.PI / 2).rotateX(Math.PI / 2);
    for (const s of [-1, 1]) add(body, plate(), alloy, s * (L - 0.001));
    // Left: the ring that held it to the rocket, the main engine and two thruster pods.
    add(body, along(turned([[0.15, 0], [0.15, 0.022], [0.158, 0.026], [0.158, 0.034], [0.14, 0.034], [0.14, 0]]), v(-1, 0, 0)), alloy, -L);
    add(body, along(bolts(24, 0.154, 0, 0.003), v(-1, 0, 0)), steel, -L - 0.002);
    add(body, along(turned([[0.02, 0], [0.014, 0.018], [0.03, 0.05], [0.052, 0.1], [0.054, 0.1], [0.032, 0.05]]), v(-1, 0, 0)), dark, -L);
    for (const s of [-1, 1]) {
      add(body, box(0.03, 0.036, 0.036), blackFoil, -L - 0.012, s * 0.17, 0.1);
      for (const d of [v(-1, 0, 0), v(0, s, 0), v(0, 0, 1)]) add(body, along(turned([[0.004, 0], [0.0035, 0.008], [0.0085, 0.022]], 20), d), dark, -L - 0.012 + d.x * 0.015, s * 0.17 + d.y * 0.018, 0.1 + d.z * 0.018);
    }
    // Right: a gusseted bracket that carries the arm's flange at 45 degrees.
    const n = v(1, 1, 0).normalize(), t = v(1, -1, 0).normalize(), P = (a: number, d: number) => mount.clone().addScaledVector(t, a).addScaledVector(n, d);
    const hi = P(-0.1, -0.014), lo = P(0.1, -0.014), shape = new THREE.Shape([new THREE.Vector2(L, hi.y), new THREE.Vector2(Math.max(L, hi.x), hi.y), new THREE.Vector2(lo.x, lo.y), new THREE.Vector2(L, lo.y - 0.1)]);
    const hole = new THREE.Path();
    hole.absarc(L + (lo.x - L) * 0.36, lo.y + 0.018, 0.026, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    for (const z of [-0.07, 0.062]) add(body, new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false }), alloy, 0, 0, z);
    const deck = add(body, box(0.205, 0.014, 0.205), alloy, ...P(0, -0.0075).toArray());
    deck.quaternion.setFromUnitVectors(Y, n);
    const foot = (lo.y - 0.1 + hi.y) / 2;
    add(body, box(0.008, hi.y - lo.y + 0.12, 0.18), alloy, L + 0.005, foot);
    for (const z of [-0.082, 0.082]) for (let k = 0; k < 5; k++) add(body, along(bolts(1, 0, 0, 0.0034), X), steel, L + 0.009, foot + (k - 2) * 0.055, z);
    bake(body);
  }

  // ----- the solar wing -----
  const top = APOTHEM;
  const mast = new THREE.Group();
  group.add(mast);
  add(mast, turned([[0.042, 0], [0.042, 0.01], [0.03, 0.013], [0.03, 0.036], [0, 0.036]]), alloy, 0, top);
  add(mast, bolts(10, 0.036, 0.01, 0.003), steel, 0, top);
  bake(mast);
  const WING = 0.3, PANEL = 0.142;
  add(wing, turned([[0, 0.034], [0.022, 0.034], [0.022, 0.05], [0.012, 0.053], [0.012, 0.07]]), dark, 0, top);
  for (const s of [-1, 1]) rod(wing, v(0, top + 0.058, 0), v(s * 0.1, top + 0.118, 0), 0.0055, dark);
  rod(wing, v(-0.115, top + 0.118, 0), v(0.115, top + 0.118, 0), 0.0055, dark);
  for (let i = 0; i < 4; i++) {
    const y = top + 0.126 + PANEL / 2 + i * (PANEL + 0.008);
    add(wing, new THREE.BoxGeometry(WING, PANEL, 0.006), dark, 0, y);
    add(wing, new THREE.PlaneGeometry(WING - 0.004, PANEL - 0.004), solar, 0, y, 0.0034);
    for (const x of [-0.1, 0.1]) { add(wing, along(new THREE.CylinderGeometry(0.0042, 0.0042, 0.024, 12), X), steel, x, y - PANEL / 2 - 0.004); add(wing, box(0.02, 0.012, 0.009, 0.001), alloy, x, y - PANEL / 2 + 0.005); }
    // Stiffeners across the carbon-fibre back.
    for (const x of [-0.07, 0.07]) add(wing, box(0.008, PANEL, 0.006, 0.001), dark, x, y, -0.006);
  }
  bake(wing);

  let angle = 0;
  function track(sun: THREE.Vector3, ease: number) {
    const want = THREE.MathUtils.clamp(Math.atan2(sun.x, Math.max(0.25, sun.z)), -0.85, 0.85);
    angle += (want - angle) * ease;
    wing.rotation.y = angle;
  }
  return { group, build, track, alloy, dark, steel };
}
