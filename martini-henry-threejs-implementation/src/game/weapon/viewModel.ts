/** Rifle + hands: poses, part animation, recoil. Lives in the world scene (no second pass). */
import * as THREE from "three";
import { buildRifle } from "../../vendor/martini/build";
import { CONFIG } from "../config";
import { BLOCK_OPEN, LEVER_OPEN, PIVOT } from "../physics/colliders";
import { Arm, pinchHand, wrapHand } from "./hands";
import { mergeParts } from "./merge";
import { aimPose, poseFrom } from "./pose";
import type { Weapon } from "./stateMachine";

const deg = THREE.MathUtils.degToRad;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const smooth = (v: number) => {
  const k = clamp(v);
  return k * k * (3 - 2 * k);
};
const Z = new THREE.Vector3(0, 0, 1);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** muzzle and breech in rifle space */
export const MUZZLE = V(0.85, 0, 0);
const GRIP = V(-0.153, -0.031, 0);

export type RoundKey = { pos: THREE.Vector3; pitch: number };
/** where the extracted case is when physics takes over (rim position) */
export const EXTRACTED: RoundKey = { pos: V(-0.065, 0.016, 0), pitch: -0.21 };

export type Motion = { aim: number; reload: number; sprint: number; bob: number; bobAmount: number; swayX: number; swayY: number };

export class ViewModel {
  rifle = buildRifle();
  /** rifle-local space */
  root = new THREE.Group();
  group = new THREE.Group();
  private hip = poseFrom(CONFIG.poses.hip);
  private aimed = aimPose();
  private reloadPose = poseFrom(CONFIG.poses.reload);
  private chambered: THREE.Object3D;
  private bullet: THREE.Object3D;
  handRound: THREE.Object3D;
  private left = wrapHand(0.022, { palm: 205, from: 165, to: 45, thumb: [250, 300], thumbDir: 1, wrist: [-0.085, -0.07, -0.028] });
  private right = wrapHand(0.021, { palm: 105, from: 135, to: 290, thumb: [55, -50], thumbDir: 1, wrist: [-0.085, -0.005, 0.07] });
  private pinch = pinchHand();
  private armL = new Arm(V(-0.27, -0.42, -0.14));
  private armR = new Arm(V(0.3, -0.4, 0.02));
  private kick = 0;
  private aim = 0;
  private kickVel = 0;
  trigger = 0;
  /** camera-space rifle transform, refreshed by update() */
  pos = new THREE.Vector3();
  quat = new THREE.Quaternion();

  constructor() {
    const P = this.rifle.parts;
    P.GEO_Ammo_577_450.removeFromParent();
    mergeParts(this.rifle.root);
    for (const h of [this.left, this.right, this.pinch]) mergeParts(h.group);
    this.chambered = P.GEO_Chambered_Round;
    this.bullet = this.chambered.getObjectByName("GEO_Lead_Bullet")!;
    this.handRound = this.chambered.clone();
    this.handRound.visible = false;
    this.handRound.getObjectByName("GEO_Lead_Bullet")!.visible = true;
    this.left.group.position.set(0.135, -0.014, 0);
    this.root.add(this.rifle.root, this.left.group, this.right.group, this.pinch.group, this.handRound);
    this.pinch.group.visible = false;
    this.group.add(this.root, this.armL.group, this.armR.group);
    this.group.traverse((o) => (o.frustumCulled = false));
  }

  /** a free casing mesh, centred on its own middle, for the physics sim */
  makeCasingMesh() {
    const g = new THREE.Group();
    const c = this.chambered.getObjectByName("GEO_Brass_Casing")!.clone();
    c.position.set(-CONFIG.casing.halfLength, 0, 0);
    g.add(c);
    return g;
  }

  fireKick() {
    this.kickVel += 17;
  }

  private placeRound(o: THREE.Object3D, k: RoundKey) {
    o.position.copy(k.pos);
    o.rotation.set(0, 0, k.pitch);
  }

  private animateParts(w: Weapon) {
    const P = this.rifle.parts;
    const lever = smooth(w.lever);
    // use the linear value for the mechanism so colliders and meshes agree
    P.GEO_Lever_Action.rotation.z = LEVER_OPEN * w.lever;
    P.GEO_Breech_Block.rotation.z = BLOCK_OPEN * w.lever;
    P.GEO_Extractor.rotation.z = deg(10) * clamp((w.lever - 0.72) / 0.14) * (lever > 0 ? 1 : 0);
    // tear-drop tilts BACK when cocked
    P.GEO_Cocking_Indicator.rotation.z = deg(38) * w.cocked - deg(8);
    P.GEO_Trigger.rotation.z = -deg(13) * this.trigger;

    this.bullet.visible = w.chamber === "live";
    this.chambered.visible = w.chamber !== "empty";
    const key: RoundKey = { pos: V(0, 0, 0), pitch: 0 };
    if (w.chamber === "spent") {
      // extractor draws the case back along the trough before it is thrown
      const e = clamp((w.lever - 0.55) / (CONFIG.timing.extractAt - 0.55));
      key.pos.lerpVectors(V(0, 0, 0), EXTRACTED.pos, e * e);
      key.pitch = EXTRACTED.pitch * e;
    }
    this.placeRound(this.chambered, key);
  }

