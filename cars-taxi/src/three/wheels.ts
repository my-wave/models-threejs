import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Mats } from "./materials";
import type { CarSpec, Pt } from "./spec";

const V2 = (r: number, y: number) => new THREE.Vector2(r, y);

/** Lathe around the axle: profile is [radius, axial offset] with +axial = outboard (+Z). */
function lathe(profile: Pt[], mat: THREE.Material, seg = 72) {
  const g = new THREE.LatheGeometry(profile.map(([r, a]) => V2(r, a)), seg);
  g.rotateX(Math.PI / 2);
  return new THREE.Mesh(g, mat);
}

function tire(spec: CarSpec, m: Mats) {
  const g = new THREE.Group();
  const R = spec.wheelRadius, r = spec.rimRadius, h = spec.tireWidth / 2;
  const p: Pt[] = [[r - 0.004, -h * 0.78], [r + 0.012, -h * 0.93], [r + 0.04, -h], [R - 0.05, -h * 1.02], [R - 0.02, -h * 0.92], [R - 0.004, -h * 0.76]];
  // four circumferential grooves
  for (const c of [-0.5, -0.17, 0.17, 0.5]) p.push([R, h * c - 0.008], [R - 0.009, h * c - 0.004], [R - 0.009, h * c + 0.004], [R, h * c + 0.008]);
  p.push([R - 0.004, h * 0.76], [R - 0.02, h * 0.92], [R - 0.05, h * 1.02], [r + 0.04, h], [r + 0.012, h * 0.93], [r - 0.004, h * 0.78]);
  g.add(lathe(p, m.rubber));
  // lateral sipes on both shoulders
  const sipe = new THREE.BoxGeometry(0.007, 0.0035, h * 0.42);
  const inst = new THREE.InstancedMesh(sipe, m.tread, 144);
  const o = new THREE.Object3D();
  for (let i = 0; i < 144; i++) {
    const side = i % 2 ? 1 : -1;
    const a = (Math.floor(i / 2) / 72) * Math.PI * 2 + (side > 0 ? 0.04 : 0);
    o.position.set(Math.cos(a) * (R - 0.003), Math.sin(a) * (R - 0.003), side * h * 0.7);
    o.rotation.set(0, side * 0.22, a + Math.PI / 2);
    o.updateMatrix();
    inst.setMatrixAt(i, o.matrix);
  }
  g.add(inst);
  // sidewall rings
  for (const rr of [r + 0.03, R - 0.045]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0028, 6, 72), m.rubber);
    t.position.z = h * 1.0;
    g.add(t);
  }
  return g;
}

function spokeShape(pts: Pt[], depth: number, mat: THREE.Material, angle: number, z: number) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.0035, bevelThickness: 0.004, bevelSegments: 2 });
  g.translate(0, 0, z);
  g.rotateZ(angle);
  return new THREE.Mesh(g, mat);
}

function rim(spec: CarSpec, m: Mats) {
  const g = new THREE.Group();
  const r = spec.rimRadius, h = spec.tireWidth / 2;
  const face = h * 0.66;
  g.add(lathe([[r - 0.03, -h * 0.75], [r - 0.012, -h * 0.72], [r - 0.022, -h * 0.2], [r - 0.024, face], [r - 0.012, h * 0.86], [r + 0.006, h * 0.9]], m.darkAlloy));
  g.add(lathe([[r - 0.02, face + 0.008], [r - 0.012, h * 0.93], [r + 0.008, h * 0.95], [r + 0.007, h * 0.82]], m.silver));
  const R1 = r - 0.022;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    if (spec.id === "camry") {
      // ten slim spokes in five pairs
      for (const s of [-1, 1])
        g.add(spokeShape([[0.045, s * 0.004], [R1, s * 0.022], [R1, s * 0.05], [0.05, s * 0.024]], 0.018, m.silver, a, face - 0.016));
    } else {
      // diamond-cut double spokes over gloss black
      for (const s of [-1, 1]) {
        g.add(spokeShape([[0.05, s * 0.006], [R1, s * 0.04], [R1, s * 0.063], [0.12, s * 0.032], [0.05, s * 0.026]], 0.018, m.silver, a, face - 0.014));
        g.add(spokeShape([[0.05, s * 0.0], [R1, s * 0.012], [R1, s * 0.04], [0.07, s * 0.012]], 0.012, m.glossBlack, a, face - 0.03));
      }
    }
  }
  g.add(lathe([[0.072, face - 0.03], [0.066, face + 0.006], [0.045, face + 0.016], [0.033, face + 0.012]], m.silver, 40));
  g.add(lathe([[0.034, face + 0.01], [0.028, face + 0.022], [0.001, face + 0.025]], spec.id === "camry" ? m.chrome : m.glossBlack, 32));
  const nut = new THREE.CylinderGeometry(0.009, 0.009, 0.018, 8);
  nut.rotateX(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2 + Math.PI / 5;
    const n = new THREE.Mesh(nut, m.chrome);
    n.position.set(Math.cos(a) * 0.054, Math.sin(a) * 0.054, face + 0.012);
    g.add(n);
  }
  return g;
}

export interface WheelRig {
  root: THREE.Group;
  spin: THREE.Group;
  side: number;
  front: boolean;
}

export function buildWheel(spec: CarSpec, m: Mats, side: -1 | 1, front: boolean): WheelRig {
  const root = new THREE.Group();
  const flip = new THREE.Group();
  if (side === -1) flip.rotation.y = Math.PI;
  const spin = new THREE.Group();
  spin.add(tire(spec, m), rim(spec, m));
  const h = spec.tireWidth / 2;
  const disc = lathe([[0.06, -0.01], [spec.rimRadius - 0.04, -0.01], [spec.rimRadius - 0.04, 0.012], [0.06, 0.012]], m.steel, 48);
  disc.position.z = -h * 0.1;
  spin.add(disc);
  // stationary caliper
  const cal = new THREE.TorusGeometry(spec.rimRadius - 0.062, 0.028, 8, 20, Math.PI * 0.34);
  const holes = mergeGeometries([cal])!;
  const caliper = new THREE.Mesh(holes, front ? m.darkAlloy : m.steel);
  caliper.rotation.z = (front === (side === 1) ? Math.PI * 0.82 : -Math.PI * 0.16);
  caliper.position.z = 0.018;
  flip.add(spin, caliper);
  root.add(flip);
  root.position.set(front ? spec.frontAxle : spec.rearAxle, spec.wheelRadius, side * (spec.track / 2));
  return { root, spin, side, front };
}
