import * as THREE from "three";
import { aim, bakeClip, type Pose, type SolvePose, type WeaponExtent } from "./DwarfPoseSolver";

/* -------------------------------------------------------------------------- */
/*                                    types                                   */
/* -------------------------------------------------------------------------- */

export type WeaponId =
  | "halberd"
  | "sword_long"
  | "sword_short"
  | "axe_battle"
  | "mace"
  | "hammer_great"
  | "axe_great"
  | "glaive"
  | "shortspear"
  | "javelin"
  | "axe_hand"
  | "hatchet"
  | "dagger"
  | "shield_heater"
  | "bow_short"
  | "crossbow";

export interface Loadout {
  right: WeaponId | null;
  left: WeaponId | null;
}

export type ClipGroup = "Locomotion" | "8-Way Turns" | "Combat Actions" | "Targeted Attacks" | "Defense" | "Damage Reactions";

export type ClipEventType =
  | "draw_start"
  | "release"
  | "arrow_hand"
  | "nock"
  | "uncock"
  | "cock"
  | "sand"
  | "drop_left"
  | "drop_right"
  | "impact";

export interface ClipEvent {
  t: number; // normalised 0..1
  type: ClipEventType;
}

export interface BuildContext {
  /** right hand item is a long two-handed haft */
  twoHanded: boolean;
  leftKind: "none" | "shield" | "bow" | "weapon";
  weapon: WeaponExtent | null;
}

type Evaluate = (t: number) => SolvePose;

export interface ClipDef {
  name: string;
  group: ClipGroup;
  duration: number;
  loop: boolean;
  /** hold the last frame instead of returning to idle */
  clamp?: boolean;
  loadout: Loadout;
  events: ClipEvent[];
  /** metres per second of implied ground travel */
  speed?: number;
  /** turn clips: change of heading in radians */
  turn?: number;
  build: (ctx: BuildContext) => Evaluate;
}

/* -------------------------------------------------------------------------- */
/*                                   stances                                  */
/* -------------------------------------------------------------------------- */

const CARRY: Pose = {
  root: [0, 0, 0, 0],
  pel: [0, -0.018, 0],
  pelR: [0, 0, 0],
  spine: [0, 0, 0],
  head: [0, 0, 0],
  beard: [0, 0],
  rh: [-0.37, 0.7, 0.14],
  rd: [0.36, -0.62, 0.69],
  re: [0.7, 0.7, 0.25],
  lh: [0.38, 0.6, 0.05],
  ld: [0, -0.1, 1],
  le: [0, -1, 0],
  rw: [0],
  lw: [0],
  grip: [0, 0.33],
  rp: [-0.6, 0, -1],
  lp: [0.6, 0, -1],
  rf: [-0.158, 0.095, 0.05, -0.22, 0, 0],
  lf: [0.165, 0.095, -0.045, 0.28, 0, 0],
  open: [0, 0],
};

const READY: Partial<Pose> = {
  pel: [0, -0.055, 0],
  pelR: [0, -0.22, 0],
  spine: [0.08, -0.14, 0],
  head: [0, 0.32, 0],
  rh: [-0.3, 0.79, 0.14],
  rd: [0.52, 0.55, 0.65],
  re: [0, -0.7, 0.6],
  grip: [1, 0.3],
  rp: [-0.8, -0.2, -0.6],
  lp: [0.8, -0.5, -0.3],
  lf: [0.175, 0.095, 0.15, 0.08, 0, 0],
  rf: [-0.18, 0.095, -0.13, -0.6, 0, 0],
};

const ONEHAND: Partial<Pose> = {
  ...READY,
  grip: [0, 0.3],
  rh: [-0.34, 0.83, 0.24],
  rd: [0.1, 0.75, 0.65],
  re: [0, -0.65, 0.75],
  lh: [0.33, 0.8, 0.24],
  ld: [-0.15, 0.75, 0.65],
  le: [0, -0.65, 0.75],
};

const SHIELD: Partial<Pose> = {
  ...ONEHAND,
  lh: [0.19, 0.87, 0.36],
  ld: [0, 1, 0],
  le: [0.1, 0, 1],
  lp: [1, -0.3, -0.2],
};

const AIM: Partial<Pose> = {
  pel: [0, -0.04, 0],
  pelR: [0, -0.72, 0],
  spine: [0, -0.62, 0],
  head: [0.04, 1.22, 0],
  lw: [1],
  rw: [1],
  lh: [0.04, 1.08, 0.72],
  ld: [0, 1, 0],
  le: [0, 0, 1],
  rh: [-0.06, 1.14, 0.16],
  rd: [0, 1, 0],
  re: [0, 0, 1],
  lf: [0.1, 0.095, 0.2, -0.25, 0, 0],
  rf: [-0.12, 0.095, -0.18, -1.3, 0, 0],
  lp: [1, -0.5, 0],
  rp: [-1, 0.1, -0.4],
};

const BOW_REST: Partial<Pose> = {
  ...AIM,
  pelR: [0, -0.4, 0],
  spine: [0, -0.3, 0],
  head: [0, 0.65, 0],
  lw: [0],
  rw: [0],
  lh: [0.3, 0.76, 0.3],
  ld: [0.1, 0.8, 0.6],
  le: [0, -0.6, 0.8],
  rh: [-0.34, 0.74, 0.14],
  rd: [0, -0.2, 1],
};

/** Free-arm posture used by locomotion depending on what the left hand carries. */
function leftCarry(ctx: BuildContext): Partial<Pose> {
  if (ctx.leftKind === "shield") return { lh: [0.36, 0.77, 0.19], ld: [0, 1, 0.05], le: [0.8, 0, 0.6], lp: [1, -0.2, -0.4] };
  if (ctx.leftKind === "bow") return { lh: [0.39, 0.66, 0.13], ld: [0, 0.35, 0.94], le: [0, -0.94, 0.35] };
  if (ctx.leftKind === "weapon") return { lh: [0.38, 0.66, 0.14], ld: [0, -0.4, 0.92], le: [0, -0.9, -0.4] };
  return {};
}

/* -------------------------------------------------------------------------- */
/*                                 evaluators                                 */
/* -------------------------------------------------------------------------- */

type Ease = "io" | "in" | "out" | "lin";
type Key = [number, Partial<Pose>, Ease?];

const ease = (e: Ease, t: number) =>
  e === "in" ? t * t * t * 0.6 + t * t * 0.4 : e === "out" ? 1 - (1 - t) ** 2.4 : e === "io" ? t * t * (3 - 2 * t) : t;

const finalize = (p: Pose): SolvePose => ({ ...p, rq: aim(p.rd, p.re), lq: aim(p.ld, p.le) });

const lerpPose = (a: Pose, b: Pose, t: number): Pose => {
  const out = {} as Record<keyof Pose, number[]>;
  for (const k of Object.keys(a) as (keyof Pose)[]) out[k] = a[k].map((v, i) => v + (b[k][i] - v) * t);
  return out;
};

/**
 * Keyframe evaluator. Every key is `base + overrides`; weapon orientations are
 * slerped as quaternions so swings follow true arcs.
 */
function keyed(base: Partial<Pose>, keys: Key[], ctx: BuildContext): Evaluate {
  const full = keys.map(([t, p, e]) => {
    const pose: Pose = { ...CARRY, ...base, ...p };
    if (!ctx.twoHanded) pose.grip = [0, pose.grip[1]];
    return { t, e: e ?? ("io" as Ease), s: finalize(pose) };
  });
  return (time) => {
    let i = 0;
    while (i < full.length - 2 && time > full[i + 1].t) i++;
    const a = full[i];
    const b = full[i + 1];
    const k = ease(b.e, THREE.MathUtils.clamp((time - a.t) / (b.t - a.t || 1), 0, 1));
    const pose = lerpPose(stripQ(a.s), stripQ(b.s), k);
    return { ...pose, rq: a.s.rq.clone().slerp(b.s.rq, k), lq: a.s.lq.clone().slerp(b.s.lq, k) };
  };
}

function stripQ(s: SolvePose): Pose {
  const { rq: _r, lq: _l, ...pose } = s;
  return pose;
}

const procedural =
  (fn: (t: number) => Partial<Pose>, ctx: BuildContext): Evaluate =>
  (t) => {
    const pose: Pose = { ...CARRY, ...fn(t) };
    if (!ctx.twoHanded) pose.grip = [0, pose.grip[1]];
    return finalize(pose);
  };

const TAU = Math.PI * 2;
const S = THREE.MathUtils.smoothstep;

interface Gait {
  period: number;
  duty: number;
  stride: number;
  lift: number;
  width: number;
}

