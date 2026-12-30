import * as THREE from "three";
import { lerpPose, lookQuat, solve, v, type Extras, type Partial2, type Pose } from "./pose";

export interface Equip {
  sword: "hand" | "back" | "none";
  dagger?: boolean;
  bow?: boolean;
  crossbow?: boolean;
  shield?: boolean;
  axe?: boolean;
  javelin?: boolean;
}
export interface ClipDef {
  name: string;
  cat: string;
  dur: number;
  loop: boolean;
  equip: Equip;
  note: string;
  /** ends on the ground: don't auto-return to idle */
  holds?: boolean;
  /** heading change in degrees (turn clips) */
  turnTo?: number;
  fn: (t: number) => { pose: Pose; extras: Extras };
}

/* ------------------------------------------------------------ base poses */
const P = (base: Pose, o: Partial2): Pose => ({ ...base, ...(o as Partial<Pose>) });

/** the reference-sheet stance: upright, blade low and forward */
export const STAND: Pose = {
  hp: [0, -0.008, 0], hr: [0, 0, 0], sp: [0, 0, 0], hd: [2, 0, 0],
  rh: [-0.245, 0.915, 0.075], lh: [0.245, 0.9, 0.035],
  rp: [-0.35, -0.2, -1], lp: [0.35, -0.2, -1],
  bd: [0, -0.56, 0.83], ld: [0, 0, 0],
  rf: [-0.11, 0.085, 0.075], lf: [0.125, 0.085, -0.075],
  rk: [-0.1, 0, 1], lk: [0.1, 0, 1],
  rfy: [-6], lfy: [14], rfp: [0], lfp: [0],
  two: [0], sn: [1, 0, 0.3], nock: [0], yaw: [0], rt: [0, 0, 0],
};
export const GUARD = P(STAND, {
  hp: [0, -0.075, 0], hr: [0, 16, 0], sp: [7, -4, 0], hd: [2, -12, 0],
  rh: [-0.16, 1.09, 0.27], bd: [0.16, 0.56, 0.81], two: [1],
  rp: [-0.6, -0.6, -0.5], lp: [0.6, -0.6, -0.4],
  rf: [-0.17, 0.085, -0.19], lf: [0.14, 0.085, 0.2], rfy: [-38], lfy: [4],
});
export const PRONE = P(STAND, {
  hp: [0, -0.81, -0.12], hr: [-83, 0, 0], sp: [-2, 0, 0], hd: [24, 0, 0],
  rh: [-0.42, 0.1, -0.3], lh: [0.42, 0.1, -0.3], rp: [-1, 0.1, 0.1], lp: [1, 0.1, 0.1],
  bd: [-0.25, 0, 1], rf: [-0.15, 0.1, 0.5], lf: [0.15, 0.085, 0.66],
  rk: [-0.15, 1, 0.3], lk: [0.15, 1, 0.3], rfy: [-14], lfy: [16], rfp: [0], lfp: [-24], two: [0],
});

/* ------------------------------------------------------------ keyframes */
type Ease = "smooth" | "in" | "out" | "lin";
type Key = [number, Pose, Ease?];
const ease = (t: number, e: Ease) => (e === "in" ? t * t * t : e === "out" ? 1 - (1 - t) ** 3 : e === "lin" ? t : t * t * (3 - 2 * t));
function sample(keys: Key[], t: number): Pose {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, p1, e = "smooth"] = keys[i];
    if (t <= t1) {
      const [t0, p0] = keys[i - 1];
      return lerpPose(p0, p1, ease((t - t0) / (t1 - t0), e));
    }
  }
  return keys[keys.length - 1][1];
}

const DEFS: ClipDef[] = [];
const SWORD: Equip = { sword: "hand" };

function keyed(name: string, cat: string, note: string, keys: Key[], o: Partial<ClipDef> = {}) {
  DEFS.push({ name, cat, note, dur: keys[keys.length - 1][0], loop: false, equip: SWORD, fn: (t) => ({ pose: sample(keys, t), extras: {} }), ...o });
}
function proc(name: string, cat: string, note: string, dur: number, fn: (t: number) => Pose, o: Partial<ClipDef> = {}) {
  DEFS.push({ name, cat, note, dur, loop: true, equip: SWORD, fn: (t) => ({ pose: fn(t), extras: {} }), ...o });
}

/* ------------------------------------------------------------ locomotion */
const TAU = Math.PI * 2;
proc("idle", "Locomotion", "Reference stance with breathing and weight drift", 3, (t) => {
  const b = Math.sin((t / 3) * TAU);
  const b2 = Math.sin((t / 3) * TAU - 0.8);
  return P(STAND, {
    hp: [0.006 * b2, -0.01 + 0.005 * b, 0], sp: [-1.4 * b, 0, 0], hd: [2 + 1.2 * b2, 2 * b2, 0],
    rh: [-0.245, 0.915 + 0.006 * b2, 0.075], lh: [0.245 + 0.004 * b, 0.9 + 0.007 * b2, 0.035],
  });
});

