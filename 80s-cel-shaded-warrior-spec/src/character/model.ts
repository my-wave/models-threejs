import * as THREE from "three";
import { Builder, type Ring, type Weights, type PartKey } from "./geo";
import type { V3 } from "./rig";
import { buildProps } from "./props";

const smooth = (t: number) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};
/** blend between two bones around a joint height */
const joint = (y: number, at: number, width: number, above: string, below: string): Weights => {
  const t = smooth((y - (at - width)) / (2 * width));
  return [
    [above, t],
    [below, 1 - t],
  ];
};

/* ---------------------------------------------------------------- torso */
// y, half width, front depth, back depth
const TORSO: [number, number, number, number][] = [
  [0.87, 0.07, 0.055, 0.06],
  [0.91, 0.128, 0.082, 0.098],
  [0.96, 0.148, 0.092, 0.11],
  [1.02, 0.128, 0.084, 0.09],
  [1.09, 0.104, 0.072, 0.072],
  [1.17, 0.112, 0.082, 0.078],
  [1.24, 0.128, 0.1, 0.086],
  [1.29, 0.136, 0.128, 0.092],
  [1.33, 0.142, 0.122, 0.096],
  [1.38, 0.155, 0.09, 0.096],
  [1.43, 0.135, 0.068, 0.08],
  [1.47, 0.06, 0.048, 0.05],
];

function torsoAt(y: number) {
  let i = 0;
  while (i < TORSO.length - 2 && y > TORSO[i + 1][0]) i++;
  const a = TORSO[i];
  const b = TORSO[i + 1];
  const t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t);
}
/** point on the torso surface: angle 0 = front, +PI/2 = her left */
function surf(angle: number, y: number, off = 0): V3 {
  const [rx, rf, rb] = torsoAt(y);
  const c = Math.cos(angle);
  return [Math.sin(angle) * (rx + off), y, c * ((c >= 0 ? rf : rb) + off)];
}

export function torsoWeights(p: THREE.Vector3): Weights {
  const y = p.y;
  if (y < 1.07) return joint(y, 1.03, 0.04, "spine_01", "hips");
  if (y < 1.18) return joint(y, 1.12, 0.05, "spine_02", "spine_01");
  return joint(y, 1.23, 0.05, "chest", "spine_02");
}

/* ---------------------------------------------------------------- head */
// y, half width, front z, back z
const HEAD: [number, number, number, number][] = [
  [1.548, 0.016, 0.07, 0.042],
  [1.558, 0.034, 0.084, 0.022],
  [1.578, 0.053, 0.088, -0.018],
  [1.605, 0.068, 0.089, -0.052],
  [1.635, 0.076, 0.087, -0.074],
  [1.668, 0.079, 0.084, -0.086],
  [1.7, 0.08, 0.09, -0.088],
  [1.73, 0.074, 0.083, -0.078],
  [1.755, 0.056, 0.06, -0.06],
  [1.772, 0.022, 0.025, -0.025],
];
function faceZ(x: number, y: number) {
  let i = 0;
  while (i < HEAD.length - 2 && y > HEAD[i + 1][0]) i++;
  const a = HEAD[i];
  const b = HEAD[i + 1];
  const t = (y - a[0]) / (b[0] - a[0]);
  const [rx, f, bk] = [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t);
  const c = (f + bk) / 2;
  return c + ((f - bk) / 2) * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
}

const HEADW: Weights = [["head", 1]];

/** flat feature decal hugging the face */
function decal(b: Builder, outline: [number, number][], part: PartKey, lift: number) {
  const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
  const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  const pts: number[] = [cx, cy, faceZ(cx, cy) + lift];
  for (const [x, y] of outline) pts.push(x, y, faceZ(x, y) + lift);
  const index: number[] = [];
  let area = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    area += p[0] * q[1] - q[0] * p[1];
  });
  for (let i = 0; i < outline.length; i++) {
    const a = i + 1;
    const c = ((i + 1) % outline.length) + 1;
    if (area > 0) index.push(0, a, c);
    else index.push(0, c, a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  g.setIndex(index);
  b.add(g, part, HEADW, 0);
}
const ellipse = (x: number, y: number, rx: number, ry: number, n = 10): [number, number][] =>
  Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.283) * rx, y + Math.sin((i / n) * 6.283) * ry]);

