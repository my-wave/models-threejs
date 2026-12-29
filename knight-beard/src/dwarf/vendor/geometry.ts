// Vendored from github.com/my-wave/models-threejs (character-hero/src/game)
import * as THREE from "three";

export type Influence = [string, number];
export type WeightFn = (p: THREE.Vector3) => Influence[];

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Parametric grid surface. f(u,v) with u,v in [0,1]. Front face is du x dv. */
export function gridSurface(
  nu: number,
  nv: number,
  f: (u: number, v: number) => THREE.Vector3,
  opts: { closed?: boolean; flip?: boolean } = {},
) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = f(i / nu, j / nv);
      pos.push(p.x, p.y, p.z);
      uv.push(i / nu, j / nv);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const d = a + nu + 1;
      const c = d + 1;
      if (opts.flip) idx.push(a, d, b, b, d, c);
      else idx.push(a, b, d, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (opts.closed) {
    const n = g.getAttribute("normal") as THREE.BufferAttribute;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      const i0 = j * (nu + 1);
      const i1 = i0 + nu;
      a.fromBufferAttribute(n, i0).add(b.fromBufferAttribute(n, i1)).normalize();
      n.setXYZ(i0, a.x, a.y, a.z);
      n.setXYZ(i1, a.x, a.y, a.z);
    }
  }
  return g;
}

export interface Ring {
  y: number;
  rx: number;
  rz: number;
  cx?: number;
  cz?: number;
  /** superellipse exponent, 2 = ellipse, higher = boxier */
  n?: number;
}

export function sampleRings(rings: Ring[], y: number): Required<Ring> {
  let i = 0;
  while (i < rings.length - 2 && y > rings[i + 1].y) i++;
  const a = rings[i];
  const b = rings[i + 1];
  const t = clamp01((y - a.y) / (b.y - a.y || 1));
  return {
    y,
    rx: lerp(a.rx, b.rx, t),
    rz: lerp(a.rz, b.rz, t),
    cx: lerp(a.cx ?? 0, b.cx ?? 0, t),
    cz: lerp(a.cz ?? 0, b.cz ?? 0, t),
    n: lerp(a.n ?? 2, b.n ?? 2, t),
  };
}

export const ringPoint = (r: Required<Ring>, angle: number, inflate = 0) => {
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const e = 2 / r.n;
  return new THREE.Vector3(
    r.cx + (r.rx + inflate) * Math.sign(s) * Math.pow(Math.abs(s), e),
    r.y,
    r.cz + (r.rz + inflate) * Math.sign(c) * Math.pow(Math.abs(c), e),
  );
};

/** Lofted tube through horizontal rings (rings must be ordered bottom -> top). */
export function loft(
  rings: Ring[],
  radial = 32,
  rows = 24,
  wrinkle?: (angle: number, y: number) => number,
) {
  const y0 = rings[0].y;
  const y1 = rings[rings.length - 1].y;
  return gridSurface(
    radial,
    rows,
    (u, v) => {
      const y = lerp(y0, y1, v);
      const a = -Math.PI + u * Math.PI * 2;
      return ringPoint(sampleRings(rings, y), a, wrinkle ? wrinkle(a, y) : 0);
    },
    { closed: true },
  );
}

export function tube(points: THREE.Vector3[], radius: number | ((t: number) => number), seg = 16, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const rf = typeof radius === "number" ? () => radius : radius;
  const frames = curve.computeFrenetFrames(seg, false);
  return gridSurface(
    radial,
    seg,
    (u, v) => {
      const i = Math.round(v * seg);
      const a = u * Math.PI * 2;
      const r = rf(v);
      return curve
        .getPointAt(v)
        .addScaledVector(frames.normals[i], Math.cos(a) * r)
        .addScaledVector(frames.binormals[i], Math.sin(a) * r);
    },
    { closed: true },
  );
}

interface Part {
  geo: THREE.BufferGeometry;
  material: number;
  weights: WeightFn;
  color?: (p: THREE.Vector3) => THREE.Color;
  flutter?: (p: THREE.Vector3, uv: THREE.Vector2) => number;
  uvScale?: [number, number];
}

