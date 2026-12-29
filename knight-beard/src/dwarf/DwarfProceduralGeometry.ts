import * as THREE from "three";
import { gridSurface, lerp, loft, ringPoint, sampleRings, smooth, tube, type Ring } from "./vendor/geometry";
import type { MaterialKey } from "./DwarfMaterials";
import { REST, gripOffset, type SideKey } from "./DwarfSkeleton";

type Influence = [string, number];
type Weights = string | ((p: THREE.Vector3) => Influence[]);

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const PI = Math.PI;
const UP = V(0, 1, 0);

/** Seeded PRNG: the figure is identical on every build. */
function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Bucket {
  pos: number[];
  nor: number[];
  uv: number[];
  si: number[];
  sw: number[];
  shell: number[];
  idx: number[];
}

class SkinBuilder {
  private buckets = new Map<MaterialKey, Bucket>();
  private boneIndex: Map<string, number>;
  constructor(boneIndex: Map<string, number>) {
    this.boneIndex = boneIndex;
  }

  add(mat: MaterialKey, geo: THREE.BufferGeometry, weights: Weights, shell = 0, dispose = true) {
    let b = this.buckets.get(mat);
    if (!b) {
      b = { pos: [], nor: [], uv: [], si: [], sw: [], shell: [], idx: [] };
      this.buckets.set(mat, b);
    }
    if (!geo.getAttribute("normal")) geo.computeVertexNormals();
    const p = geo.getAttribute("position");
    const n = geo.getAttribute("normal");
    const uv = geo.getAttribute("uv");
    const base = b.pos.length / 3;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      b.pos.push(v.x, v.y, v.z);
      b.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      b.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      b.shell.push(shell);
      const inf: Influence[] = typeof weights === "string" ? [[weights, 1]] : weights(v);
      const top = inf
        .filter((w) => w[1] > 0.001)
        .sort((x, y) => y[1] - x[1])
        .slice(0, 4);
      const sum = top.reduce((s, w) => s + w[1], 0) || 1;
      for (let j = 0; j < 4; j++) {
        const w = top[j];
        if (w) {
          const id = this.boneIndex.get(w[0]);
          if (id === undefined) throw new Error(`Unknown bone ${w[0]}`);
          b.si.push(id);
          b.sw.push(w[1] / sum);
        } else {
          b.si.push(0);
          b.sw.push(0);
        }
      }
    }
    const index = geo.getIndex();
    if (index) for (let i = 0; i < index.count; i++) b.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) b.idx.push(base + i);
    if (dispose) geo.dispose();
  }

  /** Multi-layer shell fur: the same surface repeated with increasing extrusion. */
  fur(mat: MaterialKey, geo: THREE.BufferGeometry, weights: Weights, layers: number) {
    for (let i = 0; i < layers; i++) this.add(mat, geo, weights, i / (layers - 1), false);
    geo.dispose();
  }

  build(): { geometry: THREE.BufferGeometry; materials: MaterialKey[] } {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const si: number[] = [];
    const sw: number[] = [];
    const shell: number[] = [];
    const idx: number[] = [];
    const materials: MaterialKey[] = [];
    const out = new THREE.BufferGeometry();
    const append = (dst: number[], src: number[]) => {
      for (let i = 0; i < src.length; i++) dst.push(src[i]);
    };
    for (const [mat, b] of this.buckets) {
      const base = pos.length / 3;
      out.addGroup(idx.length, b.idx.length, materials.length);
      materials.push(mat);
      for (let i = 0; i < b.idx.length; i++) idx.push(b.idx[i] + base);
      append(pos, b.pos);
      append(nor, b.nor);
      append(uv, b.uv);
      append(si, b.si);
      append(sw, b.sw);
      append(shell, b.shell);
    }
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    out.setAttribute("aShell", new THREE.Float32BufferAttribute(shell, 1));
    out.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    out.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    out.setIndex(idx);
    out.computeBoundingSphere();
    return { geometry: out, materials };
  }
}

/* ------------------------------ geometry helpers ------------------------- */

function place(
  geo: THREE.BufferGeometry,
  pos: THREE.Vector3,
  rot: [number, number, number] | THREE.Quaternion = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
) {
  const q = rot instanceof THREE.Quaternion ? rot : new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
  return geo.applyMatrix4(new THREE.Matrix4().compose(pos, q, V(...scale)));
}

const ball = (p: THREE.Vector3, r: number, s: [number, number, number] = [1, 1, 1], seg = 16) =>
  place(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.7)), p, [0, 0, 0], s);

const torus = (p: THREE.Vector3, r: number, t: number, rot: [number, number, number] = [0, 0, 0], arc = PI * 2) =>
  place(new THREE.TorusGeometry(r, t, 8, 24, arc), p, rot);

const cyl = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1 = r0, seg = 12) => {
  const d = b.clone().sub(a);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
  return place(new THREE.CylinderGeometry(r1, r0, d.length(), seg), a.clone().addScaledVector(d, 0.5), q);
};

/** Rewrite UVs of a parametric surface into metres. */
function metreUV(g: THREE.BufferGeometry, across: number, along: number) {
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * along);
  return g;
}

/** Loft along the segment a -> b. `rings.y` is the fraction along the segment (0 at a). */
function limb(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rings: [number, number, number][],
  opts: { radial?: number; rows?: number; arc?: [number, number]; flute?: (angle: number, t: number) => number } = {},
) {
  const d = b.clone().sub(a);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), d.normalize());
  const t0 = rings[0][0];
  const t1 = rings[rings.length - 1][0];
  const [a0, a1] = opts.arc ?? [-PI, PI];
  const rl: Ring[] = rings.map(([t, rx, rz]) => ({ y: t, rx, rz }));
  const g = gridSurface(
    opts.radial ?? 24,
    opts.rows ?? 10,
    (u, v) => {
      // v runs bottom (b side) to top (a side) so that faces point outward
      const t = lerp(t1, t0, v);
      const ang = lerp(a0, a1, u);
      const r = sampleRings(rl, t);
      const p = ringPoint(r, ang, opts.flute ? opts.flute(ang, t) : 0);
      p.y = -t * len;
      return p;
    },
    { closed: !opts.arc },
  );
  place(g, a, q);
  return g;
}

/** Position on a limb surface, in character space. */
function limbPoint(a: THREE.Vector3, b: THREE.Vector3, t: number, angle: number, radius: number) {
  const d = b.clone().sub(a);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), d.clone().normalize());
  return V(Math.sin(angle) * radius, -t * d.length(), Math.cos(angle) * radius)
    .applyQuaternion(q)
    .add(a);
}

