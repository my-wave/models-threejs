// src/Jetski.ts
import * as THREE from 'three';
import { JetskiCamera, type CameraContext } from './camera/JetskiCamera';
import { SprayEffect } from './effects/SprayEffect';
import { JetskiModel, MaterialKit } from './model/JetskiModel';
import { RiderModel } from './model/RiderModel';
import { JetskiPhysics } from './physics/JetskiPhysics';
import type { CameraMode, InputState, JetskiEvent, JetskiState } from './types';
import { WaterSurface } from './water/WaterSurface';

/** Construction options. */
export interface JetskiOptions {
  /** Shared ocean. When omitted the facade creates, adds and owns one. */
  water: WaterSurface;
  sunDirection: THREE.Vector3;
  /** Start position on the XZ plane [m]. */
  start: readonly [number, number];
  /** Start heading [rad]. */
  heading: number;
  /** Rider wears a neoprene hood. */
  hood: boolean;
  /** Rider wears gloves. */
  gloves: boolean;
}

/** Listener for pooled physics events; copy any data you keep. */
export type JetskiEventListener = (event: Readonly<JetskiEvent>) => void;

const rand = (a: number): number => (Math.random() - 0.5) * 2 * a;

/** Jet ski facade: model, rider, physics, effects and camera. The caller owns the frame loop. */
export class Jetski {
  private readonly options: JetskiOptions;
  private readonly water: WaterSurface;
  private readonly ownsWater: boolean;
  private readonly kit: MaterialKit;
  private readonly model: JetskiModel;
  private readonly rider: RiderModel;
  private readonly physics: JetskiPhysics;
  private readonly spray = new SprayEffect();
  private readonly listeners = new Set<JetskiEventListener>();
  private camera: JetskiCamera | null = null;
  private mode: CameraMode = 'chase';
  private renderTime = 0;
  private wakeTimer = 0;
  private displayTimer = 0;
  private sprayCarry = 0;
  private readonly point = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly cameraContext: CameraContext;

  public constructor(scene: THREE.Scene, options: Partial<JetskiOptions> = {}) {
    const sunDirection = options.sunDirection ?? new THREE.Vector3(0.5, 0.6, 0.35).normalize();
    this.ownsWater = !options.water;
    this.water = options.water ?? new WaterSurface(sunDirection);
    this.options = {
      water: this.water,
      sunDirection,
      start: options.start ?? [0, 0],
      heading: options.heading ?? 0,
      hood: options.hood ?? false,
      gloves: options.gloves ?? true,
    };
    if (this.ownsWater) scene.add(this.water.mesh);

    this.kit = new MaterialKit(sunDirection);
    this.model = new JetskiModel(this.kit);
    this.rider = new RiderModel(this.kit, { hood: this.options.hood, gloves: this.options.gloves });
    this.model.root.add(this.rider.root);
    this.physics = new JetskiPhysics(this.water);
    this.physics.reset(this.options.start[0], this.options.start[1], this.options.heading);
    this.physics.getInterpolated(1, this.model.root.position, this.model.root.quaternion);
    this.rider.update(this.model);
    scene.add(this.model.root, this.spray.points);

    this.cameraContext = {
      position: this.model.root.position,
      state: this.physics.state,
      eyeAnchor: this.rider.eyeAnchor,
      water: this.water,
      time: 0,
      orbitX: 0,
      orbitY: 0,
    };
  }

  public get root(): THREE.Object3D {
    return this.model.root;
  }

  public get state(): Readonly<JetskiState> {
    return this.physics.state;
  }

  public setCameraMode(mode: CameraMode): void {
    this.mode = mode;
    this.camera?.setMode(mode);
  }

  public getCameraMode(): CameraMode {
    return this.mode;
  }

  public attachCamera(camera: THREE.PerspectiveCamera): void {
    this.camera = new JetskiCamera(camera, this.mode);
  }

