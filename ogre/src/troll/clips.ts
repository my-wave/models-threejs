/**
 * The full animation library. Coordinates: root space, +Z forward, +X = troll's LEFT.
 * Targeted attacks are named from the ENEMY's point of view (enemy's left = troll's -X side).
 */
import * as THREE from "three";
import type { ClipDef, ClipEvent, Key, Loadout, Pose, PosePatch } from "./TrollAnimationEngine";
import type { V3 } from "./sdf";

const { sin, cos, PI, max, min, abs } = Math;
const TAU = PI * 2;

export const IDLE: Pose = {
  yaw: 0,
  root: [0, 0, 0],
  hip: [0, -0.04, 0],
  hipR: [0, 0, 0],
  sp1: [0.04, 0, 0],
  sp2: [0.04, 0, 0],
  neck: [0, 0, 0],
  head: [-0.02, 0, 0],
  jaw: 0.02,
  clavL: [0, 0, 0],
  clavR: [0, 0, 0],
  handL: [0.82, 0.55, 0.5],
  aimL: [-0.5, 0, 0.85],
  knuckL: [-0.05, -1, 0.3],
  elbowL: [0.9, 0.15, -0.6],
  handR: [-0.82, 0.76, 0.43],
  aimR: [0.8, -0.3, 0.52],
  knuckR: [0, -0.9, -0.45],
  elbowR: [-0.9, 0.2, -0.6],
  relaxL: 0,
  relaxR: 0,
  gripL: 0.18,
  gripR: 1,
  footL: [0.52, 0.18, 0.02],
  footR: [-0.53, 0.18, -0.12],
  footRotL: [0, 0.24, 0],
  footRotR: [0, -0.3, 0],
  toeL: 0,
  toeR: 0,
  kneeL: [0.55, 0, 1],
  kneeR: [-0.55, 0, 1],
  two: 0,
  twoOff: 0.42,
  shield: [0, 0, 1],
  shieldW: 0,
  draw: 0,
  cock: 1,
  ammo: 0,
};

/** flat on the back, head toward -Z */
export const PRONE: Pose = {
  ...IDLE,
  root: [0, 0, 0.05],
  hip: [0, -0.7, -0.35],
  hipR: [-1.72, 0, 0],
  sp1: [0.05, 0, 0],
  sp2: [0.06, 0, 0],
  neck: [0.3, 0, 0],
  head: [0.55, 0, 0],
  jaw: 0.18,
  handL: [1.2, 0.17, -0.65],
  aimL: [0.3, 0, 1],
  knuckL: [1, -0.2, 0],
  elbowL: [1, 0.2, 0.4],
  handR: [-1.15, 0.2, -0.65],
  aimR: [-0.15, 0.05, 1],
  knuckR: [-1, -0.2, 0],
  elbowR: [-1, 0.2, 0.4],
  gripL: 0.3,
  footL: [0.55, 0.2, 0.22],
  footR: [-0.58, 0.2, 0.05],
  kneeL: [0.5, 1, 0.2],
  kneeR: [-0.6, 1, 0.2],
};

const add = (a: V3, x: number, y: number, z: number): V3 => [a[0] + x, a[1] + y, a[2] + z];
const smooth = (t: number) => {
  const c = min(1, max(0, t));
  return c * c * (3 - 2 * c);
};

/* -------------------------------- locomotion ------------------------------ */
function idle(t: number): PosePatch {
  const b = sin((t / 3.2) * TAU);
  const b2 = sin((t / 3.2) * TAU - 0.7);
  const shift = sin((t / 6.4) * TAU);
  return {
    hip: [0.045 * shift, -0.045 + 0.016 * b, 0],
    hipR: [0, 0.03 * shift, 0.02 * shift],
    sp1: [0.05 + 0.025 * b, 0, -0.012 * shift],
    sp2: [0.04 - 0.055 * b, 0, 0],
    neck: [0.02 * b2, 0.06 * sin((t / 6.4) * TAU + 1), 0],
    head: [-0.02 + 0.02 * b2, 0.08 * sin((t / 6.4) * TAU + 1.3), 0],
    jaw: 0.03 + 0.05 * max(0, -b),
    clavL: [0, 0, 0.05 * b],
    clavR: [0, 0, -0.05 * b],
    handL: add(IDLE.handL, 0.015 * shift, 0.03 * b2, 0.012 * b),
    handR: add(IDLE.handR, 0.015 * shift, 0.028 * b2, 0),
    gripL: 0.2 + 0.08 * b2,
  };
}

/** foot path for a cyclic gait: phase 0 = heel strike in front */
function step(p: number, stride: number, lift: number, duty: number) {
  p = ((p % 1) + 1) % 1;
  if (p < duty) return { z: stride * (0.5 - p / duty), y: 0, pitch: p > duty - 0.14 ? ((p - duty + 0.14) / 0.14) * 0.45 : 0, toe: p > duty - 0.14 ? -0.4 * ((p - duty + 0.14) / 0.14) : 0 };
  const u = (p - duty) / (1 - duty);
  return { z: stride * (-0.5 + smooth(u)), y: lift * sin(u * PI), pitch: 0.45 * cos(u * PI) - 0.1 * sin(u * PI), toe: -0.2 * (1 - u) };
}

function walk(t: number): PosePatch {
  const u = t / 1.9;
  const L = step(u, 0.72, 0.22, 0.62);
  const R = step(u + 0.5, 0.72, 0.22, 0.62);
  const sway = sin(u * TAU - 0.35);
  const bob = cos(u * TAU * 2);
  const swing = cos(u * TAU);
  return {
    hip: [0.11 * sway, -0.085 - 0.045 * bob, 0],
    hipR: [0.04, 0.14 * swing, -0.07 * sway],
    sp1: [0.09 + 0.03 * bob, -0.1 * swing, 0.09 * sway],
    sp2: [0.08, -0.14 * swing, 0.08 * sway],
    neck: [-0.03, 0.1 * swing, -0.07 * sway],
    head: [-0.06 - 0.04 * bob, 0.08 * swing, -0.05 * sway],
    footL: [0.5, 0.18 + L.y, -0.06 + L.z],
    footR: [-0.5, 0.18 + R.y, -0.06 + R.z],
    footRotL: [L.pitch, 0.16, 0],
    footRotR: [R.pitch, -0.18, 0],
    toeL: L.toe,
    toeR: R.toe,
    handL: [0.86 + 0.05 * sway, 0.62 + 0.09 * abs(swing) - 0.04 * bob, 0.28 - 0.36 * swing],
    handR: [-0.86 + 0.05 * sway, 0.8 + 0.07 * swing - 0.04 * bob, 0.3 + 0.34 * swing],
    aimR: [0.62, -0.42 + 0.18 * swing, 0.66],
    gripL: 0.35,
  };
}

function run(t: number): PosePatch {
  const u = t / 1.05;
  const L = step(u, 1.12, 0.4, 0.42);
  const R = step(u + 0.5, 1.12, 0.4, 0.42);
  const swing = cos(u * TAU);
  const bob = cos(u * TAU * 2 + 0.6);
  const armL = step(u + 0.5, 1.0, 0.36, 0.45);
  const armR = step(u, 0.75, 0.26, 0.45);
  return {
    hip: [0.07 * sin(u * TAU), -0.24 + 0.09 * bob, 0.02],
    hipR: [0.2, 0.18 * swing, 0.04 * sin(u * TAU)],
    sp1: [0.26 - 0.07 * bob, -0.13 * swing, 0],
    sp2: [0.22, -0.18 * swing, 0],
    neck: [-0.28, 0.14 * swing, 0],
    head: [-0.34, 0.1 * swing, 0],
    jaw: 0.3 + 0.1 * bob,
    clavL: [0, -0.22 * swing, 0.12 * max(0, -swing)],
    clavR: [0, -0.22 * swing, -0.12 * max(0, swing)],
    footL: [0.45, 0.18 + L.y, -0.16 + L.z],
    footR: [-0.45, 0.18 + R.y, -0.16 + R.z],
    footRotL: [L.pitch * 1.4, 0.1, 0],
    footRotR: [R.pitch * 1.4, -0.1, 0],
    toeL: L.toe,
    toeR: R.toe,
    handL: [0.72, 0.2 + armL.y, 0.66 + armL.z * 0.8],
    handR: [-0.92, 0.54 + armR.y, 0.5 + armR.z * 0.8],
    aimL: [-1, 0, 0.3],
    knuckL: [0, -1, 0.15],
    aimR: [0.35, -0.12, 0.93],
    elbowL: [1, 0.5, -0.5],
    elbowR: [-1, 0.5, -0.5],
    gripL: 0.9,
  };
}