interface Gait { dur: number; stride: number; stance: number; lift: number; drop: number; bob: number; lean: number; arm: number; width: number; base: Partial2 }
function gait(g: Gait) {
  const speed = g.stride / g.stance / g.dur;
  return (t: number): Pose => {
    const ph = (t / g.dur) % 1;
    const foot = (off: number) => {
      const p = (ph + off) % 1;
      if (p < g.stance) return { z: g.stride / 2 - g.stride * (p / g.stance), y: 0.085, pitch: 0 };
      const u = (p - g.stance) / (1 - g.stance);
      const s = u * u * (3 - 2 * u);
      return { z: -g.stride / 2 + g.stride * s, y: 0.085 + g.lift * Math.sin(Math.PI * u), pitch: Math.sin(Math.PI * Math.min(1, u * 1.5)) * 32 - Math.sin(Math.PI * u) ** 2 * 8 };
    };
    const r = foot(0);
    const l = foot(0.5);
    const sw = Math.sin(ph * TAU + 0.3);
    const bob = Math.cos(ph * TAU * 2);
    const base = P(STAND, g.base);
    return P(base, {
      hp: [0.018 * Math.sin(ph * TAU), -g.drop - g.bob * bob, base.hp[2]],
      hr: [g.lean * 0.3, -7 * Math.cos(ph * TAU), 2 * Math.sin(ph * TAU)],
      sp: [g.lean * 0.7, 10 * Math.cos(ph * TAU), -2 * Math.sin(ph * TAU)],
      hd: [-g.lean * 0.7, -3 * Math.cos(ph * TAU), 0],
      rh: [base.rh[0], base.rh[1] + 0.02 * bob, base.rh[2] - g.arm * 0.35 * sw],
      lh: [base.lh[0], base.lh[1] + g.arm * 0.25 * Math.abs(sw), base.lh[2] + g.arm * sw],
      rf: [-g.width, r.y, r.z], lf: [g.width, l.y, l.z], rfp: [r.pitch], lfp: [l.pitch], rfy: [-4], lfy: [4],
      rt: [0, 0, speed * t],
    });
  };
}
proc("walk", "Locomotion", "Measured advance, blade carried low", 1.1, gait({ dur: 1.1, stride: 0.56, stance: 0.6, lift: 0.09, drop: 0.035, bob: 0.016, lean: 4, arm: 0.17, width: 0.095, base: {} }));
proc("run", "Locomotion", "Forward-leaning sprint with flight phase", 0.7, gait({ dur: 0.7, stride: 0.68, stance: 0.36, lift: 0.22, drop: 0.075, bob: -0.032, lean: 17, arm: 0.27, width: 0.085, base: { rh: [-0.28, 1.02, 0.02], lh: [0.25, 1.08, 0.08], bd: [-0.12, -0.3, -0.95] } }));
proc("crouch_sneak", "Locomotion", "Low stalking gait", 1.6, gait({ dur: 1.6, stride: 0.42, stance: 0.68, lift: 0.07, drop: 0.27, bob: 0.012, lean: 28, arm: 0.07, width: 0.13, base: { hp: [0, 0, -0.06], rh: [-0.3, 0.76, 0.14], lh: [0.2, 0.88, 0.33], bd: [0.08, -0.2, 0.98] } }));

{
  const up = P(STAND, { hr: [0, 12, 0], sp: [-7, -6, 0], hd: [-9, -8, 0], rh: [-0.18, 1.33, 0.48], bd: [0.04, 0.2, 0.98], rp: [-0.6, -0.8, 0], lh: [0.2, 1.0, 0.04], lp: [1, 0.2, -0.4], rf: [-0.18, 0.085, 0.14], lf: [0.17, 0.085, -0.13], rfy: [-16], lfy: [34] });
  const beckon = P(up, { lh: [0.24, 1.24, 0.3], lp: [0.4, -1, -0.2], ld: [0, 1, 0.2], hd: [-3, -8, 9] });
  const curl = P(beckon, { lh: [0.22, 1.33, 0.18], ld: [0, 0.2, -1] });
  keyed("taunt", "Locomotion", "Point the blade, beckon twice, toss the hair", [[0, STAND], [0.55, up, "out"], [1.0, beckon], [1.3, curl], [1.6, beckon], [1.9, curl], [2.25, P(up, { hd: [-18, 16, -10] }), "out"], [2.6, P(up, { hd: [-4, -14, 4] })], [3.2, STAND]]);
}

/* ------------------------------------------------------------ 8-way turns */
export const HEADINGS: [string, number][] = [["N", 0], ["NE", -45], ["E", -90], ["SE", -135], ["S", 180], ["SW", 135], ["W", 90], ["NW", 45]];
export function turnClip(name: string, delta: number, heading: number): ClipDef {
  const dur = Math.abs(delta) > 100 ? 0.95 : 0.7;
  return {
    name, cat: "Turning", dur, loop: false, equip: SWORD, turnTo: heading,
    note: `Pivot ${delta}° to face ${name.slice(5)} with stepping feet`,
    fn: (t) => {
      const u = t / dur;
      const s = u * u * (3 - 2 * u);
      const step = (a: number, b: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, (u - a) / (b - a))));
      const dip = Math.sin(Math.PI * u);
      const lead = delta >= 0;
      const first = step(0.04, 0.56);
      const second = step(0.44, 0.96);
      const pose = P(STAND, {
        yaw: [delta * s], hp: [0, -0.008 - 0.045 * dip, 0], sp: [4 * dip, Math.sign(delta) * 14 * dip, 0], hd: [2, Math.sign(delta) * 24 * dip, 0],
        lf: [0.125, 0.085 + 0.09 * (lead ? first : second), -0.075], rf: [-0.11, 0.085 + 0.09 * (lead ? second : first), 0.075],
      });
      return { pose, extras: {} };
    },
  };
}
for (const [dir, deg] of HEADINGS) DEFS.push(turnClip(`turn_${dir}`, deg, deg));

/* ------------------------------------------------------------ strikes */
const lunge: Partial2 = { hp: [0, -0.12, 0.13], lf: [0.14, 0.085, 0.42], rf: [-0.17, 0.085, -0.2] };
function strike(name: string, cat: string, note: string, wind: Partial2, hit: Partial2, follow: Partial2, o: Partial<ClipDef> = {}, base = GUARD) {
  const w = P(base, wind);
  const h = P(P(base, lunge), hit);
  const f = P(P(base, lunge), follow);
  keyed(name, cat, note, [[0, base], [0.32, w, "out"], [0.46, h, "in"], [0.64, f, "out"], [0.82, f], [1.2, base]], o);
}

