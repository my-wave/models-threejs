import * as THREE from "three";
import { ANIMATED_BONES, mirrorPose, solvePose, type Pose } from "./PoseSolver";
import { itemInfo, type ItemId } from "./WeaponFactory";
import type { Vec3 } from "./skeleton";

export interface Loadout {
  right: ItemId | null;
  left: ItemId | null;
}

export type ClipEvent = "release" | "drawStart" | "grab";

export interface ClipInfo {
  events: { t: number; type: ClipEvent }[];
  loop: boolean;
  /** ground speed for locomotion, m/s */
  speed?: number;
  /** total yaw applied by a turn clip */
  turn?: number;
  /** clip ends in a pose that must be held (knockdown) */
  hold?: boolean;
  mirrored?: boolean;
}

export const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Direction = (typeof DIRECTIONS)[number];
/** Heading (yaw) for each compass point; S faces the default camera. */
export const HEADING: Record<Direction, number> = {
  S: 0,
  SE: Math.PI / 4,
  E: Math.PI / 2,
  NE: (3 * Math.PI) / 4,
  N: Math.PI,
  NW: (-3 * Math.PI) / 4,
  W: -Math.PI / 2,
  SW: -Math.PI / 4,
};

export const CLIP_GROUPS: { title: string; clips: string[] }[] = [
  { title: "Locomotion", clips: ["idle", "walk", "run"] },
  { title: "Facing (8-way)", clips: DIRECTIONS.map((d) => `turn_${d}`) },
  {
    title: "Attacks & actions",
    clips: [
      "hit_left_weapon", "hit_right_weapon", "hit_shield", "shield_bash", "shoot_bow", "reload_bow",
      "shoot_crossbow", "reload_crossbow", "throw_axe", "throw_javelin", "blind_sand", "disarm",
      "impale", "trip", "drop_left", "drop_right",
    ],
  },
  {
    title: "Targeted attacks",
    clips: ["head", "left_arm", "right_arm", "chest", "abdomen", "left_leg", "right_leg"].map((p) => `attack_${p}`),
  },
  { title: "Defense & parries", clips: ["parry_left", "parry_right", "parry_shield", "parry_bow"] },
  {
    title: "Damage & knockback",
    clips: [
      ...["head", "left_arm", "right_arm", "chest", "abdomen", "left_leg", "right_leg"].map((p) => `hit_react_${p}`),
      "knockback_fall",
      "arise",
    ],
  },
];
export const ALL_CLIPS = CLIP_GROUPS.flatMap((g) => g.clips);

type Partial_ = Partial<Pose>;
interface Key extends Partial_ {
  t: number;
}

const add = (a: Vec3, x = 0, y = 0, z = 0): Vec3 => [a[0] + x, a[1] + y, a[2] + z];
const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/* ---------------------------------- stances ---------------------------------- */
export function stance(load: Loadout): Pose {
  const pose: Pose = {
    root: [0, 0, 0],
    rootR: [0, 0, 0],
    hips: [0, -0.016, 0],
    hipsR: [0, 0, 0],
    spine: [0.015, 0, 0],
    chest: [-0.02, 0, 0],
    neck: [0.02, 0, 0],
    head: [0, 0, 0],
    rp: [-0.278, 0.855, 0.05],
    rd: [0, -0.04, 1],
    re: [0, -1, 0],
    rpole: [-0.35, 0, -1],
    rw: 0,
    lp: [0.278, 0.855, 0.05],
    ld: [0, -0.04, 1],
    le: [0, -1, 0],
    lpole: [0.35, 0, -1],
    lw: 0,
    fr: [-0.14, 0.095, -0.005],
    frR: [0, -0.17, 0],
    fl: [0.14, 0.095, -0.005],
    flR: [0, 0.17, 0],
    lock: 0,
    off: 0,
  };

  const held = (s: -1 | 1): Partial_ => {
    const p: Vec3 = [0.292 * s, 0.9, 0.1];
    const d: Vec3 = [0.42 * s, -0.83, 0.36];
    const e: Vec3 = [0.9 * s, 0.44, 0];
    return s < 0 ? { rp: p, rd: d, re: e } : { lp: p, ld: d, le: e };
  };

  const r = load.right ? itemInfo(load.right) : null;
  const l = load.left ? itemInfo(load.left) : null;

  if (r) {
    switch (r.cls) {
      case "onehand":
        Object.assign(pose, held(-1));
        break;
      case "sling":
        Object.assign(pose, { rp: [-0.29, 0.93, 0.11], rd: [0, 0.1, 1], re: [0, -1, 0] });
        break;
      case "javelin":
        Object.assign(pose, { rp: [-0.31, 1.0, 0.13], rd: [-0.03, 1, 0.14], re: [0, -0.1, 1] });
        break;
      case "twohand":
        Object.assign(pose, {
          rp: [-0.14, 1.16, 0.24],
          rd: [-0.48, 0.82, 0.22],
          re: [0.1, -0.2, 1],
          rpole: [-1, -0.4, -0.3],
          lpole: [0.8, -0.7, -0.2],
          lock: 1,
          off: r.off,
        });
        break;
      case "polearm":
        Object.assign(pose, {
          rp: [-0.2, 1.0, 0.14],
          rd: [0.34, 0.9, 0.24],
          re: [0, -0.3, 1],
          rpole: [-1, -0.3, -0.5],
          lpole: [1, -0.5, -0.3],
          lock: 1,
          off: r.off,
        });
        break;
      case "crossbow":
        Object.assign(pose, {
          rp: [-0.17, 1.04, 0.17],
          rd: [0.4, 0.22, 0.88],
          re: [0, -1, 0.2],
          rpole: [-0.7, -0.3, -0.7],
          lpole: [0.8, -0.8, 0],
          lock: 1,
          off: r.off,
        });
        break;
    }
  }
  if (l) {
    switch (l.cls) {
      case "shield":
        Object.assign(pose, { lp: [0.19, 1.13, 0.25], ld: [-0.03, 1, 0.04], le: [0.22, 0, 1], lpole: [1, -0.5, -0.4] });
        break;
      case "bow":
        Object.assign(pose, { lp: [0.3, 0.92, 0.12], ld: [0.12, 0.5, 0.86], le: [0, -0.86, 0.5] });
        break;
      case "sling":
        Object.assign(pose, { lp: [0.29, 0.93, 0.11], ld: [0, 0.1, 1], le: [0, -1, 0] });
        break;
      default:
        Object.assign(pose, held(1));
    }
  }
  return pose;
}

/* ------------------------------- interpolation ------------------------------- */
const flatten = (p: Pose) => Object.values(p).flat() as number[];
function unflatten(template: Pose, data: number[]): Pose {
  let i = 0;
  const out: Record<string, number | number[]> = {};
  for (const [k, v] of Object.entries(template)) out[k] = Array.isArray(v) ? [data[i++], data[i++], data[i++]] : data[i++];
  return out as unknown as Pose;
}

