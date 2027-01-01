import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { bake } from "./bake";
import { along, bolts, screw, turned } from "./parts";
import { foilNormals, mirrorTiles, solarCells, wear } from "./surfaces";

/** Distance from the octagon's centre to a face, and the height of a face. */
export const APOTHEM = 0.24, FACE = 2 * APOTHEM * Math.tan(Math.PI / 8);
const RIM = APOTHEM / Math.cos(Math.PI / 8);
/** The smaller module on the left. The sides that the camera gets to see each carry a screen, set into the face. */
const MODULE = { length: 0.38, apothem: 0.225, gap: 0.055 };
const SCREENS = [7, 0, 1, 2]; // Upper, front, lower, underneath.
export const READOUT = { w: 0.35, h: 0.15 };

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * An eight-sided spacecraft lying along x. Face 0 looks at the camera; face 1, just below it,
 * carries the screen. Solar wings above and below turn together to follow the Sun.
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

  const mark = new THREE.MeshStandardMaterial({ color: "#c8611c", roughness: 0.7 });
  const socket = new THREE.MeshStandardMaterial({ color: "#08090b", roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const brushed = new THREE.MeshStandardMaterial({ color: "#aeb2b8", roughness: 0.5, roughnessMap: rough, metalness: 1 });
  /** A detailed screw, for the places the camera comes close to. */
  function fasten(parent: THREE.Object3D, size: number, x: number, y: number, z: number, turn: number, tip = 0) {
    const g = new THREE.Group(), s = screw(turn);
    g.position.set(x, y, z);
    g.rotation.x = tip;
    g.scale.set(size, size, size * 0.8);
    parent.add(g);
    add(g, s.metal, brushed);
    add(g, s.socket, socket);
    add(g, s.mark, mark);
  }

  const body = new THREE.Group(), wing = new THREE.Group(), readouts = SCREENS.map(() => new THREE.Group());
  group.add(body, wing, ...readouts);

  /** An eight-sided frame lying along x. Returns its faces, starting with the front one and going down and round. */
  function shell(cx: number, length: number, apothem: number, close: boolean) {
    const rim = apothem / Math.cos(Math.PI / 8), L = length / 2;
    add(body, new THREE.CylinderGeometry(rim - 0.004, rim - 0.004, length - 0.006, 8, 1).rotateY(Math.PI / 8).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), dark, cx);
    for (const s of [-1, 1]) add(body, new THREE.CylinderGeometry(rim - 0.006, rim - 0.006, 0.008, 8).rotateY(Math.PI / 8).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), alloy, cx + s * (L - 0.001));
    // Corner longerons, with a row of fasteners down each side.
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8, o = new THREE.Group();
      o.rotation.x = a;
      o.position.set(cx, -Math.sin(a) * rim, Math.cos(a) * rim);
      body.add(o);
      for (const s of [-1, 1]) add(o, box(length, 0.012, 0.004, 0.001), alloy, 0, s * 0.0058, -0.0035).rotation.x = -s * (Math.PI / 8);
      const n = Math.round(length / 0.034);
      for (let k = 0; k < n; k++) for (const s of [-1, 1]) if (close && i < 2) fasten(o, 0.0019, -L + (length * (k + 0.5)) / n, s * 0.0068, -0.0012, k * 1.3 + s, -s * (Math.PI / 8)); else add(o, new THREE.CylinderGeometry(0.0018, 0.0018, 0.002, 6).rotateX(Math.PI / 2 - s * (Math.PI / 8)), steel, -L + (length * (k + 0.5)) / n, s * 0.0072, -0.0012);
    }
    return Array.from({ length: 8 }, (_, i) => {
      const f = new THREE.Group(), a = (i * Math.PI) / 4;
      f.rotation.x = a;
      f.position.set(cx, -Math.sin(a) * apothem, Math.cos(a) * apothem);
      body.add(f);
      return f;
    });
  }

  /** Build the body `length` long, with the arm's hinge at `mount`. */
  function build(length: number, mount: THREE.Vector3) {
    body.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    body.clear();
    const L = length / 2, h = FACE - 0.014;
    const faces = shell(0, length, APOTHEM, true);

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

    // ----- the smaller module, joined by a short neck -----
    const M = MODULE, right = -L - M.gap, cx = right - M.length / 2, end = right - M.length;
    add(body, along(turned([[0, 0], [0.15, 0], [0.15, 0.008], [0.146, 0.011], [0.08, 0.011], [0.074, 0.018], [0.074, M.gap - 0.018], [0.08, M.gap - 0.011], [0.146, M.gap - 0.011], [0.15, M.gap - 0.008], [0.15, M.gap]]), v(-1, 0, 0)), alloy, -L);
    add(body, along(bolts(20, 0.138, 0.011, 0.0032), v(-1, 0, 0)), steel, -L);
    for (let i = 0; i < 6; i++) { // Struts cross the gap in pairs.
      const a = ((i + (i % 2 ? 0.28 : -0.28)) / 6) * Math.PI * 2, b = ((i + (i % 2 ? -0.28 : 0.28)) / 6) * Math.PI * 2;
      rod(body, v(-L - 0.008, Math.cos(a) * 0.118, Math.sin(a) * 0.118), v(right + 0.008, Math.cos(b) * 0.118, Math.sin(b) * 0.118), 0.0045, dark);
    }
    const small = shell(cx, M.length, M.apothem, false), face = 2 * M.apothem * Math.tan(Math.PI / 8) - 0.014;
    for (const [i, m] of [[3, gold], [4, blackFoil], [5, gold], [6, gold]] as [number, THREE.Material][]) taped(small[i], m, 0, M.length - 0.014, face, i + 23);
    // Each screen sits level with its face: a flat bolted frame between the corner strips, glass just inside it.
    const { w, h: tall } = READOUT, FW = M.length - 0.005, FH = face - 0.0105, sheet = new THREE.Shape(), hole = new THREE.Path(), c = 0.007;
    sheet.moveTo(-FW / 2, -FH / 2).lineTo(FW / 2, -FH / 2).lineTo(FW / 2, FH / 2).lineTo(-FW / 2, FH / 2).closePath();
    hole.absarc(w / 2 - c, tall / 2 - c, c, 0, Math.PI / 2, false).absarc(c - w / 2, tall / 2 - c, c, Math.PI / 2, Math.PI, false);
    hole.absarc(c - w / 2, c - tall / 2, c, Math.PI, Math.PI * 1.5, false).absarc(w / 2 - c, c - tall / 2, c, Math.PI * 1.5, Math.PI * 2, false);
    sheet.holes.push(hole);
    SCREENS.forEach((side, i) => {
      const f = small[side], a = (side * Math.PI) / 4, deep = M.apothem - 0.0016;
      add(f, new THREE.ExtrudeGeometry(sheet, { depth: 0.0028, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2, curveSegments: 10 }), dark, 0, 0, -0.0034);
      for (const sx of [-1, 1]) for (const sy of [-1, 0, 1]) fasten(f, 0.0021, sx * (w / 2 + 0.0064), sy * (FH / 2 - 0.012), 0, side + sx * 2 + sy);
      readouts[i].position.set(cx, -Math.sin(a) * deep, Math.cos(a) * deep);
      readouts[i].rotation.x = a;
    });
    // Far end: the main engine and two thruster pods.
    add(body, along(turned([[0.02, 0], [0.014, 0.018], [0.026, 0.045], [0.044, 0.085], [0.046, 0.085], [0.028, 0.045]]), v(-1, 0, 0)), dark, end);
    for (const s of [-1, 1]) {
      add(body, box(0.026, 0.032, 0.032), blackFoil, end - 0.01, s * 0.13, 0.07);
      for (const d of [v(-1, 0, 0), v(0, s, 0), v(0, 0, 1)]) add(body, along(turned([[0.004, 0], [0.0035, 0.007], [0.0078, 0.02]], 20), d), dark, end - 0.01 + d.x * 0.013, s * 0.13 + d.y * 0.016, 0.07 + d.z * 0.016);
    }
    // Right: a bolted ring and two lugs that carry the arm's hinge.
    add(body, along(turned([[0, 0.003], [0.104, 0.003], [0.104, 0.011], [0.101, 0.014], [0.088, 0.014], [0.086, 0.02], [0, 0.02]]), X), alloy, L, mount.y);
    add(body, along(bolts(18, 0.096, 0.014, 0.0036), X), steel, L, mount.y);
    const reachOut = mount.x - L, lug = new THREE.Shape();
    lug.moveTo(0.016, -0.066);
    lug.lineTo(0.03, -0.062);
    lug.absarc(reachOut, 0, 0.044, -Math.PI / 2, Math.PI / 2, false);
    lug.lineTo(0.03, 0.062);
    lug.lineTo(0.016, 0.066);
    for (const s of [-1, 1]) {
      add(body, new THREE.ExtrudeGeometry(lug, { depth: 0.011, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 32 }), alloy, L, mount.y, s * 0.067 - 0.0055);
      // Bearing cover over the hinge pin.
      const cap = new THREE.Group();
      cap.position.set(mount.x, mount.y, s * 0.074);
      if (s < 0) cap.rotation.y = Math.PI;
      body.add(cap);
      add(cap, along(turned([[0.036, 0], [0.036, 0.006], [0.033, 0.009], [0.021, 0.009], [0.02, 0.005], [0.013, 0.005], [0.012, 0.012], [0, 0.012]]), Z), dark);
      add(cap, along(bolts(8, 0.027, 0.009, 0.0026), Z), steel);
    }
    // A slack cable loop, so the hinge can move.
    for (const k of [-1, 1]) add(body, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(L + 0.016, mount.y - 0.05, k * 0.008), v(L + 0.05, mount.y - 0.07, k * 0.008), v(L + 0.085, mount.y - 0.045, k * 0.008), v(mount.x + 0.035, mount.y - 0.012, k * 0.006)]), 30, 0.0038, 10), cable);
    bake(body);
  }

  // ----- the solar wings, one above and one below -----
  const top = APOTHEM, WING = 0.42, PANEL = 0.172, mast = new THREE.Group();
  group.add(mast);
  for (const flip of [0, Math.PI]) {
    const base = new THREE.Group(), w = new THREE.Group();
    base.rotation.z = w.rotation.z = flip;
    mast.add(base);
    wing.add(w);
    add(base, turned([[0.042, 0], [0.042, 0.01], [0.03, 0.013], [0.03, 0.036], [0, 0.036]]), alloy, 0, top);
    add(base, bolts(10, 0.036, 0.01, 0.003), steel, 0, top);
    add(w, turned([[0, 0.034], [0.022, 0.034], [0.022, 0.046], [0.012, 0.049], [0.012, 0.062]]), dark, 0, top);
    for (const s of [-1, 1]) rod(w, v(0, top + 0.052, 0), v(s * 0.15, top + 0.098, 0), 0.0055, dark);
    rod(w, v(-0.17, top + 0.098, 0), v(0.17, top + 0.098, 0), 0.0055, dark);
    for (let i = 0; i < 3; i++) {
      const y = top + 0.106 + PANEL / 2 + i * (PANEL + 0.008);
      add(w, new THREE.BoxGeometry(WING, PANEL, 0.006), dark, 0, y);
      add(w, new THREE.PlaneGeometry(WING - 0.004, PANEL - 0.004), solar, 0, y, 0.0034);
      for (const x of [-0.14, 0.14]) { add(w, along(new THREE.CylinderGeometry(0.0042, 0.0042, 0.024, 12), X), steel, x, y - PANEL / 2 - 0.004); add(w, box(0.02, 0.012, 0.009, 0.001), alloy, x, y - PANEL / 2 + 0.005); }
      // Stiffeners across the carbon-fibre back.
      for (const x of [-0.1, 0.1]) add(w, box(0.008, PANEL, 0.006, 0.001), dark, x, y, -0.006);
    }
  }
  bake(mast);
  bake(wing);

  let angle = 0;
  function track(sun: THREE.Vector3, ease: number) {
    const want = THREE.MathUtils.clamp(Math.atan2(sun.x, Math.max(0.25, sun.z)), -0.85, 0.85);
    angle += (want - angle) * ease;
    wing.rotation.y = angle;
  }
  return {
    group, build, track, fasten, alloy, dark,
    /** Where the glass of each readout goes: upper, front, lower, underneath. */
    readouts,
  };
}