function buildHead(b: Builder) {
  // neck
  b.loft(
    [1.43, 1.47, 1.5, 1.53, 1.57].map((y, i) => ({ c: [0, y, -0.004 + i * 0.002], rx: 0.04 - (i === 2 ? 0.003 : 0), rz: 0.04 })),
    12,
    "skin",
    (p) => joint(p.y, 1.53, 0.035, "head", "neck"),
    { ink: 0.6 },
  );
  b.loft(
    HEAD.map(([y, rx, f, bk]) => ({ c: [0, y, (f + bk) / 2], rx, rz: (f - bk) / 2 })),
    22,
    "skin",
    HEADW,
    { ink: 0.8 },
  );

  for (const s of [1, -1]) {
    const m = (pts: [number, number][]) => pts.map(([x, y]) => [s * x, y] as [number, number]);
    // almond eye
    decal(b, m([[0.015, 1.666], [0.025, 1.674], [0.042, 1.675], [0.056, 1.67], [0.043, 1.661], [0.026, 1.66]]), "white", 0.0016);
    decal(b, ellipse(s * 0.032, 1.6675, 0.0068, 0.0072), "iris", 0.0024);
    decal(b, ellipse(s * 0.032, 1.6675, 0.003, 0.0038, 7), "ink", 0.003);
    const line = (pts: [number, number][], r: number, part: PartKey, lift = 0.0025) =>
      b.tube(m(pts).map(([x, y]) => [x, y, faceZ(x, y) + lift] as V3), r, part, HEADW, { seg: 4, ink: 0, steps: 8 });
    line([[0.013, 1.665], [0.025, 1.675], [0.042, 1.677], [0.056, 1.672], [0.064, 1.675]], 0.0024, "ink"); // eyeliner
    line([[0.024, 1.66], [0.041, 1.66]], 0.0009, "ink");
    line([[0.011, 1.687], [0.03, 1.697], [0.046, 1.698], [0.062, 1.691]], 0.0032, "ink"); // determined brow
    decal(b, ellipse(s * 0.052, 1.633, 0.014, 0.008), "blush", 0.0012);
    // ear
    b.prim(new THREE.TorusGeometry(0.014, 0.007, 6, 12), "skin", HEADW, [s * 0.079, 1.648, -0.012], [0, Math.PI / 2, 0], [0.9, 1.3, 1], 0.5);
  }
  // nose wedge
  {
    const y0 = 1.668, y1 = 1.632, y2 = 1.624;
    const P: V3[] = [
      [0, y0, faceZ(0, y0) - 0.001],
      [0, y1, faceZ(0, y1) + 0.018],
      [-0.012, y2, faceZ(0.012, y2) - 0.001],
      [0.012, y2, faceZ(0.012, y2) - 0.001],
      [0, y2 - 0.002, faceZ(0, y2) + 0.002],
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P.flat(), 3));
    g.setIndex([0, 2, 1, 0, 1, 3, 1, 2, 4, 1, 4, 3]);
    b.add(g, "skin", HEADW, 0.35);
  }
  const lips = (pts: [number, number][], r: number, part: PartKey, lift: number) =>
    b.tube(pts.map(([x, y]) => [x, y, faceZ(x, y) + lift] as V3), (t) => r * (0.25 + Math.sin(Math.PI * t) * 0.75), part, HEADW, { seg: 5, ink: 0, steps: 10 });
  lips([[-0.022, 1.603], [-0.008, 1.608], [0, 1.6055], [0.008, 1.608], [0.022, 1.603]], 0.0036, "lip", 0.001);
  lips([[-0.02, 1.601], [0, 1.594], [0.02, 1.601]], 0.0042, "lip", 0.001);
  lips([[-0.024, 1.603], [0, 1.601], [0.024, 1.603]], 0.0012, "ink", 0.0045);

  // drop earring (left ear)
  b.prim(new THREE.TorusGeometry(0.007, 0.0022, 5, 10), "steel", HEADW, [0.092, 1.622, -0.008], [0, Math.PI / 2, 0]);
  b.prim(new THREE.OctahedronGeometry(0.011, 1), "steel", HEADW, [0.094, 1.6, -0.006], [0, 0, 0], [0.7, 1.4, 0.7]);
}

/* ---------------------------------------------------------------- hair */
type Lock = { pts: V3[]; w: number; bone: "back" | "side_L" | "side_R" | "bangs_L" | "bangs_R"; hi?: boolean };

function lockWeights(bone: Lock["bone"]) {
  return (p: THREE.Vector3): Weights => {
    if (bone === "back") {
      const y = p.y;
      if (y > 1.66) return joint(y, 1.7, 0.04, "head", "hair_back_01");
      if (y > 1.52) return joint(y, 1.55, 0.05, "hair_back_01", "hair_back_02");
      return joint(y, 1.4, 0.06, "hair_back_02", "hair_back_03");
    }
    const t = bone.startsWith("side") ? smooth((1.7 - p.y) / 0.2) : smooth((Math.abs(p.x) - 0.02) / 0.1);
    return [
      ["hair_" + bone, t],
      ["head", 1 - t],
    ];
  };
}

