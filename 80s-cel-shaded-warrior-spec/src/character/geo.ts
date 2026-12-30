import * as THREE from "three";
import { BONE_INDEX, type V3 } from "./rig";

/** Material ID regions. Doubles as the "ID map" for runtime colour swaps. */
export const PARTS = [
  { key: "skin", label: "Skin", color: "#eeb794" },
  { key: "hair", label: "Hair", color: "#b9402a" },
  { key: "hairHi", label: "Hair highlight", color: "#d25a35" },
  { key: "suit", label: "Bodysuit", color: "#2f2d35" },
  { key: "leatherPanel", label: "Leather panels", color: "#46454d" },
  { key: "plate", label: "Slate plate", color: "#555a5c" },
  { key: "trim", label: "Crimson trim", color: "#a8292f" },
  { key: "belt", label: "Brown leather", color: "#5a2c22" },
  { key: "steel", label: "Steel", color: "#c9c8c6" },
  { key: "boot", label: "Boot leather", color: "#211f26" },
  { key: "strap", label: "Grey straps", color: "#66676a" },
  { key: "ink", label: "Ink", color: "#120c10" },
  { key: "white", label: "Eye white", color: "#f4efe8" },
  { key: "iris", label: "Iris", color: "#35608c" },
  { key: "lip", label: "Lips", color: "#bb4a48" },
  { key: "blush", label: "Blush", color: "#e8917d" },
  { key: "bladeRed", label: "Blade red", color: "#b3202c" },
  { key: "bladeWhite", label: "Blade white", color: "#ece8e4" },
  { key: "wood", label: "Wood", color: "#7a4a2c" },
  { key: "sand", label: "Sand", color: "#d8b46a" },
] as const;

export type PartKey = (typeof PARTS)[number]["key"];
export const PART_INDEX = Object.fromEntries(PARTS.map((p, i) => [p.key, i])) as Record<PartKey, number>;

export type Weights = [string, number][];
export type WeightFn = Weights | ((p: THREE.Vector3) => Weights);

export interface Ring {
  c: V3;
  rx: number;
  rz: number;
  /** back-side depth, defaults to rz */
  rzb?: number;
  w?: WeightFn;
}

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

export class Builder {
  pos: number[] = [];
  nrm: number[] = [];
  part: number[] = [];
  ink: number[] = [];
  si: number[] = [];
  sw: number[] = [];

  get triangles() {
    return this.pos.length / 9;
  }

