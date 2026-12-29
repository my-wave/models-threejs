// src/effects/SprayEffect.ts
import * as THREE from 'three';
import { SPRAY_FRAGMENT, SPRAY_VERTEX } from '../shaders';
import type { WaterSampler } from '../types';

const COUNT = 1600;
const GRAVITY = 9.81;

/** Pooled ballistic water droplets. */
export class SprayEffect {
  public readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly position = new Float32Array(COUNT * 3);
  private readonly velocity = new Float32Array(COUNT * 3);
  private readonly life = new Float32Array(COUNT);
  private readonly maxLife = new Float32Array(COUNT);
  private readonly size = new Float32Array(COUNT);
  private readonly alpha = new Float32Array(COUNT);
  private readonly bufferSize = new THREE.Vector2();
  private head = 0;

  public constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      vertexShader: SPRAY_VERTEX,
      fragmentShader: SPRAY_FRAGMENT,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.onBeforeRender = (renderer, _scene, camera): void => {
      renderer.getDrawingBufferSize(this.bufferSize);
      material.uniforms.uScale.value = this.bufferSize.y * 0.5 * camera.projectionMatrix.elements[5];
    };
  }

  /** Emit one droplet with position [m], velocity [m/s], lifetime [s] and size [m]. */
  public spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    const i = this.head;
    this.head = (this.head + 1) % COUNT;
    this.position[i * 3] = x;
    this.position[i * 3 + 1] = y;
    this.position[i * 3 + 2] = z;
    this.velocity[i * 3] = vx;
    this.velocity[i * 3 + 1] = vy;
    this.velocity[i * 3 + 2] = vz;
    this.life[i] = this.maxLife[i] = life;
    this.size[i] = size;
  }

  public update(dt: number, water: WaterSampler, time: number): void {
    const drag = Math.exp(-0.9 * dt);
    for (let i = 0; i < COUNT; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      const o = i * 3;
      this.life[i] -= dt;
      this.velocity[o] *= drag;
      this.velocity[o + 1] = this.velocity[o + 1] * drag - GRAVITY * dt;
      this.velocity[o + 2] *= drag;
      this.position[o] += this.velocity[o] * dt;
      this.position[o + 1] += this.velocity[o + 1] * dt;
      this.position[o + 2] += this.velocity[o + 2] * dt;
      // Only falling droplets can re-enter the water.
      if (this.velocity[o + 1] < -1 && this.position[o + 1] < water.getHeight(this.position[o], this.position[o + 2], time)) {
        this.life[i] = 0;
      }
      this.alpha[i] = Math.max(0, this.life[i] / this.maxLife[i]) * 0.7;
      this.size[i] += dt * 0.12;
    }
    const attributes = this.points.geometry.attributes;
    attributes.position.needsUpdate = true;
    attributes.aSize.needsUpdate = true;
    attributes.aAlpha.needsUpdate = true;
  }

  public dispose(): void {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