/** Non-uniform Catmull-Rom through pose keys; repeated values stay perfectly still. */
function keyed(base: Pose, keys: Key[]) {
  const times = keys.map((k) => k.t);
  const values = keys.map(({ t: _t, ...rest }) => flatten({ ...base, ...rest }));
  return (t: number): Pose => {
    let i = 0;
    while (i < keys.length - 2 && t > times[i + 1]) i++;
    const h = times[i + 1] - times[i];
    const u = Math.min(1, Math.max(0, (t - times[i]) / h));
    const u2 = u * u;
    const u3 = u2 * u;
    const out = values[i].map((p1, c) => {
      const p2 = values[i + 1][c];
      const tangent = (j: number) => {
        if (j <= 0 || j >= keys.length - 1) return 0;
        const a = values[j][c] - values[j - 1][c];
        const b = values[j + 1][c] - values[j][c];
        if (a * b <= 0) return 0; // no overshoot at extremes or holds
        return (values[j + 1][c] - values[j - 1][c]) / (times[j + 1] - times[j - 1]);
      };
      return (
        (2 * u3 - 3 * u2 + 1) * p1 +
        (u3 - 2 * u2 + u) * h * tangent(i) +
        (-2 * u3 + 3 * u2) * p2 +
        (u3 - u2) * h * tangent(i + 1)
      );
    });
    return unflatten(base, out);
  };
}

interface Built {
  duration: number;
  sample: (t: number) => Pose;
  info: ClipInfo;
}

const once = (duration: number, base: Pose, keys: Key[], events: ClipInfo["events"] = []): Built => ({
  duration,
  sample: keyed(base, [{ t: 0 }, ...keys, { t: duration }]),
  info: { loop: false, events },
});

/* ------------------------------- choreography -------------------------------- */
interface Swing {
  p: Vec3;
  d: Vec3;
  e?: Vec3;
  body?: Partial_;
}

/** Three-beat strike (wind-up, impact, follow-through) for the right hand. */
function strike(base: Pose, duration: number, wind: Swing, hit: Swing, follow: Swing, mid?: Swing): Built {
  const travel: Vec3 = [follow.p[0] - wind.p[0], follow.p[1] - wind.p[1], follow.p[2] - wind.p[2]];
  const two = base.lock > 0;
  const fit = (p: Vec3): Vec3 => (two ? [p[0] * 0.55 - 0.04, p[1] - 0.04, p[2] * 0.72 + 0.04] : p);
  const key = (t: number, s: Swing): Key => ({
    t,
    rp: fit(s.p),
    rd: s.d,
    re: s.e ?? travel,
    ...s.body,
  });
  const keys: Key[] = [key(duration * 0.28, wind), key(duration * 0.36, wind)];
  if (mid) keys.push(key(duration * 0.44, mid));
  keys.push(key(duration * 0.52, hit), key(duration * 0.66, follow), key(duration * 0.74, follow));
  return once(duration, base, keys, [{ t: duration * 0.52, type: "release" }]);
}

export class AnimationBuilder {
  private cache = new Map<string, THREE.AnimationClip>();

  /**
   * Build (or fetch) a clip for the given loadout.
   * `mirror` plays the choreography left-handed; `delta` is the yaw for turn clips.
   */
  build(name: string, load: Loadout, opts: { mirror?: boolean; delta?: number } = {}): THREE.AnimationClip {
    const mirror = !!opts.mirror;
    const key = `${name}|${load.right}|${load.left}|${mirror}|${opts.delta?.toFixed(3) ?? ""}`;
    let clip = this.cache.get(key);
    if (clip) return clip;

    const source: Loadout = mirror ? { right: load.left, left: load.right } : load;
    let chosen = name;
    if (mirror) {
      const swap: Record<string, string> = {
        parry_left: "parry_right",
        parry_right: "parry_left",
        attack_left_arm: "attack_right_arm",
        attack_right_arm: "attack_left_arm",
        attack_left_leg: "attack_right_leg",
        attack_right_leg: "attack_left_leg",
      };
      chosen = swap[name] ?? name;
    }
    const built = this.choreograph(chosen, source, opts.delta);
    const sample = mirror ? (t: number) => mirrorPose(built.sample(t)) : built.sample;
    clip = this.bake(name, built.duration, sample);
    clip.userData = { ...built.info, mirrored: mirror } satisfies ClipInfo;
    this.cache.set(key, clip);
    return clip;
  }

  /** Every named clip for one loadout (turns are relative to a south-facing start). */
  buildAll(load: Loadout) {
    return ALL_CLIPS.map((n) => this.build(n, load));
  }

  private bake(name: string, duration: number, sample: (t: number) => Pose) {
    const frames = Math.max(2, Math.ceil(duration * 30) + 1);
    const times = new Float32Array(frames);
    const quat: Record<string, Float32Array> = {};
    for (const b of ANIMATED_BONES) quat[b] = new Float32Array(frames * 4);
    const rootPos = new Float32Array(frames * 3);
    const hipsPos = new Float32Array(frames * 3);
    const prev: Record<string, THREE.Quaternion> = {};

    for (let f = 0; f < frames; f++) {
      const t = (f / (frames - 1)) * duration;
      times[f] = t;
      const solved = solvePose(sample(t));
      solved.rootPos.toArray(rootPos, f * 3);
      solved.hipsPos.toArray(hipsPos, f * 3);
      for (const b of ANIMATED_BONES) {
        const q = solved.quats[b];
        // keep neighbouring keys in the same hemisphere
        if (prev[b] && prev[b].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        prev[b] = q;
        q.toArray(quat[b], f * 4);
      }
    }
    const tracks: THREE.KeyframeTrack[] = ANIMATED_BONES.map(
      (b) => new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times as unknown as number[], quat[b] as unknown as number[]),
    );
    tracks.push(
      new THREE.VectorKeyframeTrack("Root.position", times as unknown as number[], rootPos as unknown as number[]),
      new THREE.VectorKeyframeTrack("Hips.position", times as unknown as number[], hipsPos as unknown as number[]),
    );
    return new THREE.AnimationClip(name, duration, tracks);
  }