/** Surface between two rings of an elliptical body, optionally over a partial angle. */
function sector(
  rings: Ring[],
  angle: (u: number, v: number) => number,
  radial: number,
  rows: number,
  inflate: (a: number, y: number) => number = () => 0,
) {
  const y0 = rings[0].y;
  const y1 = rings[rings.length - 1].y;
  return gridSurface(radial, rows, (u, v) => {
    const y = lerp(y0, y1, v);
    const a = angle(u, v);
    return ringPoint(sampleRings(rings, y), a, inflate(a, y));
  });
}

/* ------------------------------ weight maps ------------------------------ */
const blend = (stops: [number, string][]) => (p: THREE.Vector3): Influence[] => {
  if (p.y <= stops[0][0]) return [[stops[0][1], 1]];
  for (let i = 0; i < stops.length - 1; i++) {
    const [y0, a] = stops[i];
    const [y1, b] = stops[i + 1];
    if (p.y <= y1) {
      const t = smooth(y0, y1, p.y);
      return [
        [a, 1 - t],
        [b, t],
      ];
    }
  }
  return [[stops[stops.length - 1][1], 1]];
};

const torsoW = blend([
  [0.7, "Pelvis_Jnt"],
  [0.77, "Spine01_Jnt"],
  [0.85, "Spine02_Jnt"],
  [0.95, "Chest_Jnt"],
]);

/** Two-bone weighting along the segment a -> b. */
const segW =
  (a: THREE.Vector3, b: THREE.Vector3, own: string, prev: string | null, next: string | null, soft = 0.18) =>
  (p: THREE.Vector3): Influence[] => {
    const d = b.clone().sub(a);
    const t = p.clone().sub(a).dot(d) / d.lengthSq();
    const wp = prev ? 0.5 * (1 - smooth(-soft, soft, t)) : 0;
    const wn = next ? 0.5 * smooth(1 - soft, 1 + soft, t) : 0;
    const out: Influence[] = [[own, 1 - wp - wn]];
    if (prev) out.push([prev, wp]);
    if (next) out.push([next, wn]);
    return out;
  };

const skirtW = (p: THREE.Vector3): Influence[] => {
  const t = smooth(0.7, 0.42, p.y);
  const left = smooth(-0.13, 0.13, p.x);
  const hip = t * 0.82;
  const knee = smooth(0.42, 0.3, p.y) * 0.35;
  return [
    ["Pelvis_Jnt", 1 - hip],
    ["Hip_L_Jnt", (hip - knee) * left],
    ["Hip_R_Jnt", (hip - knee) * (1 - left)],
    [left > 0.5 ? "Knee_L_Jnt" : "Knee_R_Jnt", knee],
  ];
};

const cloakW = blend([
  [0.3, "Cloak_Jnt04"],
  [0.42, "Cloak_Jnt03"],
  [0.55, "Cloak_Jnt03"],
  [0.68, "Cloak_Jnt02"],
  [0.8, "Cloak_Jnt02"],
  [0.93, "Cloak_Jnt01"],
  [1.04, "Cloak_Jnt01"],
  [1.11, "Chest_Jnt"],
]);

/* --------------------------------- body ---------------------------------- */

const TORSO: Ring[] = [
  { y: 0.6, rx: 0.165, rz: 0.12, n: 2.3 },
  { y: 0.72, rx: 0.19, rz: 0.15, n: 2.3 },
  { y: 0.83, rx: 0.195, rz: 0.16, n: 2.3 },
  { y: 0.96, rx: 0.235, rz: 0.175, n: 2.4 },
  { y: 1.05, rx: 0.235, rz: 0.16, n: 2.4 },
  { y: 1.11, rx: 0.17, rz: 0.12 },
  { y: 1.15, rx: 0.075, rz: 0.075 },
];

const CUIRASS: Ring[] = [
  { y: 0.775, rx: 0.202, rz: 0.166, n: 2.3 },
  { y: 0.83, rx: 0.208, rz: 0.175, n: 2.3 },
  { y: 0.93, rx: 0.242, rz: 0.197, n: 2.4 },
  { y: 1.02, rx: 0.247, rz: 0.183, n: 2.4 },
  { y: 1.075, rx: 0.205, rz: 0.148, n: 2.3 },
  { y: 1.11, rx: 0.14, rz: 0.112 },
];

const ridge = (a: number, y: number) => 0.022 * Math.exp(-((a / 0.22) ** 2)) * (1 - smooth(1.02, 1.11, y));

/** Point on the breastplate surface at angle/height, lifted by `lift`. */
const chestPoint = (a: number, y: number, lift = 0.004) => ringPoint(sampleRings(CUIRASS, y), a, ridge(a, y) + lift);

function torso(b: SkinBuilder) {
  b.add("mail", metreUV(loft(TORSO, 40, 24), 1.2, 0.55), torsoW);
  b.add("steel", loft(CUIRASS, 56, 26, ridge), torsoW);
  // rolled edges
  const rim = (y: number, t: number, mat: MaterialKey) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) pts.push(chestPoint(-PI + (i / 48) * PI * 2, y));
    b.add(mat, tube(pts, t, 96, 6), torsoW);
  };
  rim(0.778, 0.008, "steel");
  rim(1.108, 0.009, "steel");
  // plackart lames
  for (const [y, r] of [
    [0.748, 0.004],
    [0.775, 0],
  ]) {
    const lame: Ring[] = [
      { y: y - 0.022, rx: 0.212 + r, rz: 0.176 + r, n: 2.3 },
      { y: y + 0.018, rx: 0.2 + r, rz: 0.163 + r, n: 2.3 },
    ];
    b.add("darkSteel", loft(lame, 48, 2), torsoW);
  }
  // gorget
  b.add(
    "steel",
    loft(
      [
        { y: 1.092, rx: 0.15, rz: 0.125 },
        { y: 1.125, rx: 0.105, rz: 0.098 },
        { y: 1.165, rx: 0.083, rz: 0.085 },
      ],
      32,
      6,
    ),
    blend([
      [1.1, "Chest_Jnt"],
      [1.16, "Neck_Jnt"],
    ]),
  );
  // embossed brass crest: a rampant rosette
  const c = chestPoint(-0.34, 0.91, 0.006);
  const q = new THREE.Quaternion().setFromAxisAngle(UP, -0.36);
  b.add("brass", place(new THREE.SphereGeometry(0.034, 20, 12), c, q, [1, 1.2, 0.28]), "Chest_Jnt");
  b.add("brass", place(new THREE.TorusGeometry(0.035, 0.005, 8, 24), c, q, [1, 1.2, 1.6]), "Chest_Jnt");
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2;
    const o = V(Math.cos(a) * 0.035, Math.sin(a) * 0.042, 0.004).applyQuaternion(q);
    b.add("brass", ball(c.clone().add(o), 0.0085, [1, 1, 0.8], 8), "Chest_Jnt");
  }
  b.add("brass", ball(c.clone().add(V(0, 0.002, 0.012)), 0.012, [1, 1.3, 0.6], 8), "Chest_Jnt");
  // engraved filigree lines and rivets
  for (const s of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      pts.push(chestPoint(s * (0.08 + t * 1.1), 0.82 + 0.035 * t + 0.016 * Math.sin(t * PI * 3), 0.001));
    }
    b.add("brass", tube(pts, (t) => 0.0016 + 0.0022 * Math.sin(t * PI), 60, 5), torsoW);
    for (let i = 0; i < 6; i++)
      b.add("steel", ball(chestPoint(s * (0.2 + i * 0.22), 0.796, 0.003), 0.0065, [1, 1, 1], 8), torsoW);
  }
}