const ONE: Equip = { sword: "hand", dagger: true };
strike("hit_right_weapon", "Attacks", "One-handed diagonal cut with the sword",
  { two: [0], rh: [-0.4, 1.56, -0.05], bd: [-0.3, 0.6, -0.75], sp: [-4, -28, 0], lh: [0.2, 1.15, 0.3] },
  { two: [0], rh: [-0.1, 1.28, 0.47], bd: [0.35, 0.05, 0.94], sp: [14, 16, 0], lh: [0.34, 1.02, 0.0] },
  { two: [0], rh: [0.1, 0.94, 0.3], bd: [0.8, -0.45, 0.4], sp: [20, 30, 0], lh: [0.36, 1.0, -0.1] });
strike("hit_left_weapon", "Attacks", "Off-hand dagger slash",
  { two: [0], lh: [0.42, 1.5, 0.0], ld: [0.3, 0.8, -0.5], lp: [1, -0.4, -0.3], sp: [-3, 26, 0], rh: [-0.3, 1.0, 0.12], bd: [-0.2, -0.4, 0.9] },
  { two: [0], lh: [0.02, 1.3, 0.52], ld: [-0.5, 0.15, 0.85], sp: [12, -26, 0], rh: [-0.34, 1.0, -0.05], bd: [-0.4, -0.45, 0.8] },
  { two: [0], lh: [-0.14, 1.05, 0.3], ld: [-0.9, -0.3, 0.3], sp: [16, -36, 0], rh: [-0.34, 1.0, -0.1], bd: [-0.4, -0.45, 0.8] },
  { equip: ONE });
strike("hit_two_handed", "Attacks", "Overhead two-handed cleave",
  { rh: [-0.08, 1.66, 0.04], bd: [0, 0.25, -0.97], sp: [-18, 0, 0], rp: [-1, 0, 0.2], lp: [1, 0, 0.2], hp: [0, -0.03, -0.05] },
  { rh: [-0.06, 1.24, 0.48], bd: [0, -0.1, 1], sp: [22, 0, 0], hr: [8, 6, 0] },
  { rh: [-0.06, 0.88, 0.4], bd: [0, -0.75, 0.66], sp: [34, 0, 0], hr: [12, 6, 0], hp: [0, -0.2, 0.14] });
{
  const w = P(GUARD, { rh: [-0.42, 1.52, -0.02], bd: [-0.55, 0.55, -0.62], sp: [-6, -34, 0] });
  const h = P(P(GUARD, lunge), { rh: [-0.06, 1.3, 0.42], bd: [0.45, 0.25, 0.86], sp: [12, 8, 0] });
  const bounce = P(P(GUARD, lunge), { rh: [-0.2, 1.42, 0.32], bd: [0.05, 0.72, 0.68], sp: [0, -10, 0], hp: [0, -0.08, 0.06] });
  keyed("hit_shield", "Attacks", "Heavy blow into an enemy shield, with recoil", [[0, GUARD], [0.34, w, "out"], [0.48, h, "in"], [0.62, bounce, "out"], [0.82, bounce], [1.25, GUARD]]);
}
const SH: Equip = { sword: "hand", shield: true };
const SHG = P(GUARD, { two: [0], rh: [-0.3, 1.0, 0.05], bd: [-0.05, 0.3, 0.95], lh: [0.1, 1.15, 0.28], lp: [1, -0.6, -0.2], sn: [0.2, 0, 1] });
{
  const w = P(SHG, { lh: [0.2, 1.18, 0.08], sp: [4, 30, 0], hp: [0, -0.14, -0.08], sn: [0.5, 0, 0.87] });
  const h = P(SHG, { ...lunge, lh: [0.04, 1.32, 0.55], lp: [1, -0.5, 0], sp: [15, -28, 0], sn: [-0.05, 0.05, 1] });
  keyed("shield_bash", "Attacks", "Coil and drive the shield boss forward", [[0, SHG], [0.3, w, "out"], [0.45, h, "in"], [0.72, h], [1.15, SHG]], { equip: SH });
}

