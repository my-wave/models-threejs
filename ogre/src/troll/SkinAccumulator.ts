/** Merges arbitrary geometries into a single skinned BufferGeometry with one group per material. */
import * as THREE from "three";
import type { Influence } from "./sdf";

export type Weights = string | Influence[][] | ((p: THREE.Vector3, i: number) => Influence[]);
export type ColorSource = THREE.ColorRepresentation | ((p: THREE.Vector3, n: THREE.Vector3, i: number) => THREE.Color);
/** [shellHeight, cutMask, patchMask] */
export type DataSource = (p: THREE.Vector3, i: number) => [number, number, number];

export interface PartOptions {
  color?: ColorSource;
  data?: DataSource;
  /** duplicate the surface N times for shell fur */
  shells?: number;
  shellMax?: number;
}

interface Part extends PartOptions {
  geo: THREE.BufferGeometry;
  material: number;
  weights: Weights;
}

export class SkinAccumulator {
  private parts: Part[] = [];
  private boneIndex: Map<string, number>;

  constructor(boneIndex: Map<string, number>) {
    this.boneIndex = boneIndex;
  }

  add(geo: THREE.BufferGeometry, material: number, weights: Weights, opts: PartOptions = {}) {
    this.parts.push({ geo, material, weights, ...opts });
  }

  build(): THREE.BufferGeometry {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const data: number[] = [];
    const si: number[] = [];
    const sw: number[] = [];
    const index: number[] = [];
    const out = new THREE.BufferGeometry();
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const tmp = new THREE.Color();
    this.parts.sort((a, b) => a.material - b.material);
    let offset = 0;
    let groupStart = 0;

    this.parts.forEach((part, k) => {
      const g = part.geo;
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      const gp = g.getAttribute("position");
      const gn = g.getAttribute("normal");
      const gu = g.getAttribute("uv");
      const gi = g.getIndex();
      const shells = part.shells ?? 1;

      for (let s = 0; s < shells; s++) {
        for (let i = 0; i < gp.count; i++) {
          p.fromBufferAttribute(gp, i);
          n.fromBufferAttribute(gn, i);
          pos.push(p.x, p.y, p.z);
          nor.push(n.x, n.y, n.z);
          uv.push(gu ? gu.getX(i) : 0, gu ? gu.getY(i) : 0);
          const src = part.color ?? 0xffffff;
          const c = typeof src === "function" ? src(p, n, i) : tmp.set(src);
          col.push(c.r, c.g, c.b);
          const d = part.data ? part.data(p, i) : ([0, 1, 0] as [number, number, number]);
          data.push(shells > 1 ? (s / (shells - 1)) * (part.shellMax ?? 1) : d[0], d[1], d[2]);

          const w = part.weights;
          const inf: Influence[] = typeof w === "string" ? [[w, 1]] : typeof w === "function" ? w(p, i) : w[i];
          const sum = inf.reduce((a, b) => a + b[1], 0) || 1;
          for (let j = 0; j < 4; j++) {
            const e = inf[j];
            if (e) {
              const id = this.boneIndex.get(e[0]);
              if (id === undefined) throw new Error(`Unknown bone ${e[0]}`);
              si.push(id);
              sw.push(e[1] / sum);
            } else {
              si.push(0);
              sw.push(0);
            }
          }
        }
        if (gi) for (let i = 0; i < gi.count; i++) index.push(gi.getX(i) + offset);
        else for (let i = 0; i < gp.count; i++) index.push(i + offset);
        offset += gp.count;
      }

      const next = this.parts[k + 1];
      if (!next || next.material !== part.material) {
        out.addGroup(groupStart, index.length - groupStart, part.material);
        groupStart = index.length;
      }
    });

    for (const part of this.parts) part.geo.dispose();
    const f = (a: number[], size: number) => new THREE.Float32BufferAttribute(a, size);
    out.setAttribute("position", f(pos, 3));
    out.setAttribute("normal", f(nor, 3));
    out.setAttribute("uv", f(uv, 2));
    out.setAttribute("color", f(col, 3));
    out.setAttribute("aData", f(data, 3));
    out.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    out.setAttribute("skinWeight", f(sw, 4));
    out.setIndex(index);
    this.parts = [];
    return out;
  }
}