/** Flat band following an elliptical body; returns its centre path for studs. */
function belt(b: SkinBuilder, y: number, rx: number, rz: number, w: number, tilt: number, mat: MaterialKey = "leather") {
  const at = (a: number, dy: number, lift = 0) => {
    const p = ringPoint({ y: 0, rx, rz, cx: 0, cz: 0, n: 2.3 }, a, lift);
    p.y = y + dy + Math.sin(a) * tilt;
    return p;
  };
  const g = gridSurface(64, 3, (u, v) => at(-PI + u * PI * 2, (v - 0.5) * w, Math.sin(v * PI) * 0.007), {
    closed: true,
  });
  b.add(mat, metreUV(g, PI * (rx + rz), 1), skirtW);
  return at;
}

/** A hanging strap: ribbon through the given points. */
function strap(b: SkinBuilder, pts: THREE.Vector3[], w: number, weights: Weights) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = gridSurface(4, 24, (u, v) => {
    const p = curve.getPoint(1 - v);
    const tan = curve.getTangent(1 - v);
    const out = V(p.x, 0, p.z).normalize();
    const side = tan.cross(out).normalize();
    return p.addScaledVector(side, (u - 0.5) * w).addScaledVector(out, Math.sin(u * PI) * 0.004);
  });
  // uv.x = metres along, uv.y = across, so stitches follow the strap edges
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const len = curve.getLength();
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * len, uv.getX(i));
  b.add("leather", g, weights);
}

function harness(b: SkinBuilder) {
  const upper = belt(b, 0.745, 0.224, 0.188, 0.05, 0.012);
  const lower = belt(b, 0.69, 0.228, 0.193, 0.038, -0.028);
  for (let i = 0; i < 30; i++) {
    const a = -PI + (i / 30) * PI * 2;
    b.add("steel", ball(upper(a, 0, 0.011), 0.0058, [1, 1, 1], 8), skirtW);
    if (i % 2) b.add("brass", ball(lower(a, 0, 0.011), 0.005, [1, 1, 1], 8), skirtW);
  }
  // main buckle
  const bk = upper(-0.12, 0, 0.018);
  b.add("steel", torus(bk, 0.037, 0.008, [0, -0.1, 0]), "Pelvis_Jnt");
  b.add("steel", cyl(bk.clone().add(V(-0.035, 0, 0.004)), bk.clone().add(V(0.02, 0, 0.008)), 0.0045), "Pelvis_Jnt");
  // O-rings, frogs and hanging straps
  for (const [a, len] of [
    [0.55, 0.3],
    [-0.62, 0.17],
    [1.35, 0.2],
    [-1.45, 0.22],
  ] as const) {
    const o = lower(a, -0.026, 0.02);
    b.add("steel", torus(o, 0.022, 0.0045, [0, a, 0]), skirtW);
    const out = V(Math.sin(a), 0, Math.cos(a));
    const end = o
      .clone()
      .add(V(0, -len, 0))
      .addScaledVector(out, 0.04);
    strap(b, [o.clone().add(V(0, 0.015, 0)), o.clone().lerp(end, 0.5).addScaledVector(out, 0.014), end], 0.034, skirtW);
    b.add("steel", ball(end.clone().addScaledVector(out, 0.006), 0.009, [1, 1, 0.6], 8), skirtW);
  }
  // diagonal frog strap
  strap(b, [upper(-0.95, 0, 0.012), V(-0.075, 0.66, 0.225), V(0.03, 0.57, 0.228)], 0.038, skirtW);
  // pouches
  for (const [a, s] of [
    [1.15, 1],
    [2.35, 0.85],
    [-2.2, 0.9],
  ] as const) {
    const c = lower(a, -0.05, 0.028);
    const g = loft(
      [
        { y: -0.05, rx: 0.025, rz: 0.016, n: 3 },
        { y: -0.04, rx: 0.046, rz: 0.029, n: 4 },
        { y: 0.035, rx: 0.044, rz: 0.027, n: 4 },
        { y: 0.045, rx: 0.02, rz: 0.012, n: 3 },
      ],
      20,
      10,
    );
    b.add("leather", place(g, c, [0, a, 0], [s, s, s]), skirtW);
    b.add("darkLeather", place(new THREE.BoxGeometry(0.095, 0.022, 0.066), c.clone().add(V(0, 0.022, 0)), [0, a, 0], [s, s, s]), skirtW);
    b.add("brass", ball(c.clone().add(V(Math.sin(a) * 0.035, 0.012, Math.cos(a) * 0.035)), 0.007, [1, 1, 1], 8), skirtW);
  }
  // two sheathed side-arms, hilts riding above the belt
  for (const [x, z, lean] of [
    [-0.165, 0.18, 0.22],
    [-0.055, 0.215, -0.42],
  ] as const) {
    const top = V(x, 0.775, z + 0.01);
    const dir = V(Math.sin(lean), -Math.cos(lean), 0.04).normalize();
    const at = (t: number) => top.clone().addScaledVector(dir, t);
    b.add("darkLeather", cyl(at(0.01), at(0.21), 0.019, 0.01, 10), "Pelvis_Jnt");
    b.add("steel", cyl(at(0.2), at(0.23), 0.011, 0.004, 10), "Pelvis_Jnt");
    for (const t of [0.015, 0.09]) b.add("steel", cyl(at(t), at(t + 0.012), 0.022, 0.022, 10), "Pelvis_Jnt");
    b.add("steel", cyl(at(-0.002).add(V(-0.032, 0, 0)), at(-0.002).add(V(0.032, 0, 0)), 0.006), "Pelvis_Jnt");
    b.add("leather", cyl(at(-0.085), at(0), 0.011, 0.012), "Pelvis_Jnt");
    b.add("steel", ball(at(-0.095), 0.016, [1, 1, 1], 12), "Pelvis_Jnt");
  }
}

