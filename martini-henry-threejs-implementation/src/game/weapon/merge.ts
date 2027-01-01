/** Merge the static meshes inside each rifle part (one draw call per material). Pivots are untouched. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function mergeParts(root: THREE.Object3D) {
  const nodes: THREE.Object3D[] = [];
  root.traverse((o) => nodes.push(o));
  for (const node of nodes) {
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const used: THREE.Mesh[] = [];
    for (const child of node.children) {
      const m = child as THREE.Mesh;
      if (!m.isMesh || m.children.length) continue;
      const many = Array.isArray(m.material);
      if (many && m.geometry.index) continue;
      m.updateMatrix();
      const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      const total = src.attributes.position.count;
      const ranges = many ? src.groups : [{ start: 0, count: total, materialIndex: 0 }];
      for (const r of ranges) {
        const g = new THREE.BufferGeometry();
        for (const name of ["position", "normal", "uv"]) {
          const a = src.attributes[name];
          const data = (a.array as Float32Array).slice(r.start * a.itemSize, (r.start + Math.min(r.count, total - r.start)) * a.itemSize);
          g.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
        }
        g.applyMatrix4(m.matrix);
        const mat = many ? (m.material as THREE.Material[])[r.materialIndex ?? 0] : (m.material as THREE.Material);
        if (!buckets.has(mat)) buckets.set(mat, []);
        buckets.get(mat)!.push(g);
      }
      used.push(m);
    }
    if (!used.length) continue;
    node.remove(...used);
    for (const [mat, geos] of buckets) {
      const mesh = new THREE.Mesh(mergeGeometries(geos)!, mat);
      mesh.castShadow = !mat.transparent;
      mesh.receiveShadow = true;
      node.add(mesh);
    }
  }
}
