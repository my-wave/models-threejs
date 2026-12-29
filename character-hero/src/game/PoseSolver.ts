import * as THREE from "three";
import { BONE_DEFS, PARENT, REST, SOCKET_QUAT, gripOffset, offsetOf, type Vec3 } from "./skeleton";

/**
 * Animation is authored as intent (where the grip is, where the blade points, where the feet
 * stand) and solved here into local bone quaternions with analytic two-bone IK.
 *
 * Euler conventions (character faces +Z): +X pitches the torso forward, +Y turns to the
 * character's left, +Z leans to the character's right.
 */
export interface Pose {
  root: Vec3;
  rootR: Vec3;
  hips: Vec3; // offset from rest
  hipsR: Vec3;
  spine: Vec3;
  chest: Vec3;
  neck: Vec3;
  head: Vec3;
  /** right hand: grip position, weapon axis, edge / knuckle direction, elbow pole */
  rp: Vec3;
  rd: Vec3;
  re: Vec3;
  rpole: Vec3;
  /** 0 = hand targets ride with the chest, 1 = fixed in character space */
  rw: number;
  lp: Vec3;
  ld: Vec3;
  le: Vec3;
  lpole: Vec3;
  lw: number;
  /** ankle positions (character space) and [pitch, yaw, roll] */
  fr: Vec3;
  frR: Vec3;
  fl: Vec3;
  flR: Vec3;
  /** two-handed grip: weight and distance of the off hand along the weapon */
  lock: number;
  off: number;
}

export interface Solved {
  quats: Record<string, THREE.Quaternion>;
  rootPos: THREE.Vector3;
  hipsPos: THREE.Vector3;
}

const DEG_EULER = (r: Vec3, order: THREE.EulerOrder = "YXZ") =>
  new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], order));
const v3 = (a: Vec3) => new THREE.Vector3(a[0], a[1], a[2]);

/** Quaternion whose +Y is `primary` and +Z is `secondary` made orthogonal to it. */
function basis(primary: THREE.Vector3, secondary: THREE.Vector3) {
  const y = primary.clone().normalize();
  const z = secondary.clone().addScaledVector(y, -secondary.dot(y));
  if (z.lengthSq() < 1e-8) {
    z.set(0, 0, 1).addScaledVector(y, -y.z);
    if (z.lengthSq() < 1e-8) z.set(1, 0, 0);
  }
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** Analytic two-bone IK returning world rotations for the upper and lower bone. */
function twoBone(
  rootPos: THREE.Vector3,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  restA: THREE.Vector3,
  restB: THREE.Vector3,
  restPole: THREE.Vector3,
) {
  const l1 = restA.length();
  const l2 = restB.length();
  const to = target.clone().sub(rootPos);
  const dist = THREE.MathUtils.clamp(to.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.0015);
  const dir = to.normalize();
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-8) perp.set(0, 0, -1).addScaledVector(dir, dir.z);
  perp.normalize();
  const cos = THREE.MathUtils.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const a = dir.clone().multiplyScalar(cos).addScaledVector(perp, Math.sqrt(1 - cos * cos));
  const mid = rootPos.clone().addScaledVector(a, l1);
  const b = rootPos.clone().addScaledVector(dir, dist).sub(mid).normalize();
  const n = new THREE.Vector3().crossVectors(dir, perp);
  const restN = new THREE.Vector3().crossVectors(restA.clone().add(restB), restPole).normalize();
  const upper = basis(a, n).multiply(basis(restA, restN).invert());
  const lower = basis(b, n).multiply(basis(restB, restN).invert());
  return { upper, lower, mid, end: mid.clone().addScaledVector(b, l2) };
}

const Y = new THREE.Vector3(0, 1, 0);
const SOCKET_INV = SOCKET_QUAT.clone().invert();

