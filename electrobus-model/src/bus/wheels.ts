import * as THREE from "three";
import type { Materials } from "./materials";
import { SPEC } from "./spec";
import { mesh } from "./geo";

const R = SPEC.tyreRadius;
const RIM = SPEC.rimRadius;
const W = SPEC.tyreWidth;

/** Lathe profile (radius, axial) for a 275/70 R22.5 tyre with 4 circumferential grooves. */
function tyreGeometry() {
  const h = W / 2;
  const p: [number, number][] = [
    [RIM, -h * 0.8],
    [RIM + 0.02, -h * 0.9],
    [RIM + 0.07, -h * 1.0],
    [RIM + 0.13, -h * 0.99],
    [R - 0.035, -h * 0.93],
    [R - 0.008, -h * 0.83],
    [R, -h * 0.74],
  ];
  for (const g of [-0.5, -0.17, 0.17, 0.5]) {
    p.push([R, h * g - 0.011], [R - 0.016, h * g - 0.007], [R - 0.016, h * g + 0.007], [R, h * g + 0.011]);
  }
  const tail: [number, number][] = [
    [R, h * 0.74],
    [R - 0.008, h * 0.83],
    [R - 0.035, h * 0.93],
    [RIM + 0.13, h * 0.99],
    [RIM + 0.07, h * 1.0],
    [RIM + 0.02, h * 0.9],
    [RIM, h * 0.8],
  ];
  p.push(...tail);
  return new THREE.LatheGeometry(
    p.map(([r, y]) => new THREE.Vector2(r, y)),
    72,
  );
}

/**
 * One wheel assembly, axle along local Y (outer face = +Y). The returned group
 * is oriented so that it spins around its local Z after mounting.
 */
function wheelCore(m: Materials, kind: "front" | "rear", withFace: boolean) {
  const g = new THREE.Group();
  g.add(mesh(tyreGeometry(), m.rubber));

  // Shoulder sipes (tread blocks)
  const sipe = new THREE.BoxGeometry(0.014, 0.05, 0.012);
  const count = 56;
  const inst = new THREE.InstancedMesh(sipe, new THREE.MeshPhysicalMaterial({ color: 0x030303, roughness: 0.9, metalness: 0.1 }), count * 2);
  const d = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    for (const [k, side] of [-1, 1].entries()) {
      d.position.set(Math.sin(a) * (R - 0.005), side * W * 0.34, Math.cos(a) * (R - 0.005));
      d.rotation.set(0, a, 0);
      d.updateMatrix();
      inst.setMatrixAt(i * 2 + k, d.matrix);
    }
  }
  g.add(inst);

  // Sidewall ribs
  for (const s of [-1, 1]) {
    for (const rr of [RIM + 0.055, RIM + 0.14]) {
      const t = mesh(new THREE.TorusGeometry(rr, 0.004, 6, 72), m.rubber);
      t.rotation.x = Math.PI / 2;
      t.position.y = s * (W / 2 - 0.001);
      g.add(t);
    }
  }

  // Rim barrel
  const barrel = mesh(new THREE.CylinderGeometry(RIM, RIM, W * 0.82, 56, 1, true), m.steelDark);
  (barrel.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  g.add(barrel);

  if (!withFace) return g;

  // Dished wheel disc (front: convex hub, rear: deep dish)
  const front = kind === "front";
  const prof: [number, number][] = front
    ? [
        [0.001, 0.1],
        [0.075, 0.098],
        [0.085, 0.06],
        [0.13, 0.055],
        [0.19, 0.075],
        [0.245, 0.072],
        [0.262, 0.105],
        [0.282, 0.128],
        [RIM + 0.012, 0.118],
        [RIM, 0.1],
      ]
    : [
        [0.001, 0.07],
        [0.1, 0.068],
        [0.11, 0.0],
        [0.19, -0.005],
        [0.245, 0.04],
        [0.262, 0.095],
        [0.282, 0.128],
        [RIM + 0.012, 0.118],
        [RIM, 0.1],
      ];
  const disc = mesh(
    new THREE.LatheGeometry(
      [...prof].reverse().map(([r, y]) => new THREE.Vector2(r, y)),
      72,
    ),
    m.alloy,
  );
  g.add(disc);

  // Hand holes
  const holeR = front ? 0.215 : 0.215;
  const holeY = front ? 0.078 : 0.02;
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const hole = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 20), m.matte);
    hole.position.set(Math.cos(a) * holeR, holeY, Math.sin(a) * holeR);
    hole.rotation.set(0, 0, 0);
    g.add(hole);
    const ring = mesh(new THREE.TorusGeometry(0.037, 0.006, 8, 24), m.alloy);
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(hole.position).y += 0.003;
    g.add(ring);
  }

  // 10 wheel nuts
  const nutY = front ? 0.066 : 0.006;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const nut = mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.04, 6), m.chrome);
    nut.position.set(Math.cos(a) * 0.15, nutY + 0.012, Math.sin(a) * 0.15);
    g.add(nut);
  }

  const hubTop = front ? 0.098 : 0.068;
  const cap = mesh(new THREE.SphereGeometry(0.065, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m.chrome);
  cap.scale.y = 0.55;
  cap.position.y = hubTop;
  g.add(cap);
  const valve = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 8), m.matte);
  valve.position.set(0.268, 0.125, 0);
  g.add(valve);
  return g;
}

export interface Wheel {
  steer: THREE.Group;
  spin: THREE.Group;
}

export function createWheel(m: Materials, side: 1 | -1, kind: "front" | "rear"): Wheel {
  const steer = new THREE.Group();
  const spin = new THREE.Group();
  steer.add(spin);
  const orient = (o: THREE.Object3D) => (o.rotation.x = side > 0 ? Math.PI / 2 : -Math.PI / 2);

  const outer = wheelCore(m, kind, true);
  orient(outer);
  spin.add(outer);
  if (kind === "rear") {
    const inner = wheelCore(m, kind, false);
    orient(inner);
    inner.position.z = -side * (W + 0.04);
    spin.add(inner);
  }
  return { steer, spin };
}