/* ------------------------------------------------------------ ranged */
const BOWE: Equip = { sword: "back", bow: true };
const side: Partial2 = { hr: [0, -58, 0], sp: [0, -20, 0], hd: [0, 68, 0], lf: [0.02, 0.085, 0.26], lfy: [-38], rf: [-0.05, 0.085, -0.24], rfy: [-82], lk: [-0.5, 0, 1], rk: [-1, 0, 0.15], hp: [0, -0.04, 0] };
const BOWREST = P(STAND, { lh: [0.25, 0.98, 0.18], ld: [0, 0.75, 0.65], bd: [0, 0, 0] });
const BOWUP = P(STAND, { ...side, lh: [0.03, 1.42, 0.66], ld: [0, 1, 0], lp: [1, -0.5, 0], rh: [0.0, 1.42, 0.52], rp: [-1, 0.1, -0.3], bd: [0, 0, 0] });
const DRAW = P(BOWUP, { rh: [-0.08, 1.49, 0.04], rp: [-1, 0.15, -0.7], nock: [1] });
const nocked = (from: THREE.Vector3, to: THREE.Vector3) => ({ p: from, q: lookQuat(to.clone().sub(from)) });
{
  const keys: Key[] = [[0, BOWREST], [0.45, P(BOWUP, { nock: [1] })], [0.9, DRAW, "out"], [1.35, DRAW], [1.4, P(DRAW, { rh: [-0.14, 1.5, -0.06], nock: [0] }), "out"], [1.75, P(BOWUP, { rh: [-0.18, 1.46, -0.04], ld: [0, 0.8, 0.6] })], [2.3, BOWREST]];
  const rel = sample(keys, 1.35);
  const rs = solve(rel);
  const from = rs.socket_hand_R.wp.clone();
  const dir = rs.socket_hand_L.wp.clone().add(new THREE.Vector3(-0.02, 0.02, 0)).sub(from).normalize();
  keyed("shoot_bow", "Attacks", "Side-on draw to the cheek, loose", keys, {
    equip: BOWE,
    fn: (t) => {
      const pose = sample(keys, t);
      const extras: Extras = { scale: { prop_arrow: 0 }, place: {} };
      if (t > 0.45 && t < 1.85) {
        extras.scale!.prop_arrow = 1;
        if (t <= 1.35) {
          const s = solve(pose);
          extras.place!.prop_arrow = nocked(s.socket_hand_R.wp.clone(), s.socket_hand_L.wp.clone().add(new THREE.Vector3(-0.02, 0.02, 0)));
        } else extras.place!.prop_arrow = { p: from.clone().addScaledVector(dir, (t - 1.35) * 14), q: lookQuat(dir) };
      }
      return { pose, extras };
    },
  });
  const quiver = P(BOWREST, { rh: [-0.17, 1.62, -0.16], rp: [-1, 0.3, 0.4], sp: [-4, -8, 0], hd: [6, -16, 0] });
  const fetch = P(BOWREST, { rh: [-0.3, 1.62, 0.1], rp: [-1, 0, -0.2] });
  const fit = P(BOWREST, { lh: [0.14, 1.16, 0.35], ld: [-0.5, 0.86, 0], rh: [0.02, 1.16, 0.3], rp: [-0.8, -0.5, -0.4], sp: [8, 0, 0], hd: [20, 6, 0], nock: [0.001] });
  const rk: Key[] = [[0, BOWREST], [0.45, quiver, "out"], [0.75, fetch], [1.2, fit], [1.7, fit], [2.2, BOWREST]];
  keyed("reload_bow", "Attacks", "Draw an arrow from the back and nock it", rk, {
    equip: BOWE,
    fn: (t) => {
      const pose = sample(rk, t);
      const extras: Extras = { scale: { prop_arrow: 0 }, place: {} };
      if (t > 0.5) {
        const s = solve(pose);
        const a = s.socket_hand_R.wp.clone();
        const toBow = s.socket_hand_L.wp.clone();
        extras.scale!.prop_arrow = 1;
        extras.place!.prop_arrow = t < 1.1 ? nocked(a, a.clone().add(new THREE.Vector3(0.2, 0.3 - (t - 0.5), 0.3 + t))) : nocked(a, toBow);
      }
      return { pose, extras };
    },
  });
}
const XB: Equip = { sword: "back", crossbow: true };
const XAIM = P(STAND, { hr: [0, -18, 0], sp: [3, -8, 0], hd: [6, 24, -5], rh: [-0.1, 1.33, 0.3], bd: [0, 1, 0], rp: [-0.8, -1, -0.2], lh: [0.0, 1.3, 0.46], lp: [0.8, -1, 0], lf: [0.1, 0.085, 0.2], lfy: [-6], rf: [-0.14, 0.085, -0.18], rfy: [-50] });
{
  const low = P(STAND, { rh: [-0.24, 1.02, 0.2], bd: [0, 0.8, 0.6], lh: [0.12, 1.02, 0.28] });
  const kick = P(XAIM, { rh: [-0.11, 1.39, 0.22], bd: [0, 0.9, -0.4], sp: [-5, -10, 0], lh: [0.0, 1.37, 0.39] });
  const keys: Key[] = [[0, low], [0.5, XAIM, "out"], [1.1, XAIM], [1.17, kick, "out"], [1.5, XAIM], [2.0, low]];
  keyed("shoot_crossbow", "Attacks", "Shoulder, aim, fire with recoil", keys, {
    equip: XB,
    fn: (t) => {
      const pose = sample(keys, t);
      const s = solve(pose);
      const cb = s.prop_crossbow;
      const start = cb.wp.clone().add(new THREE.Vector3(0, -0.02, 0.07).applyQuaternion(cb.wq));
      const dir = new THREE.Vector3(0, -1, 0).applyQuaternion(cb.wq);
      let p = start;
      let d = dir;
      if (t > 1.1) {
        const a = solve(XAIM).prop_crossbow;
        d = new THREE.Vector3(0, -1, 0).applyQuaternion(a.wq);
        p = a.wp.clone().add(new THREE.Vector3(0, -0.02, 0.07).applyQuaternion(a.wq)).addScaledVector(d, (t - 1.1) * 18);
      }
      return { pose, extras: { scale: { prop_bolt: t < 1.55 ? 1 : 0 }, place: { prop_bolt: { p, q: lookQuat(d) } } } };
    },
  });
  const down = P(STAND, { hr: [6, 0, 0], sp: [24, 0, 0], hd: [18, 0, 0], rh: [-0.07, 0.99, 0.31], bd: [0, 0.15, 1], rp: [-1, -0.2, -0.7], lh: [0.03, 0.82, 0.37], lp: [1, -0.2, -0.3], hp: [0, -0.07, -0.04] });
  const pulled = P(down, { lh: [0.03, 1.02, 0.3], sp: [14, 0, 0], hp: [0, -0.02, -0.02] });
  const bolt = P(down, { lh: [0.24, 1.0, 0.1], sp: [14, 6, 0] });
  const seat = P(down, { lh: [0.02, 0.96, 0.42], sp: [20, 0, 0] });
  keyed("reload_crossbow", "Attacks", "Span the string, seat a bolt", [[0, low], [0.45, down], [0.7, down], [1.15, pulled, "out"], [1.6, bolt], [2.05, seat], [2.3, seat], [2.9, low]], { equip: XB });
}