function sneak(t: number): PosePatch {
  const u = t / 3;
  const L = step(u, 0.6, 0.27, 0.68);
  const R = step(u + 0.5, 0.6, 0.27, 0.68);
  const sway = sin(u * TAU - 0.3);
  const swing = cos(u * TAU);
  const scan = sin(u * TAU) * 0.65 + sin(u * TAU * 2) * 0.2;
  return {
    hip: [0.13 * sway, -0.45 + 0.025 * cos(u * TAU * 2), -0.08],
    hipR: [0.22, 0.1 * swing, -0.04 * sway],
    sp1: [0.28, -0.07 * swing, 0.05 * sway],
    sp2: [0.2, -0.08 * swing, 0],
    neck: [-0.3, scan * 0.55, 0],
    head: [-0.38, scan * 0.65, scan * 0.1],
    jaw: 0,
    footL: [0.6, 0.18 + L.y, -0.02 + L.z],
    footR: [-0.6, 0.18 + R.y, -0.02 + R.z],
    footRotL: [-L.pitch * 0.7, 0.3, 0],
    footRotR: [-R.pitch * 0.7, -0.3, 0],
    kneeL: [1, 0, 0.8],
    kneeR: [-1, 0, 0.8],
    handL: [0.86, 0.24 + 0.14 * max(0, sin(u * TAU + PI)), 0.72 - 0.2 * swing],
    handR: [-0.98, 0.45 + 0.06 * sway, 0.42 + 0.18 * swing],
    aimL: [-0.9, 0, 0.45],
    knuckL: [0, -0.7, 0.7],
    aimR: [0.25, 0.05, 0.97],
    elbowL: [1, 0.6, -0.4],
    elbowR: [-1, 0.6, -0.4],
    gripL: 0.1,
  };
}

/* ---------------------------------- turns --------------------------------- */
export const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Direction = (typeof DIRECTIONS)[number];
/** +Z is north, -X (troll's right) is east. */
export const headingOf = (d: Direction) => -DIRECTIONS.indexOf(d) * (PI / 4);

/**
 * Turn-in-place by `delta` radians. Feet are solved in world space: each one stays planted
 * until its own stepping window, while the body rotates above it.
 */
export function makeTurn(name: string, delta: number): ClipDef {
  delta = Math.atan2(sin(delta), cos(delta));
  const steps = abs(delta) > 1.7 ? 2 : 1;
  const duration = 0.9 * steps + 0.25;
  const lead: "L" | "R" = delta >= 0 ? "L" : "R";
  const UP = new THREE.Vector3(0, 1, 0);
  const homes = { L: new THREE.Vector3(...IDLE.footL), R: new THREE.Vector3(...IDLE.footR) };
  const rot = { L: IDLE.footRotL[1], R: IDLE.footRotR[1] };
  const slot = 1 / (steps * 2);
  const fn = (t: number): PosePatch => {
    const u = min(1, max(0, t / (duration - 0.1)));
    const yaw = delta * smooth(u);
    const foot = (side: "L" | "R") => {
      let angle = 0;
      let lift = 0;
      for (let s = 0; s < steps; s++) {
        const start = (s * 2 + (side === lead ? 0 : 1)) * slot;
        const p = min(1, max(0, (u - start) / slot));
        angle += (delta / steps) * smooth(p);
        if (p > 0 && p < 1) lift = sin(p * PI);
      }
      if (abs(delta) < 0.05 && side === lead) lift = sin(min(1, u * 2) * PI) * 0.6;
      const world = homes[side].clone().applyAxisAngle(UP, angle);
      world.y += lift * 0.24;
      const local = world.applyAxisAngle(UP, -yaw);
      return { p: [local.x, local.y, local.z] as V3, r: [lift * 0.3, rot[side] + angle - yaw, 0] as V3, lift };
    };
    const L = foot("L");
    const R = foot("R");
    const effort = sin(u * PI);
    const lean = L.lift - R.lift;
    return {
      yaw,
      footL: L.p,
      footR: R.p,
      footRotL: L.r,
      footRotR: R.r,
      hip: [-0.11 * lean, -0.04 - 0.09 * effort, 0],
      hipR: [0, 0, 0.07 * lean],
      sp1: [0.05 + 0.05 * effort, delta * 0.07 * effort, -0.05 * lean],
      sp2: [0.04, delta * 0.07 * effort, 0],
      neck: [0, delta * 0.16 * effort, 0],
      head: [-0.02, delta * 0.2 * effort, 0],
    };
  };
  return { name, category: "Facing", duration, base: IDLE, fn };
}

/* --------------------------------- helpers -------------------------------- */
interface Opts {
  events?: ClipEvent[];
  loadout?: Loadout;
  base?: Pose;
  next?: string;
}

/** One-shot that starts and ends on its base pose. */
function shot(name: string, category: ClipDef["category"], duration: number, keys: Key[], o: Opts = {}): ClipDef {
  return {
    name,
    category,
    duration,
    base: o.base ?? IDLE,
    keys: [{ t: 0 }, ...keys, { t: duration }],
    events: o.events,
    loadout: o.loadout,
    next: o.next,
  };
}

const ev = (t: number, type: ClipEvent["type"]): ClipEvent => ({ t, type });
/** hold a pose between t0 and t1 */
const hold = (t0: number, t1: number, p: PosePatch): Key[] => [{ t: t0, ...p }, { t: t1, ...p }];
const lunge = (z: number, y = -0.14): PosePatch => ({
  hip: [0, y, z],
  footL: [0.55, 0.18, 0.02 + z * 1.5],
});

