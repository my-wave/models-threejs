import * as THREE from "three";
import { BONE_DEFS, PARENT, REST, SOCKET_QUAT, gripOffset, offsetOf, type SideKey, type Vec3 } from "./DwarfSkeleton";

/**
 * High level description of one frame. Character space: +Z forward, +X = the dwarf's left.
 * Hand targets are weapon-grip positions in rest space; they follow the chest unless rw/lw = 1.
 */
export interface Pose {
  root: number[]; // x, y, z, yaw
  pel: number[]; // pelvis offset
  pelR: number[]; // pitch, yaw, roll
  spine: number[];
  head: number[];
  beard: number[]; // pitch, roll
  rh: number[];
  rd: number[]; // weapon +Y (toward tip)
  re: number[]; // weapon +Z (cutting edge / shield face)
  lh: number[];
  ld: number[];
  le: number[];
  rw: number[]; // 0 = chest space, 1 = root space
  lw: number[];
  grip: number[]; // weight, offset of the left hand along the right weapon
  rp: number[]; // elbow poles
  lp: number[];
  rf: number[]; // x, y, z (ankle), yaw, pitch(+ = toe down), toe bend
  lf: number[];
  open: number[]; // left, right finger opening
}

export interface SolvePose extends Pose {
  rq: THREE.Quaternion;
  lq: THREE.Quaternion;
}

export interface WeaponExtent {
  tip: number;
  butt: number;
}

const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const euler = (p: number, y: number, r: number) => Q().setFromEuler(new THREE.Euler(p, y, r, "YXZ"));

/** Orientation whose +Y is `dir` and +Z is (as close as possible to) `edge`. */
export function aim(dir: number[], edge: number[]): THREE.Quaternion {
  const y = V(dir).normalize();
  const z = V(edge);
  z.addScaledVector(y, -z.dot(y));
  if (z.lengthSq() < 1e-6) {
    z.set(0, 0, 1).addScaledVector(y, -y.z);
    if (z.lengthSq() < 1e-6) z.set(1, 0, 0);
  }
  z.normalize();
  const x = y.clone().cross(z);
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

function basis(d: THREE.Vector3, n: THREE.Vector3) {
  const x = d.clone().normalize();
  const y = n.clone().addScaledVector(x, -n.dot(x)).normalize();
  return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y));
}

/** Analytic two-bone IK. Returns world rotations of the upper and lower bone. */
function twoBone(
  S: THREE.Vector3,
  T: THREE.Vector3,
  restUpper: THREE.Vector3,
  restLower: THREE.Vector3,
  restPole: THREE.Vector3,
  pole: THREE.Vector3,
) {
  const a = restUpper.length();
  const b = restLower.length();
  const to = T.clone().sub(S);
  const d = clamp(to.length(), Math.abs(a - b) + 0.02, (a + b) * 0.998);
  const dir = to.normalize();
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-6) perp.set(0, 0, 1).addScaledVector(dir, -dir.z);
  perp.normalize();
  const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const E = S.clone()
    .addScaledVector(dir, a * cos)
    .addScaledVector(perp, a * Math.sqrt(1 - cos * cos));
  const end = S.clone().addScaledVector(dir, d);
  const n = dir.clone().cross(perp).normalize();
  const n0u = restUpper.clone().cross(restPole).normalize();
  const n0l = restLower.clone().cross(restPole).normalize();
  const rot = (to0: THREE.Vector3, n0: THREE.Vector3, to1: THREE.Vector3) =>
    Q().setFromRotationMatrix(basis(to1, n).multiply(basis(to0, n0).transpose()));
  return {
    upper: rot(restUpper, n0u, E.clone().sub(S)),
    lower: rot(restLower, n0l, end.clone().sub(E)),
    end,
  };
}

interface World {
  p: THREE.Vector3;
  q: THREE.Quaternion;
}

export interface SolvedFrame {
  local: Map<string, THREE.Quaternion>;
  rootPos: THREE.Vector3;
  pelvisPos: THREE.Vector3;
  socketR: THREE.Quaternion;
  socketL: THREE.Quaternion;
}