function buildHair(b: Builder) {
  // skull cap: back shell + crown
  b.loft(
    [
      [1.575, 0.062, 0.085],
      [1.62, 0.088, 0.108],
      [1.68, 0.096, 0.115],
      [1.74, 0.092, 0.108],
    ].map(([y, rx, rz]) => ({ c: [0, y, -0.004] as V3, rx, rz })),
    20,
    "hair",
    HEADW,
    { arc: [Math.PI * 0.46, Math.PI * 1.54] },
  );
  b.loft(
    [
      { c: [0, 1.722, -0.006], rx: 0.091, rz: 0.091, rzb: 0.108 },
      { c: [0, 1.758, -0.008], rx: 0.086, rz: 0.091, rzb: 0.106 },
      { c: [0, 1.792, -0.016], rx: 0.062, rz: 0.072, rzb: 0.082 },
      { c: [0, 1.81, -0.024], rx: 0.022, rz: 0.028, rzb: 0.03 },
    ],
    20,
    "hair",
    HEADW,
  );

  const locks: Lock[] = [];
  // layers of cascading waves down the back: S-curves in both side and front profile
  const layer = (n: number, spread: number, rad: number, bottom: number, width: number, phase: number) => {
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const th = Math.PI + (u - 0.5) * spread;
      const sx = Math.sin(th);
      const cz = Math.cos(th);
      const ph = phase + i * 0.7;
      const len = bottom + 0.04 * Math.sin(i * 3.7) + Math.abs(u - 0.5) * 0.05;
      const pts: V3[] = [[sx * 0.035, 1.8, -0.02 + cz * 0.045]];
      const N = 9;
      for (let k = 1; k <= N; k++) {
        const t = k / N;
        const y = 1.775 - (1.775 - len) * t;
        // round crown, pinch at the nape, flare toward the tips
        const r = rad * (0.62 + 0.5 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5) - 0.1 * Math.sin(Math.PI * t) + 0.34 * t * t);
        const amp = 0.031 * Math.min(1, t * 1.8);
        const wave = Math.sin(ph + t * 8.6) * amp;
        const x = sx * r * 1.12 + Math.cos(ph + t * 8.6) * amp * 0.7;
        let z = cz * r * 1.3 - 0.03 + wave * (0.6 + Math.abs(sx) * 0.8);
        // open a window so the ear and jaw stay readable
        if (y > 1.56 && y < 1.73) z = Math.min(z, -0.052 + wave * 0.4);
        if (y < 1.5) z = Math.min(z, -0.145 - (r - 0.12) * 0.4 + wave * 0.6);
        pts.push([x, y, z]);
      }
      const tip = pts[pts.length - 1];
      pts.push([tip[0] * 1.14, tip[1] + 0.032, tip[2] - 0.022]);
      locks.push({ pts, w: width, bone: "back", hi: i % 4 === 1 });
    }
  };
  layer(9, 2.75, 0.122, 1.33, 0.046, 0);
  layer(10, 3.05, 0.162, 1.27, 0.037, 2.4);
  layer(6, 2.3, 0.17, 1.47, 0.033, 4.1);

  for (const s of [1, -1]) {
    const bone = s > 0 ? "side_L" : "side_R";
    const bang = s > 0 ? "bangs_L" : "bangs_R";
    const m = (pts: V3[]) => pts.map(([x, y, z]) => [x * s, y, z] as V3);
    // side locks: swept behind the ear, falling over the shoulders
    locks.push({ pts: m([[0.02, 1.805, 0.0], [0.078, 1.8, 0.014], [0.108, 1.745, -0.012], [0.106, 1.68, -0.046], [0.128, 1.615, -0.038], [0.116, 1.55, -0.07], [0.15, 1.485, -0.09], [0.138, 1.43, -0.128], [0.18, 1.41, -0.12], [0.198, 1.45, -0.1]]), w: 0.031, bone });
    locks.push({ pts: m([[0.02, 1.8, -0.03], [0.095, 1.77, -0.04], [0.135, 1.7, -0.072], [0.115, 1.62, -0.082], [0.158, 1.545, -0.092], [0.13, 1.47, -0.14], [0.182, 1.39, -0.15], [0.222, 1.42, -0.15]]), w: 0.041, bone, hi: true });
    // feathered bangs, lifted clear of the eyes
    locks.push({ pts: m([[0.004, 1.79, 0.035], [0.026, 1.832, 0.08], [0.062, 1.822, 0.09], [0.094, 1.778, 0.066], [0.108, 1.73, 0.034], [0.138, 1.716, 0.008]]), w: 0.027, bone: bang });
    locks.push({ pts: m([[0.0, 1.805, 0.0], [0.042, 1.842, 0.04], [0.092, 1.815, 0.036], [0.122, 1.762, -0.006], [0.114, 1.708, -0.048], [0.152, 1.672, -0.072]]), w: 0.033, bone: bang, hi: true });
  }
  // asymmetric forelock
  locks.push({ pts: [[0.03, 1.795, 0.03], [0.008, 1.832, 0.088], [-0.032, 1.808, 0.104], [-0.064, 1.772, 0.09], [-0.094, 1.752, 0.062]], w: 0.022, bone: "bangs_R" });
  locks.push({ pts: [[0.0, 1.8, -0.05], [-0.012, 1.852, 0.008], [0.028, 1.842, 0.068], [0.064, 1.8, 0.096], [0.084, 1.756, 0.086]], w: 0.026, bone: "bangs_L", hi: true });

  for (const l of locks) {
    const w = lockWeights(l.bone);
    const radius = (t: number) => l.w * Math.max(0.05, Math.pow(Math.sin(Math.PI * (0.16 + 0.83 * t)), 0.75));
    b.tube(l.pts, radius, "hair", w, { seg: 7, steps: l.pts.length > 9 ? 22 : 16, flat: 0.52, out: [0, 0, -0.01] });
    if (l.hi) {
      const lifted = l.pts.slice(1, -2).map(([x, y, z]) => {
        const d = new THREE.Vector2(x, z + 0.01).normalize().multiplyScalar(l.w * 0.5);
        return [x + d.x, y, z + d.y] as V3;
      });
      b.tube(lifted, (t) => l.w * 0.28 * Math.sin(Math.PI * (0.05 + 0.9 * t)), "hairHi", w, { seg: 4, steps: 10, flat: 0.4, out: [0, 0, -0.01], ink: 0 });
    }
  }
}

