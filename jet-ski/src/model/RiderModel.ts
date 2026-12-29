// src/model/RiderModel.ts
import * as THREE from 'three';
import type { JetskiModel, MaterialKit } from './JetskiModel';

/** Optional neoprene accessories. */
export interface RiderOptions {
  hood: boolean;
  gloves: boolean;
}

interface Arm {
  side: number;
  upper: THREE.Group;
  fore: THREE.Group;
  hand: THREE.Group;
}

interface Leg {
  side: number;
  thigh: THREE.Group;
  shin: THREE.Group;
  foot: THREE.Group;
}

const UPPER_ARM = 0.32;
const FOREARM = 0.28;
const THIGH = 0.44;
const SHIN = 0.43;
const DOWN = new THREE.Vector3(0, -1, 0);
const lerp = THREE.MathUtils.lerp;
const gauss = (x: number, c: number, w: number): number => Math.exp(-(((x - c) / w) ** 2));

/**
 * Procedural 1.78 m rider. Joint chain: pelvis → spine → chest → neck → head,
 * chest → upper arm → forearm → hand, pelvis → thigh → shin → foot.
 * Bones point along local −Y; limbs are posed by analytic two-bone IK.
 */
export class RiderModel {
  public readonly root = new THREE.Group();
  public readonly pelvis = new THREE.Group();
  public readonly spine = new THREE.Group();
  public readonly chest = new THREE.Group();
  public readonly neck = new THREE.Group();
  public readonly head = new THREE.Group();
  /** POV camera anchor, at eye level. */
  public readonly eyeAnchor = new THREE.Object3D();

  private readonly headVisuals = new THREE.Group();
  private readonly neckVisuals = new THREE.Group();
  private readonly arms: Arm[] = [];
  private readonly legs: Leg[] = [];
  private readonly kit: MaterialKit;
  private lean = 0;
  private seated = 1;
  private tuck = 0;

  private readonly qChain = new THREE.Quaternion();
  private readonly qUpper = new THREE.Quaternion();
  private readonly qLower = new THREE.Quaternion();
  private readonly qTmp = new THREE.Quaternion();
  private readonly pChain = new THREE.Vector3();
  private readonly pRoot = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly perp = new THREE.Vector3();
  private readonly joint = new THREE.Vector3();
  private readonly bone = new THREE.Vector3();
  private readonly qHandWorld = new THREE.Quaternion().setFromUnitVectors(DOWN, new THREE.Vector3(0, -0.35, -1).normalize());

  public constructor(kit: MaterialKit, options: RiderOptions) {
    this.kit = kit;
    this.root.name = 'rider';
    this.build(options);
  }

  /** Lean amount −1 (left) .. 1 (right). */
  public setLean(amount: number): void {
    this.lean = THREE.MathUtils.clamp(amount, -1, 1);
  }

  /** Stance blend: 1 seated, 0 standing. */
  public setStance(seatedAmount: number): void {
    this.seated = THREE.MathUtils.clamp(seatedAmount, 0, 1);
  }

  /** Forward tuck 0..1 (lean-in). */
  public setTuck(amount: number): void {
    this.tuck = THREE.MathUtils.clamp(amount, 0, 1);
  }

  /** Hide head geometry while the camera is inside it. */
  public setHeadVisible(visible: boolean): void {
    this.headVisuals.visible = visible;
    this.neckVisuals.visible = visible;
  }

  /** Apply the blended pose and solve hands onto the grips and feet into the footwells. */
  public update(craft: JetskiModel): void {
    const s = this.seated;
    const l = this.lean;
    const bend = lerp(0.76, 0.58, s) + this.tuck * 0.14;

    this.pelvis.position.set(l * 0.11, lerp(0.98, 0.77, s) - Math.abs(l) * 0.02, lerp(0.36, 0.47, s) - this.tuck * 0.03);
    this.pelvis.rotation.set(-bend * 0.35, 0, -l * 0.08);
    this.spine.rotation.set(-bend * 0.4, -l * 0.05, -l * 0.14);
    this.chest.rotation.set(-bend * 0.25, -l * 0.05, -l * 0.08);
    this.neck.rotation.set(bend * 0.55, 0, l * 0.14);
    this.head.rotation.set(bend * 0.4, 0, l * 0.1);

    // Arms: chest transform expressed in rider space.
    this.pChain.copy(this.pelvis.position);
    this.qChain.copy(this.pelvis.quaternion);
    this.pChain.add(this.bone.copy(this.spine.position).applyQuaternion(this.qChain));
    this.qChain.multiply(this.spine.quaternion);
    this.pChain.add(this.bone.copy(this.chest.position).applyQuaternion(this.qChain));
    this.qChain.multiply(this.chest.quaternion);

    for (const arm of this.arms) {
      this.pRoot.copy(arm.upper.position).applyQuaternion(this.qChain).add(this.pChain);
      craft.getGripPosition(arm.side, this.target);
      this.target.y += 0.025;
      this.target.z += 0.055;
      this.pole.set(arm.side * 0.8, -0.6, 0.35);
      this.solve(this.qChain, UPPER_ARM, FOREARM, arm.upper, arm.fore);
      arm.hand.quaternion.copy(this.qLower).invert().multiply(this.qHandWorld);
    }

    for (const leg of this.legs) {
      this.pRoot.copy(leg.thigh.position).applyQuaternion(this.pelvis.quaternion).add(this.pelvis.position);
      this.target.set(leg.side * 0.31, 0.185, 0.19);
      this.pole.set(leg.side * 0.12, 0.35, -1);
      this.solve(this.pelvis.quaternion, THIGH, SHIN, leg.thigh, leg.shin);
      leg.foot.quaternion.copy(this.qLower).invert();
    }
  }