function skirt(b: SkinBuilder) {
  const rings: Ring[] = [
    { y: 0.335, rx: 0.262, rz: 0.222 },
    { y: 0.47, rx: 0.25, rz: 0.215 },
    { y: 0.6, rx: 0.228, rz: 0.19 },
    { y: 0.735, rx: 0.197, rz: 0.157, n: 2.3 },
  ];
  // open at the front below the belt so the knees can drive through
  const gap = (y: number) => 0.34 * smooth(0.64, 0.34, y);
  const angle = (u: number, v: number) => {
    const g = gap(lerp(0.335, 0.735, v)) + 0.001;
    return lerp(-PI * 2 + g, -g, u) + 0;
  };
  const folds = (a: number, y: number) => (0.011 * Math.sin(a * 13) + 0.004 * Math.sin(a * 29)) * (1 - smooth(0.45, 0.7, y));
  b.add("mail", metreUV(sector(rings, angle, 72, 24, folds), 1.45, 0.4), skirtW);
  // fur hem and gilt braid
  const hem: THREE.Vector3[] = [];
  const braid: THREE.Vector3[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = angle(i / 64, 0);
    hem.push(ringPoint(sampleRings(rings, 0.34), a, folds(a, 0.34) + 0.002));
    braid.push(ringPoint(sampleRings(rings, 0.378), a, folds(a, 0.378) + 0.004));
  }
  b.fur("trimFur", metreUV(tube(hem, 0.016, 90, 10), 0.1, 1.5), skirtW, 10);
  b.add("brass", tube(braid, 0.0055, 120, 6), skirtW);
  for (const u of [0, 1]) {
    const edge: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const y = lerp(0.34, 0.62, i / 12);
      const a = angle(u, (y - 0.335) / 0.4);
      edge.push(ringPoint(sampleRings(rings, y), a, folds(a, y) + 0.002));
    }
    b.fur("trimFur", metreUV(tube(edge, 0.01, 24, 8), 0.06, 0.3), skirtW, 8);
  }
}

/* --------------------------------- head ---------------------------------- */

function head(b: SkinBuilder) {
  const H = "Head_Jnt";
  b.add("skin", cyl(V(0, 1.1, 0), V(0, 1.22, 0.008), 0.072, 0.066, 18), "Neck_Jnt");
  b.add("skin", ball(V(0, 1.258, 0.012), 0.094, [1, 1.12, 1.04], 32), H);
  for (const s of [-1, 1]) {
    b.add("skin", ball(V(s * 0.048, 1.236, 0.077), 0.031, [1.1, 0.85, 0.9]), H); // cheek
    b.add("eye", ball(V(s * 0.034, 1.262, 0.0985), 0.0125, [1.15, 0.58, 0.8], 14), H);
    b.add("iris", ball(V(s * 0.033, 1.262, 0.1083), 0.0054, [1, 1, 0.55], 10), H);
    b.add(
      "skin",
      tube([V(s * 0.015, 1.264, 0.103), V(s * 0.034, 1.2702, 0.1105), V(s * 0.054, 1.263, 0.099)], 0.0048, 10, 6),
      H,
    );
    b.add(
      "skin",
      tube([V(s * 0.018, 1.255, 0.104), V(s * 0.034, 1.2515, 0.108), V(s * 0.051, 1.256, 0.099)], 0.0026, 10, 6),
      H,
    );
    // furrowed brow: low at the nose, sweeping out and up
    b.add(
      "hairSolid",
      tube(
        [V(s * 0.008, 1.27, 0.115), V(s * 0.034, 1.281, 0.12), V(s * 0.064, 1.278, 0.097)],
        (t) => 0.0035 + 0.0065 * Math.sin(t * PI * 0.85 + 0.25),
        12,
        8,
      ),
      H,
    );
    b.add("skin", ball(V(s * 0.011, 1.231, 0.113), 0.0105, [1, 0.85, 1], 10), H); // nostril
  }
  // nose
  b.add(
    "skin",
    tube([V(0, 1.273, 0.104), V(0, 1.252, 0.122), V(0, 1.234, 0.129)], (t) => 0.008 + 0.007 * t, 10, 10),
    H,
  );
  b.add("skin", ball(V(0, 1.234, 0.126), 0.0155, [1, 0.9, 0.95]), H);
  b.add("darkLeather", ball(V(0, 1.204, 0.103), 0.018, [1.3, 0.4, 0.5], 10), H); // mouth shadow
}

