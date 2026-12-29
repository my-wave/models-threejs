// src/physics/Ball.ts
import * as THREE from 'three';
import { createBaseballMaterial, createBasketballMaterial, createFeltMaterial } from '../shaders/Shaders';
import { PhysicsWorld, FIXED_DT, type BallSpec, type BallState, type Impact } from './PhysicsWorld';

export class Ball {
  readonly state: BallState = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), spin: new THREE.Vector3() };
  readonly mesh: THREE.Mesh;
  held = true;
  age = 0;
  floorBounces = 0;
  private restTime = 0;
  private pop = 1;
  private readonly materials = {
    tennis: createFeltMaterial(),
    basketball: createBasketballMaterial(),
    baseball: createBaseballMaterial(),
  };
  private readonly geometry = new THREE.SphereGeometry(1, 64, 48);
  private readonly axis = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();

  constructor(private readonly world: PhysicsWorld, public spec: BallSpec, scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(this.geometry, this.materials[spec.kind]);
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.configure(spec);
  }

  configure(spec: BallSpec): void {
    this.spec = spec;
    this.mesh.material = this.materials[spec.kind];
    this.hold();
  }

  hold(): void {
    this.held = true;
    this.age = 0;
    this.restTime = 0;
    this.floorBounces = 0;
    this.pop = 0.3;
    this.state.vel.set(0, 0, 0);
    this.state.spin.set(0, 0, 0);
    this.mesh.quaternion.setFromEuler(new THREE.Euler(0.5, 0.7, 0.2));
  }

  launch(velocity: THREE.Vector3, spin: THREE.Vector3): void {
    this.held = false;
    this.age = 0;
    this.restTime = 0;
    this.floorBounces = 0;
    this.state.vel.copy(velocity);
    this.state.spin.copy(spin);
  }

  fixedStep(onImpact: (i: Impact) => void): void {
    if (this.held) return;
    this.world.step(this.state, this.spec, FIXED_DT, (i) => {
      if (i.surface.name === 'floor') this.floorBounces++;
      onImpact(i);
    });
    this.age += FIXED_DT;
    const low = this.state.pos.y < this.spec.radius + 0.03;
    this.restTime = low && this.state.vel.length() < 0.7 ? this.restTime + FIXED_DT : 0;
  }

  /** True once the ball is no longer interesting and should return to the player's hands. */
  get dead(): boolean {
    return !this.held && (this.restTime > 0.35 || this.floorBounces >= 6 || this.age > 8);
  }

  update(dt: number): void {
    this.pop = Math.min(1, this.pop + dt * 5);
    this.mesh.scale.setScalar(this.spec.radius * this.pop);
    if (!this.held) {
      this.mesh.position.copy(this.state.pos);
      const w = this.state.spin.length();
      if (w > 1e-3) {
        this.q.setFromAxisAngle(this.axis.copy(this.state.spin).divideScalar(w), w * dt);
        this.mesh.quaternion.premultiply(this.q);
      }
    }
  }
}
