/**
 * Hand-keyframed clips for the Brasstalon skeleton, baked to THREE.AnimationClip.
 * Conventions: character faces +Z, his left is +X. For a limb hanging down,
 * negative X rotation swings it forward and positive Z swings it toward +X.
 */
import * as THREE from "three";
import type { Rig } from "./rig";

export type ClipName = "idle" | "walk" | "talk" | "punch" | "kick" | "spin";

type V3 = [number, number, number];
/** Bone eulers, plus: air = hop height, yaw = whole-body turn, lunge = forward shift. */
type Pose = { [bone: string]: V3 | number | undefined };

const BASE: Record<string, V3> = {
  hips: [0, 0, 0],
  spine: [-0.04, 0, 0],
  chest: [-0.13, 0, 0],
  neck: [0.04, 0, 0],
  head: [0.1, 0, 0],
  jaw: [0, 0, 0],
  comb: [0, 0, 0],
  tail: [0, 0, 0],
  armL: [0.12, 0, 0.3],
  foreL: [-0.4, 0, -0.06],
  handL: [0, 0, 0],
  armR: [0.12, 0, -0.3],
  foreR: [-0.4, 0, 0.06],
  handR: [0, 0, 0],
  thighL: [-0.16, 0, 0.06],
  shinL: [0.32, 0, 0],
  footL: [-0.16, 0, -0.06],
  thighR: [-0.16, 0, -0.06],
  shinR: [0.32, 0, 0],
  footR: [-0.16, 0, 0.06],
};

const GUARD: Pose = {
  armL: [-0.55, 0, 0.32],
  foreL: [-1.85, 0, -0.25],
  armR: [-0.45, 0, -0.32],
  foreR: [-1.95, 0, 0.25],
  thighL: [-0.48, 0, 0.14],
  shinL: [0.66, 0, 0],
  footL: [-0.18, 0, -0.14],
  thighR: [0.05, 0, -0.17],
  shinR: [0.5, 0, 0],
  footR: [-0.55, 0, 0.17],
  chest: [0.02, -0.12, 0],
  head: [0.1, 0.1, 0],
};

type Ease = "smooth" | "in" | "out";
type Key = [time: number, pose: Pose, ease?: Ease];

const EASE: Record<Ease, (x: number) => number> = {
  smooth: (x) => x * x * (3 - 2 * x),
  in: (x) => x * x * x,
  out: (x) => 1 - (1 - x) ** 3,
};

const value = (p: Pose, k: string): number => (p[k] as number | undefined) ?? 0;
const vec = (p: Pose, k: string): V3 => (p[k] as V3 | undefined) ?? BASE[k];

function fromKeys(keys: Key[]) {
  return (t: number): Pose => {
    let i = 1;
    while (i < keys.length - 1 && keys[i][0] < t) i++;
    const [t0, a] = keys[i - 1];
    const [t1, b, ease = "smooth"] = keys[i];
    const x = EASE[ease](THREE.MathUtils.clamp((t - t0) / (t1 - t0), 0, 1));
    const out: Pose = {};
    for (const k of Object.keys(BASE)) {
      const va = vec(a, k);
      const vb = vec(b, k);
      out[k] = [0, 1, 2].map((j) => va[j] + (vb[j] - va[j]) * x) as V3;
    }
    for (const k of ["air", "yaw", "lunge"]) out[k] = value(a, k) + (value(b, k) - value(a, k)) * x;
    return out;
  };
}

/* -------------------------------- Looping ---------------------------------- */

const TAU = Math.PI * 2;

function idle(t: number): Pose {
  const w = (t / 3.2) * TAU;
  const breath = Math.sin(w);
  const bob = Math.max(0, Math.sin(w * 2)) ** 3;
  return {
    spine: [-0.04 - breath * 0.015, 0, 0],
    chest: [-0.15 - breath * 0.04, 0, 0],
    neck: [0.04 + bob * 0.12, 0, 0],
    head: [0.11 - bob * 0.09 + breath * 0.02, Math.sin(w) * 0.12, 0],
    comb: [Math.sin(w * 2 - 1) * 0.03, 0, 0],
    tail: [Math.sin(w - 0.8) * 0.06, Math.sin(w) * 0.05, 0],
    armL: [0.12, 0, 0.3 + breath * 0.035],
    armR: [0.12, 0, -0.3 - breath * 0.035],
  };
}