  /** Analytic two-bone IK using the law of cosines, from pRoot to target. */
  private solve(parent: THREE.Quaternion, a: number, b: number, upper: THREE.Group, lower: THREE.Group): void {
    this.dir.subVectors(this.target, this.pRoot);
    const d = THREE.MathUtils.clamp(this.dir.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3);
    this.dir.normalize();
    const cosA = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    this.perp.copy(this.pole).addScaledVector(this.dir, -this.pole.dot(this.dir)).normalize();
    this.joint.copy(this.pRoot).addScaledVector(this.dir, a * cosA).addScaledVector(this.perp, a * sinA);

    this.bone.subVectors(this.joint, this.pRoot).normalize();
    this.qUpper.setFromUnitVectors(DOWN, this.bone);
    this.bone.copy(this.pRoot).addScaledVector(this.dir, d).sub(this.joint).normalize();
    this.qLower.setFromUnitVectors(DOWN, this.bone);

    upper.quaternion.copy(this.qTmp.copy(parent).invert()).multiply(this.qUpper);
    lower.quaternion.copy(this.qTmp.copy(this.qUpper).invert()).multiply(this.qLower);
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
    const m = new THREE.Mesh(this.kit.track(geometry), material);
    parent.add(m);
    return m;
  }

  private group(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  /** Lathe between y0 and y1 with rounded ends; radius(s) for s in 0..1 from bottom. */
  private segment(y0: number, y1: number, radius: (s: number) => number, sx = 1, sz = 1): THREE.BufferGeometry {
    const pts: THREE.Vector2[] = [];
    const r0 = radius(0);
    const r1 = radius(1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.max(1e-3, r0 * Math.sin(a)), y0 - r0 * 0.7 * Math.cos(a)));
    }
    for (let i = 0; i <= 20; i++) pts.push(new THREE.Vector2(radius(i / 20), lerp(y0, y1, i / 20)));
    for (let i = 1; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.max(1e-3, r1 * Math.cos(a)), y1 + r1 * 0.7 * Math.sin(a)));
    }
    const g = new THREE.LatheGeometry(pts, 28);
    g.scale(sx, 1, sz);
    return g;
  }

  private build(options: RiderOptions): void {
    const kit = this.kit;
    const suit = kit.wetsuit({ sideStripe: true });
    const chestSuit = kit.wetsuit({ sideStripe: true, band: [0.6, 0.7] });
    const upperSuit = kit.wetsuit({ sideStripe: true, band: [0.72, 0.84] });
    const plain = kit.wetsuit();
    const cuff = kit.wetsuit({ band: [0.12, 0.17] });
    const skin = kit.wetsuit({ base: 0xb98265, neoprene: false });
    const gloveMat = options.gloves ? kit.wetsuit({ band: [0.55, 0.66] }) : skin;
    const boot = kit.wetsuit({ base: 0x0b0c0e });

    this.root.add(this.pelvis);
    this.mesh(this.segment(-0.04, 0.1, (s) => 0.135 - 0.012 * s, 1.14, 0.8), suit, this.pelvis);

    this.spine.position.set(0, 0.11, 0);
    this.pelvis.add(this.spine);
    this.mesh(this.segment(0, 0.18, (s) => 0.118 + 0.02 * s, 1.12, 0.76), suit, this.spine);

    this.chest.position.set(0, 0.19, 0);
    this.spine.add(this.chest);
    this.mesh(this.segment(0, 0.19, (s) => 0.138 + 0.03 * Math.sin(s * 2.4) - 0.04 * s ** 4, 1.2, 0.74), chestSuit, this.chest);

    this.neck.position.set(0, 0.25, 0);
    this.chest.add(this.neck);
    this.neck.add(this.neckVisuals);
    this.mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.1, 16), skin, this.neckVisuals).position.y = 0.04;
    // High collar.
    this.mesh(new THREE.CylinderGeometry(0.058, 0.07, 0.07, 24, 1, true), plain, this.neckVisuals).position.y = 0.005;
    const collarTrim = this.mesh(new THREE.TorusGeometry(0.058, 0.006, 8, 32), kit.paint(0xb8ff00, 0, 20), this.neckVisuals);
    collarTrim.rotation.x = Math.PI / 2;
    collarTrim.position.y = 0.04;

    this.head.position.set(0, 0.09, 0);
    this.neck.add(this.head);
    this.head.add(this.headVisuals);
    this.eyeAnchor.position.set(0, 0.1, -0.105);
    this.head.add(this.eyeAnchor);
    const face = this.mesh(new THREE.SphereGeometry(0.1, 24, 20), skin, this.headVisuals);
    face.scale.set(0.92, 1.14, 1);
    face.position.y = 0.085;
    const nose = this.mesh(new THREE.ConeGeometry(0.016, 0.045, 8), skin, this.headVisuals);
    nose.position.set(0, 0.07, -0.103);
    nose.rotation.x = -0.35;
    const glasses = kit.paint(0x05080a, 0, 140, 0.25);
    for (const x of [-0.033, 0.033]) {
      const lens = this.mesh(new THREE.SphereGeometry(0.023, 12, 8), glasses, this.headVisuals);
      lens.scale.set(1.2, 0.7, 0.45);
      lens.position.set(x, 0.1, -0.09);
    }
    const cover = options.hood ? plain : kit.wetsuit({ base: 0x241a12, neoprene: false });
    const opening = options.hood ? 0.95 : 1.45;
    const back = this.mesh(
      new THREE.SphereGeometry(0.11, 28, 20, Math.PI * 1.5 + opening, Math.PI * 2 - opening * 2, 0, options.hood ? Math.PI * 0.86 : Math.PI * 0.6),
      cover,
      this.headVisuals,
    );
    back.scale.set(0.93, 1.12, 1.02);
    back.position.set(0, 0.087, 0.004);
    const top = this.mesh(new THREE.SphereGeometry(0.111, 28, 10, 0, Math.PI * 2, 0, 0.82), cover, this.headVisuals);
    top.scale.copy(back.scale);
    top.position.copy(back.position);

    for (const side of [-1, 1]) {
      const upper = this.group(this.chest, side * 0.19, 0.17, 0);
      this.mesh(this.segment(-UPPER_ARM, 0, (s) => 0.043 + 0.019 * s), upperSuit, upper);
      const fore = this.group(upper, 0, -UPPER_ARM, 0);
      this.mesh(this.segment(-FOREARM, 0, (s) => 0.03 + 0.012 * s + 0.01 * gauss(s, 0.74, 0.2)), cuff, fore);
      const hand = this.group(fore, 0, -FOREARM, 0);
      const palm = this.mesh(this.segment(-0.06, -0.01, () => 0.028, 1.45, 0.8), gloveMat, hand);
      palm.name = 'palm';
      // Fingers curled around the grip.
      const fingers = this.mesh(new THREE.TorusGeometry(0.031, 0.014, 8, 14, Math.PI * 1.35), gloveMat, hand);
      fingers.rotation.set(0, Math.PI / 2, -0.4);
      fingers.position.set(0, -0.07, 0);
      fingers.scale.z = 2.4;
      this.arms.push({ side, upper, fore, hand });

      const thigh = this.group(this.pelvis, side * 0.1, -0.02, 0);
      this.mesh(this.segment(-THIGH, 0, (s) => 0.057 + 0.03 * s), suit, thigh);
      const shin = this.group(thigh, 0, -THIGH, 0);
      this.mesh(this.segment(-SHIN, 0, (s) => 0.042 + 0.012 * s + 0.014 * gauss(s, 0.68, 0.2) + 0.008 * gauss(s, 0.97, 0.09)), cuff, shin);
      const foot = this.group(shin, 0, -SHIN, 0);
      const shoe = this.mesh(this.segment(-0.13, 0.02, (s) => 0.046 + 0.008 * s), boot, foot);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.y = -0.038;
      shoe.scale.z = 0.75;
      this.legs.push({ side, thigh, shin, foot });
    }
  }
}