/* ---------------------------------------------------------------- body */
function buildTorso(b: Builder) {
  const rings: Ring[] = TORSO.map(([y, rx, rz, rzb]) => ({ c: [0, y, 0], rx, rz, rzb }));
  b.loft(
    rings,
    26,
    (_band, a) => (Math.abs(Math.abs(Math.sin(a))) > 0.9 ? "leatherPanel" : "suit"),
    torsoWeights,
  );
  // pelvic gusset panel
  for (const s of [1, -1]) {
    b.tube([surf(s * 1.5, 1.01, 0.004), surf(s * 0.8, 0.95, 0.006), surf(s * 0.15, 0.89, 0.006)], 0.008, "leatherPanel", torsoWeights, { flat: 0.3, out: [0, 0, 0] });
  }

  // layered chestplate shell
  const shellY = [1.17, 1.21, 1.25, 1.29, 1.33, 1.37, 1.41, 1.44];
  b.loft(
    shellY.map((y) => {
      const [rx, rz, rzb] = torsoAt(y);
      const o = y > 1.42 ? 0.004 : 0.01;
      return { c: [0, y, 0] as V3, rx: rx + o, rz: rz + o, rzb: rzb + o };
    }),
    26,
    "plate",
    torsoWeights,
    { capStart: false, capEnd: false },
  );

  const around = (y: (a: number) => number, off: number, from = 0, to = Math.PI * 2, n = 24) =>
    Array.from({ length: n }, (_, i) => surf(from + ((to - from) * i) / (from === 0 && to > 6 ? n : n - 1), y(from + ((to - from) * i) / n), off));
  const trim = (pts: V3[], r = 0.0048, closed = false, part: PartKey = "trim") =>
    b.tube(pts, r, part, torsoWeights, { seg: 5, closed, steps: pts.length * 2, ink: 0.55 });

  trim(around(() => 1.172, 0.015), 0.0055, true);
  trim(around(() => 1.195, 0.015), 0.0032, true);
  // scalloped lower rim: row of heraldic loops
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.17;
    const d = 0.13;
    trim([surf(a - d, 1.17, 0.016), surf(a - d * 0.8, 1.14, 0.016), surf(a, 1.125, 0.018), surf(a + d * 0.8, 1.14, 0.016), surf(a + d, 1.17, 0.016)], 0.0042);
  }
  for (const s of [1, -1]) {
    // princess-seam piping and neckline
    trim([1.19, 1.23, 1.28, 1.31, 1.35, 1.39, 1.425].map((y, i) => surf(s * (0.86 - i * 0.045), y, 0.013)));
    trim([surf(s * 0.05, 1.355, 0.014), surf(s * 0.4, 1.39, 0.013), surf(s * 0.85, 1.428, 0.012), surf(s * 1.6, 1.437, 0.012), surf(s * 2.6, 1.44, 0.012)]);
    trim([surf(s * 1.45, 1.19, 0.013), surf(s * 1.45, 1.27, 0.013), surf(s * 1.5, 1.35, 0.013)], 0.004);
  }
  // heraldic stars
  for (const [a, y, r] of [[-0.62, 1.338, 0.027], [0.62, 1.338, 0.027], [-1.12, 1.27, 0.02], [1.12, 1.27, 0.02]]) {
    const p = surf(a, y, 0.019);
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.36 : r;
      const t = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i === 0) sh.moveTo(Math.cos(t) * rr, Math.sin(t) * rr);
      else sh.lineTo(Math.cos(t) * rr, Math.sin(t) * rr);
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.005, bevelEnabled: false });
    b.prim(g, "trim", torsoWeights, p, [0, a, 0], [1, 1, 1], 0.45);
  }
  // red buckle straps across the sternum
  for (const y of [1.29, 1.242]) {
    trim([surf(-0.34, y + 0.004, 0.016), surf(0, y, 0.022), surf(0.34, y + 0.004, 0.016)], 0.0095);
    const p = surf(-0.3, y, 0.028);
    b.prim(new THREE.TorusGeometry(0.012, 0.0035, 4, 4), "steel", torsoWeights, p, [0, -0.3, Math.PI / 4], [1.2, 1.2, 1], 0.5);
  }
  // baldric + back harness
  const strap = (pts: V3[]) => b.tube(pts, 0.017, "belt", torsoWeights, { flat: 0.3, seg: 6, out: [0, 0, 0], steps: 28 });
  strap([surf(-1.2, 1.43, 0.02), surf(-0.6, 1.39, 0.02), surf(0, 1.31, 0.02), surf(0.55, 1.22, 0.02), surf(1.3, 1.12, 0.016)]);
  strap([surf(-1.3, 1.43, 0.02), surf(-2.2, 1.39, 0.02), surf(-3.14, 1.29, 0.022), surf(2.2, 1.18, 0.02), surf(1.3, 1.12, 0.016)]);
  strap([surf(1.3, 1.43, 0.02), surf(2.2, 1.39, 0.022), surf(3.14, 1.29, 0.028), surf(4.08, 1.18, 0.02), surf(4.98, 1.12, 0.016)]);

  // triple buckled belts with steel ring clasps
  const belts: [number, number, number][] = [
    [1.075, 0.008, 0.021],
    [1.035, -0.006, 0.019],
    [0.975, 0.022, 0.015],
  ];
  belts.forEach(([y, tilt, h], i) => {
    const pts = around((a) => y + Math.sin(a) * tilt, 0.014 + i * 0.002);
    b.tube(pts, h, "belt", torsoWeights, { flat: 0.34, seg: 8, closed: true, steps: 48, out: [0, 0, 0] });
    const a = [0.12, -0.45, 0.35][i];
    const p = surf(a, y + Math.sin(a) * tilt, 0.027 + i * 0.002);
    const q: V3 = [0, a, 0];
    b.prim(new THREE.TorusGeometry(h * 0.95, 0.0038, 4, 4), "steel", torsoWeights, p, [0, a, Math.PI / 4], [1.15, 1.15, 1], 0.6);
    b.box([0.004, h * 1.6, 0.006], "steel", torsoWeights, p, q, 0.4);
    const rp = surf(-1.15, y + Math.sin(-1.15) * tilt, 0.026);
    b.prim(new THREE.TorusGeometry(0.012, 0.0035, 5, 12), "steel", torsoWeights, rp, [0, -1.15, 0], [1, 1, 1], 0.5);
  });
  // hanging strap end + frog for the scabbard
  b.tube([surf(0.35, 0.97, 0.026), surf(0.42, 0.93, 0.024), surf(0.5, 0.9, 0.022)], 0.012, "belt", [["hips", 1]], { flat: 0.3, out: [0, 0, 0] });

  // rigid spine / side rib slats
  for (let i = 0; i < 7; i++) {
    const y = 1.03 + i * 0.052;
    const p = surf(Math.PI, y, 0.028);
    b.box([0.07, 0.022, 0.042], "strap", torsoWeights, p, [0.12, 0, 0]);
    for (const s of [1, -1]) {
      if (i < 1 || i > 5) continue;
      const q = surf(s * 2.45, y, 0.014);
      b.box([0.05, 0.016, 0.02], "strap", torsoWeights, q, [0, s * 2.45, 0]);
    }
  }
  // rear tabard flap
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.14, 0.99, -0.085, 0.02, 0.99, -0.13, -0.135, 0.69, -0.14, -0.07, 0.99, -0.128], 3));
    g.setIndex([0, 3, 2, 3, 1, 2]);
    b.add(g, "boot", (p) => joint(p.y, 0.85, 0.12, "hips", "thigh_R"), 1);
  }
  // high stand collar
  b.loft(
    [
      { c: [0, 1.435, -0.004], rx: 0.072, rz: 0.062 },
      { c: [0, 1.47, -0.004], rx: 0.052, rz: 0.052 },
      { c: [0, 1.51, -0.002], rx: 0.048, rz: 0.049 },
      { c: [0, 1.528, -0.002], rx: 0.05, rz: 0.052 },
    ],
    16,
    (band) => (band === 2 ? "plate" : "suit"),
    (p) => joint(p.y, 1.49, 0.04, "neck", "chest"),
    { capStart: false, capEnd: false },
  );
  // hip scabbard (left side, angled back)
  const hw: Weights = [["socket_sheath_hip", 1]];
  b.tube([[0.162, 1.085, 0.085], [0.188, 0.94, -0.025], [0.215, 0.72, -0.19], [0.238, 0.5, -0.36]], (t) => 0.033 - t * 0.014, "boot", hw, { seg: 8, flat: 0.55, steps: 14, out: [0, 0, 0] });
  b.tube([[0.158, 1.11, 0.103], [0.175, 1.035, 0.048]], 0.037, "strap", hw, { seg: 8, flat: 0.6, out: [0, 0, 0] });
  b.tube([[0.235, 0.53, -0.34], [0.242, 0.47, -0.385]], 0.022, "strap", hw, { seg: 8, flat: 0.6, out: [0, 0, 0] });
}

