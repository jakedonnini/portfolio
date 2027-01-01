import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Merge a group's meshes into one per material, so a detailed model costs only a few draw calls. */
export function bake(group: THREE.Object3D, keep: THREE.Object3D[] = []) {
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>(), used: THREE.Mesh[] = [];
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const visit = (o: THREE.Object3D) => {
    if (keep.includes(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
      const list = Array.isArray(m.material) ? m.material : [m.material];
      const parts = Array.isArray(m.material) ? m.geometry.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
      for (const p of parts) {
        const part = new THREE.BufferGeometry();
        for (const k of ["position", "normal", "uv"]) {
          const a = g.attributes[k] as THREE.BufferAttribute;
          part.setAttribute(k, new THREE.BufferAttribute(a.array.slice(p.start * a.itemSize, (p.start + p.count) * a.itemSize), a.itemSize));
        }
        const mat = list[p.materialIndex!];
        byMaterial.set(mat, [...(byMaterial.get(mat) ?? []), part]);
      }
      used.push(m);
    }
    o.children.forEach(visit);
  };
  group.children.forEach(visit);
  used.forEach((m) => m.removeFromParent());
  for (const [mat, parts] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}