/** Stance feet travel backwards at constant speed (matching the ground), swing feet arc forward. */
function footPath(phase: number, g: Gait, side: 1 | -1): number[] {
  const p = ((phase % 1) + 1) % 1;
  const half = g.stride / 2;
  let z: number;
  let y = 0.095;
  let pitch: number;
  let toe = 0;
  if (p < g.duty) {
    const s = p / g.duty;
    z = half - g.stride * s;
    pitch = -0.3 * (1 - S(s, 0, 0.18)) + 0.42 * S(s, 0.72, 1);
    toe = 0.4 * S(s, 0.72, 1);
  } else {
    const s = (p - g.duty) / (1 - g.duty);
    z = -half + g.stride * S(s, 0, 1);
    y += g.lift * Math.sin(Math.PI * Math.pow(s, 0.85));
    pitch = 0.42 + (-0.3 - 0.42) * S(s, 0.05, 0.9);
    toe = 0.4 * (1 - S(s, 0, 0.3));
  }
  return [side * g.width, y, z, side * 0.12, pitch, toe];
}

const WALK: Gait = { period: 1.12, duty: 0.6, stride: 0.34, lift: 0.085, width: 0.15 };
const RUN: Gait = { period: 0.68, duty: 0.4, stride: 0.42, lift: 0.19, width: 0.14 };
const SNEAK: Gait = { period: 1.7, duty: 0.68, stride: 0.27, lift: 0.065, width: 0.17 };
const gaitSpeed = (g: Gait) => g.stride / (g.duty * g.period);

const add = (a: number[], x: number, y: number, z: number) => [a[0] + x, a[1] + y, a[2] + z];

function idle(ctx: BuildContext): Evaluate {
  const L = leftCarry(ctx);
  return procedural((t) => {
    const breath = Math.sin(t * TAU * 2);
    const shift = Math.sin(t * TAU);
    const lh = L.lh ?? CARRY.lh;
    return {
      ...L,
      pel: [0.02 * shift, -0.02 + 0.003 * breath, 0],
      pelR: [0, 0.03 * shift, -0.025 * shift],
      spine: [-0.025 * breath, -0.035 * shift, 0.035 * shift],
      head: [0.015 * breath, 0.1 * Math.sin(t * TAU + 1.2) * S(Math.abs(shift), 0, 1), -0.01 * shift],
      beard: [0.025 * Math.sin(t * TAU * 2 + 0.7), 0.04 * Math.sin(t * TAU + 0.3)],
      rh: add(CARRY.rh, 0, 0.006 * breath, 0),
      lh: add(lh, 0.004 * breath, 0.007 * breath, 0),
    };
  }, ctx);
}

function walk(ctx: BuildContext): Evaluate {
  const L = leftCarry(ctx);
  return procedural((t) => {
    const c = Math.cos(t * TAU);
    const s = Math.sin(t * TAU);
    const bob = (1 - Math.cos(t * TAU * 2)) / 2;
    const lh = L.lh ?? [0.38, 0.62, 0.04];
    return {
      ...L,
      pel: [0.028 * s, -0.052 + 0.028 * bob, 0],
      pelR: [0.04, -0.11 * c, -0.035 * s],
      spine: [0.07 - 0.015 * bob, 0.17 * c, 0.03 * s],
      head: [-0.05 + 0.025 * bob, -0.06 * c, 0],
      beard: [-0.09 * Math.cos(t * TAU * 2 + 0.6), 0.05 * s],
      rh: [-0.375, 0.73 + 0.02 * Math.abs(c), 0.12 + 0.07 * c],
      rd: [0.3, -0.45 + 0.1 * c, 0.84],
      lh: add(lh, 0, 0.03 * Math.abs(c), -0.14 * c),
      lf: footPath(t, WALK, 1),
      rf: footPath(t + 0.5, WALK, -1),
    };
  }, ctx);
}

function run(ctx: BuildContext): Evaluate {
  const L = leftCarry(ctx);
  return procedural((t) => {
    const c = Math.cos(t * TAU);
    const s = Math.sin(t * TAU);
    const flight = Math.pow(Math.sin(t * TAU + 0.5) ** 2, 1);
    const two = ctx.twoHanded && ctx.leftKind === "none";
    return {
      ...L,
      pel: [0.022 * s, -0.11 + 0.065 * flight, 0.02],
      pelR: [0.24, -0.16 * c, -0.04 * s],
      spine: [0.28, 0.2 * c, 0],
      head: [-0.42, -0.04 * c, 0],
      beard: [-0.28 - 0.1 * flight, 0.07 * s],
      rh: [-0.31, 0.79 + 0.035 * flight, 0.13 + 0.05 * c],
      rd: [0.48, 0.38, 0.79],
      re: [0, -0.9, 0.4],
      grip: [two ? 1 : 0, 0.3],
      lh: two ? CARRY.lh : [0.34, 0.8 + 0.07 * -c, 0.14 - 0.2 * c],
      rp: [-0.9, -0.1, -0.5],
      lp: [0.8, -0.4, -0.5],
      lf: footPath(t, RUN, 1),
      rf: footPath(t + 0.5, RUN, -1),
    };
  }, ctx);
}

const CROUCHED: Partial<Pose> = {
  ...READY,
  pel: [0, -0.21, -0.02],
  pelR: [0.24, -0.15, 0],
  spine: [0.26, -0.08, 0],
  head: [-0.38, 0.22, 0],
  rh: [-0.3, 0.83, 0.2],
  rd: [0.68, 0.6, 0.42],
  lh: [0.24, 0.84, 0.36],
  ld: [-0.6, 0.5, 0.6],
};

function crouch(ctx: BuildContext): Evaluate {
  return procedural((t) => {
    const b = Math.sin(t * TAU);
    const shield = ctx.leftKind === "shield" ? { ld: [0, 1, 0], le: [0.15, 0, 1] } : {};
    return {
      ...CROUCHED,
      ...shield,
      pel: [0.012 * b, -0.21 + 0.008 * b, -0.02],
      head: [-0.38, 0.22 + 0.25 * Math.sin(t * TAU * 0.5) * Math.sin(t * Math.PI), 0],
      beard: [-0.08 + 0.02 * b, 0],
      lf: [0.205, 0.095, 0.16, 0.25, 0, 0],
      rf: [-0.205, 0.095, -0.15, -0.55, 0, 0],
    };
  }, ctx);
}

function sneak(ctx: BuildContext): Evaluate {
  return procedural((t) => {
    const c = Math.cos(t * TAU);
    const s = Math.sin(t * TAU);
    const shield = ctx.leftKind === "shield" ? { ld: [0, 1, 0], le: [0.15, 0, 1] } : {};
    return {
      ...CROUCHED,
      ...shield,
      pel: [0.035 * s, -0.19 + 0.012 * Math.abs(s), 0],
      pelR: [0.26, -0.1 * c, -0.03 * s],
      spine: [0.28, 0.08 * c, 0],
      beard: [-0.06 * Math.cos(t * TAU * 2), 0.03 * s],
      rh: [-0.31, 0.82 + 0.008 * Math.abs(s), 0.19 + 0.02 * c],
      lf: footPath(t, SNEAK, 1),
      rf: footPath(t + 0.5, SNEAK, -1),
    };
  }, ctx);
}

/**
 * Turn in place with foot planting. Feet are authored in world space and converted
 * back to root space, so each sole stays locked until its own stepping window.
 */
export function turnEvaluator(delta: number, ctx: BuildContext): Evaluate {
  const L = leftCarry(ctx);
  const left = delta > 0; // positive yaw = turning to the dwarf's left
  const amount = Math.abs(delta);
  const rot = (p: number[], a: number) => [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)];
  return procedural((t) => {
    const yaw = delta * S(t, 0.14, 0.86);
    const lead = delta * S(t, 0.02, 0.66) - yaw;
    const foot = (rest: number[], a: number, b: number) => {
      const k = S(t, a, b);
      const world = rot(rest, delta * k);
      const lifted = world[1] + (0.05 + 0.03 * Math.min(1, amount)) * Math.sin(Math.PI * THREE.MathUtils.clamp((t - a) / (b - a), 0, 1));
      const local = rot(world, -yaw);
      return [local[0], lifted, local[2], rest[3] + delta * k - yaw, 0.12 * Math.sin(Math.PI * k), 0];
    };
    // the inside foot opens first while the outside foot stays planted as pivot
    const first: [number, number] = amount < 0.01 ? [0.1, 0.45] : [0.12, 0.54];
    const second: [number, number] = amount < 0.01 ? [0.52, 0.88] : [0.48, 0.92];
    const dip = Math.sin(Math.PI * t);
    return {
      ...L,
      root: [0, 0, 0, yaw],
      pel: [(left ? 0.025 : -0.025) * -Math.sin(TAU * t), -0.02 - 0.035 * dip, 0],
      pelR: [0.03 * dip, lead * 0.35, 0],
      spine: [0.04 * dip, lead * 0.3, 0],
      head: [0, THREE.MathUtils.clamp(lead * 0.55, -0.75, 0.75), 0],
      beard: [0, (left ? 1 : -1) * 0.14 * Math.sin(TAU * t) * Math.min(1, amount)],
      lf: foot(CARRY.lf, ...(left ? first : second)),
      rf: foot(CARRY.rf, ...(left ? second : first)),
    };
  }, ctx);
}