function beard(b: SkinBuilder, rnd: () => number) {
  // [v, y, z, rx, rz]
  const spine: [number, number, number, number, number][] = [
    [0, 1.212, 0.062, 0.07, 0.04],
    [0.1, 1.182, 0.088, 0.1, 0.055],
    [0.3, 1.125, 0.15, 0.117, 0.067],
    [0.55, 1.045, 0.205, 0.108, 0.058],
    [0.8, 0.96, 0.232, 0.076, 0.042],
    [1, 0.865, 0.228, 0.006, 0.006],
  ];
  const sample = (v: number) => {
    let i = 0;
    while (i < spine.length - 2 && v > spine[i + 1][0]) i++;
    const a = spine[i];
    const c = spine[i + 1];
    const t = (v - a[0]) / (c[0] - a[0]);
    return { y: lerp(a[1], c[1], t), z: lerp(a[2], c[2], t), rx: lerp(a[3], c[3], t), rz: lerp(a[4], c[4], t) };
  };
  const surface = (a: number, v: number, lift = 0) => {
    const s = sample(v);
    const tuft = 1 + (0.1 * Math.sin(a * 7 + v * 9) + 0.07 * Math.sin(a * 13 - v * 23)) * smooth(0.05, 0.4, v);
    const ragged = v > 0.7 ? Math.sin(a * 9) * 0.018 * ((v - 0.7) / 0.3) : 0;
    return V(Math.sin(a) * (s.rx * tuft + lift), s.y + ragged, s.z + Math.cos(a) * (s.rz * tuft + lift));
  };
  const w = blend([
    [0.93, "Beard_Jnt03"],
    [0.99, "Beard_Jnt02"],
    [1.06, "Beard_Jnt02"],
    [1.11, "Beard_Jnt01"],
    [1.16, "Beard_Jnt01"],
    [1.2, "Head_Jnt"],
  ]);
  const body = gridSurface(44, 40, (u, v) => surface(-PI + u * PI * 2, 1 - v), { closed: true });
  // uv.y must grow downward along the hair flow
  b.fur("beardFur", metreUV(body, 0.6, 0.38), w, 14);

  // individual flowing locks give the silhouette its volume
  for (let i = 0; i < 420; i++) {
    const a = (rnd() - 0.5) * PI * 1.55;
    const v0 = Math.pow(rnd(), 1.1) * 0.78 + 0.03;
    const len = 0.14 + rnd() * 0.2;
    const sway = (rnd() - 0.5) * 0.35;
    const lift = 0.006 + rnd() * 0.014;
    const pts = [0, 0.35, 0.7, 1].map((t) => {
      const v = Math.min(1.02, v0 + len * t);
      return surface(a * (1 - 0.3 * t) + sway * t + Math.sin(t * 4 + i) * 0.03, v, lift * Math.sin(t * PI * 0.8 + 0.3));
    });
    const r = 0.0011 + rnd() * 0.0021;
    b.add("hairSolid", tube(pts, (t) => r * Math.sin(Math.min(1, t * 0.85 + 0.12) * PI) + 0.00025, 8, 3), w);
  }
  // sideburns
  for (const s of [-1, 1])
    for (let i = 0; i < 16; i++) {
      const x = s * (0.072 + rnd() * 0.02);
      const z = 0.035 + rnd() * 0.04;
      const pts = [V(x, 1.245 - rnd() * 0.02, z), V(x * 1.14, 1.19, z + 0.035), V(x * 0.9, 1.125 + rnd() * 0.02, z + 0.08)];
      b.add("hairSolid", tube(pts, (t) => 0.0075 * (1 - t) + 0.001, 8, 5), H_BEARD);
    }
  // moustache: two heavy sweeping wings
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const o = (i / 8 - 0.5) * 0.018;
      const pts = [
        V(s * 0.004, 1.221 + o * 0.4, 0.122),
        V(s * 0.036, 1.213 + o, 0.128 + rnd() * 0.006),
        V(s * (0.072 + rnd() * 0.012), 1.182 + o, 0.118),
        V(s * (0.092 + rnd() * 0.025), 1.13 + rnd() * 0.03, 0.14),
      ];
      b.add("hairSolid", tube(pts, (t) => 0.0078 * Math.sin(Math.min(1, t * 0.8 + 0.2) * PI) + 0.0008, 14, 6), H_BEARD);
    }
  }
}
const H_BEARD = (p: THREE.Vector3): Influence[] =>
  p.y > 1.17
    ? [["Head_Jnt", 1]]
    : [
        ["Head_Jnt", 0.45],
        ["Beard_Jnt01", 0.55],
      ];

function helmet(b: SkinBuilder) {
  const H = "Head_Jnt";
  const cz = 0.01;
  const dome: Ring[] = [
    { y: 1.29, rx: 0.114, rz: 0.126, cz },
    { y: 1.335, rx: 0.112, rz: 0.123, cz },
    { y: 1.378, rx: 0.095, rz: 0.104, cz },
    { y: 1.411, rx: 0.064, rz: 0.07, cz },
    { y: 1.432, rx: 0.028, rz: 0.031, cz },
    { y: 1.44, rx: 0.002, rz: 0.002, cz },
  ];
  b.add("steel", loft(dome, 44, 24), H);
  // ridged skull bands
  for (const ang of [0, PI / 2]) {
    const pts: THREE.Vector3[] = [];
    for (let i = -12; i <= 12; i++) {
      const y = 1.292 + (1 - Math.abs(i) / 12) * 0.1475;
      pts.push(ringPoint(sampleRings(dome, y), ang + (i > 0 ? PI : 0), 0.001));
    }
    b.add(ang === 0 ? "steel" : "darkSteel", tube(pts, ang === 0 ? 0.0075 : 0.004, 48, 6), H);
    if (ang === 0)
      for (const off of [-0.012, 0.012])
        b.add("steel", tube(pts.map((p) => p.clone().add(V(off, -0.001, 0))), 0.0025, 48, 5), H);
  }
  // brow band with bosses
  const band: Ring[] = [
    { y: 1.276, rx: 0.121, rz: 0.134, cz },
    { y: 1.312, rx: 0.119, rz: 0.131, cz },
  ];
  b.add("steel", loft(band, 56, 2), H);
  for (const y of [1.277, 1.312]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) pts.push(ringPoint(sampleRings(band, y), -PI + (i / 40) * PI * 2, 0.001));
    b.add("steel", tube(pts, 0.0048, 80, 6), H);
  }
  for (let i = 0; i < 20; i++) {
    const p = ringPoint(sampleRings(band, 1.294), ((i + 0.5) / 20) * PI * 2, 0.001);
    const a = ((i + 0.5) / 20) * PI * 2;
    b.add("darkSteel", torus(p, 0.0085, 0.0028, [0, a, 0]), H);
    b.add("brass", ball(p, 0.0052, [1, 1, 1], 8), H);
  }
  // nape and ear protection
  const nape: Ring[] = [
    { y: 1.176, rx: 0.128, rz: 0.13, cz: 0.004 },
    { y: 1.215, rx: 0.112, rz: 0.12, cz: 0.006 },
    { y: 1.282, rx: 0.117, rz: 0.129, cz },
  ];
  b.add("steel", sector(nape, (u) => lerp(1.62, PI * 2 - 1.62, u), 36, 8), H);
  // hinged cheek plates
  for (const s of [-1, 1]) {
    const cheek = gridSurface(
      10,
      12,
      (u, v) => {
        const y = lerp(1.165, 1.284, v);
        const front = lerp(1.25, 0.93, Math.sin(v * PI * 0.5) ** 0.6);
        const a = s * lerp(front, 1.72, s > 0 ? u : 1 - u);
        return ringPoint({ y, rx: lerp(0.106, 0.12, v), rz: lerp(0.112, 0.132, v), cx: 0, cz, n: 2 }, a);
      },
      { flip: s < 0 },
    );
    b.add("steel", cheek, H);
    const edge: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const v = i / 10;
      const front = lerp(1.25, 0.93, Math.sin(v * PI * 0.5) ** 0.6);
      edge.push(
        ringPoint({ y: lerp(1.165, 1.284, v), rx: lerp(0.106, 0.12, v), rz: lerp(0.112, 0.132, v), cx: 0, cz, n: 2 }, s * front),
      );
    }
    b.add("steel", tube(edge, 0.0045, 20, 6), H);
    b.add("brass", ball(V(s * 0.12, 1.268, 0.018), 0.011, [0.6, 1, 1], 10), H);
  }
}

