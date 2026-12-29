// src/sports/SportMode.ts — strategy interface and shared helpers
import * as THREE from 'three';
import type { Ball } from '../physics/Ball';
import type { BallSpec, PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerRig } from '../rig/PlayerRig';

export interface PlayerMotion {
  /** Walk so that the eye reaches `eye` within `duration` seconds. */
  moveTo(eye: THREE.Vector3, duration: number): void;
  readonly eye: THREE.Vector3;
}

export interface SportContext {
  camera: THREE.PerspectiveCamera;
  world: PhysicsWorld;
  ball: Ball;
  rig: PlayerRig;
  player: PlayerMotion;
  /** Unit aim direction in world space. */
  aim(out: THREE.Vector3): THREE.Vector3;
  onStrike(point: THREE.Vector3, power: number): void;
}

export interface Launch {
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
}

export abstract class SportMode {
  abstract readonly name: string;
  abstract readonly hint: string;
  abstract readonly ballSpec: BallSpec;
  status = '';
  /** Power of the action in progress, or null when idle. */
  protected pending: number | null = null;

  constructor(protected readonly ctx: SportContext) {}

  get lockedPower(): number | null {
    return this.pending;
  }

  abstract enter(): void;
  abstract release(power: number): void;
  abstract update(dt: number): void;
  abstract fixedStep(): void;
  /** Position a held ball; runs after the rig has been posed. */
  abstract carry(): void;
  /** Where the ball will leave from, used by the target preview. */
  abstract launchOrigin(out: THREE.Vector3): THREE.Vector3;
  abstract launchParams(power: number): Launch;

  reset(): void {
    this.pending = null;
    this.ctx.rig.left.stop();
    this.ctx.rig.right.stop();
    this.ctx.ball.hold();
  }

  toWorld(cameraSpace: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    this.ctx.camera.updateMatrixWorld();
    return out.copy(cameraSpace).applyMatrix4(this.ctx.camera.matrixWorld);
  }

  protected topspin(velocity: THREE.Vector3, amount: number): THREE.Vector3 {
    return new THREE.Vector3(0, 1, 0).cross(velocity).normalize().multiplyScalar(amount);
  }
}