const REGION_OF = (bone: string): number => {
  if (bone === "Head" || bone === "Neck") return 0;
  if (/^Left(Shoulder|UpperArm|LowerArm|Hand)/.test(bone)) return 2;
  if (/^Right(Shoulder|UpperArm|LowerArm|Hand)/.test(bone)) return 3;
  if (/^Left(UpperLeg|LowerLeg|Foot|Toes)/.test(bone)) return 4;
  if (/^Right(UpperLeg|LowerLeg|Foot|Toes)/.test(bone)) return 5;
  return 1;
};

/** Collects arbitrary geometries and merges them into one skinned geometry with material groups. */
export class SkinnedAccumulator {
  private parts: Part[] = [];
  private boneIndex: Map<string, number>;
  constructor(boneIndex: Map<string, number>) {
    this.boneIndex = boneIndex;
  }

  add(
    geo: THREE.BufferGeometry,
    material: number,
    weights: WeightFn | string,
    extra: Omit<Part, "geo" | "material" | "weights"> = {},
  ) {
    const fn: WeightFn = typeof weights === "string" ? () => [[weights, 1]] : weights;
    this.parts.push({ geo, material, weights: fn, ...extra });
  }

  build(): THREE.BufferGeometry {
    const pos: number[] = [];
    const nor: number[] = [];
    const uvs: number[] = [];
    const col: number[] = [];
    const si: number[] = [];
    const sw: number[] = [];
    const ra: number[] = [];
    const rb: number[] = [];
    const fl: number[] = [];
    const index: number[] = [];
    const out = new THREE.BufferGeometry();
    const p = new THREE.Vector3();
    const t = new THREE.Vector2();
    const white = new THREE.Color(1, 1, 1);
    this.parts.sort((a, b) => a.material - b.material);
    let offset = 0;
    let groupStart = 0;
    this.parts.forEach((part, k) => {
      const g = part.geo;
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      const gp = g.getAttribute("position");
      const gn = g.getAttribute("normal");
      const gu = g.getAttribute("uv");
      for (let i = 0; i < gp.count; i++) {
        p.fromBufferAttribute(gp, i);
        pos.push(p.x, p.y, p.z);
        nor.push(gn.getX(i), gn.getY(i), gn.getZ(i));
        t.set(gu ? gu.getX(i) : 0, gu ? gu.getY(i) : 0);
        uvs.push(t.x * (part.uvScale?.[0] ?? 1), t.y * (part.uvScale?.[1] ?? 1));
        const c = part.color ? part.color(p) : white;
        col.push(c.r, c.g, c.b);
        const inf = part
          .weights(p)
          .filter((w) => w[1] > 0.001)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4);
        const sum = inf.reduce((s, w) => s + w[1], 0) || 1;
        const region = [0, 0, 0, 0, 0, 0];
        for (let j = 0; j < 4; j++) {
          const w = inf[j];
          if (w) {
            const id = this.boneIndex.get(w[0]);
            if (id === undefined) throw new Error(`Unknown bone ${w[0]}`);
            si.push(id);
            sw.push(w[1] / sum);
            region[REGION_OF(w[0])] += w[1] / sum;
          } else {
            si.push(0);
            sw.push(0);
          }
        }
        ra.push(region[0], region[1], region[2]);
        rb.push(region[3], region[4], region[5]);
        fl.push(part.flutter ? part.flutter(p, t.set(gu ? gu.getX(i) : 0, gu ? gu.getY(i) : 0)) : 0);
      }
      const gi = g.getIndex();
      if (gi) for (let i = 0; i < gi.count; i++) index.push(gi.getX(i) + offset);
      else for (let i = 0; i < gp.count; i++) index.push(i + offset);
      offset += gp.count;
      const next = this.parts[k + 1];
      if (!next || next.material !== part.material) {
        out.addGroup(groupStart, index.length - groupStart, part.material);
        groupStart = index.length;
      }
      g.dispose();
    });
    const f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    out.setAttribute("position", f(pos, 3));
    out.setAttribute("normal", f(nor, 3));
    out.setAttribute("uv", f(uvs, 2));
    out.setAttribute("color", f(col, 3));
    out.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    out.setAttribute("skinWeight", f(sw, 4));
    out.setAttribute("aRegionA", f(ra, 3));
    out.setAttribute("aRegionB", f(rb, 3));
    out.setAttribute("aFlutter", f(fl, 1));
    out.setIndex(index);
    return out;
  }
}
