// Vendored subset of character-hero/src/game/geometry.ts
import * as THREE from "three";

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Parametric grid surface. f(u,v) with u,v in [0,1]. Front face is du x dv. */
export function gridSurface(
  nu: number,
  nv: number,
  f: (u: number, v: number) => THREE.Vector3,
  opts: { closed?: boolean; flip?: boolean } = {},
) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = f(i / nu, j / nv);
      pos.push(p.x, p.y, p.z);
      uv.push(i / nu, j / nv);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const d = a + nu + 1;
      const c = d + 1;
      if (opts.flip) idx.push(a, d, b, b, d, c);
      else idx.push(a, b, d, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (opts.closed) {
    const n = g.getAttribute("normal") as THREE.BufferAttribute;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      const i0 = j * (nu + 1);
      const i1 = i0 + nu;
      a.fromBufferAttribute(n, i0).add(b.fromBufferAttribute(n, i1)).normalize();
      n.setXYZ(i0, a.x, a.y, a.z);
      n.setXYZ(i1, a.x, a.y, a.z);
    }
  }
  return g;
}

export function tube(points: THREE.Vector3[], radius: number | ((t: number) => number), seg = 16, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const rf = typeof radius === "number" ? () => radius : radius;
  const frames = curve.computeFrenetFrames(seg, false);
  return gridSurface(
    radial,
    seg,
    (u, v) => {
      const i = Math.round(v * seg);
      const a = u * Math.PI * 2;
      const r = rf(v);
      return curve
        .getPointAt(v)
        .addScaledVector(frames.normals[i], Math.cos(a) * r)
        .addScaledVector(frames.binormals[i], Math.sin(a) * r);
    },
    { closed: true },
  );
}