/* -------------------------------------------------------------------------- */
/*                                clip library                                */
/* -------------------------------------------------------------------------- */

const HALBERD: Loadout = { right: "halberd", left: null };
const DUAL: Loadout = { right: "axe_battle", left: "mace" };
const SWORD: Loadout = { right: "sword_long", left: null };
const BOARD: Loadout = { right: "axe_battle", left: "shield_heater" };
const BOW: Loadout = { right: null, left: "bow_short" };
const XBOW: Loadout = { right: "crossbow", left: null };

const ev = (t: number, type: ClipEventType): ClipEvent => ({ t, type });

/** A simple strike/reaction: stance -> keys -> stance. */
const move =
  (base: Partial<Pose>, keys: Key[]) =>
  (ctx: BuildContext): Evaluate =>
    keyed(base, [[0, {}], ...keys, [1, {}]], ctx);

function def(
  name: string,
  group: ClipGroup,
  duration: number,
  loadout: Loadout,
  build: ClipDef["build"],
  extra: Partial<ClipDef> = {},
): ClipDef {
  return { name, group, duration, loadout, build, loop: false, events: [], ...extra };
}

const G1: ClipGroup = "Locomotion";
const G2: ClipGroup = "Combat Actions";
const G3: ClipGroup = "Targeted Attacks";
const G4: ClipGroup = "Defense";
const G5: ClipGroup = "Damage Reactions";

/* --------------------------------- stances -------------------------------- */
const locomotion: ClipDef[] = [
  def("idle", G1, 5, HALBERD, idle, { loop: true }),
  def("walk", G1, WALK.period, HALBERD, walk, { loop: true, speed: gaitSpeed(WALK) }),
  def("run", G1, RUN.period, HALBERD, run, { loop: true, speed: gaitSpeed(RUN) }),
  def("crouch", G1, 3.6, HALBERD, crouch, { loop: true }),
  def("sneak", G1, SNEAK.period, HALBERD, sneak, { loop: true, speed: gaitSpeed(SNEAK) }),
  def(
    "taunt",
    G1,
    3.4,
    HALBERD,
    (ctx) => {
      const across: Partial<Pose> = {
        rh: [-0.24, 0.9, 0.36],
        rd: [0.93, 0.36, 0.05],
        re: [0, 0, 1],
        grip: [1, 0.36],
        rp: [-1, -0.3, -0.3],
        lp: [1, -0.4, -0.3],
        spine: [-0.05, 0, 0],
        pel: [0, -0.06, 0],
      };
      const bang: Partial<Pose> = { ...across, rh: [-0.24, 0.9, 0.27], spine: [0.12, 0, 0], head: [0.14, 0, 0], pel: [0, -0.085, 0], beard: [-0.12, 0] };
      const roar: Partial<Pose> = {
        rh: [-0.4, 1.3, 0.14],
        rd: [0.14, 0.99, 0.05],
        re: [0, 0, 1],
        rp: [-1, -0.2, 0],
        lh: [0.48, 0.86, 0.22],
        ld: [0, 0, 1],
        spine: [-0.2, 0, 0],
        head: [-0.45, 0, 0],
        beard: [0.3, 0],
        pel: [0, -0.04, 0.02],
      };
      return keyed(
        { lf: [0.19, 0.095, 0.06, 0.3, 0, 0], rf: [-0.19, 0.095, -0.03, -0.35, 0, 0] },
        [
          [0, {}],
          [0.13, across],
          [0.19, bang, "in"],
          [0.26, across, "out"],
          [0.32, bang, "in"],
          [0.39, across, "out"],
          [0.45, bang, "in"],
          [0.52, across, "out"],
          [0.64, roar],
          [0.72, { ...roar, head: [-0.52, 0.1, 0.05], rh: [-0.41, 1.33, 0.15] }],
          [0.78, { ...roar, head: [-0.45, -0.1, -0.05] }],
          [0.85, { ...roar, head: [-0.5, 0.04, 0] }],
          [1, {}],
        ],
        ctx,
      );
    },
  ),
];

export const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Compass = (typeof COMPASS)[number];
/** Compass heading as yaw: N = 0, E = the dwarf's right (negative yaw). */
export const compassYaw = (c: Compass) => {
  const i = COMPASS.indexOf(c);
  return -(i <= 4 ? i : i - 8) * (Math.PI / 4);
};

const turns: ClipDef[] = COMPASS.map((c) => {
  const delta = compassYaw(c);
  return def(`turn_${c}`, "8-Way Turns", 0.8 + Math.abs(delta) * 0.22, HALBERD, (ctx) => turnEvaluator(delta, ctx), { turn: delta });
});

