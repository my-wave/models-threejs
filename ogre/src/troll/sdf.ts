/**
 * Signed-distance-field sculpting + Surface Nets polygonizer.
 * Muscles are smooth-blended "round cones" and ellipsoids; every primitive is tagged with a
 * bone so skin weights fall out of the same data that defines the surface.
 */
import * as THREE from "three";

export type V3 = [number, number, number];
export type Influence = [string, number];

export interface Prim {
  kind: "cone" | "ellipsoid";
  a: V3;
  b: V3;
  ra: number;
  rb: number;
  r: V3;
  bone: string;
  k: number;
  sub: boolean;
}

export const cone = (bone: string, a: V3, b: V3, ra: number, rb = ra, k = 0.06, sub = false): Prim => ({
  kind: "cone", a, b, ra, rb, r: [0, 0, 0], bone, k, sub,
});
export const ball = (bone: string, c: V3, r: number, k = 0.05, sub = false): Prim => cone(bone, c, [c[0], c[1] + 1e-4, c[2]], r, r, k, sub);
export const ellip = (bone: string, c: V3, r: V3, k = 0.08, sub = false): Prim => ({
  kind: "ellipsoid", a: c, b: c, ra: 0, rb: 0, r, bone, k, sub,
});

function dist(p: Prim, x: number, y: number, z: number): number {
  const ax = x - p.a[0];
  const ay = y - p.a[1];
  const az = z - p.a[2];
  if (p.kind === "ellipsoid") {
    const [rx, ry, rz] = p.r;
    const k0 = Math.sqrt((ax / rx) ** 2 + (ay / ry) ** 2 + (az / rz) ** 2);
    const k1 = Math.sqrt((ax / (rx * rx)) ** 2 + (ay / (ry * ry)) ** 2 + (az / (rz * rz)) ** 2);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
  }
  const bx = p.b[0] - p.a[0];
  const by = p.b[1] - p.a[1];
  const bz = p.b[2] - p.a[2];
  const l2 = bx * bx + by * by + bz * bz;
  let t = (ax * bx + ay * by + az * bz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = ax - bx * t;
  const dy = ay - by * t;
  const dz = az - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (p.ra + (p.rb - p.ra) * t);
}

function evalList(prims: Prim[], x: number, y: number, z: number, floor: number): number {
  let d = 10;
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    const v = dist(p, x, y, z);
    if (p.sub) {
      const h = Math.max(p.k - Math.abs(d + v), 0) / p.k;
      d = Math.max(d, -v) + h * h * p.k * 0.25;
    } else {
      const h = Math.max(p.k - Math.abs(d - v), 0) / p.k;
      d = Math.min(d, v) - h * h * p.k * 0.25;
    }
  }
  return Math.max(d, floor - y);
}

export interface SculptResult {
  geometry: THREE.BufferGeometry;
  weights: Influence[][];
  ao: Float32Array;
}

export class Sculpt {
  readonly prims: Prim[];
  readonly floor: number;
  constructor(prims: Prim[], floor = -100) {
    // additive first, carving last
    this.prims = [...prims.filter((p) => !p.sub), ...prims.filter((p) => p.sub)];
    this.floor = floor;
  }

  eval(x: number, y: number, z: number): number {
    return evalList(this.prims, x, y, z, this.floor);
  }

  normal(p: THREE.Vector3, e = 0.004, out = new THREE.Vector3()) {
    return out
      .set(
        this.eval(p.x + e, p.y, p.z) - this.eval(p.x - e, p.y, p.z),
        this.eval(p.x, p.y + e, p.z) - this.eval(p.x, p.y - e, p.z),
        this.eval(p.x, p.y, p.z + e) - this.eval(p.x, p.y, p.z - e),
      )
      .normalize();
  }

  /** Snap a point onto the surface (plus `offset`). Used to conform straps and jewellery to the body. */
  project(p: THREE.Vector3, offset = 0, iterations = 8): THREE.Vector3 {
    const q = p.clone();
    const n = new THREE.Vector3();
    for (let i = 0; i < iterations; i++) {
      const d = this.eval(q.x, q.y, q.z) - offset;
      q.addScaledVector(this.normal(q, 0.004, n), -d);
    }
    return q;
  }

  /** First surface hit walking from `from` toward `to`. */
  raycast(from: THREE.Vector3, to: THREE.Vector3, offset = 0): THREE.Vector3 {
    const dir = to.clone().sub(from);
    const len = dir.length();
    dir.normalize();
    const q = from.clone();
    let t = 0;
    for (let i = 0; i < 80 && t < len; i++) {
      const d = this.eval(q.x, q.y, q.z) - offset;
      if (d < 0.002) break;
      t += Math.max(d * 0.8, 0.003);
      q.copy(from).addScaledVector(dir, t);
    }
    return q;
  }

  weightsAt(x: number, y: number, z: number, sigma: number, list = this.prims): Influence[] {
    const best = new Map<string, number>();
    let min = 10;
    for (const p of list) {
      if (p.sub) continue;
      const d = dist(p, x, y, z);
      if (d < min) min = d;
      const cur = best.get(p.bone);
      if (cur === undefined || d < cur) best.set(p.bone, d);
    }
    const out: Influence[] = [];
    for (const [bone, d] of best) {
      const w = Math.exp(-(d - min) / sigma);
      if (w > 0.02) out.push([bone, w]);
    }
    out.sort((a, b) => b[1] - a[1]);
    out.length = Math.min(out.length, 4);
    const sum = out.reduce((s, w) => s + w[1], 0);
    for (const w of out) w[1] /= sum;
    return out;
  }

