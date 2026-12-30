/**
 * Skeleton layout and muscle definitions. All coordinates are bind-pose world space with the
 * troll facing +Z, standing on y = 0. The character's LEFT is +X, RIGHT is -X.
 * The bind pose is already hunched, so every bone's bind rotation is identity.
 */
import { ball, cone, ellip, type Prim, type V3 } from "./sdf";

export type Side = "L" | "R";
export const sign = (s: Side) => (s === "L" ? 1 : -1);
export const mirror = (p: V3, s: Side): V3 => [p[0] * sign(s), p[1], p[2]];

export interface BoneDef {
  name: string;
  parent: string | null;
  pos: V3;
}

/* Left-side joint positions; right side is mirrored. */
export const J = {
  pelvis: [0, 1.12, -0.18] as V3,
  spine_01: [0, 1.32, -0.15] as V3,
  spine_02: [0, 1.68, -0.12] as V3,
  neck: [0, 1.9, 0.2] as V3,
  head: [0, 1.92, 0.46] as V3,
  jaw: [0, 1.85, 0.52] as V3,
  eye: [0.092, 1.937, 0.69] as V3,
  clavicle: [0.14, 1.84, 0.04] as V3,
  shoulder: [0.56, 1.8, 0.05] as V3,
  elbow: [0.87, 1.22, -0.04] as V3,
  wrist: [0.93, 0.68, 0.22] as V3,
  thigh: [0.25, 1.08, -0.18] as V3,
  knee: [0.45, 0.63, 0.08] as V3,
  ankle: [0.48, 0.18, -0.12] as V3,
  toe: [0.51, 0.08, 0.14] as V3,
};

export const FINGER = { base: -0.21, l1: 0.09, l2: 0.08 };

function buildBones(): BoneDef[] {
  const out: BoneDef[] = [
    { name: "root", parent: null, pos: [0, 0, 0] },
    { name: "pelvis", parent: "root", pos: J.pelvis },
    { name: "spine_01", parent: "pelvis", pos: J.spine_01 },
    { name: "spine_02", parent: "spine_01", pos: J.spine_02 },
    { name: "neck", parent: "spine_02", pos: J.neck },
    { name: "head", parent: "neck", pos: J.head },
    { name: "jaw", parent: "head", pos: J.jaw },
  ];
  for (const s of ["L", "R"] as Side[]) {
    const k = sign(s);
    const w = mirror(J.wrist, s);
    out.push(
      { name: `eye_${s}`, parent: "head", pos: mirror(J.eye, s) },
      { name: `clavicle_${s}`, parent: "spine_02", pos: mirror(J.clavicle, s) },
      { name: `upperarm_${s}`, parent: `clavicle_${s}`, pos: mirror(J.shoulder, s) },
      { name: `forearm_${s}`, parent: `upperarm_${s}`, pos: mirror(J.elbow, s) },
      { name: `hand_${s}`, parent: `forearm_${s}`, pos: w },
      { name: `finger_${s}1`, parent: `hand_${s}`, pos: [w[0], w[1] + FINGER.base, w[2]] },
      { name: `finger_${s}2`, parent: `finger_${s}1`, pos: [w[0], w[1] + FINGER.base - FINGER.l1, w[2]] },
      { name: `finger_${s}3`, parent: `finger_${s}2`, pos: [w[0], w[1] + FINGER.base - FINGER.l1 - FINGER.l2, w[2]] },
      { name: `thumb_${s}1`, parent: `hand_${s}`, pos: [w[0] - k * 0.025, w[1] - 0.08, w[2] + 0.11] },
      { name: `thumb_${s}2`, parent: `thumb_${s}1`, pos: [w[0] - k * 0.06, w[1] - 0.165, w[2] + 0.165] },
      { name: `thigh_${s}`, parent: "pelvis", pos: mirror(J.thigh, s) },
      { name: `calf_${s}`, parent: `thigh_${s}`, pos: mirror(J.knee, s) },
      { name: `foot_${s}`, parent: `calf_${s}`, pos: mirror(J.ankle, s) },
      { name: `toe_${s}`, parent: `foot_${s}`, pos: mirror(J.toe, s) },
    );
  }
  return out;
}

