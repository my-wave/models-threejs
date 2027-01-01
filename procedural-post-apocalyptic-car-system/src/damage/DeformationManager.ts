/**
 * CPU vertex displacement for crash damage. The displacement is a pure
 * function of the original position, so neighbouring panels (and the glass,
 * lamps and trim attached to them) deform together without opening seams.
 */
import * as THREE from 'three';
import type { BodyShell } from '../cars/BodyShell';
import type { CarInstanceConfig } from '../types';

/** Small deterministic PRNG (mulberry32). */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Dent {
  center: THREE.Vector3;
  radius: number;
  depth: number;
}

export class DeformationManager {
  private readonly dents: Dent[] = [];
  private readonly frontSide: number;
  private readonly rearSide: number;
  private readonly phase: number;
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly shell: BodyShell, private readonly config: CarInstanceConfig) {
    const rng = createRng(config.seed ^ 0x9e3779b9);
    this.frontSide = rng() < 0.5 ? -1 : 1;
    this.rearSide = rng() < 0.5 ? -1 : 1;
    this.phase = rng() * 10;

    const count = Math.round(config.dentIntensity * 9);
    for (let i = 0; i < count; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      const z = THREE.MathUtils.lerp(shell.tail + 0.3, shell.nose - 0.3, rng());
      this.dents.push({
        center: new THREE.Vector3(side * shell.sideX(z, 0.6), THREE.MathUtils.lerp(0.42, shell.belt(z), rng()), z),
        radius: 0.16 + rng() * 0.34,
        depth: (0.035 + rng() * 0.1) * config.dentIntensity,
      });
    }
  }

  private crumple(p: THREE.Vector3, k: number): number {
    return Math.sin(p.x * k + this.phase) * Math.sin(p.y * k * 1.31 + 1.7) * Math.sin(p.z * k * 0.83 + this.phase * 2);
  }

  /** Displaces `p` in place and returns the displacement length (metres). */
  apply(p: THREE.Vector3): number {
    const { shell, config } = this;
    const before = this.tmp.copy(p);
    const I = config.dentIntensity;
    const hw = shell.hw;

    for (const d of this.dents) {
      const dist = before.distanceTo(d.center);
      if (dist >= d.radius) continue;
      const f = (1 - (dist / d.radius) ** 2) ** 2;
      const wrinkle = 1 + 0.45 * this.crumple(before, 23);
      p.x -= Math.sign(d.center.x) * d.depth * f * wrinkle;
      p.y -= d.depth * f * 0.15;
    }

    const crash = (end: 'front' | 'rear') => {
      const dir = end === 'front' ? 1 : -1;
      const tip = end === 'front' ? shell.nose : -shell.tail;
      const side = end === 'front' ? this.frontSide : this.rearSide;
      const depth = (end === 'front' ? 0.52 : 0.42) * I;
      const start = tip - depth * 2.1;
      const along = before.z * dir;
      if (along <= start) return;
      const t = THREE.MathUtils.clamp((along - start) / (tip - start), 0, 1);
      const lateral = 0.35 + 0.65 * THREE.MathUtils.smoothstep(before.x * side, -hw, hw * 0.8);
      const push = depth * t * t * lateral;
      p.z -= dir * push * (1 + 0.3 * this.crumple(before, 11));
      p.y += this.crumple(before, 13) * 0.11 * t * I;
      p.x += this.crumple(before, 9) * 0.08 * t * I;
      // Buckled hood / boot lid folds upwards behind the impact
      if (before.y > shell.belt(before.z) - 0.04 && Math.abs(before.x) < hw * 0.85) {
        p.y += Math.sin(Math.PI * t) * 0.13 * I * lateral * (1 + 0.4 * this.crumple(before, 7));
      }
    };
    if (config.crashFront) crash('front');
    if (config.crashRear) crash('rear');

    if (config.roofCrush > 0) {
      const beltY = shell.belt(before.z);
      const above = before.y - beltY;
      if (above > 0) {
        const uneven = 0.65 + 0.35 * Math.sin(before.x * 2.6 + this.phase) * Math.cos(before.z * 2.1);
        p.y -= above * config.roofCrush * uneven * 0.62;
        p.x += this.crumple(before, 8) * 0.06 * config.roofCrush;
        p.z += this.crumple(before, 6) * 0.05 * config.roofCrush;
      }
    }
    return p.distanceTo(before);
  }
}

/** Run a geometry through warp + deformation, recording dent depth per vertex. */
export function deformGeometry(geo: THREE.BufferGeometry, shell: BodyShell, deform: DeformationManager): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const dent = geo.attributes.aDent as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    shell.warp(p);
    const d = deform.apply(p);
    pos.setXYZ(i, p.x, p.y, p.z);
    dent.setX(i, d);
  }
  pos.needsUpdate = true;
  dent.needsUpdate = true;
}