  /** Append an indexed geometry. part may vary per triangle. */
  add(
    g: THREE.BufferGeometry,
    part: PartKey | ((centroid: THREE.Vector3, tri: number) => PartKey),
    w: WeightFn,
    ink = 1,
  ) {
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const idx = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i);
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let t = 0; t < idx.length; t += 3) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(p, idx[t + k]));
      c.divideScalar(3);
      const pk = typeof part === "function" ? part(c, t / 3) : part;
      for (let k = 0; k < 3; k++) {
        const i = idx[t + k];
        v.fromBufferAttribute(p, i);
        this.pos.push(v.x, v.y, v.z);
        this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
        this.part.push(PART_INDEX[pk]);
        this.ink.push(ink);
        const list = (typeof w === "function" ? w(v) : w).filter((e) => e[1] > 0.001).slice(0, 4);
        const total = list.reduce((s, e) => s + e[1], 0) || 1;
        for (let j = 0; j < 4; j++) {
          this.si.push(list[j] ? BONE_INDEX[list[j][0]] : 0);
          this.sw.push(list[j] ? list[j][1] / total : 0);
        }
      }
    }
    g.dispose();
  }

  /**
   * Quad loft through elliptical rings (the workhorse for limbs, torso, hair).
   * Angle 0 is +Z (front), PI/2 is +X.
   */
  loft(
    rings: Ring[],
    seg: number,
    part: PartKey | ((band: number, angle: number) => PartKey),
    w: WeightFn,
    opts: { capStart?: boolean; capEnd?: boolean; ink?: number; arc?: [number, number] } = {},
  ) {
    const { capStart = true, capEnd = true, ink = 1, arc } = opts;
    const a0 = arc ? arc[0] : 0;
    const a1 = arc ? arc[1] : Math.PI * 2;
    const pts: number[] = [];
    const weights: Weights[] = [];
    const cs = rings.map((r) => new THREE.Vector3(...r.c));
    rings.forEach((r, i) => {
      const tan = cs[Math.min(i + 1, cs.length - 1)].clone().sub(cs[Math.max(i - 1, 0)]).normalize();
      // frame: keep side ~ +X and front ~ +Z
      let side: THREE.Vector3, front: THREE.Vector3;
      if (Math.abs(tan.z) > 0.8) {
        side = X.clone();
        front = new THREE.Vector3(0, -1, 0);
        front.sub(tan.clone().multiplyScalar(front.dot(tan))).normalize();
      } else {
        side = X.clone().sub(tan.clone().multiplyScalar(tan.x)).normalize();
        front = Z.clone().sub(tan.clone().multiplyScalar(tan.z));
        front.sub(side.clone().multiplyScalar(front.dot(side))).normalize();
      }
      for (let s = 0; s <= seg; s++) {
        const a = a0 + ((a1 - a0) * s) / seg;
        const cz = Math.cos(a);
        const depth = cz >= 0 ? r.rz : (r.rzb ?? r.rz);
        const v = cs[i]
          .clone()
          .addScaledVector(side, Math.sin(a) * r.rx)
          .addScaledVector(front, cz * depth);
        pts.push(v.x, v.y, v.z);
        const rw = r.w ?? w;
        weights.push(typeof rw === "function" ? rw(v) : rw);
      }
    });
    const row = seg + 1;
    const index: number[] = [];
    const bandOf: number[] = [];
    const angleOf: number[] = [];
    // winding depends on whether rings go up or down
    const up = cs[cs.length - 1].y - cs[0].y + (cs[cs.length - 1].z - cs[0].z) * 0.01 >= 0;
    for (let i = 0; i < rings.length - 1; i++) {
      for (let s = 0; s < seg; s++) {
        const a = i * row + s;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        if (up) index.push(a, b, d, a, d, c);
        else index.push(a, d, b, a, c, d);
        const ang = a0 + ((a1 - a0) * (s + 0.5)) / seg;
        bandOf.push(i, i);
        angleOf.push(ang, ang);
      }
    }
    const cap = (ringIdx: number, start: boolean) => {
      const center = pts.length / 3;
      pts.push(...rings[ringIdx].c);
      weights.push(weights[ringIdx * row]);
      for (let s = 0; s < seg; s++) {
        const a = ringIdx * row + s;
        if (start === up) index.push(center, a + 1, a);
        else index.push(center, a, a + 1);
        bandOf.push(start ? 0 : rings.length - 2);
        angleOf.push(a0 + ((a1 - a0) * (s + 0.5)) / seg);
      }
    };
    if (capStart && !arc) cap(0, true);
    if (capEnd && !arc) cap(rings.length - 1, false);

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    // weld the seam normals
    const n = g.getAttribute("normal") as THREE.BufferAttribute;
    if (!arc) {
      for (let i = 0; i < rings.length; i++) {
        const a = i * row;
        const b = a + seg;
        const v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize();
        n.setXYZ(a, v.x, v.y, v.z);
        n.setXYZ(b, v.x, v.y, v.z);
      }
    }
    // weights are per source vertex: look them up by position
    const lookup = new Map<string, Weights>();
    const key = (x: number, y: number, z: number) => `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
    for (let i = 0; i < weights.length; i++) {
      const k = key(Math.fround(pts[i * 3]), Math.fround(pts[i * 3 + 1]), Math.fround(pts[i * 3 + 2]));
      if (!lookup.has(k)) lookup.set(k, weights[i]);
    }
    this.add(
      g,
      typeof part === "function" ? (_c, t) => part(bandOf[t], angleOf[t]) : part,
      (p) => lookup.get(key(p.x, p.y, p.z)) ?? weights[0],
      ink,
    );
  }

  /** Tube along a smooth curve. Radius is a function of t (0..1); flat squashes the cross-section. */
  tube(
    points: V3[],
    radius: number | ((t: number) => number),
    part: PartKey,
    w: WeightFn,
    opts: { seg?: number; steps?: number; flat?: number; closed?: boolean; ink?: number; out?: V3 } = {},
  ) {
    const { seg = 5, steps = Math.max(2, (points.length - 1) * 4), flat = 1, closed = false, ink = 1, out } = opts;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
    const rf = typeof radius === "function" ? radius : () => radius;
    const pts: number[] = [];
    const index: number[] = [];
    let prevN: THREE.Vector3 | null = null;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const c = curve.getPoint(t);
      const tan = curve.getTangent(t);
      // "out" keeps flattened ribbons facing away from the body
      let n: THREE.Vector3 = out
        ? c.clone().sub(new THREE.Vector3(out[0], c.y, out[2]))
        : (prevN?.clone() ?? (Math.abs(tan.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)));
      n.sub(tan.clone().multiplyScalar(n.dot(tan))).normalize();
      prevN = n;
      const b = tan.clone().cross(n).normalize();
      const r = rf(t);
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const v = c
          .clone()
          .addScaledVector(n, Math.cos(a) * r * flat)
          .addScaledVector(b, Math.sin(a) * r);
        pts.push(v.x, v.y, v.z);
      }
    }
    for (let i = 0; i < steps; i++) {
      for (let s = 0; s < seg; s++) {
        const a = i * seg + s;
        const bb = i * seg + ((s + 1) % seg);
        const c = a + seg;
        const d = bb + seg;
        index.push(a, bb, d, a, d, c);
      }
    }
    if (!closed) {
      for (let s = 1; s < seg - 1; s++) {
        index.push(0, s + 1, s);
        const o = steps * seg;
        index.push(o, o + s, o + s + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.setIndex(index);
    this.add(g, part, w, ink);
  }

  /** Any three.js primitive, placed by position / euler / scale. */
  prim(g: THREE.BufferGeometry, part: PartKey, w: WeightFn, pos: V3, rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1], ink = 1) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale),
    );
    g.applyMatrix4(m);
    this.add(g, part, w, ink);
  }

  box(size: V3, part: PartKey, w: WeightFn, pos: V3, rot: V3 = [0, 0, 0], ink = 1) {
    this.prim(new THREE.BoxGeometry(...size), part, w, pos, rot, [1, 1, 1], ink);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute("partId", new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute("ink", new THREE.Float32BufferAttribute(this.ink, 1));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.sw, 4));
    // smoothed normals: keeps the inverted hull closed across hard edges
    const acc = new Map<string, THREE.Vector3>();
    const keys: string[] = [];
    for (let i = 0; i < this.pos.length; i += 3) {
      const k = `${Math.round(this.pos[i] * 4000)},${Math.round(this.pos[i + 1] * 4000)},${Math.round(this.pos[i + 2] * 4000)}`;
      keys.push(k);
      let v = acc.get(k);
      if (!v) acc.set(k, (v = new THREE.Vector3()));
      v.x += this.nrm[i];
      v.y += this.nrm[i + 1];
      v.z += this.nrm[i + 2];
    }
    const sm: number[] = [];
    keys.forEach((k, i) => {
      const v = acc.get(k)!.clone();
      if (v.lengthSq() < 1e-6) v.fromArray(this.nrm, i * 3);
      v.normalize();
      sm.push(v.x, v.y, v.z);
    });
    g.setAttribute("smoothNormal", new THREE.Float32BufferAttribute(sm, 3));
    return g;
  }
}