export const BONES: BoneDef[] = buildBones();
export const bonePos = (name: string): V3 => BONES.find((b) => b.name === name)!.pos;

const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add = (a: V3, x: number, y: number, z: number): V3 => [a[0] + x, a[1] + y, a[2] + z];

/** Torso, neck, arms (to wrist) and legs (to ankle). */
export function bodyPrims(): Prim[] {
  const p: Prim[] = [
    ellip("pelvis", [0, 1.11, -0.18], [0.34, 0.24, 0.27], 0.1),
    ellip("spine_01", [0, 1.34, -0.07], [0.3, 0.32, 0.25], 0.14),
    ellip("spine_02", [0, 1.65, -0.08], [0.46, 0.36, 0.34], 0.14),
    ellip("spine_02", [-0.09, 1.9, -0.2], [0.42, 0.33, 0.34], 0.14),
    ellip("spine_02", [0.12, 1.86, -0.18], [0.36, 0.29, 0.31], 0.12),
    cone("neck", [0, 1.83, 0.06], [0, 1.88, 0.4], 0.23, 0.165, 0.1),
    ball("spine_01", [0, 1.27, 0.14], 0.09, 0.12),
  ];
  // spine ridge
  for (const [y, z, r] of [[2.17, -0.34, 0.06], [2.04, -0.47, 0.065], [1.89, -0.51, 0.062], [1.72, -0.45, 0.055], [1.55, -0.37, 0.05]])
    p.push(ball("spine_02", [-0.03, y, z], r, 0.06));
  // abdominals
  for (const x of [-0.085, 0.085])
    for (const [y, z] of [[1.46, 0.16], [1.34, 0.16], [1.23, 0.12]]) p.push(ellip("spine_01", [x, y, z], [0.085, 0.06, 0.055], 0.045));

  for (const s of ["L", "R"] as Side[]) {
    const k = sign(s);
    const m = (v: V3) => mirror(v, s);
    const S = m(J.shoulder);
    const E = m(J.elbow);
    const W = m(J.wrist);
    const H = m(J.thigh);
    const N = m(J.knee);
    const A = m(J.ankle);
    p.push(
      // chest, traps, lats, collar bones
      ellip("spine_02", m([0.21, 1.66, 0.19]), [0.23, 0.16, 0.14], 0.06),
      cone(`clavicle_${s}`, m([0.1, 2.02, -0.08]), m([0.5, 1.9, 0.0]), 0.18, 0.14, 0.1),
      cone("spine_02", m([0.34, 1.72, -0.18]), m([0.14, 1.35, -0.14]), 0.16, 0.08, 0.1),
      cone(`clavicle_${s}`, m([0.06, 1.8, 0.26]), m([0.46, 1.86, 0.14]), 0.038, 0.045, 0.05),
      cone("neck", m([0.17, 2.02, 0.22]), m([0.06, 1.72, 0.31]), 0.045, 0.035, 0.06),
      // arm
      ellip(`upperarm_${s}`, add(S, k * 0.035, -0.02, 0), [0.2, 0.2, 0.19], 0.07),
      cone(`upperarm_${s}`, S, E, 0.155, 0.095, 0.07),
      ellip(`upperarm_${s}`, add(lerp3(S, E, 0.52), k * 0.005, 0, 0.05), [0.115, 0.17, 0.12], 0.04),
      ellip(`upperarm_${s}`, add(lerp3(S, E, 0.42), k * 0.02, 0, -0.06), [0.11, 0.19, 0.11], 0.04),
      ball(`forearm_${s}`, add(E, 0, -0.01, -0.035), 0.097, 0.035),
      cone(`forearm_${s}`, E, W, 0.105, 0.07, 0.04),
      ellip(`forearm_${s}`, add(lerp3(E, W, 0.3), k * 0.018, 0, 0.012), [0.13, 0.19, 0.13], 0.05),
      cone(`forearm_${s}`, add(lerp3(E, W, 0.15), -k * 0.05, 0, 0.06), add(W, -k * 0.02, 0.04, 0.03), 0.05, 0.028, 0.035),
      ball(`forearm_${s}`, add(W, k * 0.035, 0.035, -0.01), 0.045, 0.035),
      // leg
      ellip("pelvis", m([0.19, 1.06, -0.33]), [0.19, 0.2, 0.17], 0.07),
      cone(`thigh_${s}`, H, N, 0.24, 0.145, 0.08),
      ellip(`thigh_${s}`, add(lerp3(H, N, 0.45), k * 0.03, 0.01, 0.075), [0.14, 0.22, 0.13], 0.06),
      ellip(`thigh_${s}`, add(lerp3(H, N, 0.4), -k * 0.035, 0, -0.06), [0.13, 0.22, 0.13], 0.06),
      ball(`calf_${s}`, add(N, 0, 0, 0.075), 0.085, 0.035),
      cone(`calf_${s}`, N, A, 0.15, 0.115, 0.05),
      ellip(`calf_${s}`, add(lerp3(N, A, 0.33), k * 0.015, 0, -0.065), [0.14, 0.19, 0.14], 0.05),
      ball(`calf_${s}`, add(A, 0, 0.02, -0.05), 0.085, 0.05),
    );
    // sinew cords
    p.push(
      cone(`forearm_${s}`, add(E, k * 0.08, -0.08, 0.06), add(W, k * 0.02, 0.1, 0.05), 0.022, 0.014, 0.03),
      cone(`thigh_${s}`, add(H, k * 0.15, 0, 0.08), add(N, k * 0.03, 0.04, 0.1), 0.035, 0.025, 0.05),
    );
  }
  // warts and lumps
  for (const w of [[-0.36, 2.12, -0.3], [-0.71, 1.57, 0.14], [0.68, 1.5, 0.13], [0.3, 2.14, -0.28], [-0.82, 0.98, 0.15], [0.5, 0.9, 0.11]] as V3[]) {
    const bone = w[1] > 1.9 ? "spine_02" : Math.abs(w[0]) > 0.75 ? `forearm_${w[0] > 0 ? "L" : "R"}` : w[1] > 1.2 ? `upperarm_${w[0] > 0 ? "L" : "R"}` : `thigh_${w[0] > 0 ? "L" : "R"}`;
    p.push(ball(bone, w, 0.024, 0.02));
  }
  return p;
}

