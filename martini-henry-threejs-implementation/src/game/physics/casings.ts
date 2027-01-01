/**
 * Casing physics with Rapier, fixed timestep + CCD, in two stages.
 *
 *  1. "gun" stage: simulated in RIFLE space, where the receiver, block and lever
 *     are (almost) at rest. Turning or moving the weapon cannot tunnel through a
 *     case, because in this frame the weapon does not move.
 *  2. "world" stage: once clear of the action, the case is handed to the world
 *     simulation (floor, walls, props). A swept test in rifle space ("guard")
 *     stops the moving rifle from sweeping through an airborne case.
 */
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { CONFIG } from "../config";
import { boxTransform, RIFLE_BOXES, type Box, type Group } from "./colliders";

export type Surface = "dirt" | "wood" | "stone" | "metal";
export type StaticBox = { c: [number, number, number]; h: [number, number, number]; surface: Surface };
export type Impact = { speed: number; surface: Surface; pos: THREE.Vector3 };

const C = CONFIG.casing;
const G = new THREE.Vector3(0, -9.81, 0);
const AXIS = new THREE.Vector3(1, 0, 0);
/** cylinder colliders are Y-aligned, the casing is X-aligned */
const ALONG_X = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);

export const initPhysics = () => RAPIER.init();

export type Casing = {
  stage: "gun" | "world";
  body: RAPIER.RigidBody;
  /** world pose, refreshed after every step (centre of the case) */
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  prevVel: THREE.Vector3;
  age: number;
  quiet: number;
};

export class CasingSim {
  gun: RAPIER.World;
  world: RAPIER.World;
  casings: Casing[] = [];
  guardHits = 0;
  private acc = 0;
  private lever = 0;
  private weaponPos = new THREE.Vector3();
  private weaponQuat = new THREE.Quaternion();
  private weaponVel = new THREE.Vector3();
  private moving: { body: RAPIER.RigidBody; group: Group; box: Box }[] = [];
  private statics: StaticBox[];
  private started = false;

