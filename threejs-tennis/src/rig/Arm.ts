// src/rig/Arm.ts — articulated arm solved with two-bone IK, plus a finger-jointed hand
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export interface Grip {
  curl: [number, number, number];
  thumb: [number, number];
  spread: number;
}

const UPPER = 0.34;
const FORE = 0.33;
const Y = new THREE.Vector3(0, 1, 0);

function capsule(r: number, length: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, length, 6, 14), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.z = -length / 2;
  return m;
}

/** Tapered segment from y=0 to y=length. */
function limb(r0: number, r1: number, length: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(r1, r0, length, 24, 8, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / length + 0.5;
    const bulge = 1 + 0.11 * Math.sin(Math.PI * Math.min(1, t * 1.6)); // muscle belly
    pos.setX(i, pos.getX(i) * bulge);
    pos.setZ(i, pos.getZ(i) * bulge);
  }
  geo.translate(0, length / 2, 0);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

export class Arm {
  readonly root = new THREE.Group();
  readonly hand = new THREE.Group();
  private readonly upper = new THREE.Group();
  private readonly fore = new THREE.Group();
  private readonly joints: THREE.Group[][] = [];
  private readonly thumbJoints: THREE.Group[] = [];
  private readonly shoulder = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();

  constructor(readonly side: -1 | 1, skin: THREE.Material) {
    this.shoulder.set(side * 0.34, -0.5, 0.04);
    const fabric = new THREE.MeshStandardMaterial({ color: 0x1d2b45, roughness: 0.92 });
    const band = new THREE.MeshStandardMaterial({ color: 0xf1f0ea, roughness: 1 });

    this.upper.add(limb(0.064, 0.043, UPPER, skin), limb(0.066, 0.053, UPPER * 0.42, fabric));
    this.fore.add(limb(0.043, 0.025, FORE, skin), new THREE.Mesh(new THREE.SphereGeometry(0.043, 20, 14), skin));
    const wristband = new THREE.Mesh(new THREE.CylinderGeometry(0.0298, 0.031, 0.05, 24, 1, true), band);
    wristband.position.y = FORE - 0.055;
    this.fore.add(wristband);
    this.buildHand(skin);
    this.root.add(this.upper, this.fore, this.hand);
  }

  private buildHand(skin: THREE.Material): void {
    const wrist = new THREE.Mesh(new THREE.SphereGeometry(0.027, 18, 12), skin);
    wrist.scale.set(1.15, 0.8, 1.1);
    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.028, 0.088, 5, 0.0135), skin);
    palm.position.z = -0.046;
    const heel = new THREE.Mesh(new THREE.SphereGeometry(0.021, 16, 12), skin);
    heel.position.set(this.side * 0.022, 0.003, -0.033);
    heel.scale.set(1, 0.72, 1.5);
    this.hand.add(wrist, palm, heel);

    const lengths = [0.92, 1, 0.95, 0.76];
    for (let f = 0; f < 4; f++) {
      // index finger sits on the thumb side
      let parent: THREE.Object3D = this.hand;
      const chain: THREE.Group[] = [];
      const segs = [0.038, 0.027, 0.022].map((l) => l * lengths[f]);
      segs.forEach((len, i) => {
        const joint = new THREE.Group();
        if (i === 0) joint.position.set(this.side * (0.0285 - f * 0.019), 0, -0.087);
        else joint.position.z = -segs[i - 1];
        joint.add(capsule(0.0098 - i * 0.0009 - (f === 3 ? 0.0008 : 0), len, skin));
        if (i === 2) {
          const nail = new THREE.Mesh(
            new THREE.SphereGeometry(0.0062, 12, 8),
            new THREE.MeshStandardMaterial({ color: 0xc98577, roughness: 0.32 }),
          );
          nail.scale.set(1, 0.4, 1.5);
          nail.position.set(0, -0.0062, -len * 0.75);
          joint.add(nail);
        }
        parent.add(joint);
        parent = joint;
        chain.push(joint);
      });
      this.joints.push(chain);
    }

    let parent: THREE.Object3D = this.hand;
    [0.042, 0.032].forEach((len, i) => {
      const joint = new THREE.Group();
      joint.rotation.order = 'YXZ';
      if (i === 0) joint.position.set(this.side * 0.033, 0.002, -0.028);
      else joint.position.z = -0.042;
      joint.add(capsule(0.0125 - i * 0.002, len, skin));
      parent.add(joint);
      parent = joint;
      this.thumbJoints.push(joint);
    });
  }

  setGrip(grip: Grip): void {
    this.joints.forEach((chain, f) => {
      chain.forEach((j, i) => (j.rotation.x = grip.curl[i] * (1 + (f - 1.5) * 0.03)));
      chain[0].rotation.y = this.side * (f - 1.5) * grip.spread;
    });
    const [base, tip] = this.thumbJoints;
    base.rotation.set(grip.thumb[0], -this.side * 0.65, 0);
    tip.rotation.set(grip.thumb[1], this.side * 0.45, 0);
  }

  /** Place the wrist at `wrist` with the given orientation and solve shoulder → elbow → wrist. */
  solve(wrist: THREE.Vector3, orientation: THREE.Quaternion): void {
    this.hand.position.copy(wrist);
    this.hand.quaternion.copy(orientation);

    // Slide the shoulder forward when the target is out of reach (a lunge).
    this.s.copy(this.shoulder);
    this.dir.subVectors(wrist, this.s);
    let d = this.dir.length();
    const max = (UPPER + FORE) * 0.985;
    if (d > max) {
      this.s.addScaledVector(this.dir, (d - max) / d);
      d = max;
    }
    d = Math.max(d, 0.08);
    this.dir.subVectors(wrist, this.s).normalize();

    const along = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d);
    const out = Math.sqrt(Math.max(0, UPPER * UPPER - along * along));
    this.pole.set(this.side * 0.8, -0.75, 0.15);
    this.pole.addScaledVector(this.dir, -this.pole.dot(this.dir)).normalize();
    this.elbow.copy(this.s).addScaledVector(this.dir, along).addScaledVector(this.pole, out);

    this.aim(this.upper, this.s, this.elbow, UPPER);
    this.aim(this.fore, this.elbow, wrist, FORE);
  }

  private aim(group: THREE.Group, from: THREE.Vector3, to: THREE.Vector3, rest: number): void {
    group.position.copy(from);
    this.pole.subVectors(to, from);
    const len = this.pole.length();
    group.quaternion.setFromUnitVectors(Y, this.pole.divideScalar(len || 1));
    group.scale.y = len / rest;
  }
}