/** Keeps a hand target outside the barrel chest (rest space). */
function pushOutOfTorso(t: THREE.Vector3) {
  if (t.y < 0.66 || t.y > 1.14) return t;
  const rx = 0.285;
  const rz = t.z > 0 ? 0.265 : 0.3;
  const k = Math.hypot(t.x / rx, t.z / rz);
  if (k < 1 && k > 1e-4) {
    t.x /= k;
    t.z /= k;
  }
  return t;
}

export function solvePose(pose: SolvePose, weapon: WeaponExtent | null): SolvedFrame {
  const local = new Map<string, THREE.Quaternion>();
  for (const [n] of BONE_DEFS) local.set(n, Q());
  const world = new Map<string, World>();

  const rootPos = V(pose.root);
  const pelvisPos = offsetOf("Pelvis_Jnt").add(V(pose.pel));
  local.set("Root_Jnt", euler(0, pose.root[3], 0));
  local.set("Pelvis_Jnt", euler(pose.pelR[0], pose.pelR[1], pose.pelR[2]));
  for (const n of ["Spine01_Jnt", "Spine02_Jnt", "Chest_Jnt"])
    local.set(n, euler(pose.spine[0] / 3, pose.spine[1] / 3, pose.spine[2] / 3));
  local.set("Neck_Jnt", euler(pose.head[0] * 0.4, pose.head[1] * 0.4, pose.head[2] * 0.4));
  local.set("Head_Jnt", euler(pose.head[0] * 0.6, pose.head[1] * 0.6, pose.head[2] * 0.6));
  local.set("Beard_Jnt01", euler(pose.beard[0], 0, pose.beard[1]));

  const fk = (name: string): World => {
    const cached = world.get(name);
    if (cached) return cached;
    const parent = PARENT[name];
    let w: World;
    if (!parent) w = { p: rootPos.clone(), q: local.get(name)!.clone() };
    else {
      const P = fk(parent);
      const off = name === "Pelvis_Jnt" ? pelvisPos.clone() : offsetOf(name);
      w = { p: off.applyQuaternion(P.q).add(P.p), q: P.q.clone().multiply(local.get(name)!) };
    }
    world.set(name, w);
    return w;
  };
  const setWorld = (name: string, q: THREE.Quaternion) => {
    local.set(name, fk(PARENT[name]!).q.clone().invert().multiply(q));
    world.delete(name);
  };

  const root = fk("Root_Jnt");
  const chest = fk("Chest_Jnt");

  /* ---------------------------------- arms --------------------------------- */
  const solveArm = (s: SideKey, P: THREE.Vector3, Wq: THREE.Quaternion) => {
    const k = s === "L" ? 1 : -1;
    const clav = `Clavicle_${s}_Jnt`;
    const sh = `Shoulder_${s}_Jnt`;
    const el = `Elbow_${s}_Jnt`;
    const wr = `Wrist_${s}_Jnt`;
    const ha = `Hand_${s}_Jnt`;
    // clavicle shrugs and protracts toward distant targets
    const rel = P.clone().sub(fk(sh).p).applyQuaternion(chest.q.clone().invert());
    const lift = clamp((rel.y - 0.02) * 1.1, 0, 0.4);
    const reach = clamp((rel.z - 0.2) * 1.4 + (-k * rel.x - 0.15) * 1.2, -0.15, 0.45);
    local.set(clav, euler(0, -k * reach, k * lift));
    world.delete(clav);
    world.delete(sh);
    const S = fk(sh).p;
    const pole = V(s === "L" ? pose.lp : pose.rp).applyQuaternion(chest.q);

    // comfortable hand roll around the weapon shaft; the socket absorbs the difference
    const shaft = new THREE.Vector3(0, 1, 0).applyQuaternion(Wq);
    const back = S.clone().sub(P).addScaledVector(pole, 0.2).normalize();
    const along = back.dot(shaft);
    const tilt = clamp(along, -0.42, 0.42);
    const z = shaft
      .clone()
      .addScaledVector(back, -tilt / Math.max(0.3, Math.sqrt(1 - Math.min(0.9, along * along))))
      .normalize();
    const y = back.clone().addScaledVector(z, -back.dot(z));
    if (y.lengthSq() < 0.02) y.copy(Y).addScaledVector(z, -z.y);
    y.normalize();
    const handQ = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));

    const wristTarget = P.clone().sub(gripOffset(s).applyQuaternion(handQ));
    const ik = twoBone(
      S,
      wristTarget,
      REST[el].clone().sub(REST[sh]),
      REST[ha].clone().sub(REST[el]),
      new THREE.Vector3(0, 0, -1),
      pole,
    );
    setWorld(sh, ik.upper);
    setWorld(el, ik.lower);
    // forearm twist bone takes half of the hand's axial rotation
    const axis0 = REST[ha].clone().sub(REST[el]).normalize();
    const delta = ik.lower.clone().invert().multiply(handQ);
    const proj = axis0.clone().multiplyScalar(axis0.dot(new THREE.Vector3(delta.x, delta.y, delta.z)));
    const twist = Q().set(proj.x, proj.y, proj.z, delta.w);
    if (twist.length() < 1e-5) twist.identity();
    else twist.normalize();
    if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w);
    setWorld(wr, ik.lower.clone().multiply(Q().slerp(twist, 0.55)));
    setWorld(ha, handQ);
    const open = pose.open[s === "L" ? 0 : 1];
    local.set(`Fingers_${s}_Jnt`, Q().setFromAxisAngle(new THREE.Vector3(0, 0, 1), k * open * 1.1));

    const hand = fk(ha);
    const sock = gripOffset(s).applyQuaternion(hand.q).add(hand.p);
    return { sock, socketLocal: hand.q.clone().invert().multiply(Wq) };
  };

  const target = (s: SideKey) => {
    const h = V(s === "L" ? pose.lh : pose.rh);
    const q = s === "L" ? pose.lq : pose.rq;
    const w = (s === "L" ? pose.lw : pose.rw)[0];
    const inChest = pushOutOfTorso(h.clone())
      .sub(REST.Chest_Jnt)
      .applyQuaternion(chest.q)
      .add(chest.p);
    const inRoot = h.clone().applyQuaternion(root.q).add(root.p);
    return {
      p: inChest.lerp(inRoot, w),
      q: chest.q.clone().multiply(q).slerp(root.q.clone().multiply(q), w),
    };
  };

  const r = target("R");
  if (weapon) {
    // keep long weapons from sinking through the floor
    const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(r.q);
    for (const [len, sign] of [
      [weapon.tip, 1],
      [weapon.butt, -1],
    ]) {
      const end = r.p.y + dir.y * sign * len;
      if (end < 0.02 && len > 0.2) {
        const ny = clamp(((0.02 - r.p.y) / len) * sign, -0.98, 0.98);
        const flat = Math.hypot(dir.x, dir.z) || 1;
        const s = Math.sqrt(1 - ny * ny) / flat;
        const nd = new THREE.Vector3(dir.x * s, ny, dir.z * s).normalize();
        r.q.premultiply(Q().setFromUnitVectors(dir, nd));
        dir.copy(nd);
      }
    }
  }
  const right = solveArm("R", r.p, r.q);

  let l = target("L");
  const grip = pose.grip[0];
  if (grip > 0.001) {
    const weaponQ = fk("Hand_R_Jnt").q.clone().multiply(right.socketLocal);
    const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(weaponQ);
    const S = fk("Shoulder_L_Jnt").p;
    const want = pose.grip[1];
    // slide the off hand along the haft until the shoulder can reach it
    let best = want;
    let score = Infinity;
    for (let s = -0.5; s <= 0.55; s += 0.025) {
      if (Math.abs(s) < 0.11) continue;
      const d = right.sock.clone().addScaledVector(dir, s).distanceTo(S);
      const cost = Math.max(0, d - 0.5) * 20 + Math.abs(s - want);
      if (cost < score) {
        score = cost;
        best = s;
      }
    }
    const P = right.sock.clone().addScaledVector(dir, best);
    l = { p: l.p.lerp(P, grip), q: l.q.slerp(weaponQ, grip) };
  }
  const left = solveArm("L", l.p, l.q);

  /* ---------------------------------- legs --------------------------------- */
  const pelvis = fk("Pelvis_Jnt");
  for (const s of ["L", "R"] as const) {
    const f = s === "L" ? pose.lf : pose.rf;
    const hip = `Hip_${s}_Jnt`;
    const knee = `Knee_${s}_Jnt`;
    const ankle = `Ankle_${s}_Jnt`;
    const yaw = root.q.clone().multiply(Q().setFromAxisAngle(Y, f[3]));
    const ankleQ = yaw.clone().multiply(Q().setFromAxisAngle(X, f[4]));
    const A = V(f).applyQuaternion(root.q).add(root.p);
    // rotate about the ball of the foot (toe down) or the heel (toe up)
    const pivot = f[4] > 0 ? new THREE.Vector3(0, -0.075, 0.12) : new THREE.Vector3(0, -0.095, -0.085);
    A.add(pivot.clone().applyQuaternion(yaw)).sub(pivot.applyQuaternion(ankleQ));
    const forward = new THREE.Vector3(0, 0, 1);
    const pole = forward.clone().applyQuaternion(pelvis.q).add(forward.clone().applyQuaternion(yaw).multiplyScalar(0.7));
    const ik = twoBone(
      fk(hip).p,
      A,
      REST[knee].clone().sub(REST[hip]),
      REST[ankle].clone().sub(REST[knee]),
      new THREE.Vector3(0, 0, 1),
      pole,
    );
    setWorld(hip, ik.upper);
    setWorld(knee, ik.lower);
    setWorld(ankle, ankleQ);
    local.set(`Toe_${s}_Jnt`, Q().setFromAxisAngle(X, -f[5]));
  }

  return { local, rootPos, pelvisPos, socketR: right.socketLocal, socketL: left.socketLocal };
}

