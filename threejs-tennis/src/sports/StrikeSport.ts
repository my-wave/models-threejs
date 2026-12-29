// src/sports/StrikeSport.ts — shared toss → predict → timed swing flow for racket and bat sports
import * as THREE from 'three';
import { Clip, Easing, copyPose, makePose, type Pose } from '../anim/Tween';
import { FIXED_DT, ROOM, type BallState } from '../physics/PhysicsWorld';
import type { Implement } from '../rig/Implement';
import type { Grip } from '../rig/Arm';
import { SportMode, type Launch, type SportContext } from './SportMode';

export interface StrikeConfig {
  tossRise: number;
  tossDelay: number;
  windup: number;
  forward: number;
  follow: number;
  recover: number;
  minSpeed: number;
  maxSpeed: number;
  lift: number;
  spin: number;
  /** Camera-space point where contact ideally happens. */
  contact: THREE.Vector3;
  ready: Pose;
  back: Pose;
  through: Pose;
  contactAxis: THREE.Vector3;
}

const HOLD_POSE = makePose([-0.25, -0.215, -0.64], [0.3, 0.12, -1], [0.05, 1, 0.3]);
const BALL_GRIP: Grip = { curl: [0.5, 0.65, 0.55], thumb: [0.6, 0.5], spread: 0.08 };
const HANDLE_GRIP: Grip = { curl: [1.2, 1.4, 1.15], thumb: [1.0, 1.0], spread: 0.01 };

interface Contact {
  time: number; // physics clock
  point: THREE.Vector3;
}

export abstract class StrikeSport extends SportMode {
  protected abstract readonly config: StrikeConfig;
  protected abstract readonly implement: Implement;
  private contact: Contact | null = null;
  private swinging = false;
  private tossing = false;
  private respawnIn = 0;
  private readonly contactPose = makePose();
  private readonly local = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();

  constructor(ctx: SportContext) {
    super(ctx);
  }

  enter(): void {
    this.ctx.rig.configure({
      left: HOLD_POSE,
      right: this.config.ready,
      leftGrip: BALL_GRIP,
      rightGrip: HANDLE_GRIP,
      leftHold: new THREE.Vector3(0, 0.014 + this.ballSpec.radius, -0.07),
      rightHold: new THREE.Vector3(),
      implement: this.implement,
    });
    this.reset();
  }

  reset(): void {
    super.reset();
    this.contact = null;
    this.swinging = false;
    this.tossing = false;
    this.respawnIn = 0;
    this.status = 'Hold the left mouse button to charge';
  }

  release(power: number): void {
    const { ball } = this.ctx;
    if (this.tossing || this.contact) return; // a stroke is already committed
    if (!ball.held && !ball.dead) {
      // rally: arm the swing if the flying ball can be reached, otherwise serve a fresh one
      this.pending = power;
      if (this.planRally()) return;
    }
    this.reset();
    this.pending = power;
    this.toss();
  }

  private toss(): void {
    const { rig } = this.ctx;
    const d = this.config.tossDelay;
    const hold = rig.left.rest;
    const dip = makePose([-0.24, -0.29, -0.62], [0.3, 0.05, -1], [0, 1, 0.25]);
    const up = makePose([-0.17, -0.04, -0.68], [0.2, 0.55, -1], [0, 1, 0.6]);
    const top = makePose([-0.2, 0.06, -0.66], [0.15, 0.9, -0.8], [0, 0.7, 0.8]);
    this.tossing = true;
    this.status = 'Toss…';
    rig.left.play(
      new Clip(
        [
          { t: 0, pose: hold },
          { t: d * 0.5, pose: dip },
          { t: d, pose: up, ease: Easing.inQuad },
          { t: d + 0.16, pose: top, ease: Easing.outCubic },
          { t: d + 0.34, pose: top },
          { t: d + 0.75, pose: hold, ease: Easing.inOutCubic },
        ],
        [{ t: d, fn: () => this.releaseToss() }],
      ),
    );
  }

  private releaseToss(): void {
    const { ball, rig, world } = this.ctx;
    const from = rig.leftHoldWorld(new THREE.Vector3());
    const target = this.toWorld(this.config.contact, new THREE.Vector3());
    const g = 9.81 * ball.spec.gravityScale;
    const apex = Math.max(target.y, from.y) + this.config.tossRise;
    const vy = Math.sqrt(2 * g * (apex - from.y));
    const duration = vy / g + Math.sqrt((2 * (apex - target.y)) / g);
    const velocity = target.clone().sub(from).divideScalar(duration);
    velocity.y = vy;

    ball.state.pos.copy(from);
    ball.launch(velocity, new THREE.Vector3(4, 0, 2));
    this.tossing = false;

    // contact is wherever the simulated ball falls back through the ideal height
    let rising = true;
    world.predict(ball.state, ball.spec, 3, (s, t) => {
      if (s.vel.y < 0) rising = false;
      if (!rising && s.pos.y <= target.y) {
        this.contact = { time: world.time + t, point: s.pos.clone() };
        return true;
      }
    });
  }