export function solvePose(pose: Pose): Solved {
  const local: Record<string, THREE.Quaternion> = {};
  const wq: Record<string, THREE.Quaternion> = {};
  const wp: Record<string, THREE.Vector3> = {};

  const rootPos = v3(pose.root);
  local.Root = DEG_EULER(pose.rootR);
  wq.Root = local.Root.clone();
  wp.Root = rootPos.clone();
  const hipsPos = offsetOf("Hips").add(v3(pose.hips));

  const fk = (name: string, q: THREE.Quaternion, pos = offsetOf(name)) => {
    const p = PARENT[name]!;
    local[name] = q;
    wq[name] = wq[p].clone().multiply(q);
    wp[name] = pos.clone().applyQuaternion(wq[p]).add(wp[p]);
  };
  const setWorld = (name: string, world: THREE.Quaternion) => {
    fk(name, wq[PARENT[name]!].clone().invert().multiply(world));
  };

  fk("Hips", DEG_EULER(pose.hipsR), hipsPos);
  fk("Spine", DEG_EULER(pose.spine));
  fk("Chest", DEG_EULER(pose.chest));
  fk("Neck", DEG_EULER(pose.neck));
  fk("Head", DEG_EULER(pose.head));

  const chestSpace = (p: THREE.Vector3) => p.clone().sub(REST.Chest).applyQuaternion(wq.Chest).add(wp.Chest);
  let rightGrip: { pos: THREE.Vector3; q: THREE.Quaternion } | null = null;

  const arm = (s: "Right" | "Left") => {
    const k = s === "Left" ? 1 : -1;
    const right = s === "Right";
    const wW = right ? pose.rw : pose.lw;
    const p = v3(right ? pose.rp : pose.lp);
    const d = v3(right ? pose.rd : pose.ld).normalize();
    const e = v3(right ? pose.re : pose.le);
    const target = chestSpace(p).lerp(p, wW);
    const axis = d.clone().applyQuaternion(wq.Chest).lerp(d, wW).normalize();
    const edge = e.clone().applyQuaternion(wq.Chest).lerp(e, wW);
    let weaponQ = basis(axis, edge);

    if (!right && pose.lock > 0.001 && rightGrip) {
      const rAxis = Y.clone().applyQuaternion(rightGrip.q);
      const shoulder = wp.Chest.clone().add(offsetOf("LeftShoulder").add(offsetOf("LeftUpperArm")).applyQuaternion(wq.Chest));
      // slide the off hand along the haft until it is reachable
      let grip = rightGrip.pos.clone();
      for (let f = 1; f >= 0.35; f -= 0.13) {
        grip = rightGrip.pos.clone().addScaledVector(rAxis, pose.off * f);
        if (grip.distanceTo(shoulder) < 0.6) break;
      }
      target.lerp(grip, pose.lock);
      const knuckles = grip.clone().sub(shoulder);
      weaponQ = weaponQ.slerp(basis(rAxis, knuckles), pose.lock);
    }

    const handQ = weaponQ.clone().multiply(SOCKET_INV);
    const grip = gripOffset(k as 1 | -1);
    const wrist = target.clone().sub(grip.clone().applyQuaternion(handQ));

    // clavicle shrugs when the hand is raised or reaching far
    const shrug = THREE.MathUtils.clamp((wrist.y - wp.Chest.y - 0.14) * 0.7, -0.02, 0.32);
    const fwd = wrist.clone().sub(wp.Chest).applyQuaternion(wq.Chest.clone().invert()).z;
    const protract = THREE.MathUtils.clamp((fwd - 0.2) * 0.5, -0.1, 0.2);
    fk(`${s}Shoulder`, DEG_EULER([0, -protract * k, shrug * k], "XYZ"));

    const upperName = `${s}UpperArm`;
    const rootP = offsetOf(upperName).applyQuaternion(wq[`${s}Shoulder`]).add(wp[`${s}Shoulder`]);
    const restA = offsetOf(`${s}LowerArm`);
    const restB = offsetOf(`${s}Hand`);
    const pole = v3(right ? pose.rpole : pose.lpole).applyQuaternion(wq.Chest);
    const ik = twoBone(rootP, wrist, pole, restA, restB, new THREE.Vector3(0, 0, -1));
    setWorld(upperName, ik.upper);
    setWorld(`${s}LowerArm`, ik.lower);

    // share the wrist twist with the forearm to avoid a candy-wrapper wrist
    const handLocal = ik.lower.clone().invert().multiply(handQ);
    const a = restB.clone().normalize();
    const proj = a.dot(new THREE.Vector3(handLocal.x, handLocal.y, handLocal.z));
    const twist = new THREE.Quaternion(a.x * proj, a.y * proj, a.z * proj, handLocal.w);
    if (twist.lengthSq() > 1e-8) {
      twist.normalize();
      if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w);
      const partial = new THREE.Quaternion().slerp(twist, 0.6);
      local[`${s}LowerArm`].multiply(partial);
      wq[`${s}LowerArm`].multiply(partial);
      handLocal.premultiply(partial.invert());
    }
    fk(`${s}Hand`, handLocal);
    if (right) {
      const hp = wp.RightHand.clone().add(grip.applyQuaternion(wq.RightHand));
      rightGrip = { pos: hp, q: wq.RightHand.clone().multiply(SOCKET_QUAT) };
    }
  };
  arm("Right");
  arm("Left");

  const leg = (s: "Right" | "Left") => {
    const right = s === "Right";
    const target = v3(right ? pose.fr : pose.fl);
    const rot = right ? pose.frR : pose.flR;
    const footQ = DEG_EULER(rot);
    const yawQ = DEG_EULER([0, rot[1], 0]);
    const rootP = offsetOf(`${s}UpperLeg`).applyQuaternion(wq.Hips).add(wp.Hips);
    const pole = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(wq.Hips)
      .addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(yawQ), 0.7);
    const ik = twoBone(
      rootP,
      target,
      pole,
      offsetOf(`${s}LowerLeg`),
      offsetOf(`${s}Foot`),
      new THREE.Vector3(0, 0, 1),
    );
    setWorld(`${s}UpperLeg`, ik.upper);
    setWorld(`${s}LowerLeg`, ik.lower);
    setWorld(`${s}Foot`, footQ);
    // toes stay flat on the floor while the heel is raised
    fk(`${s}Toes`, DEG_EULER([-Math.max(0, rot[0]) * 0.8, 0, 0]));
  };
  leg("Right");
  leg("Left");

  return { quats: local, rootPos, hipsPos };
}

export const ANIMATED_BONES = BONE_DEFS.map((b) => b[0]).filter((n) => !n.startsWith("Cloak"));

/** Reflect a pose across the sagittal plane (swaps left and right). */
export function mirrorPose(p: Pose): Pose {
  const pos = (a: Vec3): Vec3 => [-a[0], a[1], a[2]];
  const rot = (a: Vec3): Vec3 => [a[0], -a[1], -a[2]];
  return {
    root: pos(p.root),
    rootR: rot(p.rootR),
    hips: pos(p.hips),
    hipsR: rot(p.hipsR),
    spine: rot(p.spine),
    chest: rot(p.chest),
    neck: rot(p.neck),
    head: rot(p.head),
    rp: pos(p.lp),
    rd: pos(p.ld),
    re: pos(p.le),
    rpole: pos(p.lpole),
    rw: p.lw,
    lp: pos(p.rp),
    ld: pos(p.rd),
    le: pos(p.re),
    lpole: pos(p.rpole),
    lw: p.rw,
    fr: pos(p.fl),
    frR: rot(p.flR),
    fl: pos(p.fr),
    flR: rot(p.frR),
    lock: p.lock,
    off: p.off,
  };
}