/** Bones driven by clips. Cloak and lower beard joints are reserved for the physics pass. */
export const ANIMATED_BONES = BONE_DEFS.map(([n]) => n).filter(
  (n) => !n.startsWith("Cloak") && n !== "Beard_Jnt02" && n !== "Beard_Jnt03",
);

/** Samples a pose function into a THREE.AnimationClip. */
export function bakeClip(
  name: string,
  duration: number,
  evaluate: (t: number) => SolvePose,
  weapon: WeaponExtent | null,
  fps = 30,
): THREE.AnimationClip {
  const frames = Math.max(2, Math.round(duration * fps) + 1);
  const times = new Float32Array(frames);
  const quats = new Map<string, Float32Array>();
  const names = [...ANIMATED_BONES, "Socket_RightHand", "Socket_LeftHand"];
  for (const n of names) quats.set(n, new Float32Array(frames * 4));
  const rootPos = new Float32Array(frames * 3);
  const pelPos = new Float32Array(frames * 3);
  const prev = new Map<string, THREE.Quaternion>();

  for (let i = 0; i < frames; i++) {
    const t = (i / (frames - 1)) * duration;
    times[i] = t;
    const f = solvePose(evaluate(t / duration), weapon);
    for (const n of names) {
      const q = n === "Socket_RightHand" ? f.socketR : n === "Socket_LeftHand" ? f.socketL : f.local.get(n)!;
      const last = prev.get(n);
      if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prev.set(n, q.clone());
      quats.get(n)!.set([q.x, q.y, q.z, q.w], i * 4);
    }
    rootPos.set(f.rootPos.toArray() as Vec3, i * 3);
    pelPos.set(f.pelvisPos.toArray() as Vec3, i * 3);
  }

  const tracks: THREE.KeyframeTrack[] = names.map(
    (n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times as unknown as number[], quats.get(n)! as unknown as number[]),
  );
  tracks.push(
    new THREE.VectorKeyframeTrack("Root_Jnt.position", times as unknown as number[], rootPos as unknown as number[]),
    new THREE.VectorKeyframeTrack("Pelvis_Jnt.position", times as unknown as number[], pelPos as unknown as number[]),
  );
  return new THREE.AnimationClip(name, duration, tracks);
}

/** Rest orientation of the sockets, used when no clip is playing. */
export const restSocketQuat = () => SOCKET_QUAT.clone();
