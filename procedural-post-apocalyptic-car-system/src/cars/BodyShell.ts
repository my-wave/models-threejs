/**
 * Analytic description of one car's outer skin. Every panel, pane, lamp and
 * trim strip samples this surface, so all parts line up exactly — including
 * after crash deformation, which is a pure function of position.
 */
import * as THREE from 'three';
import type { CarSpec } from '../types';
import { clamp, lerp, smooth } from './geometry';

/** Monotone cubic interpolation through sorted [x, y] knots. */
export function curve(knots: [number, number][]): (x: number) => number {
  const n = knots.length;
  const d = knots.slice(1).map(([x, y], i) => (y - knots[i][1]) / (x - knots[i][0]));
  const m = knots.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  });
  return (x: number) => {
    if (x <= knots[0][0]) return knots[0][1];
    if (x >= knots[n - 1][0]) return knots[n - 1][1];
    let i = 0;
    while (x > knots[i + 1][0]) i++;
    const h = knots[i + 1][0] - knots[i][0];
    const t = (x - knots[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * knots[i][1] + (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * knots[i + 1][1] + (t3 - t2) * h * m[i + 1]
    );
  };
}

// Cross-section of the flank: [height fraction sill→belt, width fraction]
const SECTION = curve([
  [0, 0.93], [0.1, 0.975], [0.33, 1.0], [0.6, 0.99], [0.69, 0.965], [0.75, 0.986], [0.9, 0.965], [1, 0.915],
]);

export class BodyShell {
  readonly nose: number;
  readonly tail: number;
  readonly hw: number;
  readonly axleF: number;
  readonly axleR: number;
  readonly sill: number;
  readonly archR: number;
  readonly roofY: number;
  readonly crown = 0.045;
  readonly cowlZ: number;
  readonly roofFrontZ: number;
  readonly roofRearZ: number;
  readonly rearBaseZ: number;
  /** Longitudinal door split lines. */
  readonly doorFrontZ: number;
  readonly doorMidZ: number;
  readonly doorRearZ: number;
  private readonly beltCurve: (z: number) => number;

  constructor(readonly spec: CarSpec) {
    const L = spec.length;
    this.nose = L / 2;
    this.tail = -L / 2;
    this.hw = spec.width / 2;
    this.axleF = this.nose - spec.frontOverhang;
    this.axleR = this.axleF - spec.wheelbase;
    this.sill = spec.clearance;
    this.archR = spec.wheelRadius + 0.062;
    this.roofY = spec.height - this.crown - (spec.roofRails ? 0.045 : 0);
    this.cowlZ = spec.cowlZ * L;
    this.roofFrontZ = spec.roofFrontZ * L;
    this.roofRearZ = spec.roofRearZ * L;
    this.rearBaseZ = spec.rearBaseZ * L;
    this.beltCurve = curve(spec.belt.map(([z, y]) => [z * L, y]));
    this.doorFrontZ = Math.min(this.cowlZ - 0.02, this.axleF - this.archR - 0.035);
    this.doorMidZ = spec.bPillarZ * L;
    this.doorRearZ = this.axleR + this.archR * 0.62;
  }

  belt(z: number): number {
    return this.beltCurve(z);
  }

  /** Plan-view half width with gentle taper and rounded corners. */
  halfWidth(z: number): number {
    const front = clamp((z - (this.nose - 1.3)) / 1.3, 0, 1);
    const rear = clamp((this.tail + 1.1 - z) / 1.1, 0, 1);
    let w = this.hw * (1 - 0.075 * front ** 2.4 - 0.065 * rear ** 2.4);
    const end = Math.min(this.nose - z, z - this.tail);
    const r = 0.2;
    if (end < r) {
      const s = 1 - Math.max(end, 0) / r;
      w -= 0.085 * (1 - Math.sqrt(1 - s * s * 0.96));
    }
    return w;
  }

  /** Lower edge of the skin: sill, bumper up-sweep and wheel-arch cut-outs. */
  bottom(z: number): number {
    let y = this.sill + 0.07 * smooth(this.nose - 0.4, this.nose, z) + 0.13 * smooth(this.tail + 0.5, this.tail, z);
    const R = this.spec.wheelRadius;
    for (const za of [this.axleF, this.axleR]) {
      const dz = z - za;
      if (Math.abs(dz) < this.archR) y = Math.max(y, R + Math.sqrt(this.archR ** 2 - dz * dz));
    }
    return Math.min(y, this.belt(z) - 0.04);
  }

  /** Half width of the flank at (z, y). */
  sideX(z: number, y: number): number {
    const t = clamp((y - this.sill) / (this.belt(z) - this.sill), 0, 1);
    let x = this.halfWidth(z) * SECTION(t);
    const R = this.spec.wheelRadius;
    for (const za of [this.axleF, this.axleR]) {
      const d = Math.hypot(z - za, y - R) - this.archR;
      if (d > -0.03 && d < 0.2) x += 0.024 * Math.exp(-(((d - 0.015) / 0.055) ** 2));
    }
    return x;
  }

  /** Z samples for flank panels, with extra stations at the arch ends. */
  zSamples(z0: number, z1: number, step = 0.055): number[] {
    const n = Math.max(2, Math.ceil((z1 - z0) / step));
    const zs = Array.from({ length: n + 1 }, (_, i) => lerp(z0, z1, i / n));
    for (const za of [this.axleF, this.axleR]) {
      for (const z of [za - this.archR - 0.004, za - this.archR + 0.004, za + this.archR - 0.004, za + this.archR + 0.004]) {
        if (z > z0 && z < z1) zs.push(z);
      }
    }
    zs.sort((a, b) => a - b);
    return zs.map((z) => (z - z0) / (z1 - z0));
  }

  // ─── Greenhouse ──────────────────────────────────────────────────────────

  /** Half width of the glasshouse at (z, height fraction v). */
  cabinX(z: number, v: number): number {
    const base = this.sideX(z, this.belt(z)) - 0.028;
    return lerp(base, this.spec.roofHalfWidth, v) + 0.03 * Math.sin(Math.PI * v);
  }

  /** A-pillar / windshield edge. */
  frontZ(v: number): number {
    return lerp(this.cowlZ, this.roofFrontZ, v) + 0.05 * Math.sin(Math.PI * v);
  }

  /** C/D-pillar / rear window edge. */
  rearZ(v: number): number {
    return lerp(this.rearBaseZ, this.roofRearZ, v) - (this.spec.bodyType === 'suv' ? 0.025 : 0.05) * Math.sin(Math.PI * v);
  }

  cabinY(z: number, v: number): number {
    return lerp(this.belt(z), this.roofY, v);
  }

  /**
   * Plan/profile rounding of nose and tail. Applied to every car-space vertex
   * so flat-built faces become raked, bowed bumpers.
   */
  warp(p: THREE.Vector3): void {
    const s = this.spec;
    const zone = 0.55;
    const across = (p.x / this.hw) ** 2;
    const front = clamp((p.z - (this.nose - zone)) / zone, 0, 1.1);
    if (front > 0) {
      const top = this.belt(this.nose);
      const rake = s.noseRake * smooth(0.52, top + 0.06, p.y) + 0.06 * smooth(0.42, this.sill, p.y);
      p.z -= front * front * (s.noseBow * across + rake);
    }
    const rear = clamp((this.tail + zone - p.z) / zone, 0, 1.1);
    if (rear > 0) {
      const top = this.belt(this.tail);
      const rake = s.tailRake * smooth(0.65, top + 0.08, p.y) + 0.07 * smooth(0.55, this.sill, p.y);
      p.z += rear * rear * (s.tailBow * across + rake);
    }
  }
}
