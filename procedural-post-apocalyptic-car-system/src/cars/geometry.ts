/**
 * Geometry helpers. Every geometry produced here is indexed and carries the
 * same attribute set (position, uv, aEdge, aDent) so any two can be merged
 * with BufferGeometryUtils.mergeGeometries().
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const lerp = THREE.MathUtils.lerp;
export const clamp = THREE.MathUtils.clamp;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Which borders of a parametric grid are real panel edges (shut-lines). */
export interface EdgeFlags { u0?: boolean; u1?: boolean; v0?: boolean; v1?: boolean }
export const ALL_EDGES: EdgeFlags = { u0: true, u1: true, v0: true, v1: true };

export function params(n: number): number[] {
  return Array.from({ length: n + 1 }, (_, i) => i / n);
}

/**
 * Parametric surface patch. `outward` fixes the triangle winding so that
 * computed normals always point out of the car. UVs are arc lengths in metres.
 */
export function grid(
  fn: (u: number, v: number) => THREE.Vector3,
  nu: number | number[],
  nv: number,
  outward: THREE.Vector3,
  edges: EdgeFlags = {},
): THREE.BufferGeometry {
  const us = typeof nu === 'number' ? params(Math.max(1, nu)) : nu;
  const vs = params(Math.max(1, nv));
  const cols = us.length;
  const rows = vs.length;
  const pts: THREE.Vector3[] = [];
  for (const v of vs) for (const u of us) pts.push(fn(u, v));

  const arcU = new Float32Array(cols * rows);
  const arcV = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 1; i < cols; i++) arcU[j * cols + i] = arcU[j * cols + i - 1] + pts[j * cols + i].distanceTo(pts[j * cols + i - 1]);
  for (let i = 0; i < cols; i++)
    for (let j = 1; j < rows; j++) arcV[j * cols + i] = arcV[(j - 1) * cols + i] + pts[j * cols + i].distanceTo(pts[(j - 1) * cols + i]);

  const position = new Float32Array(cols * rows * 3);
  const uv = new Float32Array(cols * rows * 2);
  const edge = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      pts[k].toArray(position, k * 3);
      uv[k * 2] = arcU[k];
      uv[k * 2 + 1] = arcV[k];
      let e = 1;
      if (edges.u0) e = Math.min(e, arcU[k]);
      if (edges.u1) e = Math.min(e, arcU[j * cols + cols - 1] - arcU[k]);
      if (edges.v0) e = Math.min(e, arcV[k]);
      if (edges.v1) e = Math.min(e, arcV[(rows - 1) * cols + i] - arcV[k]);
      edge[k] = e;
    }
  }

  const index: number[] = [];
  const normalSum = v3();
  const ab = v3();
  const ac = v3();
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
      ab.subVectors(pts[b], pts[a]);
      ac.subVectors(pts[c], pts[a]);
      normalSum.add(ab.cross(ac));
    }
  }
  if (normalSum.dot(outward) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  g.setAttribute('aDent', new THREE.BufferAttribute(new Float32Array(cols * rows), 1));
  g.setIndex(index);
  return g;
}

/** Bring any three.js primitive to the common attribute layout. */
export function prep(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const count = source.attributes.position.count;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', source.attributes.position.clone());
  g.setAttribute('uv', source.attributes.uv ? source.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  g.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
  g.setAttribute('aDent', new THREE.BufferAttribute(new Float32Array(count), 1));
  g.setIndex(source.index ? source.index.clone() : Array.from({ length: count }, (_, i) => i));
  source.dispose();
  return g;
}

export function box(
  w: number, h: number, d: number,
  x = 0, y = 0, z = 0,
  rx = 0, ry = 0, rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.applyMatrix4(new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), v3(1, 1, 1)));
  return prep(g);
}

/** Cylinder between two points. */
export function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, segments = 10): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(radius, radius, dir.length(), segments);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return prep(g);
}

export function roundedShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Bevelled, rounded slab (w × h, extruded `depth` along Z), centred. */
export function slab(w: number, h: number, depth: number, r: number, bevel = 0.012): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(roundedShape(w - bevel * 2, h - bevel * 2, Math.max(0.005, r)), {
    depth: Math.max(0.002, depth - bevel * 2),
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 5,
  });
  g.center();
  return prep(g);
}

/** Merge a list of compatible geometries into one and rebuild normals. */
export function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(list, false);
  if (!merged) throw new Error('mergeGeometries failed: incompatible attributes');
  list.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}