/* --------------------------------- cloak --------------------------------- */

function cloak(b: SkinBuilder) {
  // [v, y, rx, rz, span]
  const prof: [number, number, number, number, number][] = [
    [0, 1.13, 0.2, 0.16, 1.4],
    [0.18, 1.03, 0.285, 0.215, 1.22],
    [0.45, 0.78, 0.31, 0.28, 1.25],
    [0.72, 0.48, 0.335, 0.33, 1.28],
    [1, 0.11, 0.37, 0.385, 1.3],
  ];
  const at = (u: number, v: number, inset = 0) => {
    let i = 0;
    while (i < prof.length - 2 && v > prof[i + 1][0]) i++;
    const a = prof[i];
    const c = prof[i + 1];
    const t = (v - a[0]) / (c[0] - a[0]);
    const span = lerp(a[4], c[4], t);
    const ang = PI + (u * 2 - 1) * span;
    const wave = (0.02 * Math.sin(u * 23 + v * 3) + 0.012 * Math.sin(u * 47 - v * 11)) * v;
    const ragged = v > 0.9 ? (Math.sin(u * 31) * 0.025 + Math.sin(u * 13) * 0.02) * ((v - 0.9) / 0.1) : 0;
    return V(
      Math.sin(ang) * (lerp(a[2], c[2], t) - inset + wave),
      lerp(a[1], c[1], t) + ragged,
      Math.cos(ang) * (lerp(a[3], c[3], t) - inset + wave) - 0.01,
    );
  };
  const outer = gridSurface(52, 48, (u, v) => at(u, 1 - v));
  b.fur("cloakFur", metreUV(outer, 1.0, 1.05), cloakW, 16);
  b.add("cloth", gridSurface(36, 36, (u, v) => at(u, 1 - v, 0.014), { flip: true }), cloakW);
  // thick fur mantle rolled over both shoulders
  const roll = [
    V(0.13, 0.99, 0.135),
    V(0.185, 1.11, 0.075),
    V(0.215, 1.16, -0.045),
    V(0.11, 1.155, -0.15),
    V(0, 1.15, -0.165),
    V(-0.11, 1.155, -0.15),
    V(-0.215, 1.16, -0.045),
    V(-0.185, 1.11, 0.075),
    V(-0.13, 0.99, 0.135),
  ];
  const mantle = tube(roll, (t) => 0.026 + 0.033 * Math.sin(t * PI) ** 0.7, 60, 18);
  b.fur("cloakFur", metreUV(mantle, 0.32, 0.9), "Chest_Jnt", 14);
  for (const s of [-1, 1]) {
    b.add("steel", ball(V(s * 0.14, 1.005, 0.172), 0.027, [1, 1, 0.55], 16), "Chest_Jnt");
    b.add("brass", torus(V(s * 0.14, 1.005, 0.184), 0.017, 0.004), "Chest_Jnt");
    strap(b, [V(s * 0.14, 1.005, 0.18), V(s * 0.17, 1.075, 0.135), V(s * 0.2, 1.13, 0.05)], 0.032, "Chest_Jnt");
  }
}

/* ---------------------------------- arms --------------------------------- */