/* --------------------------------- combat --------------------------------- */
const combat: ClipDef[] = [
  def(
    "hit_left_weapon",
    G2,
    0.95,
    DUAL,
    move(ONEHAND, [
      [0.3, { lh: [0.46, 1.08, -0.02], ld: [0.45, 0.65, -0.6], le: [-0.6, 0.3, 0.7], spine: [0, 0.4, 0], pelR: [0, -0.05, 0] }],
      [0.48, { lh: [0.04, 0.98, 0.46], ld: [-0.8, 0.15, 0.55], le: [-0.55, 0, -0.83], spine: [0.15, -0.45, 0], pelR: [0, -0.38, 0], pel: [0, -0.08, 0.05] }, "in"],
      [0.66, { lh: [-0.14, 0.83, 0.38], ld: [-0.85, -0.5, -0.05], le: [0, 0, -1], spine: [0.2, -0.6, 0], pelR: [0, -0.4, 0] }, "out"],
    ]),
    { events: [ev(0.47, "impact")] },
  ),
  def(
    "hit_right_weapon",
    G2,
    1.15,
    SWORD,
    move(ONEHAND, [
      [0.34, { rh: [-0.42, 1.27, -0.02], rd: [-0.25, 0.7, -0.66], re: [0.3, 0.6, 0.74], spine: [-0.1, -0.45, 0], rp: [-1, 0.1, -0.3] }],
      [0.52, { rh: [-0.14, 1.0, 0.48], rd: [0.55, 0.15, 0.82], re: [0.7, -0.6, -0.36], spine: [0.2, 0.22, 0], pel: [0, -0.1, 0.08], lf: [0.175, 0.095, 0.21, 0.05, 0, 0] }, "in"],
      [0.68, { rh: [0.04, 0.73, 0.38], rd: [0.83, -0.52, -0.2], re: [0, -0.4, -0.9], spine: [0.32, 0.55, 0], pel: [0, -0.12, 0.06], lf: [0.175, 0.095, 0.21, 0.05, 0, 0] }, "out"],
    ]),
    { events: [ev(0.5, "impact")] },
  ),
  def(
    "hit_two_handed",
    G2,
    1.8,
    HALBERD,
    move(READY, [
      [0.3, { rh: [-0.42, 0.99, 0.1], rd: [-0.72, 0.48, -0.5], re: [0.6, 0, -0.8], pelR: [0, -0.6, 0], spine: [-0.08, -0.7, 0], head: [0, 0.95, 0], pel: [-0.05, -0.08, -0.05], rf: [-0.2, 0.095, -0.2, -0.95, 0, 0] }],
      [0.46, { rh: [-0.3, 0.97, 0.34], rd: [-0.75, 0.15, 0.65], re: [0.66, 0, 0.75], pelR: [0, -0.2, 0], spine: [0.08, -0.25, 0], head: [0, 0.35, 0], pel: [0, -0.1, 0.02] }, "in"],
      [0.55, { rh: [-0.18, 0.93, 0.4], rd: [0.2, -0.05, 0.98], re: [1, 0, -0.2], pelR: [0, 0.15, 0], spine: [0.18, 0.2, 0], head: [0, -0.2, 0], pel: [0.04, -0.12, 0.08], lf: [0.2, 0.095, 0.22, 0.45, 0, 0] }, "lin"],
      [0.68, { rh: [-0.06, 0.9, 0.36], rd: [0.92, -0.12, 0.38], re: [0.38, 0, -0.92], pelR: [0, 0.5, 0], spine: [0.22, 0.6, 0], head: [0, -0.8, 0], pel: [0.06, -0.12, 0.07], lf: [0.2, 0.095, 0.22, 0.6, 0, 0], rf: [-0.18, 0.095, -0.13, -0.2, 0.3, 0.3] }, "out"],
      [0.78, { rh: [-0.08, 0.88, 0.36], rd: [0.9, -0.2, 0.34], re: [0.34, 0, -0.94], pelR: [0, 0.45, 0], spine: [0.2, 0.55, 0], head: [0, -0.7, 0], lf: [0.2, 0.095, 0.22, 0.6, 0, 0] }],
    ]),
    { events: [ev(0.55, "impact")] },
  ),
  def(
    "hit_shield",
    G2,
    1.05,
    BOARD,
    move(SHIELD, [
      [0.32, { lh: [0.44, 0.98, 0.1], ld: [0, 1, -0.2], le: [0.75, 0.2, 0.65], spine: [0, 0.48, 0], pelR: [0, -0.05, 0] }],
      [0.5, { lh: [0.02, 1.02, 0.5], ld: [0.94, 0.15, -0.3], le: [0.2, 0.9, 0.4], spine: [0.12, -0.5, 0], pelR: [0, -0.32, 0], pel: [0, -0.08, 0.08] }, "in"],
      [0.66, { lh: [-0.1, 0.98, 0.42], ld: [0.85, 0.3, -0.45], le: [-0.2, 0.9, 0.4], spine: [0.14, -0.6, 0] }, "out"],
    ]),
    { events: [ev(0.5, "impact")] },
  ),
  def(
    "shield_bash",
    G2,
    1.3,
    BOARD,
    move(SHIELD, [
      [0.3, { pel: [0, -0.12, -0.09], lh: [0.2, 0.9, 0.26], le: [0.25, 0, 0.96], spine: [0.1, 0.22, 0], head: [-0.05, 0, 0] }],
      [0.5, { root: [0, 0, 0.26, 0], pel: [0, -0.13, 0.09], pelR: [0.22, -0.42, 0], spine: [0.2, -0.3, 0], head: [-0.3, 0.6, 0], lh: [0.12, 0.96, 0.52], ld: [0.1, 1, 0], le: [-0.1, 0, 1], lf: [0.175, 0.095, 0.2, 0, 0, 0], rf: [-0.18, 0.095, -0.36, -0.6, 0.35, 0.4], beard: [-0.2, 0] }, "in"],
      [0.66, { root: [0, 0, 0.27, 0], pel: [0, -0.12, 0.07], pelR: [0.18, -0.4, 0], spine: [0.14, -0.28, 0], head: [-0.2, 0.55, 0], lh: [0.13, 0.95, 0.49], le: [-0.1, 0, 1], lf: [0.175, 0.095, 0.2, 0, 0, 0], rf: [-0.18, 0.095, -0.34, -0.6, 0.25, 0.3] }],
      [0.83, { root: [0, 0, 0.11, 0], lf: [0.175, 0.14, 0.1, 0.05, 0, 0] }],
    ]),
    { events: [ev(0.5, "impact")] },
  ),
  def(
    "shoot_bow",
    G2,
    2.3,
    BOW,
    (ctx) =>
      keyed(
        BOW_REST,
        [
          [0, {}],
          [0.22, { ...AIM, rh: [-0.01, 1.1, 0.54] }],
          [0.48, { ...AIM }, "io"],
          [0.68, { ...AIM, rh: [-0.065, 1.142, 0.145] }],
          [0.72, { ...AIM, rh: [-0.14, 1.17, 0.03], open: [0, 1], ld: [0, 0.93, 0.36], le: [0, -0.36, 0.93] }, "out"],
          [0.85, { ...AIM, rh: [-0.16, 1.14, 0.0], open: [0, 0.7], ld: [0, 0.8, 0.6], le: [0, -0.6, 0.8] }],
          [1, {}],
        ],
        ctx,
      ),
    { events: [ev(0.2, "draw_start"), ev(0.7, "release")] },
  ),
  def(
    "reload_bow",
    G2,
    2.0,
    BOW,
    move(BOW_REST, [
      [0.25, { rh: [-0.34, 1.29, -0.19], rd: [-0.2, 0.9, -0.4], rp: [-1, 0.3, 0.1], head: [0.05, 0.3, 0.1], spine: [-0.05, -0.2, 0] }],
      [0.36, { rh: [-0.34, 1.4, -0.2], rd: [-0.2, 0.9, -0.4], rp: [-1, 0.5, 0.1], head: [0.05, 0.3, 0.1], spine: [-0.05, -0.2, 0] }],
      [0.64, { lh: [0.13, 0.95, 0.46], ld: [0.2, 0.95, 0.2], le: [-0.3, -0.2, 0.93], rh: [0.04, 0.94, 0.38], rd: [0.3, 0, 0.95], head: [0.28, 0.45, 0] }],
      [0.82, { lh: [0.13, 0.95, 0.46], ld: [0.2, 0.95, 0.2], le: [-0.3, -0.2, 0.93], rh: [0.0, 0.93, 0.34], head: [0.25, 0.45, 0] }],
    ]),
    { events: [ev(0.3, "arrow_hand"), ev(0.66, "nock")] },
  ),
  def(
    "shoot_crossbow",
    G2,
    2.1,
    XBOW,
    (ctx) => {
      const low: Partial<Pose> = {
        rh: [-0.27, 0.8, 0.22],
        rd: [0.4, 0.25, 0.88],
        re: [0, -1, 0.25],
        grip: [1, 0.24],
        pelR: [0, -0.2, 0],
        spine: [0, -0.1, 0],
        head: [0, 0.28, 0],
        rp: [-1, -0.4, -0.3],
        lp: [0.6, -1, 0],
        lf: [0.15, 0.095, 0.14, 0, 0, 0],
        rf: [-0.17, 0.095, -0.12, -0.7, 0, 0],
      };
      const aimed: Partial<Pose> = {
        ...low,
        rw: [1],
        rh: [-0.15, 1.08, 0.3],
        rd: [0.02, 0, 1],
        re: [0, -1, 0],
        pelR: [0.02, -0.3, 0],
        spine: [0.04, -0.22, 0],
        head: [0.14, 0.5, -0.12],
      };
      return keyed(
        low,
        [
          [0, {}],
          [0.25, aimed],
          [0.56, aimed],
          [0.6, { ...aimed, rh: [-0.15, 1.1, 0.24], rd: [0.02, 0.14, 0.99], spine: [-0.08, -0.22, 0], head: [0.05, 0.5, -0.1] }, "out"],
          [0.75, aimed],
          [1, {}],
        ],
        ctx,
      );
    },
    { events: [ev(0.57, "release")] },
  ),
  def(
    "reload_crossbow",
    G2,
    3.4,
    XBOW,
    (ctx) => {
      const rest: Partial<Pose> = { rh: [-0.3, 0.78, 0.2], rd: [0.3, -0.2, 0.93], re: [0, -1, -0.2] };
      const down: Partial<Pose> = {
        rw: [1],
        lw: [1],
        rh: [-0.07, 0.49, 0.37],
        rd: [0, -1, 0.02],
        re: [0, 0.02, 1],
        pel: [0, -0.13, -0.02],
        pelR: [0.42, 0, 0],
        spine: [0.42, 0, 0],
        head: [-0.3, 0, 0],
        beard: [-0.5, 0],
        rf: [-0.07, 0.125, 0.28, -0.05, 0, 0],
        lf: [0.18, 0.095, -0.08, 0.35, 0, 0],
        lh: [0.07, 0.26, 0.36],
        ld: [1, 0, 0],
        le: [0, 0, 1],
        rp: [-1, 0, -0.3],
        lp: [1, 0, -0.3],
      };
      const crank = (a: number): Partial<Pose> => ({
        ...down,
        lh: [0.1, 0.33 + 0.07 * Math.sin(a), 0.36 + 0.06 * Math.cos(a)],
        spine: [0.42 - 0.08 * Math.sin(a), 0.05, 0],
      });
      const keys: Key[] = [
        [0, {}],
        [0.18, down],
      ];
      for (let i = 0; i <= 8; i++) keys.push([0.26 + i * 0.05, crank(-Math.PI / 2 + (i / 8) * Math.PI * 4), "lin"]);
      keys.push(
        [0.74, { rh: [-0.24, 0.82, 0.3], rd: [0.62, 0.05, 0.78], re: [0, -1, 0], lh: [0.29, 0.72, 0.15], head: [0.2, 0, 0] }],
        [0.85, { rh: [-0.24, 0.84, 0.3], rd: [0.62, 0.05, 0.78], re: [0, -1, 0], lh: [0.0, 0.9, 0.42], ld: [0.62, 0.05, 0.78], head: [0.34, -0.1, 0] }],
        [1, {}],
      );
      return keyed(rest, keys, ctx);
    },
    { events: [ev(0.001, "uncock"), ev(0.66, "cock")] },
  ),
  def(
    "throw_axe",
    G2,
    1.35,
    { right: "axe_hand", left: null },
    move(ONEHAND, [
      [0.36, { rh: [-0.36, 1.33, -0.13], rd: [0, 0.6, -0.8], re: [0, 0.8, 0.6], lh: [0.22, 1.0, 0.45], spine: [-0.16, -0.45, 0], pelR: [0, -0.45, 0], head: [0, 0.8, 0], rp: [-1, 0, -0.2], pel: [0, -0.06, -0.08] }],
      [0.52, { rh: [-0.24, 1.21, 0.44], rd: [0, 0.75, 0.66], re: [0, -0.66, 0.75], lh: [0.4, 0.82, 0.05], spine: [0.22, 0.18, 0], pelR: [0, -0.02, 0], pel: [0, -0.1, 0.09], lf: [0.175, 0.095, 0.23, 0.05, 0, 0] }, "in"],
      [0.68, { rh: [-0.02, 0.74, 0.38], rd: [0.2, -0.75, 0.62], re: [0, -0.62, -0.75], lh: [0.42, 0.76, -0.05], spine: [0.45, 0.38, 0], pel: [0, -0.13, 0.1], lf: [0.175, 0.095, 0.23, 0.05, 0, 0], rf: [-0.18, 0.095, -0.13, -0.3, 0.5, 0.5] }, "out"],
    ]),
    { events: [ev(0.51, "release")] },
  ),
  def(
    "throw_javelin",
    G2,
    1.55,
    { right: "javelin", left: null },
    move({ ...ONEHAND, rh: [-0.38, 1.1, 0.12], rd: [0.05, 0.12, 0.99], re: [0, 1, 0] }, [
      [0.4, { rh: [-0.4, 1.2, -0.24], rd: [0.03, 0.18, 0.98], lh: [0.2, 1.08, 0.48], ld: [0, 0, 1], spine: [-0.18, -0.55, 0], pelR: [0, -0.55, 0], head: [-0.05, 1.0, 0], pel: [0, -0.07, -0.1], lf: [0.17, 0.095, 0.22, -0.1, 0, 0] }],
      [0.55, { rh: [-0.3, 1.24, 0.43], rd: [0.02, 0.04, 1], lh: [0.4, 0.82, 0.02], spine: [0.24, 0.22, 0], pelR: [0, 0, 0], head: [-0.1, 0, 0], pel: [0, -0.11, 0.1], lf: [0.175, 0.095, 0.26, 0.05, 0, 0] }, "in"],
      [0.72, { rh: [-0.02, 0.76, 0.38], rd: [0.4, -0.6, 0.7], lh: [0.42, 0.76, -0.08], spine: [0.48, 0.38, 0], pel: [0, -0.14, 0.11], lf: [0.175, 0.095, 0.26, 0.05, 0, 0], rf: [-0.18, 0.095, -0.13, -0.3, 0.5, 0.5] }, "out"],
    ]),
    { events: [ev(0.54, "release")] },
  ),
  def(
    "blind_sand",
    G2,
    1.45,
    HALBERD,
    move({ ...READY, grip: [0, 0.3], rh: [-0.38, 0.76, 0.14], rd: [0.2, 0.3, 0.93], lh: [0.34, 0.74, 0.18] }, [
      [0.28, { pel: [0, -0.23, 0], pelR: [0.3, -0.05, 0], spine: [0.48, 0.28, 0], head: [-0.4, -0.15, 0], lh: [0.3, 0.55, 0.32], ld: [0, 0, 1], open: [0.9, 0] }],
      [0.4, { pel: [0, -0.23, 0], pelR: [0.3, -0.05, 0], spine: [0.48, 0.28, 0], head: [-0.4, -0.15, 0], lh: [0.3, 0.52, 0.28], ld: [0, 0, 1], open: [0, 0] }],
      [0.57, { pel: [0, -0.07, 0.07], pelR: [0, -0.32, 0], spine: [-0.02, -0.38, 0], head: [0, 0.55, 0], lh: [0.04, 1.08, 0.52], ld: [-0.6, 0.5, 0.62], le: [0, -0.7, 0.7], open: [1, 0] }, "in"],
      [0.72, { spine: [0, -0.45, 0], head: [0, 0.55, 0], lh: [-0.1, 1.16, 0.42], ld: [-0.8, 0.55, 0.2], open: [0.8, 0] }, "out"],
    ]),
    { events: [ev(0.51, "sand")] },
  ),
  def(
    "disarm",
    G2,
    1.5,
    HALBERD,
    move(READY, [
      [0.2, { rh: [-0.3, 0.9, 0.24], rd: [-0.3, 0.8, 0.52], re: [1, 0, 0.3], spine: [0.05, -0.3, 0] }],
      [0.34, { rh: [-0.33, 0.86, 0.26], rd: [-0.62, 0.05, 0.78], re: [0, 1, 0], spine: [0.14, -0.28, 0] }, "lin"],
      [0.47, { rh: [-0.28, 0.74, 0.3], rd: [0.1, -0.45, 0.89], re: [-1, 0, 0], spine: [0.24, 0, 0], pel: [0, -0.1, 0.04] }, "lin"],
      [0.6, { rh: [-0.2, 0.82, 0.32], rd: [0.78, 0.15, 0.6], re: [0, -1, 0], spine: [0.14, 0.3, 0], pel: [0, -0.1, 0.04] }, "lin"],
      [0.72, { rh: [-0.18, 1.02, 0.34], rd: [0.62, 0.78, 0.05], re: [1, -0.6, 0], spine: [-0.08, 0.48, 0], head: [0, -0.1, 0], pel: [0, -0.04, 0] }, "out"],
    ]),
    { events: [ev(0.68, "impact")] },
  ),
  def(
    "impale",
    G2,
    1.6,
    HALBERD,
    move(READY, [
      [0.36, { rh: [-0.4, 0.85, -0.08], rd: [0.24, 0.04, 0.97], re: [0, 1, 0], grip: [1, 0.42], spine: [0.02, -0.4, 0], pelR: [0, -0.42, 0], head: [0, 0.72, 0], pel: [0, -0.1, -0.1] }],
      [0.54, { root: [0, 0, 0.24, 0], rh: [-0.27, 0.91, 0.36], rd: [0.1, -0.03, 1], re: [0, 1, 0], grip: [1, 0.24], spine: [0.34, 0.14, 0], pelR: [0.12, -0.12, 0], head: [-0.36, 0, 0], pel: [0, -0.16, 0.11], lf: [0.175, 0.095, 0.2, 0.05, 0, 0], rf: [-0.18, 0.095, -0.37, -0.6, 0.45, 0.45], beard: [-0.2, 0] }, "in"],
      [0.72, { root: [0, 0, 0.25, 0], rh: [-0.27, 0.9, 0.35], rd: [0.1, -0.05, 1], re: [0.4, 0.92, 0], grip: [1, 0.24], spine: [0.34, 0.14, 0], pelR: [0.12, -0.12, 0], head: [-0.36, 0, 0], pel: [0, -0.16, 0.1], lf: [0.175, 0.095, 0.2, 0.05, 0, 0], rf: [-0.18, 0.095, -0.36, -0.6, 0.4, 0.4] }],
      [0.87, { root: [0, 0, 0.09, 0], lf: [0.175, 0.15, 0.1, 0.05, 0, 0] }],
    ]),
    { events: [ev(0.54, "impact")] },
  ),
  def(
    "trip",
    G2,
    1.7,
    HALBERD,
    move(READY, [
      [0.26, { rh: [-0.38, 0.75, 0.1], rd: [-0.68, -0.55, 0.48], re: [0.7, -0.2, 0.68], spine: [0.2, -0.5, 0], pelR: [0, -0.42, 0], head: [0.1, 0.8, 0], pel: [0.05, -0.16, -0.03], rf: [-0.24, 0.13, -0.2, -0.9, 0, 0] }],
      [0.45, { rh: [-0.24, 0.7, 0.34], rd: [0.35, -0.62, 0.7], re: [0.85, 0.5, 0], spine: [0.3, 0.05, 0], pel: [0.07, -0.17, 0.02], rf: [-0.1, 0.17, 0.2, -0.2, -0.25, 0] }, "in"],
      [0.57, { rh: [-0.3, 0.78, 0.28], rd: [0.75, -0.3, 0.55], spine: [0.32, 0.35, 0], pelR: [0.15, 0.15, 0], pel: [0.04, -0.14, 0.05], rf: [0.06, 0.16, 0.33, 0.3, -0.1, 0] }, "out"],
      [0.7, { root: [0, 0, 0.14, 0], rh: [-0.34, 0.86, 0.2], rd: [0.8, 0.45, 0.2], spine: [0.3, 0.62, -0.08], pelR: [0.3, 0.3, 0], head: [-0.3, -0.7, 0], pel: [-0.03, -0.14, 0.14], rf: [-0.17, 0.095, 0.2, -0.15, 0, 0], lf: [0.175, 0.095, 0.01, 0.2, 0, 0] }, "in"],
      [0.83, { root: [0, 0, 0.1, 0], spine: [0.2, 0.35, 0], pelR: [0.15, 0.1, 0], rf: [-0.18, 0.15, 0, -0.4, 0, 0] }],
    ]),
    { events: [ev(0.46, "impact"), ev(0.69, "impact")] },
  ),
  def(
    "drop_left",
    G2,
    1.3,
    BOARD,
    move(SHIELD, [
      [0.22, { lh: [0.42, 0.92, 0.3], open: [0.2, 0], head: [0.05, 0, 0] }],
      [0.34, { lh: [0.5, 0.86, 0.14], ld: [0.3, 0.9, 0.3], open: [1.2, 0], spine: [-0.08, 0.3, 0], head: [0.2, -0.5, 0.15], pel: [-0.03, -0.05, -0.03] }, "out"],
      [0.62, { lh: [0.44, 0.74, 0.18], ld: [0, 0, 1], le: [0, -1, 0], open: [0.9, 0], spine: [0.15, 0.2, 0], head: [0.42, -0.45, 0] }],
    ]),
    { events: [ev(0.3, "drop_left")] },
  ),
  def(
    "drop_right",
    G2,
    1.3,
    HALBERD,
    move({ ...READY, grip: [0, 0.3], rh: [-0.36, 0.82, 0.22], lh: [0.34, 0.74, 0.18] }, [
      [0.22, { rh: [-0.42, 0.93, 0.28], open: [0, 0.2] }],
      [0.34, { rh: [-0.52, 0.9, 0.12], open: [0, 1.2], spine: [-0.08, -0.3, 0], head: [0.2, 0.3, -0.15], pel: [0.03, -0.05, -0.03] }, "out"],
      [0.62, { rh: [-0.45, 0.74, 0.18], rd: [0, 0, 1], open: [0, 0.9], spine: [0.18, -0.2, 0], head: [0.42, 0.0, 0] }],
    ]),
    { events: [ev(0.29, "drop_right")] },
  ),
];