  private choreograph(name: string, load: Loadout, delta?: number): Built {
    const B = stance(load);
    const two = B.lock > 0;
    const shield = load.left === "shield_heater";
    const freeLeft: Vec3 = shield || two ? B.lp : [0.33, 1.08, 0.14];

    if (name.startsWith("turn_")) return this.turn(B, delta ?? HEADING[name.slice(5) as Direction]);

    switch (name) {
      case "idle":
        return {
          duration: 4,
          info: { loop: true, events: [] },
          sample: (t) => {
            const w = (t / 4) * Math.PI * 2;
            const br = Math.sin(w * 2);
            const sway = Math.sin(w);
            return {
              ...B,
              hips: add(B.hips, sway * 0.007, -0.002 * (1 - br), 0),
              spine: add(B.spine, br * 0.008),
              chest: add(B.chest, -br * 0.018, 0, sway * 0.008),
              head: add(B.head, br * 0.008, Math.sin(w) * 0.06, -sway * 0.01),
              rp: add(B.rp, -br * 0.004, br * 0.006, 0),
              lp: add(B.lp, br * 0.004, br * 0.006, 0),
            };
          },
        };
      case "walk":
        return this.gait(B, load, { duration: 1.08, stanceFrac: 0.6, stride: 0.25, lift: 0.085, run: false });
      case "run":
        return this.gait(B, load, { duration: 0.68, stanceFrac: 0.38, stride: 0.31, lift: 0.22, run: true });

      /* ------------------------------ strikes -------------------------------- */
      case "hit_right_weapon":
      case "hit_left_weapon":
        return strike(
          B,
          1.1,
          {
            p: [-0.4, 1.58, -0.02],
            d: [-0.3, 0.6, -0.74],
            body: { chest: [-0.05, -0.45, 0], spine: [0, -0.2, 0], hips: [0, -0.03, -0.05], head: [0, 0.4, 0], lp: freeLeft },
          },
          {
            p: [-0.13, 1.35, 0.48],
            d: [0.05, 0.15, 1],
            body: { chest: [0.12, 0.2, 0], spine: [0.08, 0.1, 0], hips: [0, -0.08, 0.08], fl: add(B.fl, 0.02, 0, 0.2), lp: freeLeft },
          },
          {
            p: [0.14, 0.98, 0.3],
            d: [0.78, -0.5, 0.38],
            body: { chest: [0.18, 0.5, 0], spine: [0.1, 0.2, 0], hips: [0, -0.09, 0.09], fl: add(B.fl, 0.02, 0, 0.2), head: [0, -0.4, 0] },
          },
        );
      case "hit_shield":
        return strike(
          B,
          1.25,
          { p: [-0.24, 1.82, -0.05], d: [-0.05, 0.2, -1], body: { chest: [-0.2, -0.2, 0], hips: [0, -0.02, -0.06], lp: freeLeft } },
          {
            p: [-0.1, 1.3, 0.5],
            d: [0.1, -0.1, 1],
            e: [0, -1, 0],
            body: { chest: [0.25, 0.1, 0], spine: [0.15, 0, 0], hips: [0, -0.14, 0.14], fl: add(B.fl, 0.02, 0, 0.28) },
          },
          {
            p: [-0.08, 1.02, 0.42],
            d: [0.2, -0.65, 0.72],
            e: [0, -1, -0.5],
            body: { chest: [0.3, 0.15, 0], spine: [0.18, 0, 0], hips: [0, -0.16, 0.14], fl: add(B.fl, 0.02, 0, 0.28) },
          },
          { p: [-0.22, 1.72, 0.26], d: [0, 1, 0.1], e: [0, 0, 1] },
        );
      case "shield_bash": {
        const guard: Key = { t: 0.3, lp: [0.14, 1.22, 0.14], ld: [0, 1, 0], le: [0, 0, 1], chest: [0, 0.45, 0], hips: [0, -0.09, -0.08], head: [0, -0.35, 0] };
        const bash: Key = {
          t: 0.5, lp: [-0.02, 1.3, 0.55], ld: [-0.08, 1, 0], le: [-0.2, 0, 1], chest: [0.18, -0.4, 0], spine: [0.15, -0.15, 0],
          hips: [0, -0.12, 0.2], fl: add(B.fl, 0, 0, 0.34), head: [-0.1, 0.45, 0], rp: two ? B.rp : [-0.38, 1.05, -0.12],
        };
        return once(1.0, B, [guard, bash, { ...bash, t: 0.68 }], [{ t: 0.5, type: "release" }]);
      }
      case "shoot_bow": {
        const body: Partial_ = {
          chest: [0, -0.7, 0], spine: [0, -0.25, 0], hips: [0, -0.04, 0], hipsR: [0, -0.35, 0], neck: [0, 0.45, 0], head: [0.03, 0.82, 0],
          fl: [0.05, 0.095, 0.2], flR: [0, -0.1, 0], fr: [-0.16, 0.095, -0.17], frR: [0, -1.1, 0],
        };
        const aim: Partial_ = {
          ...body,
          lp: [0.02, 1.47, 0.53], lw: 1, ld: [0.14, 0.99, 0], le: [0, 0, 1], lpole: [1, -0.4, 0],
          rw: 1, rd: [0, -0.2, 1], re: [1, 0, 0], rpole: [-1, 0.3, -0.4],
        };
        return once(
          2.3,
          B,
          [
            { t: 0.45, ...aim, rp: [-0.015, 1.47, 0.37] },
            { t: 0.6, ...aim, rp: [-0.015, 1.47, 0.37] },
            { t: 1.15, ...aim, rp: [-0.09, 1.54, 0.02] },
            { t: 1.55, ...aim, rp: [-0.09, 1.54, 0.015] },
            { t: 1.66, ...aim, rp: [-0.19, 1.54, -0.1] },
            { t: 1.95, ...aim, rp: [-0.21, 1.5, -0.1] },
          ],
          [
            { t: 0.58, type: "drawStart" },
            { t: 1.56, type: "release" },
          ],
        );
      }
      case "reload_bow": {
        const bowUp: Partial_ = { lp: [0.16, 1.2, 0.36], ld: [0.55, 0.75, 0.35], le: [-0.3, -0.1, 1], lpole: [1, -0.6, -0.2] };
        const quiver: Partial_ = {
          rp: [-0.22, 1.62, -0.1], rd: [0.1, -0.7, 0.7], re: [0, 0, 1], rpole: [-0.8, 0.3, 0.6], head: [0.05, -0.25, 0], chest: [0, -0.15, 0],
        };
        const nock: Partial_ = { rp: [0.02, 1.2, 0.3], rd: [0.4, -0.1, 0.9], re: [0, -1, 0], rpole: [-1, -0.3, -0.4], head: [0.3, 0.2, 0] };
        return once(
          1.8,
          B,
          [
            { t: 0.45, ...bowUp, ...quiver },
            { t: 0.62, ...bowUp, ...quiver, rp: [-0.21, 1.66, -0.11] },
            { t: 1.1, ...bowUp, ...nock },
            { t: 1.4, ...bowUp, ...nock },
          ],
          [
            { t: 0.55, type: "grab" },
            { t: 1.2, type: "drawStart" },
          ],
        );
      }
      case "shoot_crossbow": {
        const aim: Partial_ = {
          rp: [-0.09, 1.38, 0.17], rw: 1, rd: [0.015, 0, 1], re: [0, -1, 0], rpole: [-1, -0.6, -0.2], lpole: [0.5, -1, 0],
          chest: [0.03, -0.28, 0], hips: [0, -0.04, 0], hipsR: [0, -0.3, 0], head: [0.14, 0.18, -0.12], neck: [0.05, 0.1, 0],
          fl: [0.1, 0.095, 0.18], fr: [-0.17, 0.095, -0.15], frR: [0, -0.8, 0], lock: 1,
        };
        const kick: Partial_ = { ...aim, rp: [-0.1, 1.42, 0.11], rd: [0.02, 0.2, 1], chest: [-0.09, -0.3, 0] };
        return once(
          1.6,
          B,
          [{ t: 0.45, ...aim }, { t: 0.95, ...aim }, { t: 1.03, ...kick }, { t: 1.3, ...aim }],
          [{ t: 0.96, type: "release" }],
        );
      }
      case "reload_crossbow": {
        const down: Partial_ = {
          rp: [-0.04, 0.8, 0.3], rw: 1, rd: [0, -1, 0.06], re: [0, 0, -1], hips: [0, -0.14, -0.08], spine: [0.42, 0, 0],
          chest: [0.3, 0, 0], head: [0.1, 0, 0], lock: 0, fl: [0.11, 0.095, 0.2], rpole: [-1, 0, -0.4],
        };
        const grabString: Partial_ = { ...down, lp: [0.03, 0.66, 0.34], lw: 1, ld: [1, 0, 0], le: [0, -1, 0] };
        const pull: Partial_ = { ...down, lp: [0.03, 0.91, 0.3], lw: 1, ld: [1, 0, 0], le: [0, -1, 0], spine: [0.25, 0, 0], chest: [0.18, 0, 0] };
        return once(
          2.0,
          B,
          [{ t: 0.5, ...down }, { t: 0.8, ...grabString }, { t: 1.25, ...pull }, { t: 1.45, ...pull }],
          [{ t: 1.25, type: "drawStart" }],
        );
      }
      case "throw_axe":
        return once(
          1.35,
          B,
          [
            {
              t: 0.4, rp: [-0.27, 1.82, -0.14], rd: [0, 0.35, -0.94], re: [0, 1, 0.3], rpole: [-1, 0, 0.4], lp: [0.2, 1.35, 0.42],
              chest: [-0.22, -0.25, 0], hips: [0, -0.04, -0.09], fl: add(B.fl, 0, 0, 0.16),
            },
            {
              t: 0.6, rp: [-0.2, 1.74, 0.3], rd: [0, 0.95, 0.3], re: [0, -0.3, 1], rpole: [-1, -0.2, 0], chest: [0.1, 0.05, 0],
              hips: [0, -0.07, 0.08], fl: add(B.fl, 0, 0, 0.3),
            },
            {
              t: 0.8, rp: [-0.02, 1.0, 0.4], rd: [0.2, -0.45, 0.88], re: [0, -1, -0.3], lp: [0.34, 1.02, -0.06], chest: [0.35, 0.3, 0],
              spine: [0.18, 0.1, 0], hips: [0, -0.1, 0.12], fl: add(B.fl, 0, 0, 0.3),
            },
          ],
          [{ t: 0.61, type: "release" }],
        );
      case "throw_javelin": {
        const cock: Partial_ = {
          rp: [-0.34, 1.64, -0.2], rw: 1, rd: [0.03, 0.14, 1], re: [0, -1, 0.1], rpole: [-1, -0.5, 0], lp: [0.14, 1.45, 0.5], lw: 1,
          chest: [-0.12, -0.6, 0], spine: [-0.08, -0.2, 0], hips: [0, -0.06, -0.1], head: [0, 0.65, 0], fl: add(B.fl, -0.02, 0, 0.26),
          fr: add(B.fr, 0, 0, -0.1), frR: [0, -0.8, 0],
        };
        return once(
          1.5,
          B,
          [
            { t: 0.45, ...cock },
            { t: 0.65, ...cock, rp: [-0.35, 1.63, -0.24] },
            {
              ...cock, t: 0.83, rp: [-0.17, 1.7, 0.36], rd: [0, 0.08, 1], lp: [0.34, 1.1, 0.0], lw: 0, chest: [0.15, 0.25, 0],
              spine: [0.12, 0.1, 0], hips: [0, -0.1, 0.14], head: [-0.1, -0.2, 0], fl: add(B.fl, -0.02, 0, 0.38),
            },
            {
              t: 1.05, rp: [0.05, 1.0, 0.36], rd: [0.4, -0.5, 0.75], chest: [0.35, 0.45, 0], spine: [0.2, 0.15, 0],
              hips: [0, -0.12, 0.14], fl: add(B.fl, -0.02, 0, 0.38),
            },
          ],
          [{ t: 0.81, type: "release" }],
        );
      }
      case "blind_sand": {
        // the free left hand throws unless it is occupied
        const useLeft = !shield && !two && !load.left;
        const crouch: Partial_ = { hips: [0, -0.26, -0.04], spine: [0.38, 0, 0], chest: [0.2, 0, 0], head: [-0.3, 0, 0], fl: add(B.fl, 0, 0, 0.18) };
        const fling: Partial_ = { hips: [0, -0.07, 0.08], spine: [0.1, 0, 0], chest: [0, 0, 0], fl: add(B.fl, 0, 0, 0.24) };
        const hand = (p: Vec3, d: Vec3, e: Vec3): Partial_ => (useLeft ? { lp: p, ld: d, le: e, lw: 1 } : { rp: p, rd: d, re: e, rw: 1 });
        const x = useLeft ? 1 : -1;
        return once(
          1.45,
          B,
          [
            { t: 0.4, ...crouch, ...hand([0.2 * x, 0.52, 0.32], [0, -0.2, 1], [0, -1, 0]) },
            { t: 0.6, ...crouch, ...hand([0.22 * x, 0.55, 0.26], [0, 0.2, 1], [0, -1, 0]) },
            { t: 0.84, ...fling, ...hand([0.06 * x, 1.46, 0.55], [-x, 0.2, 0], [0, 0.2, 1]) },
            { t: 1.05, ...fling, ...hand([-0.1 * x, 1.38, 0.47], [-x, -0.2, 0], [0, -0.2, 1]) },
          ],
          [{ t: 0.78, type: "release" }],
        );
      }
      case "disarm": {
        const keys: Key[] = [];
        // two tight circles of the point, then a hard sweep outwards
        for (let i = 0; i <= 8; i++) {
          const a = (i / 8) * Math.PI * 2.5 + Math.PI;
          keys.push({
            t: 0.22 + i * 0.075,
            rp: [-0.12 + Math.cos(a) * 0.09, 1.22 + Math.sin(a) * 0.09, 0.4],
            rd: [Math.cos(a) * 0.55, Math.sin(a) * 0.55 + 0.15, 0.8],
            re: [-Math.sin(a), Math.cos(a), 0],
            chest: [0.05, Math.cos(a) * 0.18, 0],
            hips: [0, -0.08, 0.06],
            fr: add(B.fr, 0, 0, 0.2),
            lp: freeLeft,
          });
        }
        keys.push({
          t: 1.1, rp: [-0.46, 1.42, 0.22], rd: [-0.85, 0.5, 0.15], re: [-0.5, 0.8, 0], chest: [-0.05, -0.45, 0],
          hips: [0, -0.07, 0.05], fr: add(B.fr, 0, 0, 0.2), head: [0, 0.35, 0],
        });
        return once(1.5, B, keys, [{ t: 1.0, type: "release" }]);
      }
      case "impale": {
        const draw: Partial_ = {
          rp: two ? [-0.27, 1.08, -0.08] : [-0.32, 1.17, -0.14], rd: [0.08, 0.03, 1], re: [0, -1, 0], rw: two ? 0 : 1,
          chest: [0, -0.55, 0], spine: [0, -0.2, 0], hips: [0, -0.1, -0.12], head: [0, 0.65, 0], lp: freeLeft,
          fr: add(B.fr, 0, 0, -0.14), frR: [0, -0.7, 0],
        };
        const thrust: Partial_ = {
          ...draw, rp: two ? [-0.1, 1.2, 0.34] : [-0.08, 1.27, 0.7], rd: [0.03, -0.04, 1], chest: [0.2, 0.3, 0], spine: [0.22, 0.12, 0],
          hips: [0, -0.2, 0.28], head: [-0.3, -0.35, 0], fl: add(B.fl, 0, 0, 0.55), lp: two ? B.lp : [0.34, 1.05, -0.1],
        };
        return once(
          1.5,
          B,
          [{ t: 0.38, ...draw }, { t: 0.5, ...draw }, { t: 0.66, ...thrust }, { t: 0.98, ...thrust }],
          [{ t: 0.66, type: "release" }],
        );
      }
      case "trip": {
        const low: Partial_ = { hips: [0.07, -0.33, -0.02], spine: [0.25, 0, 0], chest: [0.1, -0.35, 0], head: [-0.2, 0.2, 0], fr: add(B.fr, 0, 0, -0.04) };
        const arms: Partial_ = two ? {} : { lp: [0.28, 1.2, 0.3], rp: [-0.34, 1.12, 0.16] };
        const shove: Partial_ = two ? {} : { lp: [0.05, 1.25, 0.56], ld: [0, 1, 0], le: [0, 0, 1] };
        return once(
          1.5,
          B,
          [
            { t: 0.3, ...low, ...arms, fl: [0.42, 0.13, -0.18], flR: [0, 0.7, 0] },
            { t: 0.52, ...low, ...arms, fl: [0.56, 0.11, 0.26], flR: [0, 0.4, 0] },
            { t: 0.72, ...low, ...shove, chest: [0.35, 0.3, 0], fl: [0.0, 0.11, 0.62], flR: [0, -0.6, 0] },
            { t: 0.9, ...low, ...shove, chest: [0.4, 0.45, 0], fl: [-0.28, 0.11, 0.42], flR: [0, -0.9, 0] },
            { t: 1.15, fl: [0.06, 0.2, 0.24] },
          ],
          [{ t: 0.72, type: "release" }],
        );
      }
      case "drop_right":
      case "drop_left": {
        const k = name === "drop_right" ? -1 : 1;
        const open: Partial_ =
          k < 0
            ? { rp: [-0.4, 1.05, 0.25], rd: [-0.7, -0.1, 0.7], re: [0, -1, 0], lock: 0 }
            : { lp: [0.4, 1.05, 0.25], ld: [0.7, -0.1, 0.7], le: [0, -1, 0], lock: 0 };
        const look: Partial_ = { head: [0.45, 0.35 * k, 0], neck: [0.1, 0.1 * k, 0], chest: [0.05, 0.12 * k, 0] };
        return once(1.2, B, [{ t: 0.3, ...open }, { t: 0.55, ...open, ...look }, { t: 0.85, ...open, ...look }], [{ t: 0.38, type: "release" }]);
      }

      /* -------------------------- targeted attacks --------------------------- */
      case "attack_head":
        return strike(
          B,
          1.15,
          { p: [-0.3, 1.74, -0.08], d: [-0.1, 0.25, -0.96], body: { chest: [-0.18, -0.25, 0], lp: freeLeft, hips: [0, -0.02, -0.05] } },
          { p: [-0.1, 1.6, 0.47], d: [0.08, 0.12, 1], e: [0, -1, 0], body: { chest: [0.1, 0.12, 0], hips: [0, -0.07, 0.1], fl: add(B.fl, 0, 0, 0.22) } },
          { p: [0.0, 1.14, 0.42], d: [0.2, -0.68, 0.7], e: [0, -1, -0.6], body: { chest: [0.25, 0.22, 0], spine: [0.12, 0, 0], hips: [0, -0.1, 0.1], fl: add(B.fl, 0, 0, 0.22) } },
          { p: [-0.22, 1.8, 0.2], d: [0, 1, 0], e: [0, 0, 1] },
        );
      case "attack_left_arm":
        return strike(
          B,
          1.1,
          { p: [-0.5, 1.5, -0.02], d: [-0.9, 0.35, -0.3], body: { chest: [0, -0.45, 0], lp: freeLeft, head: [0, 0.35, 0] } },
          { p: [-0.31, 1.33, 0.44], d: [-0.3, 0, 1], body: { chest: [0.08, -0.05, 0], hips: [0, -0.07, 0.07], fl: add(B.fl, 0, 0, 0.18) } },
          { p: [0.05, 1.14, 0.38], d: [0.82, -0.22, 0.52], body: { chest: [0.14, 0.45, 0], hips: [0, -0.08, 0.08], fl: add(B.fl, 0, 0, 0.18), head: [0, -0.4, 0] } },
        );
      case "attack_right_arm":
        return strike(
          B,
          1.1,
          { p: [0.06, 1.46, 0.16], d: [0.75, 0.35, -0.55], body: { chest: [0, 0.55, 0], head: [0, -0.45, 0], lp: two ? B.lp : [0.36, 1.05, -0.08] } },
          { p: [0.0, 1.32, 0.5], d: [0.34, 0, 1], body: { chest: [0.05, 0.05, 0], hips: [0, -0.07, 0.07], fr: add(B.fr, 0, 0, 0.18) } },
          { p: [-0.43, 1.18, 0.3], d: [-0.85, -0.18, 0.5], body: { chest: [0.08, -0.45, 0], hips: [0, -0.08, 0.07], fr: add(B.fr, 0, 0, 0.18), head: [0, 0.35, 0] } },
        );
      case "attack_chest":
        return strike(
          B,
          1.05,
          { p: [-0.33, 1.24, -0.08], d: [0.1, 0.08, 1], e: [0, -1, 0], body: { chest: [0, -0.4, 0], hips: [0, -0.07, -0.08], head: [0, 0.35, 0], lp: freeLeft } },
          { p: [-0.1, 1.37, 0.6], d: [0.07, 0, 1], e: [0, -1, 0], body: { chest: [0.12, 0.25, 0], spine: [0.1, 0.1, 0], hips: [0, -0.11, 0.17], fl: add(B.fl, 0, 0, 0.34), head: [-0.1, -0.3, 0] } },
          { p: [-0.11, 1.35, 0.57], d: [0.1, 0.02, 1], e: [0, -1, 0], body: { chest: [0.12, 0.25, 0], spine: [0.1, 0.1, 0], hips: [0, -0.11, 0.17], fl: add(B.fl, 0, 0, 0.34), head: [-0.1, -0.3, 0] } },
        );
      case "attack_abdomen":
        return strike(
          B,
          1.1,
          { p: [-0.52, 1.12, -0.04], d: [-0.9, 0.05, -0.42], body: { chest: [0.05, -0.55, 0], hips: [0, -0.08, -0.04], head: [0, 0.45, 0], lp: freeLeft } },
          { p: [-0.14, 1.06, 0.48], d: [0, -0.05, 1], body: { chest: [0.18, 0, 0], spine: [0.14, 0, 0], hips: [0, -0.15, 0.1], fl: add(B.fl, 0.03, 0, 0.24) } },
          { p: [0.16, 1.08, 0.32], d: [0.92, 0, 0.36], body: { chest: [0.18, 0.55, 0], spine: [0.14, 0.2, 0], hips: [0, -0.15, 0.1], fl: add(B.fl, 0.03, 0, 0.24), head: [0, -0.45, 0] } },
        );
      case "attack_left_leg":
        return strike(
          B,
          1.15,
          { p: [-0.44, 1.38, -0.02], d: [-0.55, 0.6, -0.55], body: { chest: [0, -0.4, 0], hips: [0, -0.07, -0.03], lp: freeLeft } },
          { p: [-0.3, 0.9, 0.42], d: [-0.12, -0.64, 0.76], body: { chest: [0.28, 0, 0], spine: [0.25, 0, 0], hips: [0, -0.27, 0.08], fl: add(B.fl, 0.04, 0, 0.3), head: [-0.3, 0, 0] } },
          { p: [0.02, 0.82, 0.32], d: [0.65, -0.73, 0.2], body: { chest: [0.3, 0.4, 0], spine: [0.25, 0.1, 0], hips: [0, -0.28, 0.08], fl: add(B.fl, 0.04, 0, 0.3), head: [-0.3, -0.3, 0] } },
        );
      case "attack_right_leg":
        return strike(
          B,
          1.15,
          { p: [0.04, 1.4, 0.16], d: [0.6, 0.65, -0.46], body: { chest: [0, 0.45, 0], hips: [0, -0.07, -0.02], head: [0, -0.35, 0], lp: two ? B.lp : [0.36, 1.05, -0.06] } },
          { p: [-0.02, 0.86, 0.46], d: [0.36, -0.62, 0.7], body: { chest: [0.3, 0.05, 0], spine: [0.25, 0, 0], hips: [0, -0.27, 0.08], fr: add(B.fr, -0.04, 0, 0.3), head: [-0.3, 0, 0] } },
          { p: [-0.38, 0.82, 0.26], d: [-0.55, -0.8, 0.24], body: { chest: [0.28, -0.4, 0], spine: [0.25, -0.1, 0], hips: [0, -0.28, 0.08], fr: add(B.fr, -0.04, 0, 0.3), head: [-0.3, 0.3, 0] } },
        );

      /* ------------------------------ defense -------------------------------- */
      case "parry_left":
      case "parry_right": {
        const l = name === "parry_left";
        const guard: Partial_ = {
          rp: l ? [0.08, 1.28, 0.38] : [-0.42, 1.28, 0.28],
          rd: l ? [0.32, 0.93, 0.18] : [-0.25, 0.95, 0.2],
          re: l ? [1, -0.3, 0.2] : [-1, -0.2, 0.2],
          chest: [0.02, l ? 0.35 : -0.35, 0],
          head: [0.05, l ? -0.1 : 0.1, 0],
          hips: [0, -0.1, -0.07],
          fr: add(B.fr, 0, 0, -0.18),
          lp: freeLeft,
        };
        const jolt: Partial_ = { ...guard, rp: add(guard.rp!, l ? -0.04 : 0.04, -0.03, -0.07), hips: [0, -0.12, -0.1] };
        return once(0.95, B, [{ t: 0.2, ...guard }, { t: 0.36, ...guard }, { t: 0.43, ...jolt }, { t: 0.62, ...guard }], [{ t: 0.38, type: "release" }]);
      }
      case "parry_shield": {
        const up: Partial_ = {
          lp: [0.06, 1.42, 0.36], ld: [-0.2, 0.98, -0.05], le: [0.05, 0.12, 1], lpole: [1, -0.7, 0], hips: [0, -0.13, -0.07],
          chest: [0.08, -0.25, 0], spine: [0.08, 0, 0], head: [0.2, 0.2, 0], fl: add(B.fl, 0, 0, 0.14), rp: two ? B.rp : [-0.36, 1.08, -0.02],
        };
        const jolt: Partial_ = { ...up, lp: [0.08, 1.38, 0.24], chest: [-0.08, -0.3, 0], hips: [0, -0.16, -0.12] };
        return once(1.0, B, [{ t: 0.22, ...up }, { t: 0.42, ...up }, { t: 0.5, ...jolt }, { t: 0.72, ...up }], [{ t: 0.43, type: "release" }]);
      }
      case "parry_bow": {
        const block: Partial_ = {
          lp: [0.12, 1.34, 0.42], ld: [-0.85, 0.5, 0], le: [0, 0.1, 1], rp: [-0.2, 1.46, 0.36], rd: [-0.85, 0.5, 0], re: [0, 0.1, 1],
          hips: [0, -0.11, -0.08], chest: [-0.03, 0, 0], head: [0.1, 0, 0], fr: add(B.fr, 0, 0, -0.18), lpole: [1, -0.6, -0.2], rpole: [-1, -0.6, -0.2],
        };
        const jolt: Partial_ = { ...block, lp: [0.12, 1.3, 0.33], rp: [-0.2, 1.42, 0.27], hips: [0, -0.14, -0.13] };
        return once(1.0, B, [{ t: 0.22, ...block }, { t: 0.4, ...block }, { t: 0.48, ...jolt }, { t: 0.7, ...block }], [{ t: 0.41, type: "release" }]);
      }

      /* ------------------------------ reactions ------------------------------ */
      case "hit_react_head":
        return once(0.9, B, [
          { t: 0.09, head: [-0.55, 0.35, 0.25], neck: [-0.3, 0.1, 0.1], chest: [-0.18, 0.1, 0], hips: [0, -0.03, -0.08] },
          { t: 0.28, head: [-0.25, 0.2, 0.1], neck: [-0.1, 0, 0], chest: [-0.14, 0.05, 0], hips: [0, -0.05, -0.11], fr: add(B.fr, 0, 0, -0.2), lp: [0.34, 1.1, 0.2], rp: two ? B.rp : [-0.34, 1.1, 0.2] },
          { t: 0.55, head: [0.3, -0.1, 0], chest: [0.08, 0, 0], hips: [0, -0.07, -0.08], fr: add(B.fr, 0, 0, -0.2) },
        ]);
      case "hit_react_left_arm":
      case "hit_react_right_arm": {
        const k = name.endsWith("left_arm") ? 1 : -1;
        const arm: Partial_ = k > 0 ? { lp: [0.42, 1.12, -0.24], lpole: [0.6, 0, -1] } : { rp: [-0.42, 1.12, -0.24], rpole: [-0.6, 0, -1], lock: two ? 0 : B.lock };
        return once(0.9, B, [
          { t: 0.1, ...arm, chest: [-0.05, -0.5 * k, -0.08 * k], spine: [0, -0.15 * k, 0], head: [0.1, 0.3 * k, 0], hips: [-0.04 * k, -0.04, -0.05] },
          { t: 0.34, ...arm, chest: [0.12, -0.28 * k, 0], head: [0.35, 0.4 * k, 0], hips: [-0.03 * k, -0.08, -0.04] },
        ]);
      }
      case "hit_react_chest":
        return once(1.0, B, [
          { t: 0.11, chest: [-0.34, 0, 0], spine: [-0.15, 0, 0], head: [0.3, 0, 0], hips: [0, -0.04, -0.15], rp: two ? B.rp : [-0.48, 1.18, 0.12], lp: [0.48, 1.18, 0.12] },
          { t: 0.36, chest: [-0.12, 0, 0], head: [-0.1, 0, 0], hips: [0, -0.1, -0.2], fr: add(B.fr, 0, 0, -0.3), rp: two ? B.rp : [-0.4, 1.05, 0.2], lp: [0.4, 1.05, 0.2] },
          { t: 0.62, chest: [0.15, 0, 0], hips: [0, -0.1, -0.14], fr: add(B.fr, 0, 0, -0.3) },
        ]);
      case "hit_react_abdomen": {
        const clutch: Partial_ = { lp: [0.04, 1.08, 0.2], ld: [-1, 0, 0.3], le: [0, 0, -1], lpole: [1, -0.2, -0.3] };
        return once(1.2, B, [
          { t: 0.14, spine: [0.35, 0, 0], chest: [0.28, 0, 0], head: [-0.1, 0, 0], hips: [0, -0.09, -0.16], ...clutch },
          { t: 0.45, spine: [0.45, 0, 0], chest: [0.32, 0, 0], head: [0.25, 0, 0], hips: [0, -0.2, -0.14], fr: add(B.fr, 0, 0, -0.18), ...clutch },
          { t: 0.8, spine: [0.34, 0, 0], chest: [0.2, 0, 0], head: [0.1, 0, 0], hips: [0, -0.15, -0.1], fr: add(B.fr, 0, 0, -0.18), ...clutch },
        ]);
      }
      case "hit_react_left_leg":
      case "hit_react_right_leg": {
        const k = name.endsWith("left_leg") ? 1 : -1;
        const step: Partial_ = k > 0 ? { fl: add(B.fl, 0.06, 0.02, -0.2), flR: [0.5, 0.35, 0] } : { fr: add(B.fr, -0.06, 0.02, -0.2), frR: [0.5, -0.35, 0] };
        const buckle: Partial_ = {
          ...step, hips: [0.075 * k, -0.24, -0.08], hipsR: [0.05, 0, -0.14 * k], spine: [0.2, 0, 0.1 * k], chest: [0.1, 0, 0.1 * k],
          head: [0.25, 0.1 * k, 0], lp: two ? B.lp : [0.4, 1.12, 0.18], rp: two ? B.rp : [-0.4, 1.12, 0.18],
        };
        return once(1.15, B, [{ t: 0.16, ...buckle }, { t: 0.55, ...buckle, hips: [0.06 * k, -0.28, -0.08] }, { t: 0.85, hips: [0.02 * k, -0.1, -0.03] }]);
      }
      case "knockback_fall": {
        const built = once(1.6, B, []);
        built.sample = keyed(B, [{ t: 0 }, ...this.fallKeys(B), { t: 1.6, ...this.proneKeys(B) }]);
        built.info.hold = true;
        return built;
      }
      case "arise": {
        const built = once(2.5, B, []);
        const prone = this.proneKeys(B);
        built.sample = keyed(B, [
          { t: 0, ...prone },
          { t: 0.25, ...prone },
          {
            t: 0.8, hips: [0, -0.8, -0.42], hipsR: [-0.75, 0, 0], spine: [0.35, 0, 0], chest: [0.3, 0, 0], head: [0.2, 0, 0],
            rp: [-0.34, 0.09, -0.64], rw: 1, rd: [-0.3, 0, -1], re: [0, -1, 0], lp: [0.34, 0.09, -0.64], lw: 1, ld: [0.3, 0, -1], le: [0, -1, 0],
            rpole: [-0.3, 0.2, -1], lpole: [0.3, 0.2, -1], fr: [-0.18, 0.095, -0.08], fl: [0.17, 0.095, 0.08], lock: 0,
          },
          {
            t: 1.4, hips: [0, -0.54, -0.14], hipsR: [0.35, 0, 0], spine: [0.3, 0, 0], chest: [0.15, 0, 0], head: [-0.35, 0, 0],
            rp: [-0.3, 0.5, 0.24], rw: 1, rd: [0, -0.3, 1], lp: [0.22, 0.62, 0.3], lw: 1, fr: [-0.15, 0.11, -0.32], frR: [0.9, -0.15, 0],
            fl: [0.15, 0.095, 0.14], lock: 0,
          },
          { t: 1.95, hips: [0, -0.2, -0.03], spine: [0.22, 0, 0], chest: [0.06, 0, 0], head: [-0.1, 0, 0], fr: [-0.14, 0.15, -0.12], frR: [0.2, -0.17, 0] },
          { t: 2.5 },
        ]);
        return built;
      }
    }
    return once(0.5, B, []);
  }

