// src/water/WaterSurface.ts
import * as THREE from 'three';
import { DEFAULT_WAVES } from '../config/JetskiConfig';
import { WATER_FRAGMENT, WATER_VERTEX } from '../shaders';
import type { WaterSampler, WaveParams } from '../types';

const WAKE_COUNT = 48;
const GRID_SEGMENTS = 320;
const HALF_SIZE = 700;
const LINEAR_FRACTION = 0.08;

interface CompiledWave {
  dx: number;
  dz: number;
  amplitude: number;
  wavelength: number;
  k: number;
  steepness: number;
  speed: number;
}

/**
 * Gerstner ocean. The CPU queries and the vertex shader evaluate
 *   θ = k (D·p − c t),  P = (p.x + Σ Q A Dx cosθ, Σ A sinθ, p.z + Σ Q A Dz cosθ)
 * with k = 2π/λ [rad/m], so buoyancy matches what is drawn.
 */
export class WaterSurface implements WaterSampler {
  /** Renderable ocean mesh. */
  public readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  public readonly amplitudeSum: number;
  private readonly waves: CompiledWave[];
  private readonly wake: THREE.Vector4[];
  private wakeHead = 0;

  public constructor(sunDirection: THREE.Vector3, waves: readonly WaveParams[] = DEFAULT_WAVES) {
    if (waves.length !== 4) throw new Error('WaterSurface requires exactly 4 waves');
    this.waves = waves.map((w) => {
      const len = Math.hypot(w.direction[0], w.direction[1]) || 1;
      return {
        dx: w.direction[0] / len,
        dz: w.direction[1] / len,
        amplitude: w.amplitude,
        wavelength: w.wavelength,
        k: (2 * Math.PI) / w.wavelength,
        steepness: w.steepness,
        speed: w.speed,
      };
    });
    this.amplitudeSum = this.waves.reduce((s, w) => s + w.amplitude, 0);
    this.wake = Array.from({ length: WAKE_COUNT }, () => new THREE.Vector4(0, 0, 0, 0));

    const material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uCenter: { value: new THREE.Vector2() },
        uWaveA: { value: this.waves.map((w) => new THREE.Vector4(w.dx, w.dz, w.amplitude, w.wavelength)) },
        uWaveB: { value: this.waves.map((w) => new THREE.Vector2(w.steepness, w.speed)) },
        uSunDir: { value: sunDirection.clone().normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.9, 0.72) },
        uWake: { value: this.wake },
        uAmpSum: { value: this.amplitudeSum },
      },
    });
    this.mesh = new THREE.Mesh(WaterSurface.createGrid(), material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'ocean';
  }

  /** Grid with fine central cells that grow toward the horizon. */
  private static createGrid(): THREE.BufferGeometry {
    const n = GRID_SEGMENTS;
    const positions = new Float32Array((n + 1) * (n + 1) * 3);
    const indices = new Uint32Array(n * n * 6);
    const warp = (i: number): number => {
      const u = (i / n) * 2 - 1;
      return HALF_SIZE * (LINEAR_FRACTION * u + (1 - LINEAR_FRACTION) * u * u * u);
    };
    let p = 0;
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        positions[p++] = warp(i);
        positions[p++] = 0;
        positions[p++] = warp(j);
      }
    }
    let q = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        const b = a + n + 1;
        indices.set([a, b, a + 1, a + 1, b, b + 1], q);
        q += 6;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return geometry;
  }

  /**
   * Height [m] at world XZ. Gerstner displacement moves points horizontally, so the
   * source parameter p is recovered by fixed-point iteration: p ← x − Δxz(p).
   */
  public getHeight(x: number, z: number, t: number): number {
    let px = x;
    let pz = z;
    for (let it = 0; it < 4; it++) {
      let ox = 0;
      let oz = 0;
      for (const w of this.waves) {
        const c = Math.cos(w.k * (w.dx * px + w.dz * pz - w.speed * t)) * w.steepness * w.amplitude;
        ox += c * w.dx;
        oz += c * w.dz;
      }
      px = x - ox;
      pz = z - oz;
    }
    let y = 0;
    for (const w of this.waves) y += w.amplitude * Math.sin(w.k * (w.dx * px + w.dz * pz - w.speed * t));
    return y;
  }

  /** Analytic normal n = normalize(∂P/∂pz × ∂P/∂px) at world XZ. */
  public getNormal(x: number, z: number, t: number, out: THREE.Vector3): THREE.Vector3 {
    let px = x;
    let pz = z;
    for (let it = 0; it < 4; it++) {
      let ox = 0;
      let oz = 0;
      for (const w of this.waves) {
        const c = Math.cos(w.k * (w.dx * px + w.dz * pz - w.speed * t)) * w.steepness * w.amplitude;
        ox += c * w.dx;
        oz += c * w.dz;
      }
      px = x - ox;
      pz = z - oz;
    }
    let ax = 1;
    let ay = 0;
    let az = 0;
    let bx = 0;
    let by = 0;
    let bz = 1;
    for (const w of this.waves) {
      const theta = w.k * (w.dx * px + w.dz * pz - w.speed * t);
      const s = Math.sin(theta) * w.steepness * w.amplitude * w.k;
      const c = Math.cos(theta) * w.amplitude * w.k;
      ax -= s * w.dx * w.dx;
      ay += c * w.dx;
      az -= s * w.dx * w.dz;
      bx -= s * w.dx * w.dz;
      by += c * w.dz;
      bz -= s * w.dz * w.dz;
    }
    return out.set(by * az - bz * ay, bz * ax - bx * az, bx * ay - by * ax).normalize();
  }

  /** Add a foam patch to the wake trail. `time` must use the same clock as update(). */
  public addWake(x: number, z: number, time: number, strength: number): void {
    this.wake[this.wakeHead].set(x, z, time, strength);
    this.wakeHead = (this.wakeHead + 1) % WAKE_COUNT;
  }

  /** Advance the visuals to time `t` [s] and keep the grid centred near (x, z). */
  public update(t: number, x: number, z: number): void {
    const u = this.mesh.material.uniforms;
    u.uTime.value = t;
    const cell = (HALF_SIZE * LINEAR_FRACTION * 2) / GRID_SEGMENTS;
    (u.uCenter.value as THREE.Vector2).set(Math.round(x / cell) * cell, Math.round(z / cell) * cell);
  }

  /** Release GPU resources and detach from the scene. */
  public dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