/* ---------------------------- targeted attacks ---------------------------- */
const strike = (name: string, duration: number, keys: Key[], impact: number): ClipDef =>
  def(name, G3, duration, HALBERD, move(READY, keys), { events: [ev(impact, "impact")] });

const targeted: ClipDef[] = [
  strike(
    "attack_head",
    1.65,
    [
      [0.36, { rh: [-0.29, 1.28, 0.06], rd: [0.1, 0.62, -0.78], re: [0, 0.78, 0.62], grip: [1, 0.2], spine: [-0.28, -0.05, 0], pelR: [-0.05, -0.15, 0], head: [0.12, 0.18, 0], pel: [0, -0.02, -0.06], rp: [-1, 0.2, 0.2], lp: [1, 0.2, 0.2], beard: [0.15, 0] }],
      [0.53, { rh: [-0.23, 0.92, 0.36], rd: [0.24, -0.33, 0.91], re: [0, -0.94, -0.33], grip: [1, 0.17], spine: [0.48, 0, 0], pelR: [0.14, -0.15, 0], head: [-0.3, 0.1, 0], pel: [0, -0.17, 0.1], lf: [0.18, 0.095, 0.27, 0.05, 0, 0], beard: [-0.25, 0] }, "in"],
      [0.7, { rh: [-0.23, 0.87, 0.35], rd: [0.24, -0.45, 0.86], re: [0, -0.88, -0.46], grip: [1, 0.17], spine: [0.52, 0, 0], pelR: [0.14, -0.15, 0], head: [-0.34, 0.1, 0], pel: [0, -0.18, 0.1], lf: [0.18, 0.095, 0.27, 0.05, 0, 0] }, "out"],
    ],
    0.53,
  ),
  strike(
    "attack_right_arm",
    1.3,
    [
      [0.34, { rh: [-0.4, 1.17, 0.04], rd: [-0.62, 0.67, -0.4], re: [0.6, 0.1, 0.8], spine: [-0.1, -0.45, 0], head: [0, 0.6, 0] }],
      [0.52, { rh: [-0.22, 0.99, 0.38], rd: [0.42, 0.08, 0.9], re: [0.65, -0.65, -0.3], spine: [0.18, 0.12, 0], head: [0, 0.05, 0], pel: [0, -0.1, 0.07] }, "in"],
      [0.68, { rh: [-0.18, 0.82, 0.34], rd: [0.85, -0.38, 0.35], re: [0.2, -0.5, -0.85], spine: [0.26, 0.45, 0], head: [0, -0.3, 0], pel: [0, -0.11, 0.06] }, "out"],
    ],
    0.5,
  ),
  strike(
    "attack_left_arm",
    1.3,
    [
      [0.34, { rh: [-0.14, 1.1, 0.34], rd: [0.82, 0.57, -0.06], re: [-0.3, 0.45, 0.85], grip: [1, -0.2], spine: [-0.05, 0.45, 0], head: [0, -0.35, 0] }],
      [0.52, { rh: [-0.28, 0.98, 0.38], rd: [-0.28, 0.06, 0.96], re: [-0.95, -0.2, -0.2], grip: [1, -0.22], spine: [0.15, -0.15, 0], head: [0, 0.3, 0], pel: [0, -0.1, 0.06] }, "in"],
      [0.68, { rh: [-0.4, 0.82, 0.22], rd: [-0.9, -0.38, 0.2], re: [-0.2, 0, -1], grip: [1, -0.22], spine: [0.2, -0.55, 0], head: [0, 0.75, 0] }, "out"],
    ],
    0.5,
  ),
  strike(
    "attack_chest",
    1.5,
    [
      [0.34, { rh: [-0.44, 0.99, 0.08], rd: [-0.94, 0.08, -0.32], re: [0.32, 0, -0.95], spine: [-0.02, -0.65, 0], pelR: [0, -0.45, 0], head: [0, 0.95, 0], pel: [-0.04, -0.09, -0.03] }],
      [0.48, { rh: [-0.3, 0.98, 0.38], rd: [-0.45, 0.02, 0.89], re: [0.89, 0, 0.45], spine: [0.1, -0.2, 0], pelR: [0, -0.18, 0], head: [0, 0.35, 0], pel: [0, -0.1, 0.04] }, "in"],
      [0.57, { rh: [-0.18, 0.97, 0.4], rd: [0.4, 0, 0.92], re: [0.92, 0, -0.4], spine: [0.14, 0.15, 0], head: [0, -0.15, 0], pel: [0.03, -0.11, 0.07] }, "lin"],
      [0.72, { rh: [-0.08, 0.96, 0.35], rd: [0.97, -0.04, 0.22], re: [0.2, 0, -0.98], spine: [0.14, 0.6, 0], pelR: [0, 0.15, 0], head: [0, -0.7, 0], pel: [0.05, -0.1, 0.05] }, "out"],
    ],
    0.53,
  ),
  strike(
    "attack_abdomen",
    1.5,
    [
      [0.34, { rh: [-0.39, 0.74, -0.04], rd: [0.27, 0.05, 0.96], re: [0, 1, 0], grip: [1, 0.4], spine: [0.12, -0.38, 0], pelR: [0, -0.4, 0], head: [-0.05, 0.7, 0], pel: [0, -0.14, -0.08] }],
      [0.52, { rh: [-0.29, 0.73, 0.3], rd: [0.18, -0.2, 0.96], re: [0, 0.98, 0.2], grip: [1, 0.24], spine: [0.34, 0.08, 0], pelR: [0.1, -0.15, 0], head: [-0.34, 0.1, 0], pel: [0, -0.2, 0.11], lf: [0.18, 0.095, 0.27, 0.05, 0, 0] }, "in"],
      [0.68, { rh: [-0.28, 0.9, 0.32], rd: [0.13, 0.48, 0.87], re: [0, 0.87, -0.48], grip: [1, 0.22], spine: [0.06, 0.12, 0], head: [-0.1, 0, 0], pel: [0, -0.08, 0.08], lf: [0.18, 0.095, 0.27, 0.05, 0, 0] }, "out"],
    ],
    0.52,
  ),
  strike(
    "attack_right_leg",
    1.4,
    [
      [0.34, { rh: [-0.4, 0.99, 0.04], rd: [-0.72, 0.35, -0.6], re: [0.7, 0, -0.7], spine: [-0.05, -0.5, 0], head: [0.05, 0.65, 0] }],
      [0.53, { rh: [-0.25, 0.72, 0.34], rd: [0.34, -0.55, 0.76], re: [0.8, -0.1, -0.5], spine: [0.42, 0.1, 0], pelR: [0.16, -0.1, 0], head: [-0.2, 0.05, 0], pel: [0, -0.2, 0.07], lf: [0.2, 0.095, 0.23, 0.15, 0, 0] }, "in"],
      [0.7, { rh: [-0.16, 0.7, 0.33], rd: [0.82, -0.48, 0.3], re: [0.2, -0.3, -0.93], spine: [0.42, 0.45, 0], pelR: [0.16, 0.05, 0], head: [-0.2, -0.35, 0], pel: [0.03, -0.2, 0.06], lf: [0.2, 0.095, 0.23, 0.15, 0, 0] }, "out"],
    ],
    0.52,
  ),
  strike(
    "attack_left_leg",
    1.4,
    [
      [0.34, { rh: [-0.15, 1.06, 0.34], rd: [0.82, 0.55, -0.12], re: [-0.4, 0.4, -0.8], grip: [1, -0.2], spine: [-0.02, 0.45, 0], head: [0, -0.35, 0] }],
      [0.53, { rh: [-0.29, 0.74, 0.34], rd: [-0.2, -0.57, 0.8], re: [-0.92, 0.2, -0.1], grip: [1, -0.22], spine: [0.42, -0.1, 0], pelR: [0.16, -0.2, 0], head: [-0.2, 0.3, 0], pel: [0, -0.2, 0.07], lf: [0.2, 0.095, 0.23, 0.15, 0, 0] }, "in"],
      [0.7, { rh: [-0.4, 0.7, 0.2], rd: [-0.82, -0.52, 0.22], re: [-0.3, 0.1, -0.95], grip: [1, -0.22], spine: [0.4, -0.5, 0], pelR: [0.16, -0.25, 0], head: [-0.2, 0.7, 0], pel: [-0.02, -0.19, 0.05], lf: [0.2, 0.095, 0.23, 0.15, 0, 0] }, "out"],
    ],
    0.52,
  ),
];

