import * as THREE from "three";
import { BIND, BONE_NAMES, PARENT, type V3 } from "./rig";

/** A pose is a bag of numeric channels so that any two can be interpolated. */
export interface Pose {
  hp: number[]; // hips offset
  hr: number[]; // hips euler (deg)
  sp: number[]; // spine euler
  hd: number[]; // head euler
  rh: number[]; // right wrist target
  lh: number[];
  rp: number[]; // right elbow pole (relative to shoulder)
  lp: number[];
  bd: number[]; // right-hand weapon direction (0 = follow forearm)
  ld: number[];
  rf: number[]; // ankle targets
  lf: number[];
  rk: number[]; // knee poles (relative to hip joint)
  lk: number[];
  rfy: number[]; // foot yaw / pitch
  lfy: number[];
  rfp: number[];
  lfp: number[];
  two: number[]; // 0..1 left hand on the right hand's grip
  sn: number[]; // shield facing
  nock: number[]; // 0..1 bow string pulled to the draw hand
  yaw: number[]; // root yaw
  rt: number[]; // root motion translation
}

export interface FK {
  armR?: [number, number, number, number];
  armL?: [number, number, number, number];
  legR?: [number, number, number, number];
  legL?: [number, number, number, number];
}

export interface Extras {
  /** bone -> uniform scale (props) */
  scale?: Record<string, number>;
  /** bone -> desired root-space transform (drops, throws, projectiles) */
  place?: Record<string, { p: THREE.Vector3; q: THREE.Quaternion }>;
}

export interface BoneState {
  p: THREE.Vector3; // local position
  q: THREE.Quaternion; // local rotation
  s: number;
  wp: THREE.Vector3; // root-space position
  wq: THREE.Quaternion;
}
export type Solved = Record<string, BoneState>;

const D = Math.PI / 180;
export const v = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
export const euler = (a: number[], k = 1) => new THREE.Quaternion().setFromEuler(new THREE.Euler(a[0] * D * k, a[1] * D * k, a[2] * D * k, "YXZ"));