/* ------------------------------- build the set ---------------------------- */
export function buildClipDefs(): ClipDef[] {
  const defs: ClipDef[] = [];
  const loco = (name: string, duration: number, fn: (t: number) => PosePatch, events: ClipEvent[] = []) =>
    defs.push({ name, category: "Locomotion", duration, loop: true, base: IDLE, fn, events });

  loco("idle", 6.4, idle);
  loco("walk", 1.9, walk, [ev(0.02, "step"), ev(0.97, "step")]);
  loco("run", 1.05, run, [ev(0.02, "step"), ev(0.54, "step")]);
  loco("crouch/sneak", 3, sneak);

  /* taunt: chest beat, raised club, roar, stomp */
  const roar: PosePatch = {
    hip: [0, -0.06, -0.04],
    sp1: [-0.14, 0, 0],
    sp2: [-0.2, -0.1, 0],
    neck: [-0.1, 0, 0],
    head: [-0.2, 0, 0],
    jaw: 0.6,
    handR: [-0.92, 2.55, 0.3],
    aimR: [-0.15, 0.95, 0.3],
    knuckR: [1, 0.2, 0],
    elbowR: [-1, -0.1, -0.2],
    elbowL: [1, -0.1, 0.1],
    aimL: [0, 1, 0.2],
    knuckL: [-1, 0, -0.2],
    gripL: 1,
    relaxL: 0,
  };
  const beat = (t: number, inward: boolean): Key => ({ t, ...roar, handL: inward ? [0.16, 1.55, 0.6] : [0.62, 1.68, 0.92] });
  const up: PosePatch = { footL: [0.55, 0.62, 0.18], footRotL: [-0.25, 0.24, 0] };
  defs.push(
    shot(
      "taunt",
      "Locomotion",
      3.4,
      [
        beat(0.5, false),
        beat(0.72, true),
        beat(0.92, false),
        beat(1.12, true),
        beat(1.32, false),
        beat(1.52, true),
        { ...beat(1.95, false), ...up },
        { ...beat(2.2, true), footL: [0.58, 0.18, 0.22], hip: [0.08, -0.2, 0.05], sp1: [0.1, 0, 0], jaw: 0.7, ease: true },
        { ...beat(2.7, false), hip: [0, -0.08, 0], jaw: 0.55 },
      ],
      { events: [ev(0.6, "roar"), ev(2.2, "impact")] },
    ),
  );

  for (const d of DIRECTIONS) defs.push(makeTurn(`turn_${d}`, headingOf(d)));

  /* ------------------------------- attacks -------------------------------- */
  const A = (name: string, duration: number, keys: Key[], o: Opts = {}) => defs.push(shot(name, "Attacks", duration, keys, o));

  A(
    "hit_left_weapon",
    1.4,
    [
      { t: 0.32, handL: [1.35, 1.75, -0.25], aimL: [0.3, 0.7, -0.65], knuckL: [0.5, 0, 0.85], gripL: 1, elbowL: [0.8, -0.2, -1], sp1: [0.02, 0.3, 0], sp2: [0, 0.35, 0], head: [0, -0.4, 0], jaw: 0.25 },
      { t: 0.5, handL: [0.7, 1.55, 1.2], aimL: [0.65, 0.15, 0.75], knuckL: [-0.75, 0, 0.65], gripL: 1, elbowL: [1, 0.1, -0.3], sp1: [0.1, -0.2, 0], sp2: [0.12, -0.3, 0], head: [0, 0.2, 0], jaw: 0.45, ...lunge(0.12) },
      { t: 0.68, handL: [-0.4, 1.2, 0.9], aimL: [-0.8, -0.1, 0.55], knuckL: [-0.55, -0.1, -0.8], gripL: 1, elbowL: [1, 0.3, 0.2], sp1: [0.14, -0.4, 0], sp2: [0.16, -0.45, 0], head: [0, 0.55, 0], ...lunge(0.12) },
      { t: 0.95, handL: [-0.2, 0.95, 0.85], aimL: [-0.8, -0.3, 0.5], gripL: 1, sp2: [0.1, -0.3, 0] },
    ],
    { loadout: { L: "axe_battle" }, events: [ev(0.5, "impact")] },
  );

  A(
    "hit_right_weapon",
    1.7,
    [
      { t: 0.5, handR: [-0.62, 2.72, -0.05], aimR: [0.1, 0.35, -0.93], knuckR: [0, 0.93, 0.35], elbowR: [-1, 0.2, 0.4], hip: [-0.04, 0.02, -0.12], sp1: [-0.18, -0.2, 0], sp2: [-0.24, -0.25, 0], head: [0.05, 0.3, 0], jaw: 0.5, handL: [0.9, 1.35, 0.8], footR: [-0.55, 0.18, -0.2] },
      { t: 0.72, handR: [-0.42, 1.7, 1.28], aimR: [0.05, 0.55, 0.83], knuckR: [0, -0.83, 0.55], elbowR: [-1, 0.2, -0.1], sp1: [0.12, 0, 0], sp2: [0.14, 0.05, 0], jaw: 0.55, handL: [1.0, 1.0, 0.45], ...lunge(0.14) },
      { t: 0.86, ease: true, handR: [-0.32, 0.55, 1.22], aimR: [0.05, -0.38, 0.92], knuckR: [0, -0.92, -0.38], sp1: [0.34, 0.12, 0], sp2: [0.32, 0.18, 0], neck: [-0.2, 0, 0], head: [-0.22, -0.1, 0], jaw: 0.35, handL: [1.1, 0.7, 0.1], ...lunge(0.24, -0.34) },
      { t: 1.12, handR: [-0.32, 0.54, 1.2], aimR: [0.05, -0.38, 0.92], knuckR: [0, -0.92, -0.38], sp1: [0.3, 0.1, 0], sp2: [0.3, 0.15, 0], neck: [-0.18, 0, 0], head: [-0.2, -0.1, 0], handL: [1.08, 0.7, 0.15], ...lunge(0.22, -0.3) },
    ],
    { events: [ev(0.86, "impact")] },
  );

  const twoH: PosePatch = { two: 1, twoOff: -0.22, gripL: 1, relaxL: 0 };
  A(
    "hit_two_handed",
    1.9,
    [
      { t: 0.5, ...twoH, handR: [-0.9, 1.75, 0.25], aimR: [-0.3, 0.75, -0.6], knuckR: [0.3, -0.4, -0.85], elbowR: [-1, -0.4, -0.4], elbowL: [0.5, -0.8, 0.5], sp1: [0, -0.45, 0], sp2: [-0.05, -0.5, 0], neck: [0, 0.4, 0], head: [0, 0.45, 0], hip: [-0.1, -0.12, 0], jaw: 0.35 },
      { t: 0.72, ...twoH, handR: [-0.6, 1.45, 1.1], aimR: [-0.9, 0.15, 0.4], knuckR: [0.4, 0, 0.9], elbowR: [-1, -0.5, 0], elbowL: [0.8, -0.7, 0], sp1: [0.1, -0.1, 0], sp2: [0.1, -0.1, 0], neck: [0, 0.1, 0], hip: [0, -0.16, 0.1], jaw: 0.55 },
      { t: 0.92, ...twoH, handR: [0.35, 1.42, 1.05], aimR: [0.55, 0.1, 0.83], knuckR: [0.83, 0, -0.55], elbowR: [-0.6, -0.8, 0], elbowL: [1, -0.4, -0.2], sp1: [0.1, 0.35, 0], sp2: [0.12, 0.45, 0], neck: [0, -0.35, 0], head: [0, -0.35, 0], hip: [0.1, -0.16, 0.08], jaw: 0.45 },
      { t: 1.18, ...twoH, handR: [0.62, 1.65, 0.3], aimR: [0.45, 0.6, -0.66], knuckR: [0.2, 0, -1], elbowR: [-0.4, -0.9, 0.2], elbowL: [1, -0.3, -0.4], sp1: [0.05, 0.5, 0], sp2: [0.05, 0.55, 0], neck: [0, -0.45, 0], head: [0, -0.4, 0], hip: [0.12, -0.12, 0] },
    ],
    { loadout: { L: null }, events: [ev(0.8, "impact")] },
  );

  const guardL: PosePatch = { shieldW: 1, shield: [0.1, 0, 1], handL: [0.3, 1.3, 0.92], aimL: [0, 1, 0], knuckL: [-1, 0, 0.3], elbowL: [1, -0.1, 0], gripL: 1 };
  A(
    "hit_shield",
    1.3,
    [
      { t: 0.35, ...guardL, handL: [0.85, 1.35, 0.2], shield: [0.6, 0, 0.8], sp2: [0, 0.3, 0], head: [0, -0.25, 0] },
      { t: 0.52, ease: true, ...guardL, handL: [0.2, 1.55, 1.42], shield: [-0.8, 0, 0.6], elbowL: [1, 0.2, 0], sp1: [0.14, -0.3, 0], sp2: [0.12, -0.4, 0], head: [0, 0.4, 0], jaw: 0.4, ...lunge(0.2, -0.12) },
      { t: 0.75, ...guardL, handL: [0.25, 1.5, 1.3], shield: [-0.7, 0, 0.7], sp2: [0.1, -0.3, 0], ...lunge(0.16, -0.1) },
    ],
    { loadout: { shield: true, L: null }, events: [ev(0.52, "impact")] },
  );

  A(
    "shield_bash",
    2.1,
    [
      { t: 0.45, ...guardL, handL: [0.15, 1.05, 0.8], hip: [0, -0.3, -0.18], sp1: [0.22, 0.2, 0], sp2: [0.2, 0.25, 0], head: [-0.3, -0.3, 0], handR: [-0.95, 0.85, -0.05] },
      { t: 0.75, ...guardL, handL: [0.08, 1.2, 1.15], root: [0, 0, 0.45], hip: [0, -0.28, 0.1], sp1: [0.3, 0.1, 0], sp2: [0.24, 0, 0], neck: [-0.15, 0, 0], head: [-0.32, 0, 0], footR: [-0.5, 0.45, 0.35], jaw: 0.5 },
      { t: 0.98, ease: true, ...guardL, handL: [0.05, 1.3, 1.48], root: [0, 0, 0.95], hip: [0, -0.24, 0.18], sp1: [0.3, -0.3, 0], sp2: [0.2, -0.4, 0], neck: [-0.15, 0.25, 0], head: [-0.25, 0.3, 0], footL: [0.5, 0.18, 0.4], footR: [-0.55, 0.18, -0.3], jaw: 0.6, handR: [-1.0, 1.1, -0.1] },
      { t: 1.3, ...guardL, handL: [0.1, 1.3, 1.35], root: [0, 0, 1.0], hip: [0, -0.2, 0.1], sp1: [0.2, -0.2, 0], sp2: [0.14, -0.3, 0], head: [-0.2, 0.2, 0], footL: [0.5, 0.18, 0.3], footR: [-0.55, 0.18, -0.25] },
      { t: 1.7, root: [0, 0, 0.45], footL: [0.52, 0.4, 0.05], shieldW: 0.3 },
    ],
    { loadout: { shield: true, L: null }, events: [ev(0.98, "impact")] },
  );

  /* bow: bow in left fist, right hand draws */
  const stance: PosePatch = {
    sp1: [0.02, -0.34, 0],
    sp2: [-0.02, -0.34, 0],
    neck: [0, 0.3, 0],
    head: [0, 0.36, 0.08],
    footL: [0.45, 0.18, 0.3],
    footRotL: [0, -0.1, 0],
    footR: [-0.55, 0.18, -0.32],
    footRotR: [0, -0.9, 0],
  };
  const aimBow: PosePatch = { ...stance, handL: [0.3, 1.82, 1.4], aimL: [0.12, 0.99, 0], knuckL: [0, 0, 1], elbowL: [1, -0.6, 0], gripL: 1 };
  const nockR: PosePatch = { handR: [0.16, 1.82, 1.06], aimR: [-0.2, 0.98, 0], knuckR: [1, 0.2, 0.1], elbowR: [-1, 0.2, -0.4], gripR: 0.85 };
  const fullDraw: PosePatch = { handR: [-0.32, 1.95, 0.42], aimR: [-0.1, 0.99, 0], knuckR: [0.85, 0, 0.5], elbowR: [-1, 0.25, -0.5], gripR: 0.85, clavR: [0, 0.25, 0] };
  const bowLoad: Loadout = { L: "bow_short", R: null };

  A(
    "shoot_bow",
    2.6,
    [
      { t: 0.4, ...aimBow, ...nockR, draw: 0 },
      { t: 0.55, ...aimBow, ...nockR, draw: 1 },
      { t: 1.15, ...aimBow, ...fullDraw, draw: 1, jaw: 0.1, hip: [0, -0.1, -0.05] },
      { t: 1.6, ...aimBow, ...fullDraw, handR: [-0.34, 1.96, 0.4], draw: 1, hip: [0, -0.1, -0.05], jaw: 0.05, ease: true },
      { t: 1.68, ...aimBow, ...fullDraw, handR: [-0.55, 2.0, 0.2], gripR: 0.15, draw: 0, sp2: [-0.08, -0.3, 0], jaw: 0.3 },
      { t: 2.05, ...aimBow, ...fullDraw, handR: [-0.65, 1.9, 0.12], gripR: 0.2 },
    ],
    { loadout: bowLoad, events: [ev(1.62, "arrow")] },
  );

  const lowBow: PosePatch = { handL: [0.55, 1.15, 1.0], aimL: [-0.35, 0.92, 0.15], knuckL: [0, -0.16, 1], elbowL: [1, -0.2, -0.3], gripL: 1, sp2: [0.08, -0.15, 0], head: [0.12, 0.1, 0] };
  const quiver: PosePatch = { handR: [-0.7, 2.3, -0.35], aimR: [0.2, -0.2, -1], knuckR: [0, -1, 0.2], elbowR: [-1, 0.4, 0.6], gripR: 0.8, sp2: [-0.05, -0.2, 0], head: [0.1, -0.2, 0] };
  A(
    "reload_bow",
    2.4,
    [
      { t: 0.55, ...lowBow, ...quiver, ammo: 0 },
      { t: 0.7, ...lowBow, ...quiver, ammo: 1 },
      { t: 1.35, ...lowBow, handR: [0.32, 1.3, 0.92], aimR: [-0.4, 0.9, 0], knuckR: [1, 0.4, 0.1], gripR: 0.85, ammo: 1, draw: 0, head: [0.22, 0.15, 0] },
      { t: 1.5, ...lowBow, handR: [0.36, 1.2, 0.86], aimR: [-0.4, 0.9, 0], knuckR: [1, 0.4, 0.1], gripR: 0.85, ammo: 0, draw: 1, head: [0.24, 0.15, 0] },
      { t: 2.0, ...lowBow, handR: [0.2, 1.22, 0.75], aimR: [-0.4, 0.9, 0], knuckR: [1, 0.4, 0.1], gripR: 0.85, draw: 1 },
    ],
    { loadout: bowLoad },
  );

  /* crossbow */
  const aimX: PosePatch = {
    sp1: [0.08, -0.12, 0],
    sp2: [0.02, -0.14, 0],
    neck: [0, 0.1, 0],
    head: [0.02, 0.14, 0.1],
    handR: [-0.3, 1.52, 0.92],
    aimR: [0.04, 0.02, 1],
    knuckR: [0, -1, 0],
    elbowR: [-1, -0.4, -0.2],
    two: 1,
    twoOff: 0.5,
    elbowL: [1, -0.6, 0],
    gripL: 0.8,
    footL: [0.48, 0.18, 0.24],
    footR: [-0.55, 0.18, -0.28],
  };
  A(
    "shoot_crossbow",
    2.0,
    [
      { t: 0.5, ...aimX },
      { t: 0.95, ...aimX, ease: true },
      { t: 1.06, ...aimX, handR: [-0.34, 1.68, 0.64], aimR: [0.04, 0.4, 0.92], knuckR: [0, -0.92, 0.4], sp1: [-0.1, -0.15, 0], sp2: [-0.16, -0.2, 0], head: [-0.14, 0.2, 0.1], hip: [0, -0.06, -0.14], cock: 0, jaw: 0.4, ease: true },
      { t: 1.45, ...aimX, handR: [-0.34, 1.35, 0.82], cock: 0 },
    ],
    { loadout: { R: "crossbow", L: null }, events: [ev(0.98, "bolt")] },
  );

  const stirrup: PosePatch = {
    hip: [0, -0.3, -0.08],
    sp1: [0.36, 0, 0],
    sp2: [0.34, 0, 0],
    neck: [-0.15, 0, 0],
    head: [-0.05, 0, 0],
    handR: [-0.05, 0.98, 0.86],
    aimR: [0, -0.98, 0.16],
    knuckR: [0, -0.16, -0.98],
    elbowR: [-1, 0.2, -0.3],
    footR: [-0.14, 0.2, 0.62],
    footRotR: [0.1, -0.1, 0],
    two: 0,
    elbowL: [1, 0.2, -0.3],
    gripL: 1,
    cock: 0,
  };
  const pull = (y: number): PosePatch => ({ ...stirrup, handL: [0.1, y, 0.82], aimL: [-1, 0, 0], knuckL: [0, -0.3, -1] });
  A(
    "reload_crossbow",
    3.0,
    [
      { t: 0.6, ...pull(0.72) },
      { t: 1.0, ...pull(0.7), hip: [0, -0.38, -0.08] },
      { t: 1.55, ...pull(1.15), sp1: [0.18, 0, 0], sp2: [0.16, 0, 0], jaw: 0.3, cock: 1, ease: true },
      { t: 1.95, ...aimX, handR: [-0.35, 1.2, 0.8], two: 0, handL: [0.75, 1.0, 0.3], cock: 1 },
      { t: 2.4, ...aimX, handR: [-0.3, 1.35, 0.85], cock: 1 },
    ],
    { loadout: { R: "crossbow", L: null } },
  );

  A(
    "throw_axe",
    1.8,
    [
      { t: 0.6, handR: [-0.8, 2.5, -0.55], aimR: [0, 0.2, -1], knuckR: [0, 1, 0.2], elbowR: [-1, 0.3, 0.3], sp1: [-0.12, -0.35, 0], sp2: [-0.18, -0.35, 0], neck: [0, 0.3, 0], head: [0, 0.35, 0], handL: [0.6, 1.75, 1.2], aimL: [0, 1, 0], knuckL: [0, 0, 1], hip: [-0.06, -0.04, -0.16], footL: [0.5, 0.35, 0.3], jaw: 0.4 },
      { t: 0.85, handR: [-0.55, 2.05, 1.15], aimR: [0, 0.75, 0.66], knuckR: [0, -0.66, 0.75], sp1: [0.2, 0.2, 0], sp2: [0.22, 0.3, 0], head: [-0.1, -0.2, 0], handL: [1.05, 1.0, 0.1], jaw: 0.6, ...lunge(0.22, -0.2) },
      { t: 1.1, handR: [0.05, 0.7, 0.9], aimR: [0.2, -0.8, 0.55], knuckR: [0, -0.5, -0.85], gripR: 0.2, sp1: [0.34, 0.3, 0], sp2: [0.3, 0.4, 0], head: [-0.3, -0.35, 0], handL: [1.05, 0.85, -0.15], ...lunge(0.2, -0.24) },
    ],
    { loadout: { R: "axe_hand" }, events: [ev(0.84, "axe")] },
  );

  A(
    "throw_javelin",
    2.2,
    [
      { t: 0.55, handR: [-0.85, 2.3, -0.45], aimR: [0.06, 0.1, 1], knuckR: [0, 1, -0.1], elbowR: [-1, -0.3, -0.1], sp1: [-0.08, -0.45, 0], sp2: [-0.14, -0.45, 0], neck: [0, 0.38, 0], head: [-0.05, 0.45, 0], handL: [0.55, 1.85, 1.25], aimL: [0, 1, 0], knuckL: [0, 0, 1], hip: [0, -0.1, -0.2], footL: [0.5, 0.18, 0.42], footR: [-0.55, 0.18, -0.35] },
      { t: 1.0, handR: [-0.9, 2.32, -0.6], aimR: [0.06, 0.18, 0.98], knuckR: [0, 0.98, -0.18], elbowR: [-1, -0.3, -0.1], sp1: [-0.14, -0.5, 0], sp2: [-0.18, -0.5, 0], neck: [0, 0.4, 0], head: [-0.05, 0.5, 0], handL: [0.5, 1.9, 1.28], aimL: [0, 1, 0], knuckL: [0, 0, 1], hip: [-0.05, -0.16, -0.26], footL: [0.5, 0.4, 0.45], footR: [-0.55, 0.18, -0.35], jaw: 0.3 },
      { t: 1.22, handR: [-0.5, 2.2, 1.05], aimR: [0.04, 0.1, 1], knuckR: [0, -0.1, -1], sp1: [0.14, 0.2, 0], sp2: [0.2, 0.3, 0], neck: [-0.1, -0.2, 0], head: [-0.15, -0.2, 0], handL: [1.05, 1.1, 0.1], jaw: 0.6, ...lunge(0.28, -0.2) },
      { t: 1.5, handR: [0.15, 0.85, 0.95], aimR: [0.3, -0.7, 0.65], knuckR: [0, -0.65, -0.75], gripR: 0.2, sp1: [0.34, 0.35, 0], sp2: [0.3, 0.45, 0], head: [-0.32, -0.4, 0], handL: [1.0, 0.9, -0.2], ...lunge(0.28, -0.28) },
    ],
    { loadout: { R: "javelin" }, events: [ev(1.19, "javelin")] },
  );

  A(
    "blind_sand",
    1.8,
    [
      { t: 0.5, hip: [0.08, -0.5, 0], sp1: [0.34, 0.2, 0], sp2: [0.26, 0.2, 0], neck: [-0.2, 0, 0], head: [-0.34, -0.1, 0], handL: [0.85, 0.16, 0.6], aimL: [-1, 0, 0.3], knuckL: [-0.2, -0.3, 1], elbowL: [1, 0.3, -0.5], gripL: 0.1, handR: [-1.0, 0.7, 0.1], kneeL: [1, 0, 0.8], kneeR: [-1, 0, 0.8] },
      { t: 0.7, hip: [0.08, -0.5, -0.02], sp1: [0.34, 0.25, 0], sp2: [0.26, 0.28, 0], head: [-0.34, -0.2, 0], handL: [1.05, 0.2, 0.1], aimL: [-1, 0, 0], knuckL: [0, -1, 0.2], gripL: 1, kneeL: [1, 0, 0.8], kneeR: [-1, 0, 0.8] },
      { t: 0.95, ease: true, hip: [0, -0.14, 0.16], sp1: [-0.02, -0.3, 0], sp2: [-0.08, -0.4, 0], head: [-0.05, 0.35, 0], handL: [0.3, 1.95, 1.4], aimL: [-1, 0, 0], knuckL: [0, 0.5, 0.86], elbowL: [1, -0.3, 0], gripL: 0, jaw: 0.5, footL: [0.55, 0.18, 0.3] },
      { t: 1.25, hip: [0, -0.1, 0.12], sp2: [0, -0.3, 0], handL: [0.1, 2.0, 1.15], aimL: [-1, 0, 0], knuckL: [0, 0.8, 0.6], gripL: 0, jaw: 0.3, footL: [0.55, 0.18, 0.28] },
    ],
    { loadout: { L: null }, events: [ev(0.88, "sand")] },
  );

  /* disarm: circular bind then a violent upward wrench */
  const circle = (t: number, a: number): Key => ({
    t,
    handR: [-0.35 + cos(a) * 0.3, 1.35 + sin(a) * 0.3, 1.05],
    aimR: [cos(a) * 0.45 + 0.25, sin(a) * 0.45 + 0.1, 0.8],
    knuckR: [0, -0.9, 0.2],
    sp2: [0.12, cos(a) * 0.15, sin(a) * 0.08],
    handL: [0.9, 1.2, 0.7],
    ...lunge(0.1, -0.16),
  });
  A(
    "disarm",
    1.9,
    [
      circle(0.3, PI),
      circle(0.48, PI * 1.5),
      circle(0.64, PI * 2),
      circle(0.8, PI * 2.5),
      circle(0.96, PI * 3),
      { t: 1.18, ease: true, handR: [-1.0, 2.6, 0.55], aimR: [-0.55, 0.8, 0.2], knuckR: [0.8, 0.55, 0.2], elbowR: [-1, -0.2, -0.3], sp1: [-0.12, -0.3, 0], sp2: [-0.16, -0.35, 0], head: [-0.1, 0.25, 0], jaw: 0.55, hip: [0, -0.02, 0] },
      { t: 1.4, handR: [-1.1, 2.55, 0.35], aimR: [-0.75, 0.6, 0], knuckR: [0.6, 0.8, 0.2], elbowR: [-1, -0.2, -0.3], sp2: [-0.12, -0.3, 0], jaw: 0.4 },
    ],
    { events: [ev(1.1, "impact")] },
  );

  const thrust: PosePatch = { two: 1, twoOff: 0.55, gripL: 1, aimR: [0.14, -0.04, 1], knuckR: [1, -0.2, -0.14], elbowR: [-1, 0, -0.5], elbowL: [1, -0.5, 0] };
  A(
    "impale",
    1.9,
    [
      { t: 0.55, ...thrust, handR: [-0.72, 1.3, -0.1], sp1: [0.05, -0.4, 0], sp2: [0, -0.4, 0], neck: [0, 0.32, 0], head: [0, 0.36, 0], hip: [-0.05, -0.2, -0.24], footL: [0.52, 0.18, 0.2], footR: [-0.55, 0.18, -0.3] },
      { t: 0.82, ease: true, ...thrust, handR: [-0.3, 1.25, 0.95], sp1: [0.25, 0.1, 0], sp2: [0.2, 0.15, 0], neck: [-0.15, -0.1, 0], head: [-0.2, -0.1, 0], hip: [0, -0.36, 0.36], footL: [0.55, 0.18, 0.72], footR: [-0.55, 0.18, -0.34], toeR: -0.3, jaw: 0.55 },
      { t: 1.2, ...thrust, handR: [-0.3, 1.22, 0.92], sp1: [0.24, 0.1, 0], sp2: [0.2, 0.12, 0], head: [-0.2, -0.1, 0], hip: [0, -0.34, 0.34], footL: [0.55, 0.18, 0.72], footR: [-0.55, 0.18, -0.34], jaw: 0.3 },
      { t: 1.55, ...thrust, handR: [-0.6, 1.15, 0.2], footL: [0.54, 0.34, 0.35], hip: [0, -0.12, 0.08] },
    ],
    { loadout: { R: "shortspear", L: null }, events: [ev(0.82, "impact")] },
  );

  A(
    "trip",
    1.7,
    [
      { t: 0.35, hip: [0.2, -0.22, -0.05], sp2: [0, -0.2, 0], footR: [-0.95, 0.4, -0.45], handL: [1.0, 1.4, 0.6], handR: [-1.1, 1.3, -0.1] },
      { t: 0.6, hip: [0.18, -0.34, 0.05], hipR: [0, 0.3, -0.12], sp1: [0.1, 0.2, 0], footR: [-0.75, 0.3, 0.85], footRotR: [0, 0.2, 0], handL: [0.55, 1.45, 1.15], aimL: [0, 1, 0], knuckL: [0, 0, 1], gripL: 0, handR: [-1.15, 1.3, -0.2], jaw: 0.4 },
      { t: 0.82, ease: true, hip: [0.1, -0.3, 0.22], hipR: [0.1, -0.35, 0], sp1: [0.3, -0.2, 0], sp2: [0.22, -0.25, 0], head: [-0.3, 0.4, 0], footR: [0.25, 0.32, 0.62], footRotR: [0, 0.7, 0], kneeR: [-0.2, 0, 1], handL: [0.15, 1.3, 1.48], aimL: [0, 1, 0], knuckL: [0, 0, 1], gripL: 0, handR: [-1.15, 1.1, -0.2], jaw: 0.6 },
      { t: 1.15, hip: [0, -0.2, 0.08], footR: [-0.3, 0.42, 0.25], sp1: [0.15, -0.1, 0] },
    ],
    { events: [ev(0.78, "impact")] },
  );

  A(
    "drop_left",
    1.8,
    [
      { t: 0.4, handL: [1.0, 1.15, 0.75], gripL: 1, head: [0.1, 0.35, 0], neck: [0, 0.2, 0] },
      { t: 0.62, handL: [1.02, 1.12, 0.78], gripL: 0, head: [0.14, 0.38, 0], neck: [0, 0.22, 0] },
      { t: 1.15, handL: [0.95, 0.5, 0.25], relaxL: 1, gripL: 0.05, head: [0.2, 0.25, 0], clavL: [0, 0, -0.14] },
    ],
    { loadout: { L: "hatchet" }, events: [ev(0.56, "dropL")] },
  );
  A(
    "drop_right",
    1.8,
    [
      { t: 0.4, handR: [-1.0, 1.15, 0.75], head: [0.1, -0.35, 0], neck: [0, -0.2, 0] },
      { t: 0.62, handR: [-1.02, 1.12, 0.78], gripR: 0, head: [0.14, -0.38, 0], neck: [0, -0.22, 0] },
      { t: 1.15, handR: [-0.95, 0.5, 0.25], relaxR: 1, gripR: 0.05, head: [0.2, -0.25, 0], clavR: [0, 0, 0.14] },
    ],
    { events: [ev(0.56, "dropR")] },
  );

  /* ------------------------------- targeted -------------------------------- */
  interface Strike {
    wind: PosePatch;
    hit: PosePatch;
    follow: PosePatch;
  }
  const T = (name: string, s: Strike, duration = 1.5, loadout?: Loadout) =>
    defs.push(
      shot(
        name,
        "Targeted",
        duration,
        [
          { t: duration * 0.28, ...s.wind },
          { t: duration * 0.36, ...s.wind },
          { t: duration * 0.5, ...s.hit },
          { t: duration * 0.66, ...s.follow },
        ],
        { events: [ev(duration * 0.5, "impact")], loadout },
      ),
    );

  T("attack_head", {
    wind: { handR: [-1.0, 2.62, -0.15], aimR: [-0.1, 0.6, -0.8], knuckR: [0, 0.8, 0.6], elbowR: [-1, 0.1, 0.1], sp1: [-0.14, -0.25, 0], sp2: [-0.18, -0.25, 0], head: [-0.05, 0.25, 0], jaw: 0.4 },
    hit: { handR: [-0.38, 2.02, 1.22], aimR: [0.22, -0.12, 0.97], knuckR: [0, -0.99, -0.12], sp1: [0.14, 0.1, 0], sp2: [0.12, 0.15, 0], head: [-0.12, -0.05, 0], jaw: 0.55, ...lunge(0.18, -0.06) },
    follow: { handR: [-0.1, 1.2, 1.2], aimR: [0.35, -0.7, 0.62], knuckR: [0, -0.66, -0.75], sp1: [0.26, 0.2, 0], sp2: [0.24, 0.25, 0], head: [-0.2, -0.1, 0], ...lunge(0.16, -0.2) },
  });

  const armSweep = (side: 1 | -1): Strike =>
    side < 0
      ? {
          wind: { handR: [-1.35, 2.15, -0.1], aimR: [-0.7, 0.65, -0.3], knuckR: [0.4, 0, 0.9], elbowR: [-1, -0.4, -0.5], sp1: [0, -0.35, 0], sp2: [-0.05, -0.4, 0], head: [0, 0.4, 0] },
          hit: { handR: [-0.95, 1.55, 1.12], aimR: [-0.1, 0.05, 1], knuckR: [1, -0.3, 0.1], sp1: [0.12, 0, 0], sp2: [0.12, 0.05, 0], jaw: 0.45, ...lunge(0.14) },
          follow: { handR: [0.05, 0.85, 1.05], aimR: [0.75, -0.45, 0.5], knuckR: [0.5, 0, -0.85], sp1: [0.2, 0.3, 0], sp2: [0.2, 0.4, 0], head: [0, -0.35, 0], ...lunge(0.12, -0.18) },
        }
      : {
          wind: { handR: [0.12, 2.1, 0.62], aimR: [0.6, 0.72, -0.35], knuckR: [0.3, 0.2, 0.93], elbowR: [-1, -0.3, 0.3], sp1: [0, 0.35, 0], sp2: [-0.04, 0.45, 0], head: [0, -0.4, 0] },
          hit: { handR: [0.12, 1.55, 1.25], aimR: [0.55, 0.05, 0.83], knuckR: [-0.83, -0.2, 0.55], elbowR: [-0.8, -0.6, 0], sp1: [0.12, 0.05, 0], sp2: [0.12, 0, 0], jaw: 0.45, ...lunge(0.14) },
          follow: { handR: [-1.2, 0.9, 0.7], aimR: [-0.75, -0.45, 0.45], knuckR: [-0.5, 0, -0.85], elbowR: [-1, 0.3, -0.5], sp1: [0.18, -0.3, 0], sp2: [0.18, -0.4, 0], head: [0, 0.35, 0], ...lunge(0.1, -0.18) },
        };
  T("attack_left_arm", armSweep(-1));
  T("attack_right_arm", armSweep(1));

  T("attack_chest", {
    wind: { two: 1, twoOff: 0.5, gripL: 1, handR: [-0.78, 1.35, -0.05], aimR: [0.2, 0.05, 0.98], knuckR: [1, -0.1, -0.2], sp1: [0.02, -0.32, 0], sp2: [0, -0.32, 0], head: [0, 0.3, 0], neck: [0, 0.22, 0], hip: [0, -0.2, -0.2] },
    hit: { two: 1, twoOff: 0.5, gripL: 1, handR: [-0.28, 1.62, 1.08], aimR: [0.06, 0.03, 1], knuckR: [1, -0.1, -0.06], sp1: [0.2, 0.12, 0], sp2: [0.16, 0.15, 0], head: [-0.16, -0.1, 0], jaw: 0.55, ...lunge(0.34, -0.18) },
    follow: { two: 1, twoOff: 0.5, gripL: 1, handR: [-0.3, 1.55, 0.98], aimR: [0.1, 0.03, 1], knuckR: [1, -0.1, -0.1], sp1: [0.18, 0.1, 0], sp2: [0.14, 0.12, 0], ...lunge(0.3, -0.18) },
  }, 1.5, { L: null });

  T("attack_abdomen", {
    wind: { handR: [-1.05, 0.62, -0.25], aimR: [0, -0.4, -0.92], knuckR: [0, -0.92, 0.4], hip: [-0.05, -0.34, -0.08], sp1: [0.24, -0.3, 0], sp2: [0.18, -0.3, 0], head: [-0.25, 0.3, 0], handL: [0.85, 1.05, 0.75] },
    hit: { handR: [-0.45, 1.08, 1.22], aimR: [0.14, 0.22, 0.96], knuckR: [0, -0.97, 0.22], sp1: [0.16, 0.15, 0], sp2: [0.14, 0.2, 0], head: [-0.15, -0.1, 0], jaw: 0.5, handL: [1.05, 0.85, 0.2], ...lunge(0.24, -0.26) },
    follow: { handR: [-0.35, 1.95, 1.0], aimR: [0.1, 0.92, 0.38], knuckR: [0, -0.38, 0.92], sp1: [-0.04, 0.2, 0], sp2: [-0.08, 0.25, 0], head: [-0.05, -0.1, 0], ...lunge(0.18, -0.06) },
  });

  const legSweep = (side: 1 | -1): Strike => {
    const low: PosePatch = { hip: [side * 0.08, -0.46, 0.08], sp1: [0.34, 0, 0], sp2: [0.26, 0, 0], neck: [-0.2, 0, 0], head: [-0.3, 0, 0], kneeL: [1, 0, 0.8], kneeR: [-1, 0, 0.8] };
    return side < 0
      ? {
          wind: { ...low, handR: [-1.4, 0.95, -0.1], aimR: [-0.85, 0.2, -0.5], knuckR: [0.4, 0, 0.9], sp2: [0.2, -0.4, 0], handL: [0.9, 0.8, 0.7] },
          hit: { ...low, handR: [-0.9, 0.48, 1.08], aimR: [-0.05, -0.08, 1], knuckR: [1, -0.2, 0], sp2: [0.28, 0.05, 0], jaw: 0.4, handL: [1.05, 0.7, 0.3] },
          follow: { ...low, handR: [0.05, 0.5, 1.0], aimR: [0.88, -0.1, 0.45], knuckR: [0.4, 0, -0.9], sp2: [0.28, 0.4, 0], handL: [1.1, 0.75, 0] },
        }
      : {
          wind: { ...low, handR: [0.15, 0.95, 0.72], aimR: [0.95, 0.2, -0.2], knuckR: [0.2, 0, 1], elbowR: [-1, 0, 0.3], sp2: [0.26, 0.4, 0], handL: [1.15, 0.8, 0] },
          hit: { ...low, handR: [-0.05, 0.48, 1.2], aimR: [0.6, -0.08, 0.8], knuckR: [-0.8, -0.2, 0.6], sp2: [0.28, 0.05, 0], jaw: 0.4, handL: [1.15, 0.7, 0.1] },
          follow: { ...low, handR: [-1.3, 0.55, 0.5], aimR: [-0.9, -0.05, 0.4], knuckR: [-0.4, 0, -0.9], sp2: [0.26, -0.4, 0], handL: [0.95, 0.75, 0.6] },
        };
  };
  T("attack_left_leg", legSweep(-1));
  T("attack_right_leg", legSweep(1));

  /* ------------------------------- defence --------------------------------- */
  const D = (name: string, duration: number, keys: Key[], o: Opts = {}) => defs.push(shot(name, "Defense", duration, keys, o));

  D(
    "parry_left",
    1.0,
    [
      ...hold(0.2, 0.55, { handR: [0.22, 1.28, 0.98], aimR: [0.35, 0.92, 0.12], knuckR: [0.92, -0.35, 0.1], elbowR: [-0.8, -0.6, 0], sp1: [0.02, 0.22, 0], sp2: [-0.06, 0.3, 0], head: [0, -0.15, 0], hip: [0.04, -0.16, -0.06], jaw: 0.25, handL: [1.05, 1.1, 0.3] }),
      { t: 0.3, handR: [0.34, 1.34, 0.95], aimR: [0.55, 0.82, 0.05], knuckR: [0.82, -0.55, 0.1], sp2: [-0.08, 0.38, 0], hip: [0.06, -0.19, -0.08] },
    ],
    { events: [ev(0.24, "impact")] },
  );
  D(
    "parry_right",
    1.0,
    [
      ...hold(0.2, 0.55, { handR: [-1.15, 1.5, 0.85], aimR: [-0.3, 0.95, 0.08], knuckR: [-0.95, -0.3, 0.1], elbowR: [-1, -0.5, -0.2], sp1: [0.02, -0.2, 0], sp2: [-0.06, -0.28, 0], head: [0, 0.15, 0], hip: [-0.05, -0.16, -0.06], jaw: 0.25, handL: [0.7, 1.1, 0.75] }),
      { t: 0.3, handR: [-1.28, 1.56, 0.78], aimR: [-0.55, 0.82, 0], knuckR: [-0.82, -0.55, 0.1], sp2: [-0.08, -0.36, 0], hip: [-0.07, -0.19, -0.08] },
    ],
    { events: [ev(0.24, "impact")] },
  );
  D(
    "parry_shield",
    1.3,
    [
      { t: 0.22, ...guardL, handL: [0.28, 1.55, 1.05], shield: [0, 0.25, 1], hip: [0, -0.2, -0.05], sp1: [0.1, -0.15, 0], head: [0.05, 0.15, 0] },
      { t: 0.45, ...guardL, handL: [0.28, 1.55, 1.05], shield: [0, 0.25, 1], hip: [0, -0.2, -0.05], sp1: [0.1, -0.15, 0], head: [0.05, 0.15, 0], ease: true },
      { t: 0.56, ...guardL, handL: [0.36, 1.45, 0.76], shield: [0, 0.35, 0.94], hip: [0, -0.34, -0.26], sp1: [-0.04, -0.2, 0], sp2: [-0.14, -0.1, 0], head: [-0.05, 0.2, 0], jaw: 0.4, footR: [-0.55, 0.18, -0.38] },
      { t: 0.9, ...guardL, handL: [0.3, 1.5, 0.98], shield: [0, 0.2, 1], hip: [0, -0.22, -0.1], footR: [-0.55, 0.18, -0.34] },
    ],
    { loadout: { shield: true, L: null }, events: [ev(0.54, "impact")] },
  );
  D("parry_bow", 0.9, [
    { t: 0.16, handR: [-0.35, 0.95, 1.1], aimR: [0.55, -0.6, 0.58], knuckR: [0, -0.7, -0.7], sp2: [0, -0.2, 0], handL: [0.85, 1.0, 0.6] },
    { t: 0.3, ease: true, handR: [-0.2, 2.25, 1.05], aimR: [0.35, 0.9, 0.25], knuckR: [0, -0.27, 0.96], elbowR: [-1, -0.2, 0], sp1: [-0.08, 0.1, 0], sp2: [-0.14, 0.18, 0], head: [-0.1, -0.1, 0], handL: [0.9, 1.4, 0.55], relaxL: 1, jaw: 0.35 },
    { t: 0.52, handR: [-0.45, 2.45, 0.6], aimR: [0.1, 0.9, -0.42], knuckR: [0, 0.42, 0.9], sp2: [-0.1, 0.15, 0] },
  ]);

  const proneShot = (name: string, keys: Key[], loadout?: Loadout) => D(name, 1.3, keys, { base: PRONE, next: "prone_idle", events: [ev(0.42, "impact")], loadout });
  proneShot("parry_prone_left", [
    { t: 0.22, handR: [-1.35, 0.4, -1.1], aimR: [-0.8, 0.2, -0.55], knuckR: [0, -1, 0], sp2: [0.1, -0.25, 0] },
    { t: 0.42, ease: true, handR: [0.05, 1.35, -0.75], aimR: [0.85, 0.5, 0.15], knuckR: [0.2, -0.4, 1], elbowR: [-1, 0.2, 0.3], sp2: [0.2, 0.3, 0], neck: [0.35, 0.2, 0], jaw: 0.45 },
    { t: 0.72, handR: [0.35, 0.85, -0.55], aimR: [0.95, 0, 0.3], sp2: [0.16, 0.38, 0] },
  ]);
  proneShot("parry_prone_right", [
    { t: 0.22, handR: [-0.1, 1.2, -0.8], aimR: [0.8, 0.55, 0], knuckR: [0, -0.4, 1], elbowR: [-1, 0.2, 0.3], sp2: [0.14, 0.25, 0] },
    { t: 0.42, ease: true, handR: [-1.3, 0.95, -0.85], aimR: [-0.7, 0.7, 0.15], knuckR: [-0.7, -0.7, 0.2], sp2: [0.12, -0.25, 0], head: [0.55, -0.3, 0], jaw: 0.45 },
    { t: 0.72, handR: [-1.5, 0.35, -0.8], aimR: [-0.95, 0.05, 0.3], knuckR: [0, -1, 0], sp2: [0.08, -0.35, 0] },
  ]);
  const brace = (y: number): PosePatch => ({
    handR: [-0.45, y, -0.85],
    aimR: [1, 0.02, 0],
    knuckR: [0, 0.3, 1],
    elbowR: [-1, 0, 0.3],
    two: 1,
    twoOff: 0.66,
    elbowL: [1, 0, 0.3],
    gripL: 1,
    jaw: 0.5,
  });
  proneShot("parry_prone_twohanded", [
    { t: 0.32, ...brace(1.5), neck: [0.4, 0, 0] },
    { t: 0.44, ...brace(1.24), sp2: [0.14, 0, 0], hip: [0, -0.71, -0.36], ease: true },
    { t: 0.85, ...brace(1.42), neck: [0.4, 0, 0] },
  ], { L: null });

  /* ------------------------------- reactions ------------------------------- */
  const R = (name: string, duration: number, keys: Key[], o: Opts = {}) => defs.push(shot(name, "Reactions", duration, keys, o));

  R("hit_react_head", 1.4, [
    { t: 0.1, ease: true, neck: [-0.45, 0.25, 0], head: [-0.6, 0.35, 0.3], jaw: 0.62, sp2: [-0.18, 0.1, 0], handL: [1.15, 1.2, 0.4], handR: [-1.15, 1.15, 0.2], relaxL: 1, gripL: 0 },
    { t: 0.38, neck: [-0.3, 0.15, 0], head: [-0.32, 0.2, 0.18], jaw: 0.5, sp1: [-0.14, 0, 0], sp2: [-0.2, 0, 0], hip: [0, -0.14, -0.24], footR: [-0.55, 0.32, -0.4], handL: [1.1, 1.0, 0.45], handR: [-1.1, 1.0, 0.15], relaxL: 0.7 },
    { t: 0.62, neck: [0.1, -0.1, 0], head: [0.2, -0.2, -0.1], jaw: 0.2, hip: [0, -0.18, -0.24], footR: [-0.55, 0.18, -0.55], sp1: [0.12, 0, 0] },
    { t: 0.98, head: [0, 0.18, 0.05], hip: [0, -0.08, -0.1], footR: [-0.54, 0.32, -0.32] },
  ]);

  const armHit = (s: 1 | -1): Key[] => {
    const flinch: PosePatch = {
      sp1: [0.08, -s * 0.32, s * 0.08],
      sp2: [0.06, -s * 0.4, s * 0.14],
      neck: [0, s * 0.25, 0],
      head: [0.08, s * 0.45, s * 0.12],
      jaw: 0.42,
      hip: [-s * 0.1, -0.14, -0.08],
      ...(s > 0
        ? { handL: [0.42, 1.0, 0.45] as V3, clavL: [0, 0.2, -0.32] as V3, elbowL: [0.5, -0.2, -1] as V3, gripL: 1 }
        : { handR: [-0.45, 0.95, 0.5] as V3, clavR: [0, -0.2, 0.32] as V3, elbowR: [-0.5, -0.2, -1] as V3, aimR: [0.6, -0.75, 0.3] as V3 }),
    };
    return [{ t: 0.12, ease: true, ...flinch }, { t: 0.45, ...flinch, hip: [-s * 0.14, -0.16, -0.12], jaw: 0.25 }];
  };
  R("hit_react_left_arm", 1.2, armHit(1));
  R("hit_react_right_arm", 1.2, armHit(-1));

  R("hit_react_chest", 1.5, [
    { t: 0.12, ease: true, sp1: [-0.24, 0, 0], sp2: [-0.36, 0, 0], neck: [0.15, 0, 0], head: [0.2, 0, 0], jaw: 0.55, hip: [0, -0.06, -0.2], handL: [1.55, 1.55, 0.35], handR: [-1.55, 1.5, 0.2], relaxL: 1, gripL: 0, elbowL: [0.4, -1, -0.3], elbowR: [-0.4, -1, -0.3] },
    { t: 0.45, sp1: [-0.16, 0, 0], sp2: [-0.2, 0, 0], head: [0.05, 0, 0], jaw: 0.4, hip: [0, -0.16, -0.36], footR: [-0.55, 0.36, -0.46], handL: [1.4, 1.2, 0.5], handR: [-1.4, 1.2, 0.3], relaxL: 0.6 },
    { t: 0.68, sp1: [0.16, 0, 0], sp2: [0.12, 0, 0], hip: [0, -0.24, -0.34], footR: [-0.55, 0.18, -0.68] },
    { t: 1.1, hip: [0, -0.1, -0.14], footR: [-0.54, 0.34, -0.38] },
  ]);

  R("hit_react_abdomen", 1.8, [
    { t: 0.14, ease: true, hip: [0, -0.3, -0.24], hipR: [0.18, 0, 0], sp1: [0.55, 0, 0], sp2: [0.4, 0, 0], neck: [0.05, 0, 0], head: [-0.25, 0, 0], jaw: 0.62, kneeL: [-0.15, 0, 1], kneeR: [0.15, 0, 1], handL: [0.25, 0.95, 0.66], handR: [-0.55, 0.9, 0.62], aimR: [0.95, -0.2, 0.2], elbowL: [1, 0, -0.3], elbowR: [-1, 0, -0.3] },
    { t: 0.8, hip: [0.03, -0.44, -0.2], hipR: [0.2, 0, 0.05], sp1: [0.5, 0, 0.05], sp2: [0.36, 0, 0], head: [0.05, 0.1, 0], jaw: 0.45, kneeL: [-0.3, 0, 1], kneeR: [0.3, 0, 1], handL: [0.28, 0.78, 0.66], handR: [-0.6, 0.72, 0.62], aimR: [0.95, -0.2, 0.2] },
    { t: 1.35, hip: [0, -0.18, -0.08], sp1: [0.2, 0, 0], sp2: [0.16, 0, 0], jaw: 0.3 },
  ]);

  const legHit = (s: 1 | -1): Key[] => {
    const buckle: PosePatch = {
      hip: [s * 0.14, -0.55, -0.08],
      hipR: [0.08, s * 0.1, -s * 0.2],
      sp1: [0.14, 0, s * 0.16],
      sp2: [0.08, 0, s * 0.14],
      head: [-0.1, -s * 0.2, 0],
      jaw: 0.5,
      ...(s > 0
        ? { footL: [0.55, 0.2, -0.55] as V3, footRotL: [0.9, 0.2, 0] as V3, toeL: -0.9, kneeL: [0.2, -0.3, 1] as V3, handL: [1.0, 0.2, 0.55] as V3, aimL: [-1, 0, 0.2] as V3, knuckL: [0, -0.7, 0.7] as V3, handR: [-1.25, 1.25, 0.25] as V3 }
        : { footR: [-0.55, 0.2, -0.6] as V3, footRotR: [0.9, -0.2, 0] as V3, toeR: -0.9, kneeR: [-0.2, -0.3, 1] as V3, handR: [-1.05, 0.34, 0.7] as V3, aimR: [0.4, -0.1, 0.9] as V3, handL: [1.25, 1.2, 0.4] as V3 }),
    };
    return [{ t: 0.24, ...buckle }, { t: 0.8, ...buckle, jaw: 0.3 }, { t: 1.3, hip: [s * 0.04, -0.22, 0], jaw: 0.15 }];
  };
  R("hit_react_left_leg", 1.9, legHit(1));
  R("hit_react_right_leg", 1.9, legHit(-1));

  defs.push({
    name: "knockback_fall",
    category: "Reactions",
    duration: 1.9,
    base: PRONE,
    next: "prone_idle",
    events: [ev(0.74, "impact"), ev(1.12, "impact")],
    keys: [
      { ...IDLE, t: 0 },
      { ...IDLE, t: 0.13, sp1: [-0.3, 0, 0], sp2: [-0.4, 0, 0], head: [0.35, 0, 0], jaw: 0.6, hip: [0, -0.02, -0.3], handL: [1.2, 1.5, 0.8], handR: [-1.2, 1.5, 0.7], relaxL: 1, gripL: 0 },
      { ...IDLE, t: 0.42, root: [0, 0.42, -0.08], hip: [0, -0.1, -0.2], hipR: [-0.95, 0, 0], sp1: [-0.15, 0, 0], head: [0.5, 0, 0], jaw: 0.62, handL: [1.45, 2.0, -0.1], handR: [-1.45, 1.9, -0.2], relaxL: 1, gripL: 0, footL: [0.55, 0.65, 0.66], footR: [-0.55, 0.9, 0.52], footRotL: [-0.8, 0.2, 0], footRotR: [-0.8, -0.2, 0] },
      { t: 0.74, ease: true, jaw: 0.62, neck: [0.1, 0, 0], head: [0.25, 0, 0], footL: [0.62, 0.62, 0.45], footR: [-0.62, 0.72, 0.3], handL: [1.45, 0.2, -1.0], handR: [-1.45, 0.24, -1.0] },
      { t: 0.94, root: [0, 0.18, -0.02], sp1: [0.14, 0, 0], head: [0.7, 0, 0], handL: [1.4, 0.45, -0.95], handR: [-1.4, 0.48, -0.95], footL: [0.58, 0.5, 0.35], footR: [-0.6, 0.46, 0.2] },
      { t: 1.12, ease: true, root: [0, 0, 0.05], head: [0.3, 0, 0], jaw: 0.45 },
      { t: 1.9 },
    ],
  });

  defs.push({
    name: "prone_idle",
    category: "Reactions",
    duration: 3.6,
    loop: true,
    base: PRONE,
    next: "prone_idle",
    fn: (t) => {
      const b = sin((t / 3.6) * TAU);
      return { sp1: [0.05 + 0.035 * b, 0, 0], sp2: [0.06 - 0.05 * b, 0, 0], head: [0.55, 0.14 * sin((t / 3.6) * TAU), 0], jaw: 0.2 + 0.08 * b };
    },
  });

  /* arise: roll to the side, onto hands and knees, heave upright */
  const fours: PosePatch = {
    root: [0, 0, -0.05],
    hip: [0, -0.56, -0.1],
    hipR: [0.95, 0, 0],
    sp1: [0.12, 0, 0],
    sp2: [0.06, 0, 0],
    neck: [-0.45, 0, 0],
    head: [-0.6, 0, 0],
    handL: [0.78, 0.17, 0.84],
    handR: [-0.82, 0.2, 0.84],
    aimL: [-1, 0, 0.2],
    knuckL: [0, -0.5, 0.86],
    aimR: [0.5, 0, 0.86],
    knuckR: [0, -1, 0.1],
    elbowL: [1, 0.3, -0.5],
    elbowR: [-1, 0.3, -0.5],
    footL: [0.5, 0.25, -0.82],
    footR: [-0.5, 0.25, -0.86],
    footRotL: [1.1, 0.2, 0],
    footRotR: [1.1, -0.2, 0],
    toeL: -1,
    toeR: -1,
    kneeL: [0.3, -1, 0.6],
    kneeR: [-0.3, -1, 0.6],
    jaw: 0.3,
  };
  const prone = (t: number): Key => ({ ...PRONE, t });
  defs.push({
    name: "arise",
    category: "Reactions",
    duration: 3.6,
    base: IDLE,
    events: [ev(2.0, "step")],
    keys: [
      prone(0),
      { ...PRONE, t: 0.55, hipR: [-1.2, 0.2, 0.55], sp1: [0.25, -0.2, 0.2], sp2: [0.2, -0.3, 0], head: [0.5, -0.4, 0], handL: [-0.1, 0.9, -0.55], handR: [-1.25, 0.22, -0.35], footL: [0.15, 0.45, 0.2], jaw: 0.35 },
      { ...PRONE, t: 1.1, root: [0, 0, 0.05], hip: [-0.1, -0.56, -0.2], hipR: [-0.25, 0.35, 0.9], sp1: [0.5, -0.1, 0], sp2: [0.3, -0.2, 0], neck: [-0.1, -0.2, 0], head: [-0.1, -0.3, 0], handL: [-0.2, 0.3, 0.3], handR: [-1.2, 0.2, 0.35], footL: [0.55, 0.45, -0.4], footR: [-0.6, 0.25, -0.35], kneeL: [0.5, 0, 1], kneeR: [-1, 0, 0.8] },
      { t: 1.75, ...fours },
      { t: 2.2, ...fours, hip: [0, -0.5, -0.02], sp2: [0.14, 0, 0], jaw: 0.45 },
      { t: 2.75, root: [0, 0, -0.03], hip: [0.05, -0.42, -0.03], hipR: [0.35, 0, 0], sp1: [0.25, 0, 0], sp2: [0.18, 0, 0], head: [-0.3, 0, 0], handL: [0.75, 0.3, 0.75], handR: [-0.9, 0.4, 0.66], footL: [0.52, 0.18, 0.1], footR: [-0.53, 0.38, -0.45], jaw: 0.35 },
      { t: 3.15, root: [0, 0, 0], hip: [0, -0.16, 0], sp1: [0.12, 0, 0] },
      { t: 3.6 },
    ],
  });

  return defs;
}