/* --------------------------------- defense -------------------------------- */
const guard = (name: string, loadout: Loadout, base: Partial<Pose>, set: Partial<Pose>, recoil: Partial<Pose>): ClipDef =>
  def(
    name,
    G4,
    1.3,
    loadout,
    move(base, [
      [0.2, set, "out"],
      [0.36, set],
      [0.44, { ...set, ...recoil }, "out"],
      [0.6, set],
      [0.76, set],
    ]),
    { events: [ev(0.37, "impact")] },
  );

const defense: ClipDef[] = [
  guard(
    "parry_left",
    HALBERD,
    READY,
    { rh: [-0.14, 0.84, 0.36], rd: [0.5, 0.86, 0.08], re: [1, -0.5, 0], grip: [1, -0.24], spine: [0.06, 0.42, 0], pelR: [0, -0.1, 0], head: [0, -0.25, 0], pel: [0, -0.1, 0] },
    { rh: [-0.18, 0.83, 0.3], rd: [0.3, 0.94, -0.12], spine: [-0.08, 0.34, 0], pel: [-0.04, -0.11, -0.06] },
  ),
  guard(
    "parry_right",
    HALBERD,
    READY,
    { rh: [-0.38, 0.94, 0.3], rd: [-0.22, 0.95, 0.2], re: [-1, 0, 0.2], grip: [1, -0.25], spine: [0.06, -0.42, 0], head: [0, 0.65, 0], pel: [0, -0.1, 0] },
    { rh: [-0.34, 0.93, 0.23], rd: [-0.02, 1, -0.05], spine: [-0.06, -0.34, 0], pel: [0.04, -0.11, -0.06] },
  ),
  guard(
    "parry_shield",
    BOARD,
    SHIELD,
    { lh: [0.11, 1.04, 0.44], ld: [-0.28, 0.95, -0.1], le: [0, 0.28, 0.96], spine: [0.2, -0.2, 0], head: [0.12, 0.35, 0], pel: [0, -0.15, -0.02], rf: [-0.2, 0.095, -0.22, -0.7, 0, 0], rh: [-0.38, 0.8, 0.08] },
    { lh: [0.13, 1.0, 0.33], le: [0, 0.45, 0.89], spine: [-0.02, -0.14, 0], pel: [0, -0.18, -0.1], head: [0.2, 0.3, 0], beard: [0.1, 0] },
  ),
  guard(
    "parry_bow",
    BOW,
    BOW_REST,
    { lh: [0.07, 1.02, 0.48], ld: [0, 1, 0], le: [0, 0, 1], rh: [0.0, 0.88, 0.4], rd: [0, 1, 0], spine: [0.12, -0.1, 0], pelR: [0, -0.3, 0], head: [0.08, 0.35, 0], pel: [0, -0.12, 0] },
    { lh: [0.07, 1.0, 0.36], ld: [0, 0.95, -0.3], le: [0, 0.3, 0.95], rh: [0.0, 0.87, 0.3], spine: [-0.06, -0.1, 0], pel: [0, -0.13, -0.08] },
  ),
];