  constructor(statics: StaticBox[]) {
    this.statics = statics;
    this.gun = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    for (const w of [this.gun, this.world]) {
      w.timestep = C.step;
      // the objects are centimetres big: tell the solver so its tolerances shrink
      w.lengthUnit = 0.05;
    }
    for (const s of statics) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(...s.h).setTranslation(...s.c).setRestitution(0.25).setFriction(0.7),
      );
    }
    for (const group of Object.keys(RIFLE_BOXES) as Group[]) {
      for (const box of RIFLE_BOXES[group]) {
        const { pos, quat } = boxTransform(group, box, 0);
        const desc = group === "body" ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.kinematicPositionBased();
        const body = this.gun.createRigidBody(desc.setTranslation(pos.x, pos.y, pos.z).setRotation(quat));
        this.gun.createCollider(RAPIER.ColliderDesc.cuboid(...box.h).setRestitution(0.3).setFriction(0.3), body);
        if (group !== "body") this.moving.push({ body, group, box });
      }
    }
  }

  private makeBody(world: RAPIER.World, p: THREE.Vector3, q: THREE.Quaternion, v: THREE.Vector3, w: THREE.Vector3) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation(q)
        .setLinvel(v.x, v.y, v.z)
        .setAngvel(w)
        .setCcdEnabled(true)
        .setAngularDamping(0.5)
        .setLinearDamping(0.05),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(C.halfLength, C.radius)
        .setRotation(ALONG_X)
        .setMass(C.mass)
        .setRestitution(C.restitution)
        .setFriction(C.friction),
      body,
    );
    return body;
  }

  /** p, q, v, w are in RIFLE space (end of the scripted extraction). */
  eject(p: THREE.Vector3, q: THREE.Quaternion, v: THREE.Vector3, w: THREE.Vector3) {
    if (this.casings.length >= C.max) this.remove(this.casings[0]);
    const body = this.makeBody(this.gun, p, q, v, w);
    const c: Casing = {
      stage: "gun",
      body,
      pos: p.clone().applyQuaternion(this.weaponQuat).add(this.weaponPos),
      quat: this.weaponQuat.clone().multiply(q),
      prevVel: v.clone(),
      age: 0,
      quiet: 0,
    };
    this.casings.push(c);
    return c;
  }

  remove(c: Casing) {
    (c.stage === "gun" ? this.gun : this.world).removeRigidBody(c.body);
    this.casings.splice(this.casings.indexOf(c), 1);
  }

  /** Advance by dt; the weapon pose is interpolated across the fixed substeps. */
  update(dt: number, weaponPos: THREE.Vector3, weaponQuat: THREE.Quaternion, lever: number): Impact[] {
    if (!this.started) {
      this.weaponPos.copy(weaponPos);
      this.weaponQuat.copy(weaponQuat);
      this.lever = lever;
      this.started = true;
    }
    const impacts: Impact[] = [];
    this.acc = Math.min(this.acc + dt, 0.1);
    const n = Math.floor(this.acc / C.step);
    if (n === 0) return impacts;
    this.acc -= n * C.step;
    const p0 = this.weaponPos.clone();
    const q0 = this.weaponQuat.clone();
    const l0 = this.lever;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      this.step(p0.clone().lerp(weaponPos, k), q0.clone().slerp(weaponQuat, k), l0 + (lever - l0) * k, impacts);
    }
    return impacts;
  }

  private step(wp: THREE.Vector3, wq: THREE.Quaternion, lever: number, impacts: Impact[]) {
    const prevP = this.weaponPos.clone();
    const prevQ = this.weaponQuat.clone();
    this.weaponVel.copy(wp).sub(prevP).divideScalar(C.step).clampLength(0, 3);
    this.weaponPos.copy(wp);
    this.weaponQuat.copy(wq);
    if (lever !== this.lever) {
      for (const m of this.moving) {
        const t = boxTransform(m.group, m.box, lever);
        m.body.setNextKinematicTranslation(t.pos);
        m.body.setNextKinematicRotation(t.quat);
      }
      this.lever = lever;
    }
    const inv = wq.clone().invert();
    this.gun.gravity = G.clone().applyQuaternion(inv);

    const before = this.casings.map((c) => c.pos.clone());
    this.gun.step();
    this.world.step();

    for (let i = 0; i < this.casings.length; i++) {
      const c = this.casings[i];
      c.age += C.step;
      const t = c.body.translation();
      const r = c.body.rotation();
      const v = c.body.linvel();
      const vel = new THREE.Vector3(v.x, v.y, v.z);
      if (c.stage === "gun") {
        c.pos.set(t.x, t.y, t.z).applyQuaternion(wq).add(wp);
        c.quat.set(r.x, r.y, r.z, r.w).premultiply(wq);
        const dv = vel.clone().sub(c.prevVel).addScaledVector(this.gun.gravity as THREE.Vector3, -C.step).length();
        if (dv > 0.35) impacts.push({ speed: dv, surface: "metal", pos: c.pos.clone() });
        c.prevVel.copy(vel);
        const dist = Math.hypot(t.x + 0.04, t.y - 0.005, t.z);
        if (dist > 0.13) this.toWorld(c);
        // resting in the trough: flick it out of the side
        else if (c.age > 0.6 && c.age % 0.25 < C.step) c.body.setLinvel({ x: -0.4, y: 1.1, z: 0.5 }, true);
      } else {
        c.pos.set(t.x, t.y, t.z);
        c.quat.set(r.x, r.y, r.z, r.w);
        const dv = vel.clone().sub(c.prevVel).addScaledVector(G, -C.step).length();
        if (dv > 0.3 && !c.body.isSleeping()) {
          c.quiet = c.quiet > 0 ? c.quiet : 0.06;
          if (c.quiet === 0.06) impacts.push({ speed: dv, surface: this.surfaceAt(c.pos), pos: c.pos.clone() });
        }
        c.quiet = Math.max(0, c.quiet - C.step);
        c.prevVel.copy(vel);
        if (c.pos.distanceToSquared(wp) < 2.6) this.guard(c, before[i], prevP, prevQ, wp, wq);
      }
    }
  }

  private toWorld(c: Casing) {
    const r = c.body.rotation();
    const v = c.body.linvel();
    const w = c.body.angvel();
    const vel = new THREE.Vector3(v.x, v.y, v.z).applyQuaternion(this.weaponQuat).add(this.weaponVel);
    const ang = new THREE.Vector3(w.x, w.y, w.z).applyQuaternion(this.weaponQuat);
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w).premultiply(this.weaponQuat);
    this.gun.removeRigidBody(c.body);
    c.body = this.makeBody(this.world, c.pos, q, vel, ang);
    c.quat.copy(q);
    c.prevVel.copy(vel);
    c.stage = "world";
  }

  private surfaceAt(p: THREE.Vector3): Surface {
    let best: Surface = "dirt";
    let bd = Infinity;
    for (const s of this.statics) {
      const dx = Math.max(0, Math.abs(p.x - s.c[0]) - s.h[0]);
      const dy = Math.max(0, Math.abs(p.y - s.c[1]) - s.h[1]);
      const dz = Math.max(0, Math.abs(p.z - s.c[2]) - s.h[2]);
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) {
        bd = d;
        best = s.surface;
      }
    }
    return best;
  }

  /** Is a rifle-space point inside the (inflated) rifle? Returns the exit normal. */
  rifleHit(p: THREE.Vector3, inflate: number): THREE.Vector3 | null {
    for (const group of Object.keys(RIFLE_BOXES) as Group[]) {
      for (const b of RIFLE_BOXES[group]) {
        const { pos, quat } = boxTransform(group, b, this.lever);
        const l = p.clone().sub(pos).applyQuaternion(quat.clone().invert());
        const d = [b.h[0] + inflate - Math.abs(l.x), b.h[1] + inflate - Math.abs(l.y), b.h[2] + inflate - Math.abs(l.z)];
        if (d[0] > 0 && d[1] > 0 && d[2] > 0) {
          const axis = d.indexOf(Math.min(...d));
          const n = new THREE.Vector3().setComponent(axis, Math.sign(l.getComponent(axis)) || 1);
          return n.applyQuaternion(quat);
        }
      }
    }
    return null;
  }

  /** Relative swept test of three points along the case against the moving rifle. */
  private guard(c: Casing, before: THREE.Vector3, p0: THREE.Vector3, q0: THREE.Quaternion, p1: THREE.Vector3, q1: THREE.Quaternion) {
    const inv0 = q0.clone().invert();
    const inv1 = q1.clone().invert();
    const axis = AXIS.clone().applyQuaternion(c.quat);
    for (const off of [0, -C.halfLength, C.halfLength]) {
      const a = before.clone().addScaledVector(axis, off).sub(p0).applyQuaternion(inv0);
      const b = c.pos.clone().addScaledVector(axis, off).sub(p1).applyQuaternion(inv1);
      const dist = a.distanceTo(b);
      if (dist < 1e-5 || this.rifleHit(a, C.radius * 0.6)) continue;
      const steps = Math.min(200, Math.ceil(dist / 0.006));
      let free = a;
      for (let s = 1; s <= steps; s++) {
        const m = a.clone().lerp(b, s / steps);
        const n = this.rifleHit(m, C.radius * 0.6);
        if (!n) {
          free = m;
          continue;
        }
        // put the case back on the side it came from and bounce it
        const target = free.clone().applyQuaternion(q1).add(p1).addScaledVector(axis, -off);
        const nw = n.applyQuaternion(q1);
        const v = c.body.linvel();
        const rel = new THREE.Vector3(v.x, v.y, v.z).sub(this.weaponVel);
        if (rel.dot(nw) < 0) rel.addScaledVector(nw, -1.4 * rel.dot(nw));
        rel.addScaledVector(nw, 0.25).add(this.weaponVel).clampLength(0, 5);
        c.body.setTranslation(target, true);
        c.body.setLinvel(rel, true);
        c.pos.copy(target);
        c.prevVel.copy(rel);
        this.guardHits++;
        return;
      }
    }
  }

  debugLines() {
    return { gun: this.gun.debugRender().vertices, world: this.world.debugRender().vertices };
  }
}