function buildArm(b: Builder, s: 1 | -1) {
  const S = s > 0 ? "L" : "R";
  const cx = (y: number) => s * (y > 1.135 ? 0.215 - ((y - 1.135) / 0.27) * 0.04 : 0.24 - ((y - 0.885) / 0.25) * 0.025);
  const cz = (y: number) => (y > 1.135 ? -0.02 + ((y - 1.135) / 0.27) * 0.01 : -((y - 0.885) / 0.25) * 0.02);
  const w = (p: THREE.Vector3): Weights => {
    if (p.y > 1.34) return joint(p.y, 1.42, 0.06, `clavicle_${S}`, `upperarm_${S}`);
    if (p.y > 1.0) return joint(p.y, 1.135, 0.048, `upperarm_${S}`, `forearm_${S}`);
    return joint(p.y, 0.885, 0.022, `forearm_${S}`, `hand_${S}`);
  };
  const ring = (y: number, r: number, rz = r): Ring => ({ c: [cx(y), y, cz(y)], rx: r, rz });
  // shoulder + elbow carry triple support loops
  b.loft(
    [ring(1.445, 0.022), ring(1.43, 0.043), ring(1.405, 0.05), ring(1.375, 0.048), ring(1.33, 0.042), ring(1.25, 0.038), ring(1.18, 0.033), ring(1.158, 0.032), ring(1.135, 0.033), ring(1.112, 0.033), ring(1.07, 0.035), ring(1.0, 0.03), ring(0.93, 0.024), ring(0.9, 0.022), ring(0.875, 0.021)],
    14,
    "suit",
    w,
  );
  // elbow-length bracer with crimson piping
  const br = [ring(1.115, 0.041), ring(1.07, 0.043), ring(1.0, 0.038), ring(0.945, 0.033), ring(0.915, 0.032)];
  b.loft(br, 14, "suit", w, { capStart: false, capEnd: false });
  const loop = (y: number, r: number, part: PartKey = "trim", th = 0.0048) => {
    const pts = Array.from({ length: 12 }, (_, i) => [cx(y) + Math.sin((i / 12) * 6.283) * r, y, cz(y) + Math.cos((i / 12) * 6.283) * r] as V3);
    b.tube(pts, th, part, w, { closed: true, steps: 24, seg: 5, ink: 0.55 });
  };
  loop(1.114, 0.042);
  loop(0.917, 0.0335);
  loop(1.19, 0.036, "trim", 0.004);
  b.tube([[cx(1.11) + s * 0.04, 1.11, cz(1.11) + 0.012], [cx(1.0) + s * 0.036, 1.0, cz(1) + 0.014], [cx(0.92) + s * 0.031, 0.92, 0.012]], 0.0042, "trim", w, { ink: 0.5 });

  // articulated single-plate pauldron with edge piping
  const pw: Weights = [[`upperarm_${S}`, 0.55], [`clavicle_${S}`, 0.45]];
  const center: V3 = [s * 0.184, 1.392, -0.008];
  const rot = new THREE.Euler(0, 0, -s * 0.42);
  b.prim(new THREE.SphereGeometry(0.071, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), "suit", pw, center, [rot.x, rot.y, rot.z], [1, 1.02, 1.13]);
  const rim = (rad: number, lift: number, part: PartKey, th: number) => {
    const pts = Array.from({ length: 14 }, (_, i) => {
      const v = new THREE.Vector3(Math.sin((i / 14) * 6.283) * rad, lift, Math.cos((i / 14) * 6.283) * rad * 1.13).applyEuler(rot);
      return [center[0] + v.x, center[1] + v.y, center[2] + v.z] as V3;
    });
    b.tube(pts, th, part, pw, { closed: true, steps: 28, seg: 5 });
  };
  rim(0.072, -0.004, "strap", 0.0078);
  rim(0.067, 0.022, "trim", 0.004);

  // hand: palm, curled fingers, thumb
  const hw: Weights = [[`hand_${S}`, 1]];
  b.loft(
    [
      { c: [s * 0.24, 0.892, 0.0], rx: 0.019, rz: 0.023 },
      { c: [s * 0.246, 0.862, 0.005], rx: 0.018, rz: 0.033 },
      { c: [s * 0.253, 0.835, 0.007], rx: 0.014, rz: 0.034 },
    ],
    10,
    "skin",
    hw,
    { ink: 0.6 },
  );
  [0.031, 0.012, -0.007, -0.025].forEach((z, i) => {
    const l = i === 3 ? 0.82 : 1;
    b.tube([[s * 0.253, 0.84, z], [s * 0.262, 0.815, z + 0.002], [s * 0.247, 0.802 + (1 - l) * 0.03, z + 0.002], [s * 0.232, 0.812 + (1 - l) * 0.02, z]], (t) => 0.0095 - t * 0.002, "skin", hw, { seg: 6, steps: 8, ink: 0.45 });
  });
  b.tube([[s * 0.236, 0.868, 0.025], [s * 0.227, 0.842, 0.044], [s * 0.228, 0.815, 0.04]], (t) => 0.012 - t * 0.004, "skin", hw, { seg: 6, steps: 8, ink: 0.45 });
}