export function handPrims(s: Side): Prim[] {
  const k = sign(s);
  const W = mirror(J.wrist, s);
  const at = (inward: number, y: number, z: number): V3 => [W[0] - k * inward, W[1] + y, W[2] + z];
  const hand = `hand_${s}`;
  const p: Prim[] = [
    cone(hand, at(0, 0.09, 0), at(0, -0.04, 0), 0.07, 0.076, 0.04),
    ellip(hand, at(0, -0.11, 0.0), [0.068, 0.125, 0.135], 0.04),
    ball(hand, at(0.025, -0.09, 0.075), 0.06, 0.04),
    cone(`thumb_${s}1`, at(0.015, -0.07, 0.095), at(0.06, -0.165, 0.165), 0.048, 0.036, 0.025),
    cone(`thumb_${s}2`, at(0.06, -0.165, 0.165), at(0.075, -0.245, 0.188), 0.036, 0.024, 0.015),
  ];
  const zs = [0.102, 0.035, -0.033, -0.1];
  const len = [0.98, 1.08, 1.02, 0.84];
  zs.forEach((z, i) => {
    const y1 = FINGER.base;
    const y2 = y1 - FINGER.l1;
    const y3 = y2 - FINGER.l2;
    const y4 = y3 - 0.06 * len[i];
    p.push(
      cone(hand, at(-0.02, -0.08, z * 0.7), at(-0.012, y1, z), 0.034, 0.036, 0.022),
      cone(`finger_${s}1`, at(0, y1, z), at(0, y2, z * 1.05), 0.033, 0.029, 0.01),
      ball(`finger_${s}2`, at(-0.004, y2, z * 1.05), 0.032, 0.012),
      cone(`finger_${s}2`, at(0, y2, z * 1.05), at(0.004, y3, z * 1.08), 0.028, 0.025, 0.008),
      cone(`finger_${s}3`, at(0.004, y3, z * 1.08), at(0.016, y4, z * 1.1), 0.026, 0.017, 0.008),
    );
  });
  return p;
}