function walk(t: number): Pose {
  const p = (t / 1.15) * TAU;
  const leg = (phase: number, s: number) => {
    const thigh = -0.18 - Math.sin(phase) * 0.55;
    const shin = 0.28 + Math.max(0, Math.cos(phase)) ** 1.5 * 1.05;
    const toeDrop = Math.max(0, Math.cos(phase)) * 0.25;
    return { thigh: [thigh, 0, s * 0.03] as V3, shin: [shin, 0, 0] as V3, foot: [-thigh - shin + toeDrop, 0, -s * 0.03] as V3 };
  };
  const L = leg(p, 1);
  const R = leg(p + Math.PI, -1);
  return {
    thighL: L.thigh,
    shinL: L.shin,
    footL: L.foot,
    thighR: R.thigh,
    shinR: R.shin,
    footR: R.foot,
    hips: [0, Math.sin(p) * 0.1, Math.cos(p) * 0.055],
    spine: [-0.04, -Math.sin(p) * 0.08, -Math.cos(p) * 0.03],
    chest: [-0.2, -Math.sin(p) * 0.08, 0],
    neck: [0.06 + Math.sin(p * 2) * 0.17, 0, 0],
    head: [0.08 - Math.sin(p * 2) * 0.17, 0, 0],
    armL: [0.1 + Math.sin(p) * 0.5, 0, 0.36],
    armR: [0.1 - Math.sin(p) * 0.5, 0, -0.36],
    foreL: [-0.6, 0, 0],
    foreR: [-0.6, 0, 0],
    tail: [Math.sin(p * 2) * 0.08, Math.sin(p) * 0.2, 0],
    comb: [Math.sin(p * 2 - 1) * 0.06, 0, 0],
  };
}

function talk(t: number): Pose {
  const w = (t / 3) * TAU;
  const flap = Math.sin(w * 4);
  const chatter = Math.abs(Math.sin(w * 7)) * (Math.sin(w * 2) > -0.6 ? 1 : 0.1);
  return {
    jaw: [chatter * 0.5, 0, 0],
    head: [0.05 + Math.sin(w * 3) * 0.1, Math.sin(w) * 0.25, Math.sin(w * 2) * 0.09],
    neck: [0.03 + Math.sin(w * 2) * 0.05, 0, 0],
    chest: [-0.16, Math.sin(w) * 0.14, 0],
    armR: [-0.75 + Math.sin(w * 2) * 0.25, 0, -0.72 - flap * 0.18],
    foreR: [-1.15 + flap * 0.35, 0, -0.1],
    handR: [flap * 0.3, 0, -0.2],
    armL: [-0.18 - Math.sin(w * 2) * 0.2, 0, 0.62 + Math.sin(w * 2) * 0.25],
    foreL: [-0.95 - Math.sin(w * 4 + 1) * 0.2, 0, 0.1],
    tail: [0, Math.sin(w * 2) * 0.1, 0],
  };
}

/* --------------------------------- Combat ---------------------------------- */

