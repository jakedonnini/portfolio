import * as THREE from "three";
import { bake } from "./bake";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

function canvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, color = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Crumpled foil: overlapping flat facets, used as a bump map. */
const foil = () => canvas(512, 512, (g) => {
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 520; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 18 + Math.random() * 60, a = Math.random() * 6.3;
    const s = g.createLinearGradient(x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r);
    const v = 90 + Math.random() * 90;
    s.addColorStop(0, `rgba(${v},${v},${v},.75)`);
    s.addColorStop(1, `rgba(${v + 60},${v + 60},${v + 60},.1)`);
    g.fillStyle = s;
    g.beginPath();
    for (let k = 0; k < 3; k++) g.lineTo(x + Math.cos(a + k * 2.1) * r, y + Math.sin(a + k * 2.1 + Math.random()) * r);
    g.fill();
  }
}, false);

const cells = () => canvas(512, 512, (g) => {
  g.fillStyle = "#c9ced6";
  g.fillRect(0, 0, 512, 512);
  const n = 6, s = 512 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = Math.random() * 10;
    g.fillStyle = `rgb(${12 + v},${26 + v},${74 + v * 2})`;
    const x = i * s + 2.5, y = j * s + 2.5, w = s - 5, c = 11;
    g.beginPath();
    g.moveTo(x + c, y); g.lineTo(x + w - c, y); g.lineTo(x + w, y + c); g.lineTo(x + w, y + w - c);
    g.lineTo(x + w - c, y + w); g.lineTo(x + c, y + w); g.lineTo(x, y + w - c); g.lineTo(x, y + c);
    g.fill();
    g.fillStyle = "#aab4c555";
    for (let k = 1; k < 4; k++) g.fillRect(x, y + (w * k) / 4, w, 1.4);
  }
});

/** A communications satellite. Its two wings turn to follow the Sun, as real ones do. */
export function createSatellite(armBase: THREE.Vector3) {
  const group = new THREE.Group();
  const bump = foil();
  const gold = new THREE.MeshStandardMaterial({ color: "#e0a03a", metalness: 1, roughness: 0.34, bumpMap: bump, bumpScale: 3.2 });
  const silver = new THREE.MeshStandardMaterial({ color: "#cfd3d9", metalness: 0.9, roughness: 0.38, bumpMap: bump, bumpScale: 1.6 });
  const white = new THREE.MeshStandardMaterial({ color: "#e9eaec", roughness: 0.5, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: "#1b1e24", roughness: 0.5, metalness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: "#aeb4bd", roughness: 0.3, metalness: 1 });
  const solar = new THREE.MeshPhysicalMaterial({ map: cells(), roughness: 0.35, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.12 });

  const add = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, parent: THREE.Object3D = group) => {
    const o = add(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 14), m, 0, 0, 0, parent);
    o.position.copy(a).lerp(b, 0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // ----- body -----
  add(new RoundedBoxGeometry(0.34, 0.25, 0.3, 3, 0.008), gold);
  add(new RoundedBoxGeometry(0.27, 0.18, 0.012, 2, 0.004), white, 0, 0, 0.154);
  for (const x of [-0.177, 0.177]) add(new RoundedBoxGeometry(0.012, 0.19, 0.23, 2, 0.004), silver, x);
  for (const x of [-0.17, 0.17]) for (const y of [-0.125, 0.125]) rod(v(x, y, -0.155), v(x, y, 0.155), 0.007, steel);
  // Dish, star trackers and a small antenna, all on the face we look down on.
  const dish = add(new THREE.LatheGeometry(Array.from({ length: 14 }, (_, i) => new THREE.Vector2((i / 13) * 0.075, (i / 13) ** 2 * 0.026)), 48).rotateX(Math.PI / 2), white, -0.055, 0.018, 0.178);
  dish.rotation.set(-0.3, -0.25, 0);
  const feed = add(new THREE.ConeGeometry(0.008, 0.02, 16).rotateX(-Math.PI / 2), dark, 0, 0, 0.058, dish);
  for (const a of [0, 2.1, 4.2]) rod(v(Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.018), v(0, 0, 0.055), 0.0016, steel, dish);
  feed.castShadow = false;
  for (const y of [0.045, -0.02]) add(new THREE.CylinderGeometry(0.02, 0.015, 0.05, 24, 1, true).rotateX(Math.PI / 2), dark, 0.085, y, 0.182);
  add(new RoundedBoxGeometry(0.07, 0.035, 0.03, 2, 0.004), dark, 0.07, -0.066, 0.17);
  rod(v(-0.12, -0.07, 0.15), v(-0.12, -0.07, 0.24), 0.0025, steel);

  // ----- bracket that carries the arm -----
  const f = armBase;
  for (const z of [-0.05, 0.05]) {
    rod(v(0.16, -0.02, f.z + z), v(f.x, f.y - 0.012, f.z + z), 0.009, steel);
    rod(v(0.16, f.y + 0.035, f.z + z), v(f.x + 0.03, f.y - 0.02, f.z + z), 0.009, steel);
  }
  add(new RoundedBoxGeometry(0.2, 0.024, 0.19, 3, 0.008), gold, f.x - 0.02, f.y - 0.014, f.z);

  // ----- wings -----
  const wings = [1, -1].map((s) => {
    const w = new THREE.Group();
    group.add(w);
    rod(v(0, s * 0.12, 0), v(0, s * 0.165, 0), 0.018, steel, w);
    rod(v(0, s * 0.155, 0), v(-0.075, s * 0.235, 0), 0.006, steel, w);
    rod(v(0, s * 0.155, 0), v(0.075, s * 0.235, 0), 0.006, steel, w);
    for (let i = 0; i < 3; i++) {
      const y = s * (0.31 + i * 0.152);
      add(new THREE.BoxGeometry(0.236, 0.146, 0.009), [steel, steel, steel, steel, solar, white], 0, y, 0, w);
      if (i) for (const x of [-0.08, 0.08]) add(new THREE.BoxGeometry(0.018, 0.014, 0.014), steel, x, y - s * 0.076, 0, w);
    }
    return w;
  });
  wings.forEach((w) => bake(w));
  bake(group, wings);
  let angle = 0;
  function track(sun: THREE.Vector3, ease: number) {
    const want = THREE.MathUtils.clamp(Math.atan2(sun.x, Math.max(0.25, sun.z)), -0.85, 0.85);
    angle += (want - angle) * ease;
    for (const w of wings) w.rotation.y = angle;
  }
  return { group, track, steel };
}