export function footPrims(s: Side): Prim[] {
  const k = sign(s);
  const A = mirror(J.ankle, s);
  const at = (out: number, y: number, z: number): V3 => [A[0] + k * out, y, A[2] + z];
  const foot = `foot_${s}`;
  const toe = `toe_${s}`;
  const p: Prim[] = [
    cone(foot, [A[0], A[1] + 0.1, A[2]], at(0, 0.11, 0.0), 0.096, 0.11, 0.06),
    ball(foot, at(0, 0.09, -0.05), 0.11, 0.07),
    ellip(foot, at(0.015, 0.075, 0.13), [0.17, 0.095, 0.2], 0.08),
    ellip(foot, at(0.02, 0.055, 0.23), [0.19, 0.07, 0.1], 0.05),
  ];
  // five toes, big toe on the inside
  const toes: [number, number, number][] = [[-0.12, 0.43, 0.064], [-0.028, 0.445, 0.049], [0.052, 0.43, 0.045], [0.12, 0.4, 0.042], [0.178, 0.36, 0.039]];
  for (const [x, z, r] of toes) {
    p.push(
      cone(toe, at(x * 0.85, 0.06, 0.26), at(x * 1.08, 0.055, z - 0.04), r * 0.85, r * 0.9, 0.018),
      ball(toe, at(x * 1.1, 0.048, z), r, 0.012),
    );
  }
  return p;
}

/* -------------------------------- head ---------------------------------- */
export const HEAD_O = J.head;
export const hp = (x: number, y: number, z: number): V3 => [x, HEAD_O[1] + y, HEAD_O[2] + z];

export function headPrims(): Prim[] {
  const p: Prim[] = [
    cone("neck", [0, 1.86, 0.34], hp(0, -0.01, 0.02), 0.155, 0.15, 0.06),
    ellip("head", hp(0, 0.055, 0.05), [0.19, 0.165, 0.18], 0.06),
    ellip("head", hp(0, -0.01, 0.13), [0.175, 0.13, 0.12], 0.05),
  ];
  for (const k of [-1, 1]) {
    p.push(
      // heavy brow ridge, angled into a scowl
      cone("head", hp(k * 0.165, 0.085, 0.165), hp(k * 0.025, 0.057, 0.262), 0.04, 0.043, 0.025),
      ball("head", hp(k * 0.14, -0.035, 0.175), 0.06, 0.035),
      ball("head", hp(k * 0.046, -0.042, 0.272), 0.037, 0.018),
      cone("head", hp(k * 0.135, -0.108, 0.17), hp(k * 0.025, -0.088, 0.268), 0.032, 0.033, 0.022),
      cone("head", hp(k * 0.055, -0.035, 0.256), hp(k * 0.125, -0.09, 0.2), 0.012, 0.012, 0.02),
    );
  }
  p.push(
    cone("head", hp(0, 0.04, 0.245), hp(0, -0.032, 0.295), 0.03, 0.05, 0.022),
    ball("head", hp(0, 0.095, 0.21), 0.05, 0.04),
    cone("head", hp(-0.09, 0.132, 0.19), hp(0.09, 0.132, 0.19), 0.02, 0.02, 0.03),
  );
  for (const k of [-1, 1]) {
    p.push(
      ball("head", hp(k * 0.092, 0.018, 0.262), 0.044, 0.014, true),
      ball("head", hp(k * 0.033, -0.062, 0.305), 0.017, 0.008, true),
    );
  }
  // mouth roof cavity
  p.push(ellip("head", hp(0, -0.155, 0.17), [0.14, 0.05, 0.14], 0.02, true));
  return p;
}

export function jawPrims(): Prim[] {
  const p: Prim[] = [
    ellip("jaw", hp(0, -0.182, 0.13), [0.17, 0.07, 0.14], 0.04),
    ellip("jaw", hp(0, -0.198, 0.245), [0.125, 0.062, 0.078], 0.035),
  ];
  for (const k of [-1, 1]) {
    p.push(
      cone("jaw", hp(k * 0.16, -0.075, 0.075), hp(k * 0.145, -0.17, 0.17), 0.05, 0.055, 0.04),
      cone("jaw", hp(k * 0.125, -0.155, 0.235), hp(0, -0.152, 0.312), 0.027, 0.028, 0.018),
    );
  }
  p.push(ellip("jaw", hp(0, -0.125, 0.19), [0.105, 0.045, 0.1], 0.02, true));
  return p;
}