  private proneKeys(B: Pose): Partial_ {
    const one = B.lock < 0.5;
    return {
      hips: [0, -0.84, -0.52], hipsR: [-1.55, 0, 0], spine: [0.02, 0, 0], chest: [0.03, 0, 0], neck: [0.1, 0, 0], head: [0.1, 0.3, 0],
      rp: [-0.54, 1.12, -0.05], rd: [-0.6, -0.8, 0.04], re: [-0.8, 0.6, 0], rpole: [-0.3, -1, -0.1],
      lp: [0.52, 1.2, -0.05], ld: [0.8, 0.4, 0.02], le: [-0.4, 0.8, 0], lpole: [0.3, -1, -0.1],
      lock: one ? B.lock : 0,
      fr: [-0.22, 0.1, 0.2], frR: [-1.0, -0.3, 0], fl: [0.19, 0.1, 0.3], flR: [-1.1, 0.35, 0],
    };
  }

  private fallKeys(B: Pose): Key[] {
    const two = B.lock > 0.5;
    const prone = this.proneKeys(B);
    return [
      {
        t: 0.14, chest: [-0.35, 0.1, 0], spine: [-0.12, 0, 0], head: [-0.3, 0, 0], hips: [0, -0.02, -0.12],
        rp: two ? B.rp : [-0.46, 1.34, 0.26], lp: [0.46, 1.34, 0.26], lock: two ? 1 : 0,
      },
      {
        t: 0.45, hips: [0, -0.24, -0.34], hipsR: [-0.55, 0, 0], chest: [-0.15, 0, 0], head: [0.3, 0, 0], rp: [-0.5, 1.45, 0.22],
        lp: [0.5, 1.45, 0.22], rd: [-0.4, 0.8, 0.4], re: [0, 0, 1], fr: [-0.17, 0.17, 0.1], frR: [-0.4, -0.2, 0], fl: [0.15, 0.095, 0], lock: 0,
      },
      {
        t: 0.74, hips: [0, -0.68, -0.5], hipsR: [-1.15, 0, 0], head: [0.55, 0, 0], neck: [0.25, 0, 0], rp: [-0.55, 1.38, 0.1],
        lp: [0.55, 1.38, 0.1], fr: [-0.19, 0.24, 0.24], frR: [-0.8, -0.2, 0], fl: [0.17, 0.36, 0.3], flR: [-0.9, 0.2, 0], lock: 0,
      },
      { t: 0.95, ...prone, hips: [0, -0.85, -0.52], head: [0.3, 0.1, 0], fl: [0.19, 0.2, 0.32] },
      { t: 1.14, ...prone, hips: [0, -0.8, -0.52], head: [0.35, 0.2, 0] },
    ];
  }

