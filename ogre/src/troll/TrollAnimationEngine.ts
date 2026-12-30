/**
 * Pose-space keyframing -> IK solve -> baked THREE.AnimationClips.
 * A "Pose" describes intent (where the grip is, where the club points, where the feet are).
 * Everything is expressed in ROOT space (troll facing +Z), so feet stay planted and strikes
 * land where they are authored. Keys are interpolated with monotone cubic Hermite splines.
 */
import * as THREE from "three";
import { BONES, J, mirror, sign, type Side } from "./anatomy";
import { GRIP_QUAT, SHIELD_NORMAL, gripOffset } from "./TrollSockets";
import type { V3 } from "./sdf";

export interface Pose {
  yaw: number;
  root: V3;
  hip: V3;
  hipR: V3;
  sp1: V3;
  sp2: V3;
  neck: V3;
  head: V3;
  jaw: number;
  clavL: V3;
  clavR: V3;
  handL: V3;
  aimL: V3;
  knuckL: V3;
  elbowL: V3;
  handR: V3;
  aimR: V3;
  knuckR: V3;
  elbowR: V3;
  /** 1 = hand simply follows the forearm */
  relaxL: number;
  relaxR: number;
  gripL: number;
  gripR: number;
  footL: V3;
  footR: V3;
  footRotL: V3;
  footRotR: V3;
  toeL: number;
  toeR: number;
  kneeL: V3;
  kneeR: V3;
  /** left hand joins the right-hand weapon */
  two: number;
  twoOff: number;
  shield: V3;
  shieldW: number;
  /** bow string drawn / crossbow cocked / projectile visible in hand */
  draw: number;
  cock: number;
  ammo: number;
}

export type PosePatch = Partial<Pose>;
export type Key = PosePatch & { t: number; ease?: boolean };

export interface ClipEvent {
  t: number;
  type: "impact" | "arrow" | "bolt" | "axe" | "javelin" | "sand" | "dropL" | "dropR" | "roar" | "step";
}

export interface Loadout {
  R?: string | null;
  L?: string | null;
  shield?: boolean;
}

export interface ClipDef {
  name: string;
  category: "Locomotion" | "Facing" | "Attacks" | "Targeted" | "Defense" | "Reactions";
  duration: number;
  loop?: boolean;
  /** pose every channel falls back to */
  base: Pose;
  keys?: Key[];
  fn?: (time: number) => PosePatch;
  events?: ClipEvent[];
  loadout?: Loadout;
  next?: string;
}

export interface ClipMeta {
  def: ClipDef;
  /** sampled poses, used at runtime for prop states (bow string, ammo) */
  frames: Pose[];
}

const FPS = 30;

export function mergePose(base: Pose, patch: PosePatch): Pose {
  return { ...base, ...patch } as Pose;
}

/* ------------------------------ interpolation ----------------------------- */
function hermite(p0: number, p1: number, m0: number, m1: number, t: number, h: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * h * m1;
}