/* ---------------------------- damage reactions ---------------------------- */
const react = (name: string, duration: number, hit: Partial<Pose>, stagger: Partial<Pose>): ClipDef =>
  def(
    name,
    G5,
    duration,
    HALBERD,
    move({}, [
      [0.14, hit, "out"],
      [0.42, stagger],
      [0.72, { ...lerpOverrides(stagger, 0.4) }],
    ]),
  );

/** Partially recover a stagger pose toward the carry stance. */
function lerpOverrides(p: Partial<Pose>, t: number): Partial<Pose> {
  const out: Partial<Pose> = {};
  for (const k of Object.keys(p) as (keyof Pose)[]) out[k] = p[k]!.map((v, i) => v + (CARRY[k][i] - v) * t);
  return out;
}

const legReact = (s: 1 | -1): ClipDef => {
  const foot = s > 0 ? "lf" : "rf";
  const rest = CARRY[foot];
  return react(
    s > 0 ? "hit_react_left_leg" : "hit_react_right_leg",
    1.45,
    {
      pel: [s * 0.08, -0.19, -0.02],
      pelR: [0.14, s * 0.15, -s * 0.2],
      spine: [0.22, -s * 0.15, s * 0.14],
      head: [0.2, 0, s * 0.1],
      [foot]: [rest[0] + s * 0.05, 0.14, rest[2] - 0.12, rest[3], 0.5, 0.3],
      rh: [-0.46, 0.8, 0.18],
      lh: [0.46, 0.82, 0.14],
    },
    {
      pel: [s * 0.03, -0.14, -0.06],
      pelR: [0.1, 0, -s * 0.08],
      spine: [0.16, 0, s * 0.04],
      head: [0.1, 0, 0],
      [foot]: [rest[0] + s * 0.02, 0.095, rest[2] - 0.17, rest[3], 0, 0],
    },
  );
};

const supine: Partial<Pose> = {
  pel: [0, -0.475, -0.42],
  pelR: [-1.5, 0, 0],
  spine: [-0.03, 0, 0],
  head: [0.14, 0.12, 0],
  beard: [0.05, 0],
  lh: [0.54, 0.86, -0.04],
  ld: [0.3, -0.9, 0],
  le: [0, 0, 1],
  rh: [-0.54, 0.82, -0.04],
  rd: [-0.2, -0.98, 0],
  re: [-1, 0, 0],
  lf: [0.21, 0.12, 0.12, 0.45, -0.75, 0],
  rf: [-0.2, 0.12, 0.08, -0.5, -0.65, 0],
  rp: [-1, 0, -0.2],
  lp: [1, 0, -0.2],
};

