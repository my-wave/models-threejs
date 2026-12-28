import * as THREE from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

export type V2 = [number, number];

export const shapeFrom = (points: V2[]) => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], cast = true) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

/** Corner-rounded polygon, handy for lamp and grille outlines. */
export function rounded(points: V2[], radius: number, steps = 4): V2[] {
  const out: V2[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector2(...points[i]);
    const a = new THREE.Vector2(...points[(i + n - 1) % n]);
    const b = new THREE.Vector2(...points[(i + 1) % n]);
    const r = Math.min(radius, a.distanceTo(p) * 0.45, b.distanceTo(p) * 0.45);
    const s = a.sub(p).setLength(r).add(p);
    const e = b.sub(p).setLength(r).add(p);
    const curve = new THREE.QuadraticBezierCurve(s, p, e);
    for (const q of curve.getPoints(steps)) out.push([q.x, q.y]);
  }
  return out;
}

export const circle = (cx: number, cy: number, rx: number, ry = rx, n = 32): V2[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });

/** Flip triangle winding in place if the faces point away from `dir`. */
function orient(geometry: THREE.BufferGeometry, dir: THREE.Vector3) {
  const pos = geometry.getAttribute("position");
  const index = geometry.getIndex()!;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const sum = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(pos, index.getX(i));
    b.fromBufferAttribute(pos, index.getX(i + 1));
    c.fromBufferAttribute(pos, index.getX(i + 2));
    sum.add(c.sub(b).cross(a.sub(b)));
  }
  if (sum.dot(dir) < 0) {
    for (let i = 0; i < index.count; i += 3) {
      const t = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, t);
    }
  }
}

/** Triangulate a 2D shape finely and wrap it onto a 3D surface via `map`. */
export function drapedShape(shape: THREE.Shape, map: (u: number, v: number) => THREE.Vector3, facing: THREE.Vector3, maxEdge = 0.07) {
  const flat = new THREE.ShapeGeometry(shape, 8);
  const tess = new TessellateModifier(maxEdge, 8).modify(flat);
  flat.dispose();
  tess.deleteAttribute("uv");
  tess.deleteAttribute("normal");
  const geometry = mergeVertices(tess, 1e-5);
  tess.dispose();
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const p = map(pos.getX(i), pos.getY(i));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  orient(geometry, facing);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Loft a surface through equally sized rows of points.
 * `materialFor(row, col)` assigns each quad to a material slot.
 */
export function loft(rows: THREE.Vector3[][], materialFor: (row: number, col: number) => number, slots: number, flip = false, crease = 38) {
  const cols = rows[0].length;
  const positions: number[] = [];
  for (const row of rows) for (const p of row) positions.push(p.x, p.y, p.z);
  const buckets: number[][] = Array.from({ length: slots }, () => []);
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      const bucket = buckets[materialFor(r, c)];
      if (flip) bucket.push(a, d, b, b, d, e);
      else bucket.push(a, b, d, b, e, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(buckets.flat());
  let start = 0;
  buckets.forEach((bucket, slot) => {
    if (bucket.length) geometry.addGroup(start, bucket.length, slot);
    start += bucket.length;
  });
  const result = toCreasedNormals(geometry, THREE.MathUtils.degToRad(crease));
  geometry.dispose();
  return result;
}

/** Planar cap closing a lofted end. Ring is [z, y]. */
export function cap(ring: V2[], x: number, facing: 1 | -1) {
  const clean = ring.filter((p, i) => i === 0 || Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]) > 1e-4);
  const faces = THREE.ShapeUtils.triangulateShape(clean.map(([z, y]) => new THREE.Vector2(z, y)), []);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(clean.flatMap(([z, y]) => [x, y, z]), 3));
  geometry.setIndex(faces.flat());
  orient(geometry, new THREE.Vector3(facing, 0, 0));
  geometry.computeVertexNormals();
  return geometry;
}

/** Extruded, bevelled prism from a 2D outline, centred on its depth. */
export function prism(points: V2[], depth: number, bevel = 0.01) {
  const geometry = new THREE.ExtrudeGeometry(shapeFrom(points), {
    depth: Math.max(depth - bevel * 2, 0.001), bevelEnabled: bevel > 0, bevelSize: bevel,
    bevelThickness: bevel, bevelSegments: 3, curveSegments: 12, bevelOffset: -bevel,
  });
  geometry.translate(0, 0, -(depth - bevel * 2) / 2);
  return geometry;
}

export function box(w: number, h: number, d: number, radius = 0.015) {
  const r = Math.min(radius, w * 0.45, h * 0.45, d * 0.45);
  return prism(rounded([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], r), d, r);
}

export function tube(points: THREE.Vector3[], radius: number, closed = false, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points, closed, "centripetal");
  return new THREE.TubeGeometry(curve, Math.max(12, points.length * 3), radius, radial, closed);
}
