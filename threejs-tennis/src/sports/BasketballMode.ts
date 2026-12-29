// src/sports/BasketballMode.ts — two-handed set shot
import * as THREE from 'three';
import { Clip, Easing, makePose, type Pose } from '../anim/Tween';
import type { BallSpec } from '../physics/PhysicsWorld';
import type { Grip } from '../rig/Arm';
import { SportMode, type Launch } from './SportMode';

const RADIUS = 0.12;
const PALM = RADIUS + 0.014;
const CENTER = new THREE.Vector3(0, -0.27, -0.7);
const OPEN_GRIP: Grip = { curl: [0.22, 0.3, 0.3], thumb: [0.3, 0.3], spread: 0.17 };
const RELEASE = new THREE.Vector3(0, 0.05, -0.58);

/** Hand pose whose palm touches the ball at `centre`; `n` points from palm into the ball. */
const hand = (side: -1 | 1, centre: THREE.Vector3, fingers: number[], palm: number[]): Pose => {
  const pose = makePose([0, 0, 0], [fingers[0] * -side, fingers[1], fingers[2]], [palm[0] * -side, palm[1], palm[2]]);
  pose.p.copy(centre);
  return pose;
};

export class BasketballMode extends SportMode {
  readonly name = 'BASKETBALL';
  readonly hint = 'Charge and shoot — the ball returns when it rests';
  readonly ballSpec: BallSpec = {
    kind: 'basketball', radius: RADIUS, drag: 0.012, magnus: 0.0016,
    bounciness: 1.1, inertia: 0.66, spinDecay: 0.3, gravityScale: 1,
  };

  private throwing = false;
  private respawnIn = 0;
  private readonly centre = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();

  private holdPose(side: -1 | 1, centre = CENTER): Pose {
    return hand(side, centre, [0.1, 0.5, -0.86], [1, 0.25, 0.1]);
  }

  enter(): void {
    const palmHold = new THREE.Vector3(0, PALM, -0.065);
    this.ctx.rig.configure({
      left: this.holdPose(-1),
      right: this.holdPose(1),
      leftGrip: OPEN_GRIP,
      rightGrip: OPEN_GRIP,
      leftHold: palmHold,
      rightHold: palmHold,
      implement: null,
    });
    this.reset();
  }

  reset(): void {
    super.reset();
    this.throwing = false;
    this.respawnIn = 0;
    this.status = 'Hold the left mouse button to charge';
  }

  release(power: number): void {
    if (this.throwing) return;
    if (!this.ctx.ball.held) this.reset();
    this.pending = power;
    this.throwing = true;
    this.status = 'Shooting…';

    const load = new THREE.Vector3(0, -0.22 - power * 0.04, -0.56);
    for (const side of [-1, 1] as const) {
      const animator = side < 0 ? this.ctx.rig.left : this.ctx.rig.right;
      const rest = this.holdPose(side);
      const push = hand(side, RELEASE, [0.05, 0.9, -0.45], [0.65, 0.2, -0.75]);
      const follow = new THREE.Vector3(side * 0.07, 0.07, -0.58);
      const snap = hand(side, follow, [0.05, 0.25, -1], [0.3, -0.85, -0.4]);
      animator.play(
        new Clip(
          [
            { t: 0, pose: rest },
            { t: 0.24, pose: this.holdPose(side, load), ease: Easing.inOutCubic },
            { t: 0.42, pose: push, ease: Easing.inCubic },
            { t: 0.58, pose: snap, ease: Easing.outCubic },
            { t: 0.85, pose: snap },
            { t: 1.35, pose: rest, ease: Easing.inOutCubic },
          ],
          side < 0 ? [{ t: 0.42, fn: () => this.shoot() }] : [],
        ),
      );
    }
  }

  private shoot(): void {
    const { ball } = this.ctx;
    if (this.pending === null) return;
    const power = this.pending;
    const { velocity, spin } = this.launchParams(power);
    ball.state.pos.copy(this.launchOrigin(this.tmp));
    ball.launch(velocity, spin);
    this.pending = null;
    this.status = 'Nice shot — R for a new ball';
  }

  fixedStep(): void {}

  update(dt: number): void {
    const { ball, rig } = this.ctx;
    if (this.throwing && !rig.left.playing) this.throwing = false;

    if (ball.dead) {
      this.respawnIn += dt;
      if (this.respawnIn > 0.6) this.reset();
    }
  }

  /** The ball rides between the two palms. */
  carry(): void {
    const { rig } = this.ctx;
    this.centre.addVectors(rig.left.pose.p, rig.right.pose.p).multiplyScalar(0.5).add(rig.root.position);
    this.toWorld(this.centre, this.ctx.ball.mesh.position);
  }

  launchOrigin(out: THREE.Vector3): THREE.Vector3 {
    return this.toWorld(RELEASE, out);
  }

  launchParams(power: number): Launch {
    const speed = THREE.MathUtils.lerp(5.5, 14.5, power);
    const dir = this.ctx.aim(this.tmp).clone();
    // lift the aim by a fixed elevation so a level view still produces an arc
    const flat = Math.hypot(dir.x, dir.z);
    const elevation = Math.min(1.35, Math.atan2(dir.y, flat) + 0.55);
    const velocity = new THREE.Vector3(dir.x / flat, 0, dir.z / flat)
      .multiplyScalar(Math.cos(elevation) * speed)
      .setY(Math.sin(elevation) * speed);
    return { velocity, spin: this.topspin(velocity, -14) };
  }
}