/* ------------------------------------------------------------ thrown / tricks */
function throwClip(name: "throw_axe" | "throw_javelin", note: string, prop: string, windBd: number[], relBd: number[], spin: number) {
  const equip: Equip = name === "throw_axe" ? { sword: "back", axe: true } : { sword: "back", javelin: true };
  const hold = P(STAND, { bd: windBd, rh: [-0.3, 1.12, 0.16], rp: [-0.8, -0.6, -0.5], lf: [0.14, 0.085, 0.14] });
  const wind = P(hold, { hr: [0, -30, 0], sp: [-14, -26, 0], hd: [6, 46, 0], rh: [-0.34, 1.58, -0.22], rp: [-1, -0.3, 0], lh: [0.16, 1.35, 0.46], hp: [0, -0.07, -0.1], lf: [0.12, 0.085, 0.3], rf: [-0.17, 0.085, -0.24], rfy: [-44] });
  const rel = P(wind, { hr: [6, 10, 0], sp: [18, 16, 0], hd: [-8, -20, 0], rh: [-0.16, 1.52, 0.43], bd: relBd, lh: [0.34, 1.02, -0.05], hp: [0, -0.12, 0.12] });
  const fol = P(rel, { rh: [0.06, 0.92, 0.36], bd: [0.3, -0.8, 0.5], sp: [34, 28, 0] });
  const keys: Key[] = [[0, hold], [0.55, wind, "out"], [0.72, rel, "in"], [1.0, fol, "out"], [1.25, fol], [1.8, STAND]];
  const r = solve(sample(keys, 0.72))[prop];
  const p0 = r.wp.clone();
  const q0 = r.wq.clone();
  const vel = new THREE.Vector3(0, spin ? 1.3 : 0.9, spin ? 7 : 9);
  keyed(name, "Attacks", note, keys, {
    equip,
    fn: (t) => {
      const pose = sample(keys, t);
      if (t <= 0.72) return { pose, extras: {} };
      const dt = t - 0.72;
      const p = p0.clone().addScaledVector(vel, dt);
      p.y -= 4.9 * dt * dt;
      let q: THREE.Quaternion;
      if (spin) q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), spin * dt).multiply(q0);
      else q = lookQuat(new THREE.Vector3(0, vel.y - 9.8 * dt, vel.z));
      return { pose, extras: { place: { [prop]: { p, q } }, scale: { [prop]: t > 1.55 ? 0 : 1 } } };
    },
  });
}
throwClip("throw_axe", "Overhand spinning axe throw", "prop_axe", [0, 1, 0.2], [0, 0.95, 0.3], 17);
throwClip("throw_javelin", "Stepping javelin cast", "prop_javelin", [0, 0.06, 1], [0, 0.14, 1], 0);
{
  const stoop = P(STAND, { hp: [0, -0.4, 0], hr: [14, 8, 0], sp: [34, 12, 0], hd: [-30, -12, 0], lh: [0.3, 0.28, 0.3], lp: [1, 0, -0.5], rh: [-0.36, 0.72, -0.08], bd: [-0.2, -0.15, -1], lf: [0.14, 0.085, 0.24], rf: [-0.15, 0.085, -0.2] });
  const fling = P(STAND, { hp: [0, -0.14, 0.1], sp: [6, -22, 0], hd: [-6, 16, 0], lh: [0.02, 1.4, 0.55], lp: [1, -0.6, 0], ld: [0, 0.5, 1], rh: [-0.34, 0.95, -0.05], bd: [-0.2, -0.4, 0.9], lf: [0.14, 0.085, 0.3], rf: [-0.15, 0.085, -0.2] });
  const keys: Key[] = [[0, GUARD], [0.45, stoop], [0.65, stoop], [0.85, fling, "in"], [1.15, P(fling, { lh: [-0.1, 1.45, 0.45] }), "out"], [1.8, GUARD]];
  const hp = solve(sample(keys, 0.82)).socket_hand_L.wp.clone();
  keyed("blind_sand", "Attacks", "Scoop grit and fling it at the eyes", keys, {
    fn: (t) => {
      const u = (t - 0.8) / 0.65;
      const on = u > 0 && u < 1;
      const p = hp.clone().add(new THREE.Vector3(-0.04 * u, 0.1 * u - 0.45 * u * u, 0.6 * u));
      return { pose: sample(keys, t), extras: { scale: { prop_sand: on ? 0.25 + u * 1.3 * (u > 0.8 ? (1 - u) * 5 : 1) : 0 }, place: { prop_sand: { p, q: new THREE.Quaternion() } } } };
    },
  });
}
{
  const at = (a: number, r = 0.11): Pose => P(GUARD, { two: [1], rh: [-0.08 + Math.cos(a) * r, 1.16 + Math.sin(a) * r, 0.42], bd: [Math.cos(a) * 0.55, 0.2 + Math.sin(a) * 0.55, 0.75], sp: [10, Math.cos(a) * 14, 0], hp: [0, -0.1, 0.07] });
  const rip = P(GUARD, { rh: [-0.42, 1.46, 0.14], bd: [-0.75, 0.65, 0.05], sp: [-5, -30, 0], two: [1] });
  keyed("disarm", "Attacks", "Bind the enemy blade, circle it and rip it away", [[0, GUARD], [0.3, at(0)], [0.44, at(1.57)], [0.58, at(3.14)], [0.72, at(4.71)], [0.86, at(6.28)], [1.04, rip, "in"], [1.3, rip], [1.75, GUARD]]);
  const cock = P(GUARD, { rh: [-0.25, 1.14, -0.08], bd: [0.1, 0.02, 1], sp: [2, -28, 0], rp: [-1, -0.2, -1], hp: [0, -0.14, -0.1] });
  const thrust = P(GUARD, { hp: [0, -0.22, 0.26], sp: [24, 8, 0], hd: [-16, -10, 0], rh: [-0.07, 1.12, 0.62], bd: [0.04, -0.06, 1], lf: [0.14, 0.085, 0.58] });
  const twist = P(thrust, { rh: [-0.07, 1.16, 0.6], bd: [0.12, 0.04, 1], sp: [26, 20, 0] });
  keyed("impale", "Attacks", "Drive the point home, twist, wrench free", [[0, GUARD], [0.45, cock], [0.6, thrust, "in"], [0.95, thrust], [1.15, twist], [1.4, cock, "out"], [1.9, GUARD]]);
  const low = P(STAND, { hp: [0, -0.46, 0], hr: [10, -30, 0], sp: [26, -20, 0], hd: [-22, 34, 0], lf: [0.22, 0.085, -0.02], lfy: [20], lk: [0.6, 0, 1], rf: [-0.55, 0.1, -0.22], rk: [-0.5, 0.6, 1], rfy: [-60], rh: [-0.42, 0.72, 0.0], bd: [-0.8, 0.1, -0.6], lh: [0.34, 0.85, 0.22] });
  const mid = P(low, { hr: [12, 0, 0], sp: [30, 0, 0], hd: [-26, 0, 0], rf: [-0.22, 0.14, 0.55], rfy: [-10], rfp: [-20], rh: [-0.4, 0.7, 0.26], bd: [-0.7, -0.25, 0.65] });
  const end = P(low, { hr: [10, 32, 0], sp: [22, 20, 0], hd: [-18, -30, 0], rf: [0.3, 0.12, 0.45], rfy: [50], rk: [0.3, 0.3, 1], rh: [-0.02, 0.8, 0.4], bd: [0.7, -0.35, 0.6] });
  keyed("trip", "Attacks", "Drop low and sweep the opponent's legs", [[0, GUARD], [0.4, low], [0.55, mid, "in"], [0.72, end, "out"], [1.0, end], [1.6, GUARD]]);
}
function drop(name: "drop_left" | "drop_right") {
  const L = name === "drop_left";
  const prop = L ? "prop_dagger" : "prop_sword";
  const hold = P(STAND, { lh: [0.3, 1.02, 0.22], ld: [0, 0.3, 1], rh: [-0.3, 1.02, 0.22], bd: [0, -0.2, 1] });
  const open = P(hold, L ? { lh: [0.42, 1.04, 0.26], ld: [0.3, -0.9, 0.4], hd: [20, 26, 0], sp: [4, 6, 0] } : { rh: [-0.42, 1.04, 0.26], bd: [-0.3, -0.9, 0.4], hd: [20, -26, 0], sp: [4, -6, 0] });
  const keys: Key[] = [[0, hold], [0.35, hold], [0.6, open, "out"], [1.2, open], [1.8, P(STAND, { hd: [14, L ? 18 : -18, 0] })]];
  const r = solve(sample(keys, 0.45))[prop];
  const p0 = r.wp.clone();
  const q0 = r.wq.clone();
  const dirEnd = new THREE.Vector3(L ? 0.4 : -0.4, 0, 0.92).normalize();
  const flat = lookQuat(dirEnd).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
  keyed(name, "Attacks", `Release the ${L ? "off-hand dagger" : "sword"}; it falls and clatters flat`, keys, {
    equip: L ? ONE : SWORD,
    fn: (t) => {
      const pose = sample(keys, t);
      if (t <= 0.45) return { pose, extras: {} };
      const dt = t - 0.45;
      const fall = Math.sqrt((p0.y - 0.02) / 4.9);
      const u = Math.min(1, dt / fall);
      const p = p0.clone().add(new THREE.Vector3((L ? 0.3 : -0.3) * Math.min(dt, fall), 0, 0.12 * Math.min(dt, fall)));
      p.y = Math.max(0.02, p0.y - 4.9 * dt * dt);
      if (dt > fall) p.y = 0.02 + Math.abs(Math.sin((dt - fall) * 14)) * 0.07 * Math.max(0, 1 - (dt - fall) * 3);
      return { pose, extras: { place: { [prop]: { p, q: q0.clone().slerp(flat, u * u) } } } };
    },
  });
}
drop("drop_left");
drop("drop_right");