function buildLeg(b: Builder, s: 1 | -1) {
  const S = s > 0 ? "L" : "R";
  const cx = (y: number) => s * (y > 0.51 ? 0.105 - ((y - 0.51) / 0.44) * 0.022 : 0.118 - ((y - 0.085) / 0.425) * 0.013);
  const cz = (y: number) => (y > 0.51 ? 0.008 * (1 - (y - 0.51) / 0.44) : -0.012 + ((y - 0.085) / 0.425) * 0.02);
  const w = (p: THREE.Vector3): Weights => {
    if (p.y > 0.8) return joint(p.y, 0.925, 0.07, "hips", `thigh_${S}`);
    if (p.y > 0.3) return joint(p.y, 0.51, 0.06, `thigh_${S}`, `shin_${S}`);
    return joint(p.y, 0.095, 0.035, `shin_${S}`, `foot_${S}`);
  };
  const R: [number, number, number, number][] = [
    [1.0, 0.052, 0.06, 0.066],
    [0.96, 0.07, 0.07, 0.085],
    [0.91, 0.077, 0.077, 0.088],
    [0.85, 0.073, 0.074, 0.08],
    [0.76, 0.064, 0.068, 0.068],
    [0.66, 0.054, 0.058, 0.057],
    [0.57, 0.045, 0.049, 0.045],
    [0.54, 0.043, 0.049, 0.043],
    [0.51, 0.044, 0.05, 0.043],
    [0.48, 0.047, 0.051, 0.048],
    [0.46, 0.047, 0.049, 0.052],
    [0.38, 0.047, 0.047, 0.059],
    [0.28, 0.038, 0.039, 0.044],
    [0.17, 0.031, 0.033, 0.033],
    [0.11, 0.033, 0.035, 0.038],
    [0.06, 0.033, 0.035, 0.038],
  ];
  const at = (y: number) => {
    let i = 0;
    while (i < R.length - 2 && y < R[i + 1][0]) i++;
    const a = R[i], c = R[i + 1];
    const t = (y - a[0]) / (c[0] - a[0]);
    return [1, 2, 3].map((k) => a[k] + (c[k] - a[k]) * t);
  };
  b.loft(
    R.map(([y, rx, rz, rzb]) => ({ c: [cx(y), y, cz(y)] as V3, rx, rz, rzb })),
    16,
    (band) => (R[band][0] <= 0.51 ? "boot" : "suit"),
    w,
  );
  const on = (a: number, y: number, off = 0.006): V3 => {
    const [rx, rz, rzb] = at(y);
    const c = Math.cos(a);
    return [cx(y) + Math.sin(a) * (rx + off), y, cz(y) + c * ((c >= 0 ? rz : rzb) + off)];
  };
  const band = (y: number, h: number, part: PartKey, tilt = 0) =>
    b.tube(Array.from({ length: 12 }, (_, i) => on((i / 12) * 6.283, y + Math.sin((i / 12) * 6.283) * tilt, 0.004)), h, part, w, { closed: true, steps: 24, seg: 6, flat: 0.34, out: [cx(y), 0, cz(y)] });
  band(0.555, 0.018, "strap", 0.008);
  band(0.135, 0.015, "strap", -0.006);
  // thigh side seam
  b.tube([0.95, 0.85, 0.72, 0.6].map((y) => on(s * 1.0, y, 0.002)), 0.0035, "leatherPanel", w, { ink: 0 });
  // criss-cross wrap bindings
  for (const dir of [1, -1]) {
    const pts = Array.from({ length: 11 }, (_, i) => {
      const t = i / 10;
      return on(dir * (t - 0.5) * Math.PI * 2.1, 0.37 - t * 0.21, 0.004);
    });
    b.tube(pts, 0.013, "strap", w, { flat: 0.3, seg: 6, steps: 30, out: [cx(0.26), 0, cz(0.26)] });
  }
  // strapped greave plate with rivets
  b.loft(
    [0.485, 0.45, 0.4, 0.355].map((y) => {
      const [rx, rz] = at(y);
      return { c: [cx(y), y, cz(y)] as V3, rx: rx + 0.011, rz: rz + 0.013 };
    }),
    10,
    "strap",
    w,
    { arc: [-Math.PI * 0.55, Math.PI * 0.55] },
  );
  for (const y of [0.46, 0.42, 0.38]) b.prim(new THREE.SphereGeometry(0.0065, 6, 4), "ink", w, on(s * 0.75, y, 0.014), [0, 0, 0], [1, 1, 1], 0);
  band(0.355, 0.012, "strap");

  // boot foot + sole + heel
  const fw = (p: THREE.Vector3): Weights => {
    const t = smooth((p.z - 0.085) / 0.05);
    return [[`toe_${S}`, t], [`foot_${S}`, 1 - t]];
  };
  const x = s * 0.119;
  b.loft(
    [
      { c: [x, 0.05, -0.064], rx: 0.026, rz: 0.028 },
      { c: [x, 0.058, -0.04], rx: 0.039, rz: 0.043, rzb: 0.046 },
      { c: [x, 0.06, 0.005], rx: 0.042, rz: 0.044, rzb: 0.052 },
      { c: [x, 0.046, 0.06], rx: 0.044, rz: 0.031, rzb: 0.034 },
      { c: [x, 0.037, 0.11], rx: 0.04, rz: 0.022, rzb: 0.027 },
      { c: [x, 0.031, 0.15], rx: 0.028, rz: 0.017, rzb: 0.019 },
      { c: [x, 0.028, 0.168], rx: 0.012, rz: 0.01 },
    ],
    14,
    "boot",
    fw,
  );
  b.box([0.082, 0.012, 0.13], "ink", fw, [x, 0.01, 0.09], [0, 0, 0], 0.5);
  b.box([0.066, 0.03, 0.055], "ink", [[`foot_${S}`, 1]], [x, 0.016, -0.032]);
  b.tube([[x - 0.044, 0.035, 0.035], [x - 0.03, 0.083, 0.035], [x, 0.096, 0.035], [x + 0.03, 0.083, 0.035], [x + 0.044, 0.035, 0.035]], 0.012, "strap", fw, { flat: 0.3, out: [x, 0, 0.035] });
}

export function buildCharacterGeometry() {
  const b = new Builder();
  buildTorso(b);
  for (const s of [1, -1] as const) {
    buildArm(b, s);
    buildLeg(b, s);
  }
  buildHead(b);
  const beforeHair = b.triangles;
  buildHair(b);
  const hair = b.triangles - beforeHair;
  const body = b.triangles - hair;
  buildProps(b);
  const props = b.triangles - body - hair;
  return { geometry: b.build(), stats: { body, hair, props, total: b.triangles } };
}