  /** right hand: grips the wrist, rides the lever, fetches and seats a round */
  private animateHands(w: Weapon) {
    const grip = this.right.group;
    // the fingers stay on the lever as it swings down
    const swing = new THREE.Quaternion().setFromAxisAngle(Z, LEVER_OPEN * smooth(w.lever) * 0.75);
    grip.position.copy(GRIP).sub(PIVOT.lever).applyQuaternion(swing).add(PIVOT.lever);
    grip.quaternion.copy(swing);
    grip.visible = true;
    // cheek weld: the firing hand settles under the wrist so it never covers the sights
    const a = smooth(this.aim);
    grip.position.y -= 0.036 * a;
    grip.position.z += 0.006 * a;
    this.pinch.group.visible = false;
    this.handRound.visible = false;
    if (w.state !== "inserting") return;

    const T = CONFIG.timing;
    const k = w.t / T.insert;
    const inv = this.quat.clone().invert();
    const pouch = V(0.24, -0.36, -0.22).sub(this.pos).applyQuaternion(inv);
    const lay: RoundKey = { pos: V(-0.1, 0.05, 0.012), pitch: -0.2 };
    const guide: RoundKey = { pos: V(-0.062, 0.017, 0), pitch: -0.2 };
    const seated: RoundKey = { pos: V(0, 0, 0), pitch: 0 };
    const mix = (a: RoundKey, b: RoundKey, t: number): RoundKey => ({ pos: a.pos.clone().lerp(b.pos, smooth(t)), pitch: THREE.MathUtils.lerp(a.pitch, b.pitch, smooth(t)) });
    const held: RoundKey = { pos: pouch, pitch: -0.5 };

    if (k < 0.14) {
      grip.position.lerp(pouch, smooth(k / 0.14) * 0.8);
      return;
    }
    if (k > 0.9) {
      const from = V(-0.07, 0.07, 0.05);
      this.pinch.group.visible = false;
      grip.position.lerpVectors(from, grip.position.clone(), smooth((k - 0.9) / 0.1));
      return;
    }
    grip.visible = false;
    this.pinch.group.visible = true;
    let round = held;
    // pinch point relative to the rim: mid-case while carrying, behind it to push home
    let along = 0.022;
    if (k < T.grabAt) {
      round = held;
    } else if (k < 0.55) round = mix(held, lay, (k - T.grabAt) / (0.55 - T.grabAt));
    else if (k < 0.66) round = mix(lay, guide, (k - 0.55) / 0.11);
    else if (k < T.seatAt) {
      round = mix(guide, seated, (k - 0.66) / (T.seatAt - 0.66));
      along = THREE.MathUtils.lerp(0.022, -0.01, smooth((k - 0.66) / 0.07));
    } else {
      round = seated;
      along = -0.01;
    }
    const dir = V(Math.cos(round.pitch), Math.sin(round.pitch), 0);
    const pinch = round.pos.clone().addScaledVector(dir, along);
    if (k < T.grabAt) {
      const u = smooth((k - 0.14) / (T.grabAt - 0.14));
      pinch.copy(pouch).y -= 0.02 * Math.sin(u * Math.PI);
    }
    if (k >= T.seatAt) pinch.lerp(V(-0.07, 0.07, 0.03), smooth((k - T.seatAt) / (0.9 - T.seatAt)));
    this.pinch.group.position.copy(pinch);
    this.pinch.group.rotation.set(0, 0, round.pitch);
    if (k >= T.grabAt && k < T.seatAt && w.inHand) {
      this.handRound.visible = true;
      this.placeRound(this.handRound, round);
    }
  }

  update(dt: number, w: Weapon, m: Motion) {
    // under-damped spring for the weapon's own recoil
    const R = CONFIG.recoil;
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    for (let i = 0; i < steps; i++) {
      const h = dt / steps;
      this.kickVel += (-R.stiffness * this.kick - R.damping * this.kickVel) * h;
      this.kick += this.kickVel * h;
    }

    this.aim = m.aim;
    const a = smooth(m.aim);
    const r = smooth(m.reload);
    const pos = this.hip.pos.clone().lerp(this.aimed.pos, a).lerp(this.reloadPose.pos, r);
    const quat = this.hip.quat.clone().slerp(this.aimed.quat, a).slerp(this.reloadPose.quat, r);

    // bob, sway and sprint vanish completely when aimed, so the sights stay true
    const free = 1 - a;
    const s = smooth(m.sprint) * free;
    pos.x += (Math.sin(m.bob) * 0.006 * m.bobAmount - m.swayX * 0.4) * free - 0.05 * s;
    pos.y += (-Math.abs(Math.cos(m.bob)) * 0.007 * m.bobAmount - m.swayY * 0.4) * free - 0.04 * s;
    const sway = new THREE.Quaternion().setFromEuler(new THREE.Euler(m.swayY * free + s * -0.18, m.swayX * free + s * 0.55, 0, "YXZ"));
    quat.premultiply(sway);

    // recoil: straight back plus muzzle climb about a point behind the eye line
    const k = this.kick;
    const pitch = deg(THREE.MathUtils.lerp(R.weaponPitch, R.weaponPitchAimed, a)) * k;
    const rq = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, deg(R.weaponRoll) * k * free, "XYZ"));
    const pivot = V(0, -0.05, 0.02).lerp(V(0, 0, -0.04), a);
    pos.sub(pivot).applyQuaternion(rq).add(pivot);
    quat.premultiply(rq);
    pos.z += THREE.MathUtils.lerp(R.weaponBack, R.weaponBackAimed, a) * k;

    this.pos.copy(pos);
    this.quat.copy(quat);
    this.root.position.copy(pos);
    this.root.quaternion.copy(quat);

    this.animateParts(w);
    this.animateHands(w);

    const toGroup = (h: THREE.Group, wrist: THREE.Object3D) => wrist.position.clone().applyQuaternion(h.quaternion).add(h.position).applyQuaternion(quat).add(pos);
    this.armL.set(toGroup(this.left.group, this.left.wrist), this.armL.elbow);
    const rh = this.pinch.group.visible ? this.pinch : this.right;
    this.armR.set(toGroup(rh.group, rh.wrist), this.armR.elbow);
  }
}