const reactions: ClipDef[] = [
  react(
    "hit_react_head",
    1.3,
    { head: [-0.8, 0.25, 0.18], spine: [-0.25, 0.08, 0], pel: [0, -0.04, -0.08], beard: [0.45, 0], lh: [0.46, 0.84, 0.12], rh: [-0.46, 0.8, 0.14] },
    { head: [0.3, -0.18, -0.2], spine: [0.08, -0.05, 0.05], pel: [0.03, -0.07, -0.08], beard: [-0.15, 0.1], rf: [-0.17, 0.095, -0.14, -0.3, 0, 0] },
  ),
  react(
    "hit_react_left_arm",
    1.15,
    { lh: [0.46, 0.8, -0.18], spine: [-0.06, 0.55, -0.1], pelR: [0, 0.18, 0], head: [0.12, -0.3, -0.1], pel: [-0.07, -0.05, -0.03], beard: [0, -0.18], open: [0.6, 0] },
    { lh: [0.32, 0.82, 0.22], spine: [0.14, 0.22, 0], head: [0.25, 0.1, 0], pel: [-0.04, -0.07, -0.02], open: [0.3, 0] },
  ),
  react(
    "hit_react_right_arm",
    1.15,
    { rh: [-0.48, 0.88, -0.16], rd: [-0.4, -0.3, 0.86], spine: [-0.06, -0.55, 0.1], pelR: [0, -0.18, 0], head: [0.12, 0.3, 0.1], pel: [0.07, -0.05, -0.03], beard: [0, 0.18], open: [0, 0.3] },
    { rh: [-0.34, 0.78, 0.2], spine: [0.14, -0.22, 0], head: [0.25, -0.1, 0], pel: [0.04, -0.07, -0.02] },
  ),
  react(
    "hit_react_chest",
    1.55,
    { spine: [-0.38, 0, 0], pelR: [-0.1, 0, 0], head: [0.28, 0, 0], pel: [0, -0.07, -0.16], lh: [0.5, 0.92, 0.2], rh: [-0.5, 0.86, 0.18], rf: [-0.18, 0.18, -0.12, -0.3, 0.2, 0], root: [0, 0, -0.08, 0], beard: [0.3, 0] },
    { spine: [0.34, 0.05, 0], head: [0.2, 0, 0], pel: [0, -0.14, -0.1], lh: [0.14, 0.9, 0.34], ld: [-1, 0, 0.2], root: [0, 0, -0.13, 0], rf: [-0.18, 0.095, -0.19, -0.35, 0, 0], beard: [-0.2, 0] },
  ),
  react(
    "hit_react_abdomen",
    1.6,
    { spine: [0.66, 0, 0], pelR: [0.22, 0, 0], head: [0.26, 0, 0], pel: [0, -0.13, -0.14], lh: [0.12, 0.76, 0.34], ld: [-1, 0, 0.2], rh: [-0.4, 0.74, 0.26], beard: [-0.45, 0], lf: [0.19, 0.095, -0.03, 0.2, 0, 0] },
    { spine: [0.55, 0.08, 0.05], pelR: [0.18, 0, 0], head: [-0.05, 0.1, 0], pel: [0.02, -0.17, -0.1], lh: [0.12, 0.76, 0.33], ld: [-1, 0, 0.2], beard: [-0.3, 0], rf: [-0.18, 0.095, -0.1, -0.3, 0, 0] },
  ),
  legReact(1),
  legReact(-1),
  def(
    "knockback_fall",
    G5,
    1.7,
    HALBERD,
    (ctx) =>
      keyed(
        {},
        [
          [0, {}],
          [0.12, { head: [-0.55, 0, 0], spine: [-0.34, 0, 0], pel: [0, -0.03, -0.1], lh: [0.5, 1.0, 0.24], rh: [-0.5, 0.98, 0.22], beard: [0.4, 0] }, "out"],
          [0.29, { ...supine, pel: [0, -0.18, -0.3], pelR: [-0.7, 0, 0], head: [0.3, 0, 0], lh: [0.46, 1.2, 0.18], rh: [-0.46, 1.16, 0.18], rf: [-0.18, 0.2, 0.1, -0.3, -0.5, 0], lf: [0.17, 0.095, -0.02, 0.28, -0.2, 0], root: [0, 0, -0.1, 0] }, "lin"],
          [0.48, { ...supine, pel: [0, -0.49, -0.42], head: [0.45, 0, 0], lf: [0.21, 0.26, 0.1, 0.45, -0.9, 0], rf: [-0.2, 0.32, 0.06, -0.5, -0.9, 0], root: [0, 0, -0.18, 0] }, "in"],
          [0.62, { ...supine, pel: [0, -0.405, -0.43], pelR: [-1.42, 0, 0], head: [-0.2, 0.05, 0], spine: [0.08, 0, 0], root: [0, 0, -0.2, 0], beard: [-0.2, 0] }, "out"],
          [0.76, { ...supine, pel: [0, -0.48, -0.42], head: [-0.08, 0.1, 0], root: [0, 0, -0.2, 0] }, "in"],
          [0.86, { ...supine, pel: [0, -0.46, -0.42], head: [0.2, 0.1, 0], root: [0, 0, -0.2, 0] }],
          [1, { ...supine, root: [0, 0, -0.2, 0] }],
        ],
        ctx,
      ),
    { clamp: true, events: [ev(0.48, "impact")] },
  ),
  def(
    "arise",
    G5,
    3.0,
    HALBERD,
    (ctx) =>
      keyed(
        {},
        [
          [0, { ...supine, root: [0, 0, -0.2, 0] }],
          [0.1, { ...supine, root: [0, 0, -0.2, 0], head: [0.45, -0.1, 0] }],
          [0.28, { root: [0, 0, -0.17, 0], pel: [0, -0.45, -0.28], pelR: [-0.6, 0.2, 0], spine: [0.4, 0.2, 0], head: [0.1, 0, 0], lw: [1], lh: [0.42, 0.2, -0.38], ld: [1, 0, 0.3], le: [0, -1, 0], rh: [-0.46, 0.7, 0.18], rd: [-0.1, -0.2, 0.97], lf: [0.2, 0.095, 0.14, 0.4, -0.2, 0], rf: [-0.2, 0.11, 0.02, -0.5, -0.4, 0] }],
          [0.5, { root: [0, 0, -0.1, 0], pel: [0, -0.35, -0.08], pelR: [0.34, -0.1, 0], spine: [0.34, 0, 0], head: [-0.34, 0, 0], lh: [0.22, 0.6, 0.32], ld: [1, 0, 0], rh: [-0.38, 0.74, 0.22], rd: [0.1, 0.98, 0.15], re: [0, 0, 1], lf: [0.18, 0.095, 0.15, 0.1, 0, 0], rf: [-0.17, 0.11, -0.27, -0.2, 1.15, 0.9], beard: [-0.2, 0] }],
          [0.64, { root: [0, 0, -0.08, 0], pel: [0, -0.33, -0.05], pelR: [0.34, -0.1, 0], spine: [0.42, 0, 0], head: [-0.2, 0, 0], lh: [0.22, 0.58, 0.32], ld: [1, 0, 0], rh: [-0.37, 0.76, 0.24], rd: [0.1, 0.98, 0.15], re: [0, 0, 1], lf: [0.18, 0.095, 0.15, 0.1, 0, 0], rf: [-0.17, 0.11, -0.27, -0.2, 1.15, 0.9] }],
          [0.84, { ...READY, pel: [0, -0.14, 0], spine: [0.22, -0.1, 0], root: [0, 0, -0.02, 0] }],
          [1, { ...READY }],
        ],
        ctx,
      ),
  ),
];

export const CLIP_DEFS: ClipDef[] = [...locomotion, ...turns, ...combat, ...targeted, ...defense, ...reactions];
export const CLIP_BY_NAME = new Map(CLIP_DEFS.map((d) => [d.name, d]));

/* -------------------------------------------------------------------------- */
/*                                   engine                                   */
/* -------------------------------------------------------------------------- */

/** Bakes clips on demand (per grip context) and crossfades them on an AnimationMixer. */
export class DwarfAnimationEngine {
  readonly mixer: THREE.AnimationMixer;
  current: THREE.AnimationAction | null = null;
  currentDef: ClipDef | null = null;
  private cache = new Map<string, THREE.AnimationClip>();

  constructor(root: THREE.Object3D) {
    this.mixer = new THREE.AnimationMixer(root);
  }

  get names() {
    return CLIP_DEFS.map((d) => d.name);
  }

  clip(def: ClipDef, ctx: BuildContext): THREE.AnimationClip {
    const key = `${def.name}|${ctx.twoHanded}|${ctx.leftKind}|${ctx.weapon?.tip.toFixed(2)}|${ctx.weapon?.butt.toFixed(2)}`;
    let c = this.cache.get(key);
    if (!c) {
      c = bakeClip(def.name, def.duration, def.build(ctx), ctx.weapon);
      // distinct names keep mixer actions separate between grip variants
      c.name = key;
      this.cache.set(key, c);
    }
    return c;
  }

  play(def: ClipDef, ctx: BuildContext, blend = 0.25) {
    const clip = this.clip(def, ctx);
    const next = this.mixer.clipAction(clip);
    const prev = this.current;
    next.reset();
    next.setLoop(def.loop ? THREE.LoopRepeat : THREE.LoopOnce, def.loop ? Infinity : 1);
    next.clampWhenFinished = true;
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (prev && prev !== next && blend > 0) {
      next.play();
      prev.crossFadeTo(next, blend, false);
    } else {
      if (blend <= 0) this.mixer.stopAllAction();
      else if (prev) prev.stop();
      next.play();
    }
    this.current = next;
    this.currentDef = def;
    return next;
  }

  update(dt: number) {
    this.mixer.update(dt);
  }

  /** Normalised time of the active clip. */
  get progress() {
    if (!this.current) return 0;
    return this.current.time / this.current.getClip().duration;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.cache.clear();
  }
}