function sampleKeys(keys: (Pose & { t: number; ease?: boolean })[], time: number, loop: boolean, duration: number): Pose {
  const n = keys.length;
  let i = 0;
  while (i < n - 2 && time >= keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b.t - a.t || 1;
  const t = THREE.MathUtils.clamp((time - a.t) / h, 0, 1);
  const prev = i > 0 ? keys[i - 1] : loop ? { ...keys[n - 2], t: keys[n - 2].t - duration } : null;
  const next = i + 2 < n ? keys[i + 2] : loop ? { ...keys[1], t: keys[1].t + duration } : null;

  const tangent = (v0: number, v1: number, v2: number, t0: number, t2: number, ease?: boolean) => {
    // flat at extrema so planted feet and contact poses never overshoot
    if (ease || (v1 - v0) * (v2 - v1) <= 0) return 0;
    return (v2 - v0) / (t2 - t0);
  };
  const out = {} as Record<string, number | number[]>;
  for (const key of Object.keys(a) as (keyof Pose)[]) {
    if ((key as string) === "t" || (key as string) === "ease") continue;
    const va = a[key] as number | number[];
    const vb = b[key] as number | number[];
    const scalar = (c: number) => {
      const get = (k: unknown) => {
        const v = (k as Record<string, number | number[]>)[key];
        return typeof v === "number" ? v : v[c];
      };
      const p0 = get(a);
      const p1 = get(b);
      const m0 = prev ? tangent(get(prev), p0, p1, prev.t, b.t, a.ease) : 0;
      const m1 = next ? tangent(p0, p1, get(next), a.t, next.t, b.ease) : 0;
      return hermite(p0, p1, m0, m1, t, h);
    };
    out[key] = typeof va === "number" && typeof vb === "number" ? scalar(0) : (va as number[]).map((_, c) => scalar(c));
  }
  return out as unknown as Pose;
}

/* ------------------------------------ IK ---------------------------------- */
const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

function basisQuat(dir: THREE.Vector3, hint: THREE.Vector3) {
  const y = dir.clone().normalize();
  const z = hint.clone().addScaledVector(y, -hint.dot(y));
  if (z.lengthSq() < 1e-6) z.set(0, 0, 1).addScaledVector(y, -y.z);
  if (z.lengthSq() < 1e-6) z.set(1, 0, 0).addScaledVector(y, -y.x);
  z.normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
}

interface Limb {
  a: number;
  b: number;
  bindUpper: THREE.Quaternion;
  bindLower: THREE.Quaternion;
}

function makeLimb(S: V3, E: V3, W: V3): Limb {
  const s = v3(S);
  const e = v3(E);
  const w = v3(W);
  const line = w.clone().sub(s).normalize();
  const bend = e.clone().sub(s);
  bend.addScaledVector(line, -bend.dot(line)).normalize();
  return {
    a: e.distanceTo(s),
    b: w.distanceTo(e),
    bindUpper: basisQuat(e.clone().sub(s), bend).invert(),
    bindLower: basisQuat(w.clone().sub(e), bend).invert(),
  };
}

function solveLimb(limb: Limb, S: THREE.Vector3, T: THREE.Vector3, pole: THREE.Vector3) {
  const { a, b } = limb;
  const to = T.clone().sub(S);
  const d = THREE.MathUtils.clamp(to.length(), Math.abs(a - b) + 0.06, a + b - 0.004);
  const dir = to.normalize();
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-6) perp.set(0, 0, 1);
  perp.normalize();
  const cos = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const E = S.clone()
    .addScaledVector(dir, a * cos)
    .addScaledVector(perp, a * Math.sqrt(1 - cos * cos));
  const W = S.clone().addScaledVector(dir, d);
  return {
    E,
    W,
    upper: basisQuat(E.clone().sub(S), perp).multiply(limb.bindUpper),
    lower: basisQuat(W.clone().sub(E), perp).multiply(limb.bindLower),
  };
}

export interface Solved {
  quat: Record<string, THREE.Quaternion>;
  pos: Record<string, THREE.Vector3>;
}

export class TrollAnimationEngine {
  private bind: Record<string, THREE.Vector3> = {};
  private parent: Record<string, string | null> = {};
  private limbs: Record<string, Limb> = {};

  constructor() {
    for (const b of BONES) {
      this.bind[b.name] = v3(b.pos);
      this.parent[b.name] = b.parent;
    }
    for (const s of ["L", "R"] as Side[]) {
      this.limbs[`arm_${s}`] = makeLimb(mirror(J.shoulder, s), mirror(J.elbow, s), mirror(J.wrist, s));
      this.limbs[`leg_${s}`] = makeLimb(mirror(J.thigh, s), mirror(J.knee, s), mirror(J.ankle, s));
    }
  }