const punchKeys: Key[] = [
  [0, {}],
  [0.2, GUARD, "out"],
  [0.44, {
    ...GUARD,
    spine: [0, -0.38, 0],
    chest: [-0.05, -0.42, 0],
    head: [0.1, 0.65, 0],
    armR: [0.55, 0, -0.5],
    foreR: [-2.15, 0, 0.1],
    lunge: -0.08,
  }],
  [0.57, {
    ...GUARD,
    hips: [0, 0.2, 0],
    spine: [0.1, 0.38, 0],
    chest: [0.14, 0.45, 0],
    neck: [0.04, -0.3, 0],
    head: [-0.05, -0.55, 0],
    armR: [-1.7, 0, 0.1],
    foreR: [-0.04, 0, 0],
    armL: [0.2, 0, 0.42],
    foreL: [-2.1, 0, -0.2],
    thighL: [-0.78, -0.2, 0.14],
    shinL: [0.85, 0, 0],
    footL: [-0.07, 0, -0.14],
    thighR: [0.38, -0.2, -0.16],
    shinR: [0.28, 0, 0],
    footR: [-0.66, 0, 0.16],
    tail: [0.2, -0.4, 0],
    lunge: 0.48,
  }, "in"],
  [0.75, {
    ...GUARD,
    spine: [0.1, 0.42, 0],
    chest: [0.15, 0.48, 0],
    head: [-0.05, -0.8, 0],
    armR: [-1.74, 0, 0.12],
    foreR: [0, 0, 0],
    thighL: [-0.78, -0.2, 0.14],
    shinL: [0.85, 0, 0],
    footL: [-0.07, 0, -0.14],
    lunge: 0.5,
  }, "out"],
  [1.0, GUARD],
  [1.35, {}],
];

/** Right-leg front snap kick: chamber, extend, re-chamber. */
const CHAMBER: Pose = {
  ...GUARD,
  spine: [-0.1, 0, 0],
  chest: [-0.1, 0, 0],
  thighR: [-1.7, 0, -0.1],
  shinR: [2.05, 0, 0],
  footR: [0.1, 0, 0],
  thighL: [-0.1, 0, 0.08],
  shinL: [0.3, 0, 0],
  footL: [-0.2, 0, -0.08],
};
const SNAP: Pose = {
  ...CHAMBER,
  hips: [-0.22, 0, 0],
  spine: [-0.2, 0, 0],
  chest: [-0.2, 0, 0],
  neck: [0.25, 0, 0],
  head: [0.3, 0, 0],
  armL: [-0.3, 0, 0.95],
  armR: [0.55, 0, -0.95],
  foreL: [-1.1, 0, 0],
  foreR: [-0.7, 0, 0],
  thighR: [-1.82, 0, -0.04],
  shinR: [0.05, 0, 0],
  footR: [0.35, 0, 0],
  thighL: [0.18, 0, 0.08],
  shinL: [0.22, 0, 0],
  footL: [-0.18, 0, -0.08],
  tail: [0.45, 0, 0],
  lunge: 0.12,
};

const kickKeys: Key[] = [
  [0, {}],
  [0.18, GUARD, "out"],
  [0.4, CHAMBER],
  [0.54, SNAP, "in"],
  [0.74, { ...SNAP, thighR: [-1.88, 0, -0.04] }, "out"],
  [0.95, CHAMBER],
  [1.18, GUARD],
  [1.5, {}],
];

/** 360° tornado kick with the right leg extended out to the side. */
const CROUCH: Pose = {
  ...GUARD,
  spine: [0.14, -0.35, 0],
  chest: [0.1, -0.35, 0],
  head: [0.05, 0.55, 0],
  thighL: [-0.95, 0, 0.14],
  shinL: [1.45, 0, 0],
  footL: [-0.5, 0, -0.14],
  thighR: [-0.8, 0, -0.18],
  shinR: [1.35, 0, 0],
  footR: [-0.55, 0, 0.18],
};
const FLYING: Pose = {
  spine: [0, 0.1, 0.14],
  chest: [-0.05, 0.15, 0.16],
  head: [0.05, 0, -0.2],
  armL: [-0.2, 0, 1.3],
  foreL: [-0.5, 0, 0],
  armR: [0.3, 0, -0.85],
  foreR: [-0.9, 0, 0],
  thighR: [-0.25, 0, -1.65],
  shinR: [0.08, 0, 0],
  footR: [0.2, 0, -0.2],
  thighL: [-0.7, 0, 0.12],
  shinL: [1.6, 0, 0],
  footL: [0, 0, 0],
  tail: [0.3, -0.5, 0],
};

