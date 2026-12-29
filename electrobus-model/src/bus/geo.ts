import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { HW, XF, XR, Y } from "./spec";

export const NOSE_R = 0.3;
export const TAIL_R = 0.18;

/** Windscreen rake / roof-line tuck of the nose as a function of height. */
export const noseRake = (y: number) =>
  (y > 1.3 ? (y - 1.3) * 0.09 : 0) +
  (y > 2.75 ? (y - 2.75) ** 2 * 1.2 : 0) +
  (y < 0.6 ? (0.6 - y) * 0.15 : 0);

export const tailRake = (y: number) => (y > 1.6 ? (y - 1.6) * 0.04 : 0) + (y > 2.8 ? (y - 2.8) ** 2 * 1.4 : 0);

/** Front surface of the bus: x for a given (z, y). Rounded corners + slight bow. */
export function noseX(z: number, y: number): number {
  const az = Math.min(Math.abs(z), HW);
  const flat = HW - NOSE_R;
  let x = XF;
  if (az > flat) x = XF - NOSE_R + Math.sqrt(Math.max(0, NOSE_R ** 2 - (az - flat) ** 2));
  return x - 0.04 * (az / HW) ** 2 - noseRake(y);
}

export function tailX(z: number, y: number): number {
  const az = Math.min(Math.abs(z), HW);
  const flat = HW - TAIL_R;
  let x = XR;
  if (az > flat) x = XR + TAIL_R - Math.sqrt(Math.max(0, TAIL_R ** 2 - (az - flat) ** 2));
  return x + tailRake(y);
}

/** x where the flat side walls meet the nose / tail corner. */
export const sideFrontX = (y: number) => XF - NOSE_R - 0.04 - noseRake(y);
export const sideRearX = (y: number) => XR + TAIL_R + tailRake(y);

/** Generic parametric grid surface. */
export function gridGeometry(
  nu: number,
  nv: number,
  fn: (u: number, v: number) => THREE.Vector3,
  flip = false,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv);
      pos.push(p.x, p.y, p.z);
      uv.push(i / nu, j / nv);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Patch that conforms to the nose (end = 1) or tail (end = -1).
 * u runs left→right as seen from outside, so canvas textures read correctly.
 */
export function endPatch(
  end: 1 | -1,
  z0: number,
  z1: number,
  y0: number | ((z: number) => number),
  y1: number | ((z: number) => number),
  offset = 0,
): THREE.BufferGeometry {
  const lo = typeof y0 === "number" ? () => y0 : y0;
  const hi = typeof y1 === "number" ? () => y1 : y1;
  return gridGeometry(48, 16, (u, v) => {
    // Seen from the front, screen-right is -Z; from the rear it is +Z.
    const z = end === 1 ? z1 + (z0 - z1) * u : z0 + (z1 - z0) * u;
    const y = lo(z) + (hi(z) - lo(z)) * v;
    const x = end === 1 ? noseX(z, y) + offset : tailX(z, y) - offset;
    return new THREE.Vector3(x, y, z);
  });
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  return m;
}

export function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  radius = 0,
): THREE.Mesh {
  const g =
    radius > 0
      ? new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2.01, h / 2.01, d / 2.01))
      : new THREE.BoxGeometry(w, h, d);
  const m = mesh(g, mat);
  m.position.set(x, y, z);
  return m;
}

export function tube(points: THREE.Vector3[], radius: number, mat: THREE.Material, seg = 32): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.2);
  return mesh(new THREE.TubeGeometry(curve, seg, radius, 10, false), mat);
}

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function polyShape(pts: [number, number][]): THREE.Shape {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}

/** Thin side-wall slab from a side-profile Shape, placed flush with the outer face on side s. */
export function sideSlab(shape: THREE.Shape, s: 1 | -1, mat: THREE.Material, depth = 0.05, proud = 0): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 32 });
  const m = mesh(g, mat);
  m.position.z = s > 0 ? HW - depth + proud : -HW - proud;
  return m;
}

export { HW, XF, XR, Y };
