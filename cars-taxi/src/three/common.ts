import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BodySurface, drape, trim } from "./body";
import { createMaterials, carPaint, Mats } from "./materials";
import { CarSpec, Pt } from "./spec";
import { cabinTextures, liveryTexture, plateTexture } from "./textures";
import { buildWheel, WheelRig } from "./wheels";

export interface Car {
  spec: CarSpec;
  group: THREE.Group;
  wheels: WheelRig[];
  mats: Mats;
}

export interface Ctx {
  spec: CarSpec;
  body: BodySurface;
  m: Mats;
  g: THREE.Group;
  add: (...o: THREE.Object3D[]) => void;
}

export const SIDES = [-1, 1] as const;
const X = new THREE.Vector3(1, 0, 0);
export const FWD = X;
export const BACK = X.clone().negate();
export const outward = (sign: number) => new THREE.Vector3(0, 0, sign);

export const mirrorZ = (p: Pt[], s: number): Pt[] => p.map(([z, y]) => [z * s, y]);

export function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, r = 0.02) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), mat);
  mesh.position.set(x, y, z);
  return mesh;
}

export function tube(pts: THREE.Vector3[], r: number, mat: THREE.Material) {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 10, r, 8), mat);
}

/** Painted shell, glazing, underbody, wheels, interior, wipers. */
export function baseCar(spec: CarSpec): Ctx & { wheels: WheelRig[] } {
  const m = createMaterials();
  const body = new BodySurface(spec);
  const g = new THREE.Group();
  const add = (...o: THREE.Object3D[]) => void g.add(...o);
  const paint = SIDES.map((s) => carPaint({ map: liveryTexture(spec, s), side: THREE.DoubleSide })) as [
    THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial,
  ];
  add(body.buildLower(paint, m.interior, m.underbody));
  const ct = cabinTextures(body);
  add(body.buildCabin(carPaint({ map: ct.color, alphaMap: ct.alpha, alphaTest: 0.5, side: THREE.DoubleSide }), m.glass));

  const wheels = SIDES.flatMap((s) => [buildWheel(spec, m, s, true), buildWheel(spec, m, s, false)]);
  wheels.forEach((w) => add(w.root));

  const ctx = { spec, body, m, g, add };
  interior(ctx);
  // wipers, parked along the base of the windshield
  const cowl = spec.windshield[1];
  for (const [side, a, b] of [[-1, 0.62, 0.97], [1, 0.97, 0.66]] as const) {
    const pts = [0, 0.33, 0.66, 1].map((t) => body.onCabin(side, cowl - 0.035 - 0.03 * t, THREE.MathUtils.lerp(a, b, t), 0.012));
    add(tube(pts, 0.0065, m.plastic));
  }
  // wheel-arch lips
  for (const sign of SIDES)
    for (const ax of [spec.frontAxle, spec.rearAxle]) {
      const R = spec.archRadius;
      add(trim(archPath(ctx, ax, R + 0.004, spec.id === "camry" ? -0.2 : -0.3), (x, y) => body.onSide(sign, x, y, 0.001), 0.009, spec.id === "camry" ? m.yellow : m.plastic));
    }
  return { ...ctx, wheels };
}

export function archPath({ spec }: Ctx, ax: number, R: number, from = -0.3): Pt[] {
  const a0 = Math.asin(THREE.MathUtils.clamp(from, -1, 1));
  return Array.from({ length: 33 }, (_, i): Pt => {
    const a = a0 + ((Math.PI - 2 * a0) * i) / 32;
    return [ax + Math.cos(a) * R, spec.wheelRadius + Math.sin(a) * R];
  });
}

function interior({ spec, body, m, add }: Ctx) {
  const lift = spec.id === "coolray" ? 0.08 : 0;
  const seat = (x: number, z: number, w: number) => {
    const back = box(0.13, 0.56, w, m.seat, x, 0.9 + lift, z, 0.06);
    back.rotation.z = 0.2;
    add(back, box(0.09, 0.15, 0.24, m.seat, x - 0.085, 1.235 + lift, z, 0.04), box(0.45, 0.12, w, m.seat, x + 0.2, 0.62 + lift, z, 0.05));
  };
  seat(0.02, -0.37, 0.48);
  seat(0.02, 0.37, 0.48);
  seat(-0.82, -0.36, 0.55);
  seat(-0.82, 0.36, 0.55);
  const dashX = spec.windshield[1] - 0.24;
  const belt = body.topAt(dashX);
  add(box(0.3, 0.14, 1.45, m.interior, dashX, belt + 0.005, 0, 0.06));
  add(box(0.04, 0.1, 0.24, m.glossBlack, dashX - 0.17, belt + 0.07, 0.02));
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 10, 40), m.plastic);
  wheel.position.set(dashX - 0.27, belt + 0.03, -0.37);
  wheel.rotation.set(0, Math.PI / 2, 0);
  wheel.rotateX(-0.35);
  add(wheel);
  // driver (left-hand drive)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.3, 6, 16), m.blackPaint.clone());
  (torso.material as THREE.MeshPhysicalMaterial).setValues({ color: 0x2b3650, metalness: 0, clearcoat: 0, roughness: 0.9 });
  torso.position.set(0.12, 0.91 + lift, -0.37);
  torso.scale.z = 1.25;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), m.skin);
  head.position.set(0.16, 1.22 + lift, -0.37);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.106, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), m.interior);
  hair.position.copy(head.position).add(new THREE.Vector3(-0.012, 0.008, 0));
  hair.rotation.z = 0.4;
  add(torso, head, hair);
  // rear-view mirror
  add(box(0.03, 0.065, 0.19, m.glossBlack, 0.4, spec.id === "camry" ? 1.31 : 1.43, 0));
}