  /* ------------------------------- locomotion -------------------------------- */
  private gait(
    B: Pose,
    load: Loadout,
    g: { duration: number; stanceFrac: number; stride: number; lift: number; run: boolean },
  ): Built {
    const speed = (2 * g.stride) / (g.stanceFrac * g.duration);
    const shield = load.left === "shield_heater";
    const foot = (phase: number): { z: number; y: number; pitch: number } => {
      const p = ((phase % 1) + 1) % 1;
      if (p < g.stanceFrac) {
        const s = p / g.stanceFrac;
        // heel strike -> flat -> heel raise
        const pitch = -0.22 * (1 - ease(s / 0.2)) + 0.55 * ease((s - 0.65) / 0.35);
        return { z: g.stride * (1 - 2 * s), y: 0.095 + Math.max(0, pitch) * 0.08, pitch };
      }
      const s = (p - g.stanceFrac) / (1 - g.stanceFrac);
      return {
        z: -g.stride + 2 * g.stride * ease(s),
        y: 0.095 + Math.sin(Math.PI * s) * g.lift + 0.044 * (1 - s),
        pitch: 0.55 * (1 - ease(s / 0.5)) - 0.22 * ease((s - 0.6) / 0.4) + (g.run ? 0.5 * Math.sin(Math.PI * s) : 0),
      };
    };
    return {
      duration: g.duration,
      info: { loop: true, events: [], speed },
      sample: (t) => {
        const ph = t / g.duration;
        const R = foot(ph);
        const L = foot(ph + 0.5);
        const c = Math.cos(ph * Math.PI * 2); // +1 when the right foot is forward
        const bob = g.run ? -0.085 + 0.04 * Math.abs(Math.sin((ph - 0.05) * Math.PI * 2)) : -0.05 - 0.017 * Math.cos(ph * Math.PI * 4);
        const swing = g.run ? 0.26 : 0.15;
        const lift = g.run ? 0.13 : 0.015;
        const armR = (): Vec3 => {
          if (B.lock > 0) return add(B.rp, 0, Math.abs(c) * 0.02, -c * 0.025);
          return add(B.rp, g.run ? 0.02 : 0, lift + Math.abs(c) * 0.03, -c * swing + (g.run ? 0.08 : 0));
        };
        const armL = (): Vec3 => {
          if (shield) return add(B.lp, 0, Math.abs(c) * 0.02, c * 0.03);
          return add(B.lp, g.run ? -0.02 : 0, lift + Math.abs(c) * 0.03, c * swing + (g.run ? 0.08 : 0));
        };
        return {
          ...B,
          hips: [c * 0 + Math.sin(ph * Math.PI * 2) * -0.018, bob, 0],
          hipsR: [g.run ? 0.07 : 0.02, c * 0.11, Math.sin(ph * Math.PI * 2) * 0.035],
          spine: [g.run ? 0.13 : 0.04, -c * 0.1, -Math.sin(ph * Math.PI * 2) * 0.02],
          chest: [g.run ? 0.08 : 0.01, -c * 0.11, 0],
          head: [g.run ? -0.18 : -0.04, c * 0.1, 0],
          rp: armR(),
          lp: armL(),
          fr: [-0.105, R.y, R.z],
          frR: [R.pitch, -0.05, 0],
          fl: [0.105, L.y, L.z],
          flR: [L.pitch, 0.05, 0],
        };
      },
    };
  }

