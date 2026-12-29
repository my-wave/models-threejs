// src/camera/JetskiCamera.ts
import * as THREE from 'three';
import type { CameraMode, JetskiState, WaterSampler } from '../types';

/** Per-frame data required by the camera. */
export interface CameraContext {
  /** Interpolated craft position. */
  position: THREE.Vector3;
  state: Readonly<JetskiState>;
  eyeAnchor: THREE.Object3D;
  water: WaterSampler;
  time: number;
  /** Orbit rates -1..1. */
  orbitX: number;
  orbitY: number;
}

const BLEND_TIME = 0.4;
const damp = (lambda: number, dt: number): number => 1 - Math.exp(-lambda * dt);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** POV and spring-arm chase camera with a smooth blend between the two. */
export class JetskiCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private mode: CameraMode;
  private blend: number;
  private chaseYaw = 0;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private idle = 10;
  private initialized = false;

  private readonly focus = new THREE.Vector3();
  private readonly chasePos = new THREE.Vector3();
  private readonly chaseQuat = new THREE.Quaternion();
  private readonly povPos = new THREE.Vector3();
  private readonly povQuat = new THREE.Quaternion();
  private readonly target = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private readonly rollQuat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);

  public constructor(camera: THREE.PerspectiveCamera, mode: CameraMode = 'chase') {
    this.camera = camera;
    this.mode = mode;
    this.blend = mode === 'pov' ? 1 : 0;
    camera.near = 0.05;
    camera.updateProjectionMatrix();
  }

  /** Select the camera mode; the change blends over 0.4 s. */
  public setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  /** 0 = fully chase, 1 = fully POV. */
  public get povAmount(): number {
    return this.blend;
  }

  public update(dt: number, ctx: CameraContext): void {
    const goal = this.mode === 'pov' ? 1 : 0;
    this.blend += THREE.MathUtils.clamp(goal - this.blend, -dt / BLEND_TIME, dt / BLEND_TIME);
    this.updateChase(dt, ctx);
    this.updatePov(ctx);

    const k = this.blend * this.blend * (3 - 2 * this.blend);
    this.camera.position.lerpVectors(this.chasePos, this.povPos, k);
    this.camera.quaternion.slerpQuaternions(this.chaseQuat, this.povQuat, k);

    const speed = THREE.MathUtils.clamp(ctx.state.telemetry.speedMs / 20, 0, 1);
    const fov = THREE.MathUtils.lerp(58 + 8 * speed, 60 + 15 * speed, k);
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * damp(6, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updatePov(ctx: CameraContext): void {
    const s = ctx.state;
    ctx.eyeAnchor.getWorldPosition(this.povPos);
    // Engine vibration grows with RPM [m].
    const amp = 0.0006 + 0.0022 * (s.telemetry.rpm / 8000);
    this.povPos.x += Math.sin(ctx.time * 91) * Math.sin(ctx.time * 37) * amp;
    this.povPos.y += Math.sin(ctx.time * 127) * amp;
    // Attenuated pitch and roll for comfort; glance into turns.
    this.euler.set(s.pitch * 0.7 - 0.3 + this.orbitPitch * -0.5, s.heading - s.nozzleAngle * 0.2 + this.orbitYaw, s.roll * 0.35);
    this.povQuat.setFromEuler(this.euler);
  }

  private updateChase(dt: number, ctx: CameraContext): void {
    const s = ctx.state;
    const speed = Math.hypot(s.velocity.x, s.velocity.z);

    // Orbit input eases back to the chase pose after 2 s of inactivity.
    if (Math.abs(ctx.orbitX) > 0.02 || Math.abs(ctx.orbitY) > 0.02) {
      this.idle = 0;
      this.orbitYaw = wrap(this.orbitYaw - ctx.orbitX * 2.5 * dt);
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + ctx.orbitY * 1.5 * dt, -0.3, 0.9);
    } else {
      this.idle += dt;
      if (this.idle > 2) {
        this.orbitYaw *= 1 - damp(2.5, dt);
        this.orbitPitch *= 1 - damp(2.5, dt);
      }
    }

    // Look ahead toward the direction of travel.
    let yaw = s.heading;
    if (speed > 3 && s.forwardSpeed > 0) {
      yaw += wrap(Math.atan2(-s.velocity.x, -s.velocity.z) - s.heading) * 0.5;
    }
    if (!this.initialized) this.chaseYaw = yaw;
    this.chaseYaw += wrap(yaw - this.chaseYaw) * damp(3.5, dt);

    this.target.copy(ctx.position).addScaledVector(s.velocity, 0.16);
    this.target.y = ctx.position.y + 0.85;
    if (!this.initialized || this.focus.distanceToSquared(this.target) > 400) this.focus.copy(this.target);
    else {
      // Damp relative to the craft's motion so there is no speed-dependent lag.
      this.focus.x += s.velocity.x * dt;
      this.focus.z += s.velocity.z * dt;
      this.focus.x += (this.target.x - this.focus.x) * damp(8, dt);
      this.focus.y += (this.target.y - this.focus.y) * damp(4, dt);
      this.focus.z += (this.target.z - this.focus.z) * damp(8, dt);
    }
    this.initialized = true;

    const a = this.chaseYaw + this.orbitYaw;
    const dist = 6 * Math.cos(this.orbitPitch * 0.8);
    this.chasePos.set(
      this.focus.x - s.velocity.x * 0.16 + Math.sin(a) * dist,
      this.focus.y - 0.85 + 2.5 + Math.sin(this.orbitPitch) * 5,
      this.focus.z - s.velocity.z * 0.16 + Math.cos(a) * dist,
    );
    const floor = ctx.water.getHeight(this.chasePos.x, this.chasePos.z, ctx.time) + 0.3;
    if (this.chasePos.y < floor) this.chasePos.y = floor;

    this.matrix.lookAt(this.chasePos, this.focus, this.upAxis);
    this.chaseQuat.setFromRotationMatrix(this.matrix);
    this.chaseQuat.multiply(this.rollQuat.setFromAxisAngle(this.zAxis, s.roll * 0.08));
  }
}