  mesh(cell: number, sigma = 0.045): SculptResult {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const p of this.prims) {
      if (p.sub) continue;
      for (let i = 0; i < 3; i++) {
        const lo = p.kind === "cone" ? Math.min(p.a[i] - p.ra, p.b[i] - p.rb) : p.a[i] - p.r[i];
        const hi = p.kind === "cone" ? Math.max(p.a[i] + p.ra, p.b[i] + p.rb) : p.a[i] + p.r[i];
        min[i] = Math.min(min[i], lo - 0.06);
        max[i] = Math.max(max[i], hi + 0.06);
      }
    }
    if (this.floor > -50) min[1] = Math.max(min[1], this.floor - cell * 2);
    const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / cell) + 1);
    const values = new Float32Array(nx * ny * nz);
    const B = 8;
    const bnx = Math.ceil(nx / B);
    const bny = Math.ceil(ny / B);
    const blocks: Prim[][] = [];
    const half = (B * cell * Math.sqrt(3)) / 2;

    for (let bz = 0; bz * B < nz; bz++)
      for (let by = 0; by * B < ny; by++)
        for (let bx = 0; bx * B < nx; bx++) {
          const cx = min[0] + (bx * B + B / 2) * cell;
          const cy = min[1] + (by * B + B / 2) * cell;
          const cz = min[2] + (bz * B + B / 2) * cell;
          const list = this.prims.filter((p) => dist(p, cx, cy, cz) < half * 1.3 + p.k + 0.05);
          blocks[bx + bnx * (by + bny * bz)] = list;
          const empty = !list.some((p) => !p.sub);
          for (let k = bz * B; k < Math.min(nz, (bz + 1) * B); k++)
            for (let j = by * B; j < Math.min(ny, (by + 1) * B); j++)
              for (let i = bx * B; i < Math.min(nx, (bx + 1) * B); i++)
                values[i + nx * (j + ny * k)] = empty
                  ? 1
                  : evalList(list, min[0] + i * cell, min[1] + j * cell, min[2] + k * cell, this.floor);
        }

    const vid = new Int32Array(nx * ny * nz).fill(-1);
    const pos: number[] = [];
    const vertBlock: number[] = [];
    const corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
    const edges = [
      [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const v = new Array<number>(8);
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const base = i + nx * (j + ny * k);
          let mask = 0;
          for (let c = 0; c < 8; c++) {
            v[c] = values[base + corner[c]];
            if (v[c] < 0) mask |= 1 << c;
          }
          if (mask === 0 || mask === 255) continue;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let n = 0;
          for (const [a, b] of edges) {
            if (v[a] < 0 === v[b] < 0) continue;
            const t = v[a] / (v[a] - v[b]);
            sx += (a & 1) + ((b & 1) - (a & 1)) * t;
            sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
            sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
            n++;
          }
          vid[base] = pos.length / 3;
          pos.push(min[0] + (i + sx / n) * cell, min[1] + (j + sy / n) * cell, min[2] + (k + sz / n) * cell);
          vertBlock.push(((i / B) | 0) + bnx * (((j / B) | 0) + bny * ((k / B) | 0)));
        }

    const index: number[] = [];
    const P = new THREE.Vector3();
    const Q = new THREE.Vector3();
    const d2 = (a: number, b: number) => P.fromArray(pos, a * 3).distanceToSquared(Q.fromArray(pos, b * 3));
    const quad = (a: number, b: number, c: number, d: number) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (d2(a, c) < d2(b, d)) index.push(a, b, c, a, c, d);
      else index.push(a, b, d, b, c, d);
    };
    const stride = [1, nx, nx * ny];
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const base = i + nx * (j + ny * k);
          const inside = values[base] < 0;
          for (let axis = 0; axis < 3; axis++) {
            if (values[base + stride[axis]] < 0 === inside) continue;
            const u = stride[(axis + 1) % 3];
            const w = stride[(axis + 2) % 3];
            const a = vid[base - u - w];
            const b = vid[base - w];
            const c = vid[base];
            const d = vid[base - u];
            if (inside) quad(a, b, c, d);
            else quad(a, d, c, b);
          }
        }

    const count = pos.length / 3;
    const normals = new Float32Array(count * 3);
    const ao = new Float32Array(count);
    const weights: Influence[][] = [];
    const n = new THREE.Vector3();
    const e = cell * 0.35;
    for (let i = 0; i < count; i++) {
      const list = blocks[vertBlock[i]];
      const f = (x: number, y: number, z: number) => evalList(list, x, y, z, this.floor);
      let x = pos[i * 3];
      let y = pos[i * 3 + 1];
      let z = pos[i * 3 + 2];
      const grad = () =>
        n.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
      grad();
      const d = Math.max(-cell, Math.min(cell, f(x, y, z)));
      x -= n.x * d;
      y -= n.y * d;
      z -= n.z * d;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      grad();
      normals.set([n.x, n.y, n.z], i * 3);
      const a = Math.max(0, Math.min(1, this.eval(x + n.x * 0.05, y + n.y * 0.05, z + n.z * 0.05) / 0.05));
      const b = Math.max(0, Math.min(1, this.eval(x + n.x * 0.16, y + n.y * 0.16, z + n.z * 0.16) / 0.16));
      ao[i] = a * 0.55 + b * 0.45;
      weights.push(this.weightsAt(x, y, z, sigma, list));
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    geometry.setIndex(index);
    return { geometry, weights, ao };
  }
}