  /** Pivot to a new heading with alternating, planted steps. */
  private turn(B: Pose, raw: number): Built {
    const delta = Math.atan2(Math.sin(raw), Math.cos(raw)) || (Math.abs(raw) > 3 ? Math.PI : 0);
    const amount = Math.abs(delta);
    const steps = amount > 1.9 ? 2 : 1;
    const duration = 0.55 + amount * 0.2 + (steps - 1) * 0.15;
    const leadLeft = delta >= 0;
    const yawQ = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);

    // cumulative rotation of one foot at normalised time u
    const footYaw = (u: number, lead: boolean) => {
      let yaw = 0;
      let lift = 0;
      for (let i = 0; i < steps; i++) {
        const start = (i + (lead ? 0 : 0.5)) / (steps + 0.5);
        const w = Math.min(1, Math.max(0, (u - start) / (0.75 / (steps + 0.5))));
        yaw += (delta / steps) * ease(w);
        if (w > 0 && w < 1) lift = Math.sin(Math.PI * w) * (amount < 0.05 ? 0.045 : 0.085);
      }
      return { yaw, lift };
    };
    const place = (rest: Vec3, yaw: number, lift: number): Vec3 => {
      const p = new THREE.Vector3(...rest).applyQuaternion(yawQ.setFromAxisAngle(up, yaw));
      return [p.x, p.y + lift, p.z];
    };

    return {
      duration,
      info: { loop: false, events: [], turn: delta },
      sample: (t) => {
        const u = t / duration;
        const L = footYaw(u, leadLeft);
        const R = footYaw(u, !leadLeft);
        const body = (L.yaw + R.yaw) / 2;
        const gaze = delta * ease(u / 0.45);
        const lead = gaze - body;
        const env = Math.sin(Math.PI * u);
        return {
          ...B,
          rootR: [0, body, 0],
          hips: add(B.hips, 0, -0.035 * env, 0),
          spine: add(B.spine, 0, lead * 0.12, 0),
          chest: add(B.chest, 0.03 * env, lead * 0.18, 0),
          head: add(B.head, 0, THREE.MathUtils.clamp(lead * 0.5, -0.9, 0.9), 0),
          fr: place(B.fr, R.yaw, R.lift),
          frR: [R.lift * 2, B.frR[1] + R.yaw, 0],
          fl: place(B.fl, L.yaw, L.lift),
          flR: [L.lift * 2, B.flR[1] + L.yaw, 0],
        };
      },
    };
  }
}