  /** Solve one pose into root-space bone rotations/positions. */
  solve(pose: Pose): Solved {
    const quat: Record<string, THREE.Quaternion> = {};
    const pos: Record<string, THREE.Vector3> = {};
    const euler = (e: V3, order: THREE.EulerOrder = "YXZ") => new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], order));
    const childPos = (name: string) => {
      const p = this.parent[name]!;
      return this.bind[name].clone().sub(this.bind[p]).applyQuaternion(quat[p]).add(pos[p]);
    };
    const fk = (name: string, local: THREE.Quaternion) => {
      pos[name] = childPos(name);
      quat[name] = quat[this.parent[name]!].clone().multiply(local);
    };

    pos.pelvis = this.bind.pelvis.clone().add(v3(pose.hip));
    quat.pelvis = euler(pose.hipR);
    fk("spine_01", euler(pose.sp1));
    fk("spine_02", euler(pose.sp2));
    fk("neck", euler(pose.neck));
    fk("head", euler(pose.head));
    fk("jaw", euler([pose.jaw, 0, 0]));
    fk("eye_L", new THREE.Quaternion());
    fk("eye_R", new THREE.Quaternion());
    fk("clavicle_L", euler(pose.clavL));
    fk("clavicle_R", euler(pose.clavR));

    // arms; right first so a two-handed grip can follow it
    const socketPos = { L: new THREE.Vector3(), R: new THREE.Vector3() };
    for (const s of ["R", "L"] as Side[]) {
      const k = sign(s);
      let grip = v3(s === "L" ? pose.handL : pose.handR);
      let aim = v3(s === "L" ? pose.aimL : pose.aimR).normalize();
      let knuck = v3(s === "L" ? pose.knuckL : pose.knuckR).normalize();
      let relax = s === "L" ? pose.relaxL : pose.relaxR;
      if (s === "L" && pose.two > 0) {
        const w = pose.two;
        const axis = v3(pose.aimR).normalize();
        grip.lerp(socketPos.R.clone().addScaledVector(axis, pose.twoOff), w);
        aim = aim.lerp(axis, w).normalize();
        knuck = knuck.lerp(v3(pose.knuckR).normalize(), w).normalize();
        relax *= 1 - w;
      }
      const S = childPos(`upperarm_${s}`);
      const pole = v3(s === "L" ? pose.elbowL : pose.elbowR);
      const wantHand = basisQuat(aim, knuck).multiply(GRIP_QUAT.clone().invert());
      let handQ = wantHand.clone();
      const offset = gripOffset(s);
      let ik = solveLimb(this.limbs[`arm_${s}`], S, grip.clone().sub(offset.clone().applyQuaternion(handQ)), pole);
      for (let it = 0; it < 2 && relax > 0; it++) {
        handQ = wantHand.clone().slerp(ik.lower, relax);
        ik = solveLimb(this.limbs[`arm_${s}`], S, grip.clone().sub(offset.clone().applyQuaternion(handQ)), pole);
      }
      // limit wrist deflection so the skin never candy-wraps
      const bend = ik.lower.angleTo(handQ);
      const MAX = 1.9;
      if (bend > MAX) handQ = ik.lower.clone().slerp(handQ, MAX / bend);

      if (s === "L" && pose.shieldW > 0) {
        const axis = ik.W.clone().sub(ik.E).normalize();
        const flat = (v: THREE.Vector3) => v.addScaledVector(axis, -v.dot(axis)).normalize();
        const n = flat(SHIELD_NORMAL.clone().applyQuaternion(ik.lower));
        const f = flat(v3(pose.shield).normalize());
        const angle = Math.atan2(n.clone().cross(f).dot(axis), n.dot(f)) * pose.shieldW;
        const twist = new THREE.Quaternion().setFromAxisAngle(axis, angle);
        ik.lower.premultiply(twist);
        handQ.premultiply(twist);
      }

      quat[`upperarm_${s}`] = ik.upper;
      pos[`upperarm_${s}`] = S;
      quat[`forearm_${s}`] = ik.lower;
      pos[`forearm_${s}`] = ik.E;
      quat[`hand_${s}`] = handQ;
      pos[`hand_${s}`] = ik.W;
      socketPos[s] = offset.clone().applyQuaternion(handQ).add(ik.W);

      const g = s === "L" ? pose.gripL : pose.gripR;
      const inward = -k; // rotation sense about the grip axis that closes toward the palm
      const curl = (a: number) => new THREE.Quaternion().setFromAxisAngle(Z, inward * a);
      fk(`finger_${s}1`, curl(0.12 + g * 1.22));
      fk(`finger_${s}2`, curl(0.14 + g * 1.3));
      fk(`finger_${s}3`, curl(0.12 + g * 1.0));
      fk(`thumb_${s}1`, new THREE.Quaternion().setFromAxisAngle(X, g * 0.55).multiply(curl(g * 0.35)));
      fk(`thumb_${s}2`, new THREE.Quaternion().setFromAxisAngle(X, g * 0.7).multiply(curl(g * 0.4)));
    }

    for (const s of ["L", "R"] as Side[]) {
      const S = childPos(`thigh_${s}`);
      const ik = solveLimb(this.limbs[`leg_${s}`], S, v3(s === "L" ? pose.footL : pose.footR), v3(s === "L" ? pose.kneeL : pose.kneeR));
      quat[`thigh_${s}`] = ik.upper;
      pos[`thigh_${s}`] = S;
      quat[`calf_${s}`] = ik.lower;
      pos[`calf_${s}`] = ik.E;
      quat[`foot_${s}`] = euler(s === "L" ? pose.footRotL : pose.footRotR);
      pos[`foot_${s}`] = ik.W;
      fk(`toe_${s}`, euler([s === "L" ? pose.toeL : pose.toeR, 0, 0]));
    }

    pos.root = v3(pose.root);
    quat.root = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pose.yaw);
    return { quat, pos };
  }

  private poseAt(def: ClipDef): (time: number) => Pose {
    if (def.fn) return (t) => mergePose(def.base, def.fn!(t));
    const keys = def.keys!.map((k) => {
      const { t, ease, ...patch } = k;
      return { ...mergePose(def.base, patch), t, ease };
    });
    return (t) => sampleKeys(keys, t, !!def.loop, def.duration);
  }

  bake(def: ClipDef): { clip: THREE.AnimationClip; meta: ClipMeta } {
    const count = Math.max(2, Math.round(def.duration * FPS) + 1);
    const times = new Float32Array(count);
    const quats: Record<string, Float32Array> = {};
    const rootPos = new Float32Array(count * 3);
    const pelvisPos = new Float32Array(count * 3);
    const prev: Record<string, THREE.Quaternion> = {};
    const frames: Pose[] = [];
    const sample = this.poseAt(def);
    for (const b of BONES) quats[b.name] = new Float32Array(count * 4);

    for (let f = 0; f < count; f++) {
      const t = (f / (count - 1)) * def.duration;
      times[f] = t;
      const pose = sample(t);
      frames.push(pose);
      const s = this.solve(pose);
      for (const b of BONES) {
        const q = s.quat[b.name];
        // everything except root is solved in root space already
        const local = b.parent && b.parent !== "root" ? s.quat[b.parent].clone().invert().multiply(q) : q.clone();
        const last = prev[b.name];
        if (last && last.dot(local) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
        prev[b.name] = local;
        local.toArray(quats[b.name], f * 4);
      }
      s.pos.root.toArray(rootPos, f * 3);
      s.pos.pelvis.toArray(pelvisPos, f * 3);
    }

    const t = Array.from(times);
    const tracks: THREE.KeyframeTrack[] = BONES.map(
      (b) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, t, Array.from(quats[b.name])),
    );
    tracks.push(
      new THREE.VectorKeyframeTrack("root.position", t, Array.from(rootPos)),
      new THREE.VectorKeyframeTrack("pelvis.position", t, Array.from(pelvisPos)),
    );
    return { clip: new THREE.AnimationClip(def.name, def.duration, tracks), meta: { def, frames } };
  }
}