function arm(b: SkinBuilder, side: SideKey) {
  const k = side === "L" ? 1 : -1;
  const clav = `Clavicle_${side}_Jnt`;
  const sh = `Shoulder_${side}_Jnt`;
  const el = `Elbow_${side}_Jnt`;
  const wr = `Wrist_${side}_Jnt`;
  const ha = `Hand_${side}_Jnt`;
  const fi = `Fingers_${side}_Jnt`;
  const S = REST[sh];
  const E = REST[el];
  const H = REST[ha];

  const upperW = segW(S, E, sh, clav, el);
  b.add("mail", metreUV(limb(S, E, [[-0.08, 0.06, 0.06], [0.15, 0.078, 0.078], [0.7, 0.068, 0.068], [1.02, 0.056, 0.056]]), 0.42, 0.27), upperW);
  // forearm is shared between elbow and the twist joint
  const foreW = (p: THREE.Vector3): Influence[] => {
    const d = H.clone().sub(E);
    const t = p.clone().sub(E).dot(d) / d.lengthSq();
    const tw = smooth(0.3, 0.85, t);
    const back = 0.5 * (1 - smooth(-0.15, 0.15, t));
    return [
      [el, (1 - tw) * (1 - back)],
      [wr, tw],
      [sh, back],
    ];
  };
  b.add("mail", metreUV(limb(E, H, [[0, 0.058, 0.058], [1, 0.042, 0.042]]), 0.32, 0.22), foreW);

  /* tiered pauldron */
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -k * 0.62));
  const c = V(k * 0.25, 1.062, -0.006);
  const domeW: Weights = () => [
    [sh, 0.6],
    [clav, 0.4],
  ];
  const domePoint = (theta: number, phi: number, lift = 0) =>
    V(
      Math.sin(theta) * Math.cos(phi) * (0.112 + lift),
      Math.cos(theta) * (0.088 + lift),
      Math.sin(theta) * Math.sin(phi) * (0.122 + lift),
    )
      .applyQuaternion(tilt)
      .add(c);
  b.add("steel", gridSurface(36, 14, (u, v) => domePoint(1.55 * (1 - v) + 0.001, u * PI * 2), { closed: true, flip: true }), domeW);
  for (const [theta, r] of [
    [1.54, 0.0085],
    [1.12, 0.0042],
  ]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 36; i++) pts.push(domePoint(theta, (i / 36) * PI * 2, 0.002));
    b.add("steel", tube(pts, r, 72, 6), domeW);
  }
  for (let i = 0; i < 16; i++) b.add("steel", ball(domePoint(1.35, (i / 16) * PI * 2, 0.003), 0.0072, [1, 1, 1], 8), domeW);
  // embossed filigree scrollwork
  for (let j = 0; j < 6; j++) {
    const phi0 = (j / 6) * PI * 2 + 0.3;
    for (const dir of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 22; i++) {
        const t = i / 22;
        const curl = t * PI * 2.3;
        const rad = 0.24 * (1 - t * 0.75);
        pts.push(domePoint(0.82 + Math.sin(curl) * rad * 0.8, phi0 + dir * (0.05 + 0.26 * (1 - Math.cos(curl) * (1 - t)) * 0.9), 0.0025));
      }
      b.add("brass", tube(pts, (t) => 0.0036 * (1 - t * 0.7), 40, 5), domeW);
    }
  }
  b.add("steel", ball(domePoint(0.001, 0, 0.002), 0.014, [1, 0.6, 1], 10), domeW);
  // two overlapping lames running down the arm
  for (const [t0, t1, r] of [
    [0.04, 0.3, 0.1],
    [0.22, 0.45, 0.09],
  ]) {
    const arc: [number, number] = k > 0 ? [-0.75, PI + 0.75] : [-PI - 0.75, 0.75];
    b.add("steel", limb(S, E, [[t0, r - 0.012, r - 0.006], [t1, r, r + 0.008]], { arc, radial: 26, rows: 3 }), upperW);
    const rim: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) rim.push(limbPoint(S, E, t1, lerp(arc[0], arc[1], i / 24), r + 0.003));
    b.add("steel", tube(rim, 0.0055, 48, 6), upperW);
    for (const a of [0.15, 1.57, 2.9])
      b.add("brass", ball(limbPoint(S, E, t1 - 0.05, a * k, r + 0.006), 0.0065, [1, 1, 1], 8), upperW);
  }
  // rerebrace
  b.add("darkSteel", limb(S, E, [[0.45, 0.08, 0.08], [0.6, 0.075, 0.075], [0.82, 0.07, 0.07]]), upperW);
  b.add("steel", limb(S, E, [[0.6, 0.084, 0.084], [0.7, 0.078, 0.078]]), upperW);

  /* couter */
  b.add("steel", ball(E.clone().add(V(0, 0, -0.012)), 0.072, [1, 1.05, 1], 24), el);
  const fan = E.clone().add(V(k * 0.07, 0, -0.012));
  b.add("steel", place(new THREE.SphereGeometry(0.056, 24, 12), fan, [0, 0, 0], [0.32, 1, 1]), el);
  b.add("steel", torus(fan.clone().add(V(k * 0.012, 0, 0)), 0.04, 0.0058, [0, PI / 2, 0]), el);
  b.add("brass", ball(fan.clone().add(V(k * 0.02, 0, 0)), 0.014, [0.7, 1, 1], 10), el);

  /* fluted vambrace */
  b.add(
    "steel",
    limb(E, H, [[0.14, 0.07, 0.074], [0.4, 0.072, 0.072], [0.86, 0.052, 0.052]], {
      radial: 56,
      flute: (a) => 0.0028 * Math.max(0, Math.cos(a * 11)),
    }),
    foreW,
  );
  for (const [t, r] of [
    [0.16, 0.074],
    [0.52, 0.069],
    [0.84, 0.056],
  ]) {
    b.add(t === 0.52 ? "leather" : "steel", limb(E, H, [[t - 0.035, r, r], [t + 0.035, r - 0.002, r - 0.002]]), foreW);
    b.add("brass", ball(limbPoint(E, H, t, k * 1.3, r + 0.004), 0.0075, [1, 1, 1], 8), foreW);
  }

  /* gauntlet: flared cuff, palm plate, curled articulated fingers */
  b.add("steel", limb(E, H, [[0.8, 0.066, 0.066], [1.04, 0.043, 0.045]], { radial: 24, rows: 4 }), wr);
  const rimPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) rimPts.push(limbPoint(E, H, 0.8, (i / 24) * PI * 2, 0.067));
  b.add("brass", tube(rimPts, 0.0045, 48, 6), wr);
  const grip = H.clone().add(gripOffset(side));
  b.add("darkLeather", ball(H.clone().add(V(0, -0.032, 0.002)), 0.038, [0.92, 1.05, 1.1]), ha);
  const palm = loft(
    [
      { y: -0.04, rx: 0.015, rz: 0.042, n: 3 },
      { y: 0, rx: 0.019, rz: 0.048, n: 3 },
      { y: 0.035, rx: 0.014, rz: 0.036, n: 2.5 },
    ],
    18,
    8,
  );
  b.add("steel", place(palm, grip.clone().add(V(k * 0.031, 0.022, 0)), [0, 0, k * 0.12]), ha);
  for (let i = 0; i < 4; i++) {
    const z = -0.033 + i * 0.022;
    const rot: [number, number, number] = [0, 0, k > 0 ? -PI : PI * 0.75];
    b.add("steel", torus(grip.clone().add(V(0, 0, z)), 0.031, 0.0108, rot, PI * 1.25), fi);
    b.add("darkSteel", torus(grip.clone().add(V(0, 0, z + 0.011)), 0.031, 0.006, rot, PI * 1.25), fi);
    b.add("steel", ball(grip.clone().add(V(k * 0.04, 0.001, z)), 0.012, [1, 1, 1], 8), ha);
  }
  b.add(
    "steel",
    tube(
      [grip.clone().add(V(k * 0.02, 0.042, 0.035)), grip.clone().add(V(-k * 0.012, 0.028, 0.052)), grip.clone().add(V(-k * 0.028, 0.002, 0.04))],
      (t) => 0.015 - 0.005 * t,
      10,
      8,
    ),
    ha,
  );
}

/* ---------------------------------- legs --------------------------------- */