export function mirrors({ body, m, add }: Ctx, x: number, y: number, cap: THREE.Material) {
  for (const s of SIDES) {
    const z = body.widthAt(x) * 0.87;
    const shape = new THREE.Shape();
    shape.moveTo(-0.11, -0.055);
    shape.quadraticCurveTo(-0.13, 0.065, -0.05, 0.072);
    shape.quadraticCurveTo(0.1, 0.08, 0.12, 0.02);
    shape.quadraticCurveTo(0.13, -0.065, 0.02, -0.07);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelThickness: 0.045, bevelSize: 0.022, bevelSegments: 5, curveSegments: 16 });
    geo.translate(0, 0, -0.035);
    geo.rotateY(Math.PI / 2); // shape now spans z/y, thickness along x
    const shell = new THREE.Mesh(geo, cap);
    shell.position.set(x, y + 0.04, s * (z + 0.2));
    const glass = box(0.008, 0.095, 0.18, m.chrome, x - 0.083, y + 0.04, s * (z + 0.2), 0.003);
    const stalk = box(0.09, 0.04, 0.17, m.glossBlack, x, y - 0.012, s * (z + 0.06));
    const signal = box(0.012, 0.014, 0.14, m.amber, x + 0.083, y + 0.04, s * (z + 0.22), 0.005);
    add(shell, glass, stalk, signal);
  }
}

export function handles({ body, m, add }: Ctx, list: Pt[], mat: THREE.Material) {
  for (const s of SIDES)
    for (const [x, y] of list) {
      const p = body.onSide(s, x, y, 0.002);
      const recess = box(0.21, 0.07, 0.012, m.glossBlack, p.x, p.y, p.z - s * 0.004, 0.006);
      const h = box(0.17, 0.03, 0.035, mat, p.x, p.y + 0.004, p.z + s * 0.012, 0.014);
      add(recess, h);
    }
}

export function plate({ body, add, m }: Ctx, end: "front" | "rear", y: number, text: string, bg: string) {
  const front = end === "front";
  const p = front ? body.onFront(0, y, 0.022) : body.onRear(0, y, 0.022);
  const holder = box(0.016, 0.135, 0.54, m.glossBlack, p.x + (front ? -0.01 : 0.01), y, 0, 0.006);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.114), new THREE.MeshPhysicalMaterial({ map: plateTexture(text, bg), roughness: 0.4, clearcoat: 1 }));
  face.position.set(p.x, y, 0);
  face.rotation.y = front ? Math.PI / 2 : -Math.PI / 2;
  add(holder, face);
}

/** Draped emblem-like patch mirrored to both sides of the nose or tail. */
export function pair(ctx: Ctx, end: "front" | "rear", outline: Pt[], mat: THREE.Material, off = 0.008) {
  const map = end === "front" ? ctx.body.onFront : ctx.body.onRear;
  for (const s of SIDES)
    ctx.add(drape(mirrorZ(outline, s), (z, y) => map(z, y, off), end === "front" ? FWD : BACK, mat));
}

export function exhaust({ body, m, add }: Ctx, z: number, y: number, r: number) {
  const x = body.onRear(z, y, 0).x;
  const pipe = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(r * 0.72, -0.1), new THREE.Vector2(r * 0.74, 0.045), new THREE.Vector2(r * 0.9, 0.055), new THREE.Vector2(r, 0.04), new THREE.Vector2(r, -0.1)], 32),
    m.chrome,
  );
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(x, y, z);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(r * 0.74, 24), m.underbody);
  hole.rotation.y = -Math.PI / 2;
  hole.position.set(x - 0.01, y, z);
  add(pipe, hole);
}