const spinKeys: Key[] = [
  [0, {}],
  [0.3, { ...CROUCH, yaw: -0.45 }],
  [0.52, { ...CHAMBER, thighR: [-1.2, 0, -0.9], armL: [-0.3, 0, 1], yaw: 0.6, air: 0.22 }, "in"],
  [0.72, { ...FLYING, yaw: 1.9, air: 0.46 }, "out"],
  [0.98, { ...FLYING, yaw: 4.2, air: 0.44 }, "smooth"],
  [1.2, { ...CHAMBER, thighR: [-1.1, 0, -0.6], yaw: 5.6, air: 0.16 }],
  [1.42, { ...CROUCH, spine: [0.16, 0, 0], chest: [0.1, 0, 0], head: [0.05, 0, 0], yaw: TAU }, "out"],
  [1.65, { ...GUARD, yaw: TAU }],
  [1.95, { yaw: TAU }],
];

export const CLIPS: Record<
  ClipName,
  { duration: number; pose: (t: number) => Pose; hit?: { at: number; bone: string } }
> = {
  idle: { duration: 3.2, pose: idle },
  walk: { duration: 1.15, pose: walk },
  talk: { duration: 3, pose: talk },
  punch: { duration: 1.35, pose: fromKeys(punchKeys), hit: { at: 0.57, bone: "handR" } },
  kick: { duration: 1.5, pose: fromKeys(kickKeys), hit: { at: 0.55, bone: "footR" } },
  spin: { duration: 1.95, pose: fromKeys(spinKeys), hit: { at: 0.8, bone: "footR" } },
};

/* ---------------------------------- Baking --------------------------------- */

/**
 * Samples each pose function at 60 fps. Every clip animates every bone so that
 * cross-fades are clean. The body height is solved so the lowest foot touches y=0.
 */
export function bakeClips(rig: Rig): Record<ClipName, THREE.AnimationClip> {
  const { root, bones } = rig;
  const soles = [new THREE.Vector3(0, -0.1, -0.1), new THREE.Vector3(0, -0.1, 0.27)];
  const point = new THREE.Vector3();
  const euler = new THREE.Euler();
  const result = {} as Record<ClipName, THREE.AnimationClip>;

  for (const name of Object.keys(CLIPS) as ClipName[]) {
    const { duration, pose } = CLIPS[name];
    const frames = Math.round(duration * 60);
    const times: number[] = [];
    const quats: Record<string, number[]> = {};
    const body: number[] = [];
    const bodyQuat: number[] = [];

    for (let f = 0; f <= frames; f++) {
      const t = (f / frames) * duration;
      const p = pose(t);
      times.push(t);
      for (const k of Object.keys(BASE)) {
        bones[k].quaternion.setFromEuler(euler.set(...vec(p, k)));
        bones[k].quaternion.toArray((quats[k] ??= []), f * 4);
      }
      bones.body.position.set(0, 0, value(p, "lunge"));
      bones.body.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), value(p, "yaw"));
      root.updateMatrixWorld(true);
      let min = Infinity;
      for (const foot of [bones.footL, bones.footR]) {
        for (const s of soles) min = Math.min(min, point.copy(s).applyMatrix4(foot.matrixWorld).y);
      }
      body.push(0, value(p, "air") - min, value(p, "lunge"));
      bones.body.quaternion.toArray(bodyQuat, f * 4);
    }

    const tracks: THREE.KeyframeTrack[] = Object.entries(quats).map(
      ([k, v]) => new THREE.QuaternionKeyframeTrack(`${k}.quaternion`, times, v),
    );
    tracks.push(
      new THREE.VectorKeyframeTrack("body.position", times, body),
      new THREE.QuaternionKeyframeTrack("body.quaternion", times, bodyQuat),
    );
    result[name] = new THREE.AnimationClip(name, duration, tracks);
  }

  // Leave the rig in its neutral pose.
  for (const b of Object.values(bones)) b.quaternion.identity();
  bones.body.position.set(0, 0, 0);
  return result;
}
