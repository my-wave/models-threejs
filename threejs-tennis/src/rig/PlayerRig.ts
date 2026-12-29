// src/rig/PlayerRig.ts — both arms plus held equipment, all in camera space
import * as THREE from 'three';
import { Animator, type Pose } from '../anim/Tween';
import { createSkinMaterial } from '../shaders/Shaders';
import { Arm, type Grip } from './Arm';
import type { Implement } from './Implement';

export interface RigSetup {
  left: Pose;
  right: Pose;
  leftGrip: Grip;
  rightGrip: Grip;
  /** Point in hand space that the pose position refers to (ball centre / palm). */
  leftHold: THREE.Vector3;
  rightHold: THREE.Vector3;
  implement: Implement | null;
}

/** Centre of a handle wrapped by the right hand, in hand space. */
const HANDLE = new THREE.Vector3(0, 0.031, -0.073);

export class PlayerRig {
  readonly root = new THREE.Group();
  readonly left = new Animator();
  readonly right = new Animator();
  private readonly arms: [Arm, Arm];
  private setup: RigSetup | null = null;
  private time = 0;

  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly sway = new THREE.Vector3();

  constructor(private readonly implements_: Implement[]) {
    const skin = createSkinMaterial();
    this.arms = [new Arm(-1, skin), new Arm(1, skin)];
    this.root.add(this.arms[0].root, this.arms[1].root);
    for (const item of implements_) this.root.add(item.object);
  }

  configure(setup: RigSetup): void {
    this.setup = setup;
    this.left.setRest(setup.left);
    this.right.setRest(setup.right);
    this.arms[0].setGrip(setup.leftGrip);
    this.arms[1].setGrip(setup.rightGrip);
    for (const item of this.implements_) item.object.visible = item === setup.implement;
  }

  update(dt: number): void {
    const setup = this.setup;
    if (!setup) return;
    this.time += dt;
    const t = this.time;

    // breathing: whole rig plus a slightly out-of-phase hand drift
    this.root.position.set(Math.sin(t * 0.85) * 0.0028, Math.sin(t * 1.7) * 0.0045, 0);
    this.root.rotation.z = Math.sin(t * 0.85 + 1) * 0.0035;

    const lp = this.left.update(dt);
    this.sway.set(0, Math.sin(t * 1.7 + 0.9) * 0.003, 0);
    this.placeHand(0, lp, setup.leftHold, this.sway);

    const rp = this.right.update(dt);
    this.sway.set(Math.sin(t * 1.1) * 0.002, Math.sin(t * 1.7 + 2.1) * 0.004, 0);
    const item = setup.implement;
    if (item) {
      item.update(dt);
      this.y.copy(rp.a);
      this.z.copy(rp.n).addScaledVector(this.y, -rp.n.dot(this.y)).normalize();
      this.x.crossVectors(this.y, this.z);
      item.object.position.copy(rp.p).add(this.sway);
      item.object.quaternion.setFromRotationMatrix(this.m.makeBasis(this.x, this.y, this.z));
      // hand: local X runs along the handle, palm (+Y) faces the string side
      this.x.copy(this.y);
      this.y.copy(this.z);
      this.z.crossVectors(this.x, this.y);
      this.q.setFromRotationMatrix(this.m.makeBasis(this.x, this.y, this.z));
      this.v.copy(HANDLE).applyQuaternion(this.q).negate().add(item.object.position);
      this.arms[1].solve(this.v, this.q);
    } else {
      this.placeHand(1, rp, setup.rightHold, this.sway);
    }
  }

  /** Bare hand: pose.a = finger direction, pose.n = palm normal, pose.p = held point. */
  private placeHand(i: 0 | 1, pose: Pose, hold: THREE.Vector3, sway: THREE.Vector3): void {
    this.z.copy(pose.a).negate();
    this.y.copy(pose.n).addScaledVector(this.z, -pose.n.dot(this.z)).normalize();
    this.x.crossVectors(this.y, this.z);
    this.q.setFromRotationMatrix(this.m.makeBasis(this.x, this.y, this.z));
    this.v.copy(hold).applyQuaternion(this.q).negate().add(pose.p).add(sway);
    this.arms[i].solve(this.v, this.q);
  }

  /** World position of the left hand's held point. */
  leftHoldWorld(out: THREE.Vector3): THREE.Vector3 {
    if (!this.setup) return out;
    this.arms[0].hand.updateWorldMatrix(true, false);
    return this.arms[0].hand.localToWorld(out.copy(this.setup.leftHold));
  }
}