  /** Subscribe to slam, landing and spray events. Returns an unsubscribe function. */
  public onEvent(listener: JetskiEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Advance simulation and visuals.
   * @param dt frame time [s]
   */
  public update(dt: number, input: InputState): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    if (input.cameraToggle) this.setCameraMode(this.mode === 'pov' ? 'chase' : 'pov');
    if (input.reset) {
      const p = this.physics.state;
      this.physics.reset(p.position.x, p.position.z, p.heading);
    }
    const alpha = this.physics.advance(step, input);
    const state = this.physics.state;
    this.renderTime = this.physics.time - (1 - alpha) / 120;

    const root = this.model.root;
    this.physics.getInterpolated(alpha, root.position, root.quaternion);
    this.model.setSteering(state.nozzleAngle);
    this.model.setReverseBucket(state.reverseBucket);
    this.rider.setLean(state.riderLean);
    this.rider.setStance(state.riderSeated);
    this.rider.setTuck(input.leanIn);
    this.rider.update(this.model);

    this.displayTimer -= step;
    if (this.displayTimer <= 0) {
      this.displayTimer = 0.1;
      this.model.drawDisplay(state.telemetry.speedKmh, state.telemetry.rpm);
    }

    this.updateEffects(step);
    this.water.update(this.renderTime, root.position.x, root.position.z);

    if (this.camera) {
      root.updateMatrixWorld(true);
      const ctx = this.cameraContext;
      ctx.time = this.renderTime;
      ctx.orbitX = input.orbitX;
      ctx.orbitY = input.orbitY;
      this.camera.update(step, ctx);
      this.rider.setHeadVisible(this.camera.povAmount < 0.75);
    }
  }

  /** Release geometries, materials, textures and listeners, and leave the scene. */
  public dispose(): void {
    this.listeners.clear();
    this.model.root.removeFromParent();
    this.spray.dispose();
    this.kit.dispose();
    if (this.ownsWater) this.water.dispose();
    this.camera = null;
  }

  private updateEffects(dt: number): void {
    const s = this.physics.state;
    const tel = s.telemetry;
    const root = this.model.root;
    const v = s.velocity;
    this.dir.set(0, 0, 1).applyQuaternion(root.quaternion); // aft

    // Rooster tail from the jet and side sheets from the chines.
    const jet = s.airborne ? 0 : tel.throttle * (1 - s.reverseBucket);
    this.sprayCarry += dt * (tel.sprayIntensity * 420 + jet * 200);
    while (this.sprayCarry >= 1) {
      this.sprayCarry -= 1;
      if (Math.random() < 0.55) {
        this.point.set(rand(0.07), -0.05, 1.95).applyMatrix4(root.matrix.compose(root.position, root.quaternion, root.scale));
        const out = 3 + 6 * jet;
        this.spray.spawn(
          this.point.x, this.point.y, this.point.z,
          v.x * 0.45 + this.dir.x * out + rand(0.8), 1.2 + 3.6 * jet * Math.random(), v.z * 0.45 + this.dir.z * out + rand(0.8),
          0.5 + Math.random() * 0.6, 0.06 + Math.random() * 0.12,
        );
      } else if (tel.speedMs > 3) {
        const side = Math.random() < 0.5 ? -1 : 1;
        this.point.set(side * 0.56, -0.05, -0.55 + Math.random() * 1.1).applyMatrix4(root.matrix.compose(root.position, root.quaternion, root.scale));
        const push = 1.2 + Math.random() * 2.2;
        this.spray.spawn(
          this.point.x, this.point.y, this.point.z,
          v.x * 0.7 - this.dir.z * side * push, 0.6 + Math.random() * 2, v.z * 0.7 + this.dir.x * side * push,
          0.3 + Math.random() * 0.4, 0.04 + Math.random() * 0.08,
        );
      }
    }

    for (let i = 0; i < this.physics.eventCount; i++) {
      const event = this.physics.events[i];
      if (event.type !== 'spray') {
        const count = Math.round(40 + 180 * event.intensity);
        const z = event.type === 'slam' ? -1 : 0.3;
        for (let j = 0; j < count; j++) {
          this.point.set(rand(0.6), 0, z + rand(event.type === 'slam' ? 0.4 : 1.3))
            .applyMatrix4(root.matrix.compose(root.position, root.quaternion, root.scale));
          this.spray.spawn(
            this.point.x, this.point.y, this.point.z,
            v.x * 0.65 + rand(3), 1 + Math.random() * (2 + 3 * event.intensity), v.z * 0.65 + rand(3),
            0.4 + Math.random() * 0.7, 0.05 + Math.random() * 0.14,
          );
        }
      }
      for (const listener of this.listeners) listener(event);
    }
    this.spray.update(dt, this.water, this.renderTime);

    this.wakeTimer -= dt;
    if (this.wakeTimer <= 0 && tel.speedMs > 1.2 && !s.airborne) {
      this.wakeTimer = 0.11;
      this.point.set(0, 0, 1.7).applyQuaternion(root.quaternion).add(root.position);
      this.water.addWake(this.point.x, this.point.z, this.renderTime, Math.min(1, 0.25 + tel.speedMs / 14));
    }
  }
}