/* ------------------------------------------------------------ targeted */
// Targets are the opponent's body zones; they face us, so their left is on our right (-X).
const T = "Targeted";
strike("attack_head", T, "High cut at the skull", { rh: [-0.27, 1.6, -0.02], bd: [-0.25, 0.55, -0.8], sp: [-10, -22, 0] }, { rh: [-0.07, 1.54, 0.46], bd: [0.05, 0.2, 0.98], sp: [4, 6, 0] }, { rh: [0.08, 1.34, 0.4], bd: [0.6, -0.1, 0.78], sp: [12, 22, 0] });
strike("attack_left_arm", T, "Downward cut at the opponent's left arm", { rh: [-0.42, 1.55, 0.02], bd: [-0.6, 0.65, -0.45], sp: [-4, -30, 0] }, { rh: [-0.2, 1.3, 0.48], bd: [-0.28, 0.02, 0.96], sp: [10, -8, 0] }, { rh: [-0.02, 1.02, 0.34], bd: [0.3, -0.5, 0.8], sp: [18, 12, 0] });
strike("attack_right_arm", T, "Backhand at the opponent's right arm", { rh: [0.07, 1.52, 0.1], bd: [0.7, 0.55, -0.45], sp: [-2, 32, 0] }, { rh: [-0.04, 1.3, 0.48], bd: [0.3, 0.02, 0.95], sp: [10, 6, 0] }, { rh: [-0.34, 1.05, 0.34], bd: [-0.55, -0.35, 0.76], sp: [14, -24, 0] });
strike("attack_chest", T, "Level thrust to the sternum", { rh: [-0.27, 1.27, -0.06], bd: [0.08, 0.05, 1], sp: [0, -26, 0] }, { rh: [-0.07, 1.31, 0.56], bd: [0.03, 0.02, 1], sp: [14, 8, 0] }, { rh: [-0.07, 1.29, 0.52], bd: [0.05, -0.05, 1], sp: [15, 10, 0] });
strike("attack_abdomen", T, "Low horizontal cut across the belly", { rh: [-0.45, 1.12, -0.04], bd: [-0.9, 0.1, -0.4], sp: [6, -38, 0], rp: [-1, -0.4, -0.6] }, { rh: [-0.1, 1.04, 0.5], bd: [0.05, -0.08, 1], sp: [20, 4, 0] }, { rh: [0.1, 1.04, 0.32], bd: [0.93, -0.1, 0.35], sp: [20, 34, 0] });
strike("attack_left_leg", T, "Crouching cut at the opponent's left leg", { rh: [-0.42, 1.34, -0.02], bd: [-0.55, 0.7, -0.45], sp: [2, -30, 0] }, { rh: [-0.24, 0.86, 0.46], bd: [-0.22, -0.55, 0.8], sp: [32, -8, 0], hp: [0, -0.3, 0.12] }, { rh: [-0.04, 0.72, 0.34], bd: [0.35, -0.6, 0.72], sp: [36, 12, 0], hp: [0, -0.32, 0.12] });
strike("attack_right_leg", T, "Sweeping backhand at the opponent's right leg", { rh: [0.06, 1.28, 0.08], bd: [0.75, 0.5, -0.45], sp: [6, 30, 0] }, { rh: [0.02, 0.85, 0.46], bd: [0.3, -0.55, 0.78], sp: [32, 8, 0], hp: [0, -0.3, 0.12] }, { rh: [-0.3, 0.74, 0.34], bd: [-0.55, -0.55, 0.63], sp: [34, -20, 0], hp: [0, -0.32, 0.12] });

