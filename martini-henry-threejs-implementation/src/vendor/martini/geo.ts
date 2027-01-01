import * as THREE from "three";

/* Modelling helpers. All units here are centimetres; build.ts converts to metres. */

export type P2 = [number, number];
const V2 = (p: P2) => new THREE.Vector2(p[0], p[1]);

/** Box-projected UVs for a uniform texel density (`tile` cm per texture repeat). */
export function boxUV(g: THREE.BufferGeometry, tile = 12) {
  const geo = g.index ? g.toNonIndexed() : g;
  if (geo !== g) {
    g.groups.forEach((gr) => geo.addGroup(gr.start, gr.count, gr.materialIndex));
  }
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      const [u, w] = ax > ay && ax > az ? [v.z, v.y] : ay > az ? [v.x, v.z] : [v.x, v.y];
      uv[(i + k) * 2] = u / tile;
      uv[(i + k) * 2 + 1] = w / tile;
    });
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Side profile (x,y) extruded across z0..z1 with a rounded bevel. Group 0 = flats, 1 = edges. */
export function extrude(
  pts: P2[],
  z0: number,
  z1: number,
  bevel = 0.12,
  holes: P2[][] = [],
) {
  const shape = new THREE.Shape(pts.map(V2));
  holes.forEach((h) => shape.holes.push(new THREE.Path(h.map(V2))));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, z1 - z0 - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 24,
  });
  g.translate(0, 0, z0 + bevel);
  return boxUV(g);
}

/** Surface of revolution around an axis parallel to X. profile = [x, radius][] */
export function latheX(profile: P2[], y = 0, z = 0, seg = 40) {
  // crease: split the profile so hard shoulders stay crisp
  const pts: THREE.Vector2[] = [];
  profile.forEach(([x, r], i) => {
    const v = new THREE.Vector2(r, x);
    pts.push(v);
    if (i > 0 && i < profile.length - 1) {
      const a = v.clone().sub(new THREE.Vector2(profile[i - 1][1], profile[i - 1][0])).normalize();
      const b = new THREE.Vector2(profile[i + 1][1], profile[i + 1][0]).sub(v).normalize();
      if (a.dot(b) < 0.85) pts.push(v.clone());
    }
  });
  const g = new THREE.LatheGeometry(pts, seg);
  g.rotateZ(-Math.PI / 2);
  g.translate(0, y, z);
  return boxUV(g);
}

export function cyl(
  r: number,
  len: number,
  axis: "x" | "y" | "z",
  at: [number, number, number],
  seg = 24,
) {
  const b = Math.min(0.08, r * 0.25, len * 0.25);
  const h = len / 2;
  const g = new THREE.LatheGeometry(
    [
      [0, -h],
      [r - b, -h],
      [r - b, -h],
      [r, -h + b],
      [r, -h + b],
      [r, h - b],
      [r, h - b],
      [r - b, h],
      [r - b, h],
      [0, h],
    ].map((p) => V2(p as P2)),
    seg,
  );
  if (axis === "x") g.rotateZ(-Math.PI / 2);
  if (axis === "z") g.rotateX(Math.PI / 2);
  g.translate(...at);
  return boxUV(g);
}

export function box(w: number, h: number, d: number, at: [number, number, number]) {
  const r = Math.min(w, h, d) * 0.18;
  return extrude(
    [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ],
    -d / 2,
    d / 2,
    r,
  ).translate(...at);
}

/** Loft closed cross-sections. ring(i) returns the same number of points each time,
 *  wound counter-clockwise when viewed from +X (so normals face outwards). */
export function loft(rings: THREE.Vector3[][], uTile = 24, capStart = true, capEnd = true) {
  const n = rings[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  rings.forEach((ring) => {
    for (let j = 0; j <= n; j++) {
      const p = ring[j % n];
      pos.push(p.x, p.y, p.z);
      uv.push(p.x / uTile, j / n);
    }
  });
  const W = n + 1;
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const a = i * W + j;
      const b = a + W;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const cap = (ring: THREE.Vector3[], flip: boolean) => {
    const base = pos.length / 3;
    const contour = ring.map((p) => new THREE.Vector2(p.z, p.y));
    ring.forEach((p) => {
      pos.push(p.x, p.y, p.z);
      uv.push(p.z / uTile, p.y / uTile);
    });
    THREE.ShapeUtils.triangulateShape(contour, []).forEach(([a, b, c]) => {
      const A = contour[a];
      const ccw =
        (contour[b].x - A.x) * (contour[c].y - A.y) - (contour[b].y - A.y) * (contour[c].x - A.x) > 0;
      // CCW in (z,y) faces -X
      const wantPlusX = !flip;
      if (ccw === wantPlusX) idx.push(base + a, base + c, base + b);
      else idx.push(base + a, base + b, base + c);
    });
  };
  if (capStart) cap(rings[0], true);
  if (capEnd) cap(rings[rings.length - 1], false);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Forged bar / band swept along a path in the XY plane with a rounded-rect section.
 *  size(t) -> [half width (z), half thickness (in plane)] */
export function sweep(
  path: P2[],
  size: (t: number) => P2,
  z = 0,
  closed = false,
  samples = 120,
) {
  const curve = new THREE.CatmullRomCurve3(
    path.map((p) => new THREE.Vector3(p[0], p[1], z)),
    closed,
    "centripetal",
  );
  const M = 20;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const p = curve.getPointAt(t);
    const d = curve.getTangentAt(t);
    const nx = -d.y;
    const ny = d.x;
    const [w, h] = size(t);
    for (let j = 0; j < M; j++) {
      const a = (j / M) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const u = Math.sign(ca) * Math.pow(Math.abs(ca), 0.5) * h;
      const v = Math.sign(sa) * Math.pow(Math.abs(sa), 0.5) * w;
      pos.push(p.x + nx * u, p.y + ny * u, z + v);
    }
  }
  for (let i = 0; i < samples; i++)
    for (let j = 0; j < M; j++) {
      const a = i * M + j;
      const b = i * M + ((j + 1) % M);
      idx.push(a, b, a + M, b, b + M, a + M);
    }
  if (!closed) {
    for (const [ring, flip] of [
      [0, true],
      [samples * M, false],
    ] as const) {
      for (let j = 1; j < M - 1; j++) {
        if (flip) idx.push(ring, ring + j + 1, ring + j);
        else idx.push(ring, ring + j, ring + j + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return boxUV(g);
}

/** Wire loop (sling swivels) in an arbitrary plane. */
export function wire(points: [number, number, number][], r: number, closed = true) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
    closed,
    "catmullrom",
    0.15,
  );
  return boxUV(new THREE.TubeGeometry(curve, 90, r, 10, closed));
}

/** Piecewise-linear interpolation over a station table sorted by first column. */
export function interp(table: number[][], x: number): number[] {
  if (x <= table[0][0]) return table[0];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const a = table[i - 1];
      const b = table[i];
      const t = (x - a[0]) / (b[0] - a[0]);
      return a.map((v, k) => v + (b[k] - v) * t);
    }
  }
  return table[table.length - 1];
}
