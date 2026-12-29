import * as THREE from "three";
import type { Materials } from "./materials";
import { HW, Y } from "./spec";
import { box, mesh, tube, v3 } from "./geo";

export function createRoof(m: Materials) {
  const g = new THREE.Group();
  // Roof deck (also the saloon ceiling)
  g.add(box(9.6, 0.05, HW * 2 - 0.18, m.white, -0.6, Y.deck, 0));
  g.add(box(2.0, 0.05, HW * 2 - 0.12, m.interior, 4.7, Y.deck, 0));

  // Traction battery boxes
  for (const [x, len] of [
    [1.15, 1.5],
    [-0.55, 1.5],
    [-2.25, 1.5],
  ]) {
    g.add(box(len, 0.2, 1.7, m.white, x, Y.deck + 0.12, 0, 0.05));
    for (const z of [-0.45, 0.45]) g.add(box(len * 0.7, 0.025, 0.5, m.alloy, x, Y.deck + 0.232, z, 0.01));
    for (let i = 0; i < 6; i++)
      for (const s of [-1, 1]) g.add(box(0.1, 0.09, 0.012, m.matte, x - len * 0.35 + i * len * 0.14, Y.deck + 0.11, s * 0.855));
  }
  // Cooling fans
  for (let i = 0; i < 4; i++) {
    const ring = mesh(new THREE.TorusGeometry(0.14, 0.02, 8, 32), m.matte);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(2.15, Y.deck + 0.1, -0.55 + i * 0.37);
    ring.scale.setScalar(0.95);
    g.add(ring);
  }
  g.add(box(0.44, 0.07, 1.65, m.steelDark, 2.15, Y.deck + 0.055, 0, 0.02));

  // HVAC unit (blue), top of bus = 3.26 m
  g.add(box(1.75, 0.27, 1.85, m.blue, -4.15, Y.deck + 0.163, 0, 0.11));
  for (let i = 0; i < 7; i++) g.add(box(0.035, 0.012, 1.3, m.matte, -4.55 + i * 0.13, 3.254, 0));

  // Cable ducts
  for (const s of [-1, 1]) g.add(tube([v3(3.4, 3.0, s * 0.95), v3(0, 3.0, s * 0.98), v3(-3.3, 3.0, s * 0.95)], 0.03, m.matte, 8));
  return g;
}

export interface Pantograph {
  group: THREE.Group;
  set: (t: number) => void;
}

/** Roof-mounted half-pantograph used for ultra-fast charging. */
export function createPantograph(m: Materials): Pantograph {
  const g = new THREE.Group();
  const base = new THREE.Group();
  base.position.set(3.35, Y.deck + 0.06, 0);
  g.add(base);
  base.add(box(1.5, 0.05, 1.15, m.steelDark, 0.2, 0, 0, 0.01));
  // Insulators
  for (const x of [-0.4, 0.75])
    for (const z of [-0.48, 0.48]) {
      for (let i = 0; i < 3; i++) {
        const disc = mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 20), m.orange);
        disc.position.set(x, 0.035 + i * 0.028, z);
        base.add(disc);
      }
    }

  const L = 0.95;
  const lower = new THREE.Group();
  lower.position.set(-0.35, 0.12, 0);
  base.add(lower);
  for (const z of [-0.22, 0.22]) lower.add(tube([v3(0, 0, z * 1.5), v3(L, 0, z)], 0.024, m.orange, 2));
  lower.add(tube([v3(L, 0, -0.24), v3(L, 0, 0.24)], 0.028, m.chrome, 2));

  const upper = new THREE.Group();
  upper.position.set(L, 0, 0);
  lower.add(upper);
  for (const z of [-0.16, 0.16]) upper.add(tube([v3(0, 0.02, z), v3(L, 0.02, z * 0.5)], 0.019, m.chrome, 2));

  const head = new THREE.Group();
  head.position.set(L, 0.02, 0);
  upper.add(head);
  for (const x of [-0.14, 0.14]) {
    head.add(tube([v3(x, -0.04, -0.62), v3(x, 0.03, -0.48), v3(x, 0.03, 0.48), v3(x, -0.04, 0.62)], 0.018, m.copper, 32));
  }
  head.add(box(0.3, 0.025, 0.1, m.steelDark, 0, 0, 0));

  const set = (t: number) => {
    const a = 0.02 + t * 0.7;
    lower.rotation.z = a;
    upper.rotation.z = Math.PI - 2 * a - 0.02 * (1 - t);
    head.rotation.z = -(lower.rotation.z + upper.rotation.z);
  };
  set(0);
  return { group: g, set };
}

/** Ultra-fast charging mast shown while the pantograph is raised. */
export function createCharger(m: Materials) {
  const g = new THREE.Group();
  const x = 2.95;
  const pole = mesh(new THREE.CylinderGeometry(0.11, 0.14, 4.7, 24), m.alloy);
  pole.position.set(x, 2.35, -2.2);
  g.add(pole);
  g.add(box(0.34, 0.14, 2.6, m.matte, x, 4.64, -1.0, 0.05));
  g.add(box(1.1, 0.07, 1.3, m.steelDark, x, 4.53, 0, 0.02));
  for (const dx of [-0.16, 0.12]) g.add(box(0.07, 0.04, 1.2, m.copper, x + dx, 4.48, 0));
  g.add(box(0.45, 1.3, 0.4, m.blue, x, 0.65, -2.55, 0.06));
  g.add(box(0.3, 0.08, 0.02, m.drl, x, 1.1, -2.34));
  return g;
}