  /** Search the predicted flight for a point the player can walk to and swing at. */
  private planRally(): boolean {
    const { ball, world, camera, player } = this.ctx;
    const lead = this.config.windup + this.config.forward;
    const reach = this.config.contact.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), camera.rotation.y);
    const nominalY = 1.7 + this.config.contact.y;
    let best: { s: BallState; t: number; eye: THREE.Vector3; score: number } | null = null;

    world.predict(ball.state, ball.spec, 3.5, (s, t) => {
      const p = s.pos;
      if (t < lead * 0.8 || s.vel.z < 0.3 || p.y < 0.45 || p.y > 2.5 || p.z < -6) return;
      const eye = new THREE.Vector3(
        p.x - reach.x,
        THREE.MathUtils.clamp(1.7 + (p.y - nominalY) * 0.75, 1.15, 2.05),
        p.z - reach.z,
      );
      if (Math.abs(eye.x) > ROOM.halfWidth - 0.6 || eye.z > ROOM.back - 0.6 || eye.z < -6) return;
      const dist = Math.hypot(eye.x - player.eye.x, eye.z - player.eye.z);
      if (dist > 6 * Math.max(0, t - 0.08)) return;
      const score = Math.abs(p.z + 1) + Math.abs(p.y - nominalY) * 1.5 + dist * 0.15;
      if (!best || score < best.score) best = { s: world.clone(s), t, eye, score };
    });

    const found = best as { s: BallState; t: number; eye: THREE.Vector3 } | null;
    if (!found) return false;
    this.contact = { time: world.time + found.t, point: found.s.pos.clone() };
    player.moveTo(found.eye, Math.max(0.15, found.t * 0.9));
    this.status = 'Moving to the ball…';
    return true;
  }

  /** Contact keyframe re-derived every frame so the sweet spot meets the predicted point even if the view moves. */
  private solveContactPose(): Pose {
    const { camera, rig } = this.ctx;
    const pose = this.contactPose;
    if (this.contact) {
      camera.updateMatrixWorld();
      this.local.copy(this.contact.point).applyMatrix4(camera.matrixWorldInverse).sub(rig.root.position);
    } else {
      this.local.copy(this.config.contact);
    }
    // face the strings along the aim (camera-space -Z), axis perpendicular to it
    pose.n.set(0, 0, -1);
    pose.a.copy(this.config.contactAxis).normalize();
    pose.p.copy(this.local).addScaledVector(pose.a, -this.implement.sweetSpot);
    return pose;
  }

  private startSwing(remaining: number): void {
    const { rig } = this.ctx;
    const c = this.config;
    const lead = c.windup + c.forward;
    this.swinging = true;
    this.status = 'Swing!';
    const solve = () => this.solveContactPose();
    let frozen: Pose | null = null;
    // after impact the contact key holds its last value so the follow-through starts from it
    const contactKey = () => (this.contact ? solve() : (frozen ??= solve()));
    const from = copyPose(makePose(), rig.right.pose); // may interrupt a recovery
    rig.right.play(
      new Clip([
        { t: 0, pose: from },
        { t: c.windup, pose: c.back, ease: Easing.inOutCubic },
        { t: lead, pose: contactKey, ease: Easing.inQuad },
        { t: lead + c.follow, pose: c.through, ease: Easing.outCubic },
        { t: lead + c.follow + 0.08, pose: c.through },
        { t: lead + c.follow + c.recover, pose: c.ready, ease: Easing.inOutCubic },
      ]),
      Math.max(0, lead - remaining),
    );
  }

  fixedStep(): void {
    const { ball, world, rig } = this.ctx;
    const contact = this.contact;
    if (!contact || this.pending === null || ball.held || world.time + FIXED_DT * 0.5 < contact.time) return;

    const power = this.pending;
    this.solveContactPose();
    const { velocity, spin } = this.launchParams(power);
    ball.launch(velocity, spin);
    rig.right.seek(this.config.windup + this.config.forward);
    this.implement.onImpact(0.5 + power * 0.5);
    this.ctx.onStrike(ball.state.pos, power);
    this.contact = null;
    this.pending = null;
    this.status = 'Hold & release again to hit the return';
  }

  update(dt: number): void {
    const { ball, world, rig } = this.ctx;

    if (this.contact) {
      const remaining = this.contact.time - world.time;
      if (!this.swinging && remaining <= this.config.windup + this.config.forward) this.startSwing(remaining);
    }
    if (this.swinging && !rig.right.playing) this.swinging = false;

    if (ball.dead && !this.contact && !this.swinging) {
      this.respawnIn += dt;
      if (this.respawnIn > 0.5) this.reset();
    } else {
      this.respawnIn = 0;
    }
  }

  carry(): void {
    this.ctx.rig.leftHoldWorld(this.ctx.ball.mesh.position);
  }

  launchOrigin(out: THREE.Vector3): THREE.Vector3 {
    return this.contact ? out.copy(this.contact.point) : this.toWorld(this.config.contact, out);
  }

  launchParams(power: number): Launch {
    const c = this.config;
    const speed = THREE.MathUtils.lerp(c.minSpeed, c.maxSpeed, power);
    const velocity = this.ctx.aim(this.tmp).clone().multiplyScalar(speed);
    velocity.y += speed * c.lift;
    return { velocity, spin: this.topspin(velocity, c.spin * (0.4 + power * 0.6)) };
  }
}