function leg(b: SkinBuilder, side: SideKey) {
  const k = side === "L" ? 1 : -1;
  const hip = `Hip_${side}_Jnt`;
  const knee = `Knee_${side}_Jnt`;
  const ankle = `Ankle_${side}_Jnt`;
  const foot = `Foot_${side}_Jnt`;
  const toe = `Toe_${side}_Jnt`;
  const P = REST[hip];
  const K = REST[knee];
  const A = REST[ankle];

  const thighW = segW(P, K, hip, "Pelvis_Jnt", knee);
  b.add("mail", metreUV(limb(P, K, [[-0.12, 0.085, 0.09], [0.2, 0.108, 0.108], [1.0, 0.075, 0.078]], { rows: 14 }), 0.62, 0.32), thighW);
  b.add("steel", limb(P, K, [[0.45, 0.108, 0.11], [0.84, 0.091, 0.096]], { arc: [-1.35, 1.35] }), thighW);
  const shinW = segW(K, A, knee, hip, ankle, 0.14);
  b.add("mail", metreUV(limb(K, A, [[0, 0.073, 0.075], [1.02, 0.052, 0.055]], { rows: 12 }), 0.42, 0.28), shinW);

  /* greave with a raised shin ridge */
  b.add(
    "steel",
    limb(K, A, [[0.13, 0.087, 0.092], [0.4, 0.089, 0.097], [0.75, 0.069, 0.073], [0.96, 0.068, 0.073]], {
      radial: 40,
      rows: 14,
      flute: (a) => 0.01 * Math.exp(-((a / 0.18) ** 2)),
    }),
    knee,
  );
  for (const [t, r] of [
    [0.14, 0.093],
    [0.95, 0.072],
  ]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) pts.push(limbPoint(K, A, t, (i / 24) * PI * 2, r));
    b.add("steel", tube(pts, 0.0065, 48, 6), knee);
  }
  for (const a of [-1.1, 1.1])
    for (const t of [0.25, 0.55, 0.82])
      b.add("steel", ball(limbPoint(K, A, t, a, lerp(0.095, 0.074, t)), 0.0068, [1, 1, 1], 8), knee);

  /* poleyn with fluted rosette */
  const kc = K.clone().add(V(0, 0, 0.044));
  b.add("steel", place(new THREE.SphereGeometry(0.071, 32, 20), kc, [0, 0, 0], [1.08, 1.12, 0.92]), knee);
  const front = kc.clone().add(V(0, 0, 0.066));
  b.add("steel", torus(front.clone().add(V(0, 0, -0.008)), 0.033, 0.0055), knee);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    b.add(
      "steel",
      place(new THREE.SphereGeometry(0.014, 10, 8), front.clone().add(V(Math.cos(a) * 0.018, Math.sin(a) * 0.018, -0.002)), [0, 0, a], [1, 0.45, 0.4]),
      knee,
    );
  }
  b.add("brass", ball(front.clone().add(V(0, 0, 0.004)), 0.0095, [1, 1, 0.8], 10), knee);
  b.add("steel", tube([kc.clone().add(V(0, 0.082, 0.026)), kc.clone().add(V(0, 0.045, 0.068)), kc.clone().add(V(0, 0.03, 0.07))], 0.0055, 10, 6), knee);
  const wing = K.clone().add(V(k * 0.088, 0, 0.016));
  b.add("steel", place(new THREE.SphereGeometry(0.052, 20, 12), wing, [0, k * 0.5, 0], [0.28, 1.1, 1]), knee);
  b.add("brass", ball(wing.clone().add(V(k * 0.017, 0, 0)), 0.01, [1, 1, 1], 8), knee);
  for (const [t0, t1, r] of [
    [-0.01, 0.13, 0.094],
    [0.09, 0.22, 0.096],
  ])
    b.add("steel", limb(K, A, [[t0, r - 0.01, r - 0.006], [t1, r, r + 0.006]], { arc: [-1.5, 1.5], rows: 3 }), knee);
  b.add("steel", limb(P, K, [[0.8, 0.093, 0.1], [0.95, 0.09, 0.104]], { arc: [-1.5, 1.5], rows: 3 }), thighW);
  b.add("leather", limb(K, A, [[-0.02, 0.083, 0.085], [0.05, 0.082, 0.084]], { arc: [1.2, PI * 2 - 1.2], rows: 2 }), knee);
  b.add("leather", limb(K, A, [[0.86, 0.077, 0.082], [0.93, 0.075, 0.08]]), knee);

  /* segmented sabaton */
  const x = A.x;
  b.add("leather", limb(K, A, [[0.88, 0.064, 0.068], [1.14, 0.064, 0.072]]), shinW);
  const soleW = (p: THREE.Vector3): Influence[] => {
    const t = smooth(0.085, 0.13, p.z);
    return [
      [foot, 1 - t],
      [toe, t],
    ];
  };
  const sole = loft(
    [
      { y: 0, rx: 0.07, rz: 0.125, n: 2.6 },
      { y: 0.024, rx: 0.073, rz: 0.13, n: 2.6 },
    ],
    32,
    2,
  );
  b.add("darkLeather", place(sole, V(x, 0, 0.042)), soleW);
  const arch = (z0: number, z1: number, w0: number, w1: number, h0: number, h1: number) =>
    gridSurface(
      18,
      3,
      (u, v) => {
        const a = lerp(-PI / 2, PI / 2, u);
        const w = lerp(w0, w1, v);
        const h = lerp(h0, h1, v);
        return V(x + Math.sin(a) * w, 0.02 + Math.pow(Math.max(0, Math.cos(a)), 0.75) * h, lerp(z0, z1, v));
      },
    );
  // heel cup and instep
  b.add("steel", place(new THREE.SphereGeometry(0.069, 24, 14, 0, PI * 2, 0, PI * 0.55), V(x, 0.02, -0.02), [0, 0, 0], [1, 1.2, 1.05]), foot);
  const lames: [number, number, number, number, number, number][] = [
    [-0.025, 0.045, 0.074, 0.075, 0.095, 0.083],
    [0.032, 0.076, 0.079, 0.077, 0.088, 0.07],
    [0.066, 0.108, 0.081, 0.077, 0.075, 0.059],
    [0.098, 0.138, 0.08, 0.072, 0.064, 0.048],
  ];
  lames.forEach(([z0, z1, w0, w1, h0, h1], i) => {
    const bone = i < 3 ? foot : toe;
    b.add("steel", arch(z0, z1, w0, w1, h0, h1), bone);
    const rim: THREE.Vector3[] = [];
    for (let j = 0; j <= 16; j++) {
      const a = lerp(-PI / 2, PI / 2, j / 16);
      rim.push(V(x + Math.sin(a) * (w1 + 0.001), 0.02 + Math.pow(Math.max(0, Math.cos(a)), 0.75) * (h1 + 0.001), z1));
    }
    b.add("steel", tube(rim, 0.0038, 32, 5), bone);
  });
  const cap = gridSurface(20, 10, (u, v) => {
    const a = lerp(-PI / 2, PI / 2, u);
    const r = Math.max(0.02, Math.cos(v * PI * 0.5)) ** 0.8;
    return V(
      x + Math.sin(a) * 0.07 * r,
      0.02 + Math.pow(Math.max(0, Math.cos(a)), 0.75) * 0.046 * r,
      0.134 + Math.sin(v * PI * 0.5) * 0.058,
    );
  });
  b.add("steel", cap, toe);
  b.add("steel", tube([V(x, 0.068, 0.138), V(x, 0.052, 0.17), V(x, 0.028, 0.19)], 0.004, 8, 5), toe);
}

/** Utility class assembling the composite skinned geometry of the whole figure. */
export class DwarfProceduralGeometry {
  static build(boneIndex: Map<string, number>) {
    const b = new SkinBuilder(boneIndex);
    const rnd = prng(1307);
    torso(b);
    harness(b);
    skirt(b);
    head(b);
    beard(b, rnd);
    helmet(b);
    cloak(b);
    for (const s of ["L", "R"] as const) {
      arm(b, s);
      leg(b, s);
    }
    return b.build();
  }
}