/* ------------------------------------------------------------ parries */
function parry(name: string, note: string, block: Partial2, o: Partial<ClipDef> = {}, base = GUARD) {
  const b = P(base, block);
  const give = lerpPose(b, base, 0.14);
  keyed(name, "Defense", note, [[0, base], [0.18, b, "out"], [0.26, give, "out"], [0.4, b], [0.75, b], [1.1, base]], o);
}
parry("parry_left", "Vertical blade closes the left line", { rh: [0.08, 1.17, 0.34], bd: [0.3, 0.94, 0.14], sp: [2, 24, 0], hd: [2, -8, 0], hp: [0, -0.11, -0.05] });
parry("parry_right", "Vertical blade closes the right line", { rh: [-0.37, 1.17, 0.26], bd: [-0.22, 0.97, 0.1], sp: [2, -26, 0], hd: [2, 4, 0], hp: [0, -0.11, -0.05] });
parry("parry_shield", "Raise the shield and brace behind it", { lh: [0.04, 1.37, 0.34], sn: [0, 0.18, 1], lp: [1, -0.8, 0], sp: [8, -12, 0], hd: [10, 0, 0], hp: [0, -0.18, -0.06], rh: [-0.35, 1.06, -0.04] }, { equip: SH }, SHG);
parry("parry_bow", "Catch the blow on the bow stave", { lh: [0.3, 1.52, 0.34], rh: [-0.28, 1.5, 0.34], ld: [-1, 0, 0], bd: [0, 0, 0], lp: [1, -1, 0], rp: [-1, -1, 0], sp: [-4, 0, 0], hd: [-8, 0, 0], hp: [0, -0.17, -0.05], lf: [0.14, 0.085, 0.2], rf: [-0.15, 0.085, -0.2] }, { equip: BOWE }, P(BOWREST, { hp: [0, -0.05, 0] }));
const DOWN = P(PRONE, { rh: [-0.3, 0.35, -0.3], bd: [0.1, 0.35, 0.93], lh: [0.42, 0.1, -0.3] });
parry("parry_prone_left", "From the ground: guard the left side", { rh: [0.02, 0.46, -0.36], bd: [0.55, 0.8, 0.22], rp: [-1, 0, 0.3], sp: [6, 16, 0], hd: [32, 20, 0] }, { holds: true }, DOWN);
parry("parry_prone_right", "From the ground: guard the right side", { rh: [-0.5, 0.45, -0.36], bd: [-0.45, 0.85, 0.25], sp: [6, -16, 0], hd: [32, -20, 0] }, { holds: true }, DOWN);
parry("parry_prone_twohanded", "From the ground: two-handed overhead bar", { rh: [-0.17, 0.57, -0.38], bd: [1, 0.08, 0.05], two: [0], lh: [0.2, 0.58, -0.38], ld: [1, 0.08, 0.05], lp: [1, -0.2, 0.2], rp: [-1, -0.2, 0.2], sp: [8, 0, 0], hd: [34, 0, 0] }, { holds: true }, DOWN);