export function lookQuat(dir: THREE.Vector3, upHint = new THREE.Vector3(0, 1, 0)) {
  const z = dir.clone().normalize();
  let x = upHint.clone().cross(z);
  if (x.lengthSq() < 1e-4) x = new THREE.Vector3(1, 0, 0);
  x.normalize();
  const y = z.clone().cross(x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** orthonormal basis from a limb direction and its bend-plane pole */
function limbBasis(dir: THREE.Vector3, pole: THREE.Vector3) {
  const y = dir.clone().normalize();
  const p = pole.clone().addScaledVector(y, -pole.dot(y)).normalize();
  const x = y.clone().cross(p).normalize();
  return new THREE.Matrix4().makeBasis(x, y, p);
}
const orient = (bindDir: THREE.Vector3, bindPole: THREE.Vector3, dir: THREE.Vector3, pole: THREE.Vector3) =>
  new THREE.Quaternion().setFromRotationMatrix(limbBasis(dir, pole).multiply(limbBasis(bindDir, bindPole).transpose()));

/** swing a dangling bone so its tip rests on the floor instead of passing through it */
export function restOnFloor(out: Solved, bone: string, tip: THREE.Vector3, floor = 0.03) {
  const b = out[bone];
  const par = out[PARENT[bone]!];
  const wq = par.wq.clone().multiply(b.q);
  const d = tip.clone().applyQuaternion(wq);
  if (b.wp.y + d.y >= floor) return;
  const len = d.length();
  const y = Math.max(-len, Math.min(len, floor - b.wp.y));
  const flat = new THREE.Vector2(d.x, d.z);
  if (flat.lengthSq() < 1e-6) flat.set(0, -1);
  flat.normalize().multiplyScalar(Math.sqrt(Math.max(0, len * len - y * y)));
  const lifted = new THREE.Vector3(flat.x, y, flat.y);
  b.wq.copy(new THREE.Quaternion().setFromUnitVectors(d.normalize(), lifted.normalize()).multiply(wq));
  b.q.copy(par.wq).invert().multiply(b.wq);
}

export function solve(pose: Pose, extras: Extras = {}, fk: FK = {}): Solved {
  const out: Solved = {};
  for (const n of BONE_NAMES) out[n] = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1, wp: new THREE.Vector3(), wq: new THREE.Quaternion() };

  const offset = (n: string) => (PARENT[n] ? BIND[n].clone().sub(BIND[PARENT[n]!]) : BIND[n].clone());
  /** forward kinematics for one bone given its local rotation */
  const fwd = (n: string, local?: THREE.Quaternion) => {
    const b = out[n];
    const par = PARENT[n] ? out[PARENT[n]!] : null;
    const root = PARENT[n] === "root" || n === "root";
    b.p.copy(offset(n));
    if (n === "hips") b.p.add(v(pose.hp));
    if (local) b.q.copy(local);
    if (n === "root") {
      // root is solved in its own space; its transform is applied on top
      b.wp.set(0, 0, 0);
      b.wq.identity();
      return;
    }
    b.wp.copy(b.p).applyQuaternion(par!.wq).add(par!.wp);
    b.wq.copy(root ? b.q : par!.wq.clone().multiply(b.q));
  };
  const setWorld = (n: string, wq: THREE.Quaternion) => {
    const par = out[PARENT[n]!];
    fwd(n, par.wq.clone().invert().multiply(wq));
  };

  fwd("root");
  fwd("hips", euler(pose.hr));
  fwd("spine_01", euler(pose.sp, 0.3));
  fwd("spine_02", euler(pose.sp, 0.35));
  fwd("chest", euler(pose.sp, 0.35));
  fwd("neck", euler(pose.hd, 0.4));
  fwd("head", euler(pose.hd, 0.6));
  for (const n of ["hair_bangs_L", "hair_bangs_R", "hair_side_L", "hair_side_R", "hair_back_01", "hair_back_02", "hair_back_03", "socket_back", "socket_sheath_hip", "clavicle_L", "clavicle_R"]) fwd(n);

  const limb = (
    upper: string,
    lower: string,
    end: string,
    target: THREE.Vector3,
    pole: THREE.Vector3,
    bindPole: THREE.Vector3,
    fkv: [number, number, number, number] | undefined,
    knee: boolean,
  ) => {
    fwd(upper);
    const S = out[upper].wp;
    const a = BIND[lower].distanceTo(BIND[upper]);
    const bLen = BIND[end].distanceTo(BIND[lower]);
    if (fkv) {
      fwd(upper, euler(fkv));
      fwd(lower, euler([(knee ? 1 : -1) * fkv[3], 0, 0]));
      fwd(end, new THREE.Quaternion());
      return;
    }
    const to = target.clone().sub(S);
    const d = Math.min(a + bLen - 0.0015, Math.max(Math.abs(a - bLen) + 0.02, to.length()));
    const dir = to.normalize();
    const perp = pole.clone().addScaledVector(dir, -pole.dot(dir));
    if (perp.lengthSq() < 1e-6) perp.set(0, 0, knee ? 1 : -1);
    perp.normalize();
    const cos = (a * a + d * d - bLen * bLen) / (2 * a * d);
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    const mid = S.clone().addScaledVector(dir, a * cos).addScaledVector(perp, a * sin);
    const tip = S.clone().addScaledVector(dir, d);
    setWorld(upper, orient(BIND[lower].clone().sub(BIND[upper]), bindPole, mid.clone().sub(S), perp));
    setWorld(lower, orient(BIND[end].clone().sub(BIND[lower]), bindPole, tip.clone().sub(mid), perp));
    fwd(end);
  };

  const hand = (S: "L" | "R", dirA: number[]) => {
    const fore = out[`forearm_${S}`];
    const hand = `hand_${S}`;
    const bd = v(dirA);
    if (bd.lengthSq() > 0.01) {
      const z = bd.normalize();
      const f = out[hand].wp.clone().sub(fore.wp).normalize();
      const y = f.addScaledVector(z, -f.dot(z)).negate();
      if (y.lengthSq() < 1e-4) y.set(0, 1, 0).addScaledVector(z, -z.y);
      y.normalize();
      const x = y.clone().cross(z);
      setWorld(hand, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)));
    } else fwd(hand, new THREE.Quaternion());
    fwd(`socket_hand_${S}`);
  };

  const armPole = new THREE.Vector3(0, 0, -1);
  limb("upperarm_R", "forearm_R", "hand_R", v(pose.rh), v(pose.rp), armPole, fk.armR, false);
  hand("R", pose.bd);

  let lt = v(pose.lh);
  let ld = pose.ld;
  const two = pose.two[0];
  if (two > 0) {
    const sock = out.socket_hand_R;
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(sock.wq);
    const grip = sock.wp.clone().addScaledVector(axis, -0.11);
    const sh = out.clavicle_L.wp.clone().add(offset("upperarm_L").applyQuaternion(out.clavicle_L.wq));
    const wrist = grip.clone().addScaledVector(sh.sub(grip).normalize(), 0.062);
    lt = lt.lerp(wrist, two);
    ld = v(ld).lerp(axis, two).toArray();
  }
  limb("upperarm_L", "forearm_L", "hand_L", lt, v(pose.lp), armPole, fk.armL, false);
  hand("L", ld);

  for (const [S, f, k, fy, fp, fkv] of [
    ["R", pose.rf, pose.rk, pose.rfy, pose.rfp, fk.legR],
    ["L", pose.lf, pose.lk, pose.lfy, pose.lfp, fk.legL],
  ] as const) {
    limb(`thigh_${S}`, `shin_${S}`, `foot_${S}`, v(f), v(k), new THREE.Vector3(0, 0, 1), fkv, true);
    if (!fkv) setWorld(`foot_${S}`, euler([fp[0], fy[0], 0]));
    fwd(`toe_${S}`);
    // rig controls mirror their targets
    const mark = (n: string, p: THREE.Vector3) => {
      out[n].p.copy(p);
      out[n].wp.copy(p);
    };
    mark(`ik_foot_${S}`, v(f));
    mark(`pole_knee_${S}`, out[`thigh_${S}`].wp.clone().add(v(k).normalize().multiplyScalar(0.6)).setY((out[`thigh_${S}`].wp.y + f[1]) / 2));
    mark(`ik_hand_${S}`, S === "R" ? v(pose.rh) : lt);
    mark(`pole_elbow_${S}`, out[`upperarm_${S}`].wp.clone().add(v(S === "R" ? pose.rp : pose.lp).normalize().multiplyScalar(0.5)));
  }

  restOnFloor(out, "socket_sheath_hip", new THREE.Vector3(0.09, -0.55, -0.37));
  fwd("socket_projectile", new THREE.Quaternion());
  for (const n of BONE_NAMES) {
    if (!n.startsWith("prop_")) continue;
    fwd(n, new THREE.Quaternion());
  }

  const placeBone = (n: string, p: THREE.Vector3, q: THREE.Quaternion) => {
    const par = out[PARENT[n]!];
    const inv = par.wq.clone().invert();
    out[n].p.copy(p).sub(par.wp).applyQuaternion(inv);
    out[n].q.copy(inv).multiply(q);
    out[n].wp.copy(p);
    out[n].wq.copy(q);
  };

  // shield rides the forearm but faces an explicit direction
  {
    const n = v(pose.sn).normalize();
    const mid = out.forearm_L.wp.clone().lerp(out.hand_L.wp, 0.6).addScaledVector(n, 0.065);
    placeBone("prop_shield", mid, lookQuat(n));
  }
  if (pose.nock[0] > 0) {
    const rest = out.prop_bow.wp.clone().add(new THREE.Vector3(0, 0.07, 0).applyQuaternion(out.prop_bow.wq));
    const p = rest.lerp(out.socket_hand_R.wp, pose.nock[0]);
    // nock bone's geometry sits 7cm above its pivot
    p.sub(new THREE.Vector3(0, 0.07, 0).applyQuaternion(out.prop_bow.wq));
    placeBone("prop_nock", p, out.prop_bow.wq.clone());
  }
  for (const [n, t] of Object.entries(extras.place ?? {})) placeBone(n, t.p, t.q);
  for (const [n, s] of Object.entries(extras.scale ?? {})) out[n].s = s;

  out.root.p.copy(v(pose.rt));
  out.root.q.copy(euler([0, pose.yaw[0], 0]));
  return out;
}

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const o = {} as Pose;
  for (const k of Object.keys(a) as (keyof Pose)[]) o[k] = a[k].map((x, i) => x + (b[k][i] - x) * t);
  return o;
}

export type Partial2 = { [K in keyof Pose]?: Pose[K] | V3 | number[] };