/* ------------------------------------------------------------ reactions */
function react(name: string, note: string, hit: Partial2) {
  const h = P(GUARD, { two: [0], ...hit });
  keyed(name, "Damage", note, [[0, GUARD], [0.11, h, "out"], [0.32, lerpPose(h, GUARD, 0.15)], [0.9, GUARD]]);
}
react("hit_react_head", "Head snaps back and aside", { hd: [-34, 34, 16], sp: [-13, 8, 4], hp: [0, -0.04, -0.1], rh: [-0.34, 1.05, 0.14], lh: [0.3, 1.34, 0.18] });
react("hit_react_left_arm", "Left arm is knocked back", { sp: [2, 34, -8], hd: [10, 4, 8], lh: [0.42, 1.02, -0.24], lp: [1, 0, -1], rh: [-0.2, 1.05, 0.24], hp: [0.0, -0.08, -0.05] });
react("hit_react_right_arm", "Sword arm is knocked wide", { sp: [2, -34, 8], hd: [10, 16, -8], rh: [-0.5, 1.12, -0.2], bd: [-0.7, -0.2, -0.4], lh: [0.1, 1.15, 0.22], hp: [0.0, -0.08, -0.05] });
react("hit_react_chest", "Driven back by a chest blow", { sp: [-24, 0, 0], hd: [18, 0, 0], hp: [0, -0.05, -0.2], rh: [-0.42, 1.18, 0.02], lh: [0.42, 1.2, 0.02], bd: [-0.3, 0.3, 0.9], rf: [-0.18, 0.085, -0.38] });
react("hit_react_abdomen", "Doubles over the wound", { sp: [42, 0, 0], hd: [6, 0, 0], hr: [10, 8, 0], hp: [0, -0.17, -0.14], lh: [0.02, 1.0, 0.17], lp: [1, -0.2, 0], rh: [-0.22, 0.86, 0.2], bd: [0.2, -0.75, 0.62] });
react("hit_react_left_leg", "Left knee buckles", { hp: [0.07, -0.3, -0.03], hr: [6, 10, -10], sp: [18, 0, 8], hd: [-8, 0, 0], lf: [0.22, 0.085, 0.08], lk: [-0.3, 0, 1], lh: [0.2, 0.7, 0.2], rh: [-0.38, 1.05, 0.2] });
react("hit_react_right_leg", "Right knee buckles", { hp: [-0.07, -0.3, -0.03], hr: [6, 20, 10], sp: [18, 0, -8], hd: [-8, 0, 0], rf: [-0.24, 0.085, -0.08], rk: [0.3, 0, 1], rh: [-0.27, 0.8, 0.18], bd: [0, -0.55, 0.83], lh: [0.4, 1.08, 0.14] });

{
  const impact = P(GUARD, { two: [0], sp: [-28, 0, 0], hd: [-22, 0, 0], hp: [0, -0.03, -0.18], rh: [-0.4, 1.3, 0.2], lh: [0.4, 1.34, 0.2], bd: [-0.4, 0.2, 0.9], rt: [0, 0, -0.1] });
  const air = P(STAND, { hp: [0, -0.3, -0.18], hr: [-48, 0, 0], sp: [-14, 0, 0], hd: [20, 0, 0], rh: [-0.48, 1.04, -0.22], lh: [0.48, 1.04, -0.22], rp: [-1, 0, 0], lp: [1, 0, 0], bd: [-0.5, 0.1, 0.86], rf: [-0.14, 0.3, 0.3], lf: [0.15, 0.18, 0.44], rfp: [-30], lfp: [-20], rt: [0, 0, -0.7] });
  const land = P(PRONE, { rt: [0, 0, -1.1], rf: [-0.15, 0.24, 0.55], hd: [-6, 0, 0] });
  const bounce = P(PRONE, { rt: [0, 0, -1.2], hp: [0, -0.74, -0.12], sp: [6, 0, 0], hd: [34, 0, 0] });
  keyed("knockback_fall", "Damage", "Launched off her feet, lands on her back", [[0, GUARD], [0.14, impact, "out"], [0.42, air, "lin"], [0.66, land, "in"], [0.82, bounce, "out"], [1.02, P(PRONE, { rt: [0, 0, -1.25] }), "in"], [1.7, P(PRONE, { rt: [0, 0, -1.25], hd: [26, 14, 0] })]], { holds: true });
  const elbow = P(PRONE, { hp: [0, -0.77, -0.1], hr: [-52, 0, 0], sp: [24, -14, 0], hd: [16, 6, 0], lh: [0.4, 0.09, -0.34], lp: [0.3, 0, -1], rh: [-0.34, 0.45, 0.15], bd: [-0.1, -0.1, 1], rf: [-0.15, 0.085, 0.34] });
  const sit = P(STAND, { hp: [0, -0.68, -0.12], hr: [-8, 0, 0], sp: [30, 0, 0], hd: [-12, 0, 0], rf: [-0.14, 0.085, 0.3], lf: [0.2, 0.085, 0.08], lk: [0.8, 0.3, 0.6], lh: [0.34, 0.14, -0.12], lp: [0.4, 0, -1], rh: [-0.28, 0.5, 0.3], bd: [0, -0.25, 0.97] });
  const kneel = P(STAND, { hp: [0, -0.43, -0.02], sp: [20, 0, 0], hd: [-12, 0, 0], rf: [-0.14, 0.085, 0.26], lf: [0.13, 0.13, -0.38], lfp: [68], lk: [0.05, -0.5, 1], lh: [0.14, 0.72, 0.25], rh: [-0.3, 0.72, 0.2], bd: [0, -0.62, 0.78] });
  keyed("arise", "Damage", "Roll to an elbow, gather a knee, stand", [[0, PRONE], [0.55, elbow], [1.05, sit], [1.6, kneel], [1.9, kneel], [2.55, P(GUARD, { hp: [0, -0.12, 0] })], [2.9, GUARD]]);
}

export const CLIPS = DEFS;
export const CATEGORIES = ["Locomotion", "Turning", "Attacks", "Targeted", "Defense", "Damage"];
export const vec = v;
