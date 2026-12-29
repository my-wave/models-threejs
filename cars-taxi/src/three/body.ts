import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CarSpec, Pt, curve } from "./spec";

const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);
const SEG = 6;
const SIDE_SAMPLES = SEG * 5; // samples up to the shoulder edge

function spline(ctrl: Pt[], seg = SEG): Pt[] {
  const out: Pt[] = [];
  const at = (i: number) => ctrl[Math.max(0, Math.min(ctrl.length - 1, i))];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let j = 0; j < seg; j++) {
      const t = j / seg, t2 = t * t, t3 = t2 * t;
      const f = (k: 0 | 1) =>
        0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
          (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}

export function gridGeometry(rows: THREE.Vector3[][], uvs: Pt[][] | null, flip: boolean) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = rows[0].length;
  rows.forEach((r, i) => r.forEach((p, j) => {
    pos.push(p.x, p.y, p.z);
    uv.push(uvs ? uvs[i][j][0] : 0, uvs ? uvs[i][j][1] : 0);
  }));
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = (i + 1) * n + j, c = b + 1, d = a + 1;
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class BodySurface {
  readonly front: number;
  readonly rear: number;
  private top: (x: number) => number;
  private bot: (x: number) => number;
  private hw: (x: number) => number;
  private roofF: (x: number) => number;
  readonly cabinX: [number, number];
  private cache = new Map<number, Pt[]>();

  constructor(public spec: CarSpec) {
    this.front = spec.length / 2;
    this.rear = -spec.length / 2;
    this.top = curve(spec.top);
    this.bot = curve(spec.bottom);
    this.hw = curve(spec.halfWidth);
    this.roofF = curve(spec.roof);
    this.cabinX = [spec.roof[0][0], spec.roof[spec.roof.length - 1][0]];
  }

  topAt = (x: number) => this.top(x);
  widthAt = (x: number) => this.hw(x);

  private archY(x: number) {
    const R = this.spec.archRadius;
    for (const ax of [this.spec.frontAxle, this.spec.rearAxle]) {
      const d = x - ax;
      if (Math.abs(d) < R) return this.spec.wheelRadius + Math.sqrt(R * R - d * d);
    }
    return -1;
  }

  /** Painted half cross-section [z, y] from rocker to roof centre line. */
  section(x: number): Pt[] {
    const key = Math.round(x * 2000);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const w = this.hw(x), t = this.top(x), yb = this.bot(x), h = t - yb;
    const crown = 0.018 + 0.022 * smooth(0.8, 1.6, x);
    const pts = spline([
      [w * 0.955, yb], [w * 0.99, yb + h * 0.1], [w, yb + h * 0.42], [w * 0.987, yb + h * 0.72],
      [w * 0.958, t - h * 0.08], [w * 0.885, t + 0.004], [w * 0.5, t + crown * 0.78], [0, t + crown],
    ]);
    const arch = this.archY(x);
    if (arch > 0) for (let i = 0; i < pts.length; i++) pts[i] = [pts[i][0], Math.max(pts[i][1], arch + i * 0.0025)];
    this.cache.set(key, pts);
    return pts;
  }

  /** Half width of the body at (x, y); -1 when outside the section. */
  sideZ(x: number, y: number) {
    const s = this.section(x);
    if (y < s[0][1] - 1e-4 || y > s[s.length - 1][1]) return -1;
    for (let i = 0; i < s.length - 1; i++) {
      const [z0, y0] = s[i], [z1, y1] = s[i + 1];
      if (y >= Math.min(y0, y1) - 1e-4 && y <= Math.max(y0, y1))
        return Math.abs(y1 - y0) < 1e-5 ? Math.max(z0, z1) : z0 + ((z1 - z0) * (y - y0)) / (y1 - y0);
    }
    return s[0][0];
  }

  /** Plan-view bow: pulls the corners of the nose and tail back. */
  bow(x: number, z: number) {
    const n = z / (this.spec.width / 2);
    return x - this.spec.bowFront * n * n * smooth(this.front - 0.75, this.front, x) +
      this.spec.bowRear * n * n * smooth(this.rear + 0.7, this.rear, x);
  }

  private endX(y: number, z: number, dir: 1 | -1) {
    const end = dir === 1 ? this.front : this.rear;
    const inside = (x: number) => Math.abs(z) <= this.sideZ(x, y);
    if (inside(end)) return end;
    let out = end;
    for (let d = 0.03; d < 1.0; d += 0.03) {
      let x = end - dir * d;
      if (inside(x)) {
        for (let k = 0; k < 10; k++) {
          const mid = (x + out) / 2;
          if (inside(mid)) x = mid; else out = mid;
        }
        return x;
      }
      out = x;
    }
    return end - dir * 0.12;
  }

  onFront = (z: number, y: number, off = 0.006) => {
    const x = this.endX(y, z, 1) + off;
    return new THREE.Vector3(this.bow(x, z), y, z);
  };
  onRear = (z: number, y: number, off = 0.006) => {
    const x = this.endX(y, z, -1) - off;
    return new THREE.Vector3(this.bow(x, z), y, z);
  };
  onSide = (sign: number, x: number, y: number, off = 0.006) => {
    const s = this.section(x);
    const yy = THREE.MathUtils.clamp(y, s[0][1], s[s.length - 1][1]);
    const z = (Math.max(this.sideZ(x, yy), 0.05) + off) * sign;
    return new THREE.Vector3(this.bow(x, z), yy, z);
  };

  // ---------------------------------------------------------------- greenhouse
  cabinControl(x: number): Pt[] {
    const belt = this.top(x) - 0.012;
    const h = Math.max(this.roofF(x) - belt, 0.001);
    const wb = this.hw(x) * this.spec.cabinInset;
    const k = THREE.MathUtils.clamp(h / 0.42, 0, 1);
    const wr = wb + (this.spec.roofHalf - wb) * k;
    return [
      [wb, belt], [THREE.MathUtils.lerp(wb, wr, 0.48) + 0.012 * k, belt + h * 0.48], [wr + 0.008 * k, belt + h * 0.86],
      [wr - 0.055 * k, belt + h * 0.97], [wr * 0.55, belt + h + 0.012 * k], [0, belt + h + 0.02 * k],
    ];
  }

  cabinSection(x: number) {
    return spline(this.cabinControl(x), 8);
  }

  /** Spline parameter s (0 belt … 1 roof centre) at height y on the cabin side. */
  cabinS(x: number, y: number) {
    const c = this.cabinSection(x);
    const last = Math.floor(c.length * 0.45);
    for (let i = 0; i < last; i++)
      if (y <= c[i + 1][1])
        return (i + THREE.MathUtils.clamp((y - c[i][1]) / (c[i + 1][1] - c[i][1] || 1), 0, 1)) / (c.length - 1);
    return last / (c.length - 1);
  }

  onCabin(sign: number, x: number, s: number, off = 0) {
    const c = this.cabinSection(x);
    const f = THREE.MathUtils.clamp(s, 0, 1) * (c.length - 1);
    const i = Math.min(Math.floor(f), c.length - 2), t = f - i;
    const z = c[i][0] + (c[i + 1][0] - c[i][0]) * t;
    const y = c[i][1] + (c[i + 1][1] - c[i][1]) * t;
    const nz = c[i + 1][1] - c[i][1], ny = c[i][0] - c[i + 1][0];
    const l = Math.hypot(nz, ny) || 1;
    return new THREE.Vector3(x, y + (ny / l) * off, sign * (z + (nz / l) * off));
  }

  private stations(a: number, b: number, step: number, extra: number[] = []) {
    const xs: number[] = [...extra.filter((v) => v > a && v < b)];
    const n = Math.ceil((b - a) / step);
    for (let i = 0; i <= n; i++) xs.push(a + ((b - a) * i) / n);
    return xs.sort((p, q) => p - q);
  }

  /** Lofted lower body: painted shells (L/R), end caps and dark wheel-well liners. */
  buildLower(paint: [THREE.Material, THREE.Material], interior: THREE.Material, under: THREE.Material) {
    const g = new THREE.Group();
    const R = this.spec.archRadius;
    const extra = [this.spec.frontAxle, this.spec.rearAxle].flatMap((a) => [a - R - 0.001, a - R + 0.001, a - R + 0.008, a - R + 0.02, a + R - 0.02, a + R - 0.008, a + R - 0.001, a + R + 0.001]);
    for (let d = 0.004; d < 0.12; d *= 1.6) extra.push(this.front - d, this.rear + d);
    const xs = this.stations(this.rear, this.front, 0.022, extra);
    const U = (x: number) => (x - this.rear) / this.spec.length;
    const [cx0, cx1] = this.cabinX;

    ([-1, 1] as const).forEach((sign, si) => {
      const rows = xs.map((x) => this.section(x).map(([z, y]) => new THREE.Vector3(this.bow(x, z), y, z * sign)));
      const uvs = xs.map((x) => this.section(x).map(([, y], j): Pt => [U(x), j > SIDE_SAMPLES ? 0.999 : y / 1.3]));
      const geo = gridGeometry(rows, uvs, sign === -1);
      // area under the greenhouse becomes the dark cabin floor
      const idx = Array.from(geo.index!.array);
      const n = rows[0].length;
      const body: number[] = [], cabin: number[] = [];
      for (let k = 0; k < idx.length; k += 6) {
        const i = Math.floor(idx[k] / n), j = idx[k] % n;
        const inCab = j >= SIDE_SAMPLES + 1 && xs[i] > cx0 + 0.16 && xs[i] < cx1 - 0.1;
        (inCab ? cabin : body).push(...idx.slice(k, k + 6));
      }
      geo.setIndex([...body, ...cabin]);
      geo.addGroup(0, body.length, 0);
      geo.addGroup(body.length, cabin.length, 1);
      g.add(new THREE.Mesh(geo, [paint[si], interior]));

      // end caps
      for (const [x, dir] of [[this.front, 1], [this.rear, -1]] as const) {
        const s = this.section(x);
        const mid = (s[0][1] + s[s.length - 1][1]) / 2;
        const rings = 10;
        const capRows: THREE.Vector3[][] = [], capUv: Pt[][] = [];
        const outline: Pt[] = [...s, [0, s[0][1]]];
        outline.push(s[0]);
        for (let r = 0; r <= rings; r++) {
          const f = r / rings;
          capRows.push(outline.map(([z, y]) => {
            const zz = z * f, yy = mid + (y - mid) * f;
            return new THREE.Vector3(this.bow(x, zz), yy, zz * sign);
          }));
          capUv.push(outline.map(([, y]) => [U(x), (mid + (y - mid) * f) / 1.3]));
        }
        const cg = gridGeometry(capRows, capUv, false);
        orient(cg, new THREE.Vector3(dir, 0, 0));
        g.add(new THREE.Mesh(cg, paint[si]));
      }

      // underbody + wheel wells
      const uRows = xs.map((x) => {
        const s0 = this.section(x)[0];
        const w = this.hw(x), floor = this.bot(x), edge = s0[1];
        return ([[0, floor], [w * 0.56, floor], [w * 0.58, Math.max(edge - 0.005, floor)], [w * 0.955, edge]] as Pt[])
          .map(([z, y]) => new THREE.Vector3(this.bow(x, z), y, z * sign));
      });
      g.add(new THREE.Mesh(gridGeometry(uRows, null, sign === 1), under));
    });
    return g;
  }

  /** Greenhouse: paint shell with window cut-outs (alphaMap) over a physical glass shell. */
  buildCabin(paint: THREE.Material, glass: THREE.Material) {
    const g = new THREE.Group();
    const [x0, x1] = this.cabinX;
    const xs = this.stations(x0, x1, 0.022);
    for (const sign of [-1, 1] as const) {
      for (const [mat, off] of [[paint, 0], [glass, -0.006]] as const) {
        const rows = xs.map((x) => {
          const n = this.cabinSection(x).length - 1;
          return Array.from({ length: n + 1 }, (_, j) => this.onCabin(sign, x, j / n, off));
        });
        const uvs = rows.map((r, i) => r.map((_, j): Pt => [(xs[i] - x0) / (x1 - x0), j / (r.length - 1)]));
        const mesh = new THREE.Mesh(gridGeometry(rows, uvs, sign === -1), mat);
        if (mat === glass) mesh.userData.noShadow = true;
        g.add(mesh);
      }
    }
    return g;
  }
}

/** Flip triangle winding so the average normal points along `out`. */
export function orient(g: THREE.BufferGeometry, out: THREE.Vector3) {
  g.computeVertexNormals();
  const n = g.getAttribute("normal");
  let d = 0;
  for (let i = 0; i < n.count; i++) d += n.getX(i) * out.x + n.getY(i) * out.y + n.getZ(i) * out.z;
  if (d < 0) {
    const a = g.index!.array as Uint16Array;
    for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
    g.computeVertexNormals();
  }
  return g;
}

/** Triangulate a 2D Shape outline, subdivide it and wrap it onto a 3D surface. */
export function drape(
  outline: Pt[], map: (u: number, v: number) => THREE.Vector3, out: THREE.Vector3, mat: THREE.Material, holes: Pt[][] = [],
) {
  const toV = (p: Pt) => new THREE.Vector2(p[0], p[1]);
  const contour = outline.map(toV), hs = holes.map((h) => h.map(toV));
  const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
  const all = [...contour, ...hs.flat()];
  let tris = faces.map((f) => f.map((i) => all[i]));
  const longest = Math.max(...tris.map((t) => Math.max(t[0].distanceTo(t[1]), t[1].distanceTo(t[2]), t[2].distanceTo(t[0]))));
  const levels = THREE.MathUtils.clamp(Math.ceil(Math.log2(longest / 0.045)), 0, 5);
  for (let l = 0; l < levels; l++)
    tris = tris.flatMap(([a, b, c]) => {
      const ab = a.clone().add(b).multiplyScalar(0.5), bc = b.clone().add(c).multiplyScalar(0.5), ca = c.clone().add(a).multiplyScalar(0.5);
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
    });
  const pos: number[] = [];
  for (const t of tris) for (const p of t) { const v = map(p.x, p.y); pos.push(v.x, v.y, v.z); }
  const raw = new THREE.BufferGeometry();
  raw.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const geo = mergeVertices(raw, 1e-4);
  orient(geo, out);
  return new THREE.Mesh(geo, mat);
}

/** Tube that follows a 2D path mapped on a surface (trim strips, seals, chrome). */
export function trim(
  path: Pt[], map: (u: number, v: number) => THREE.Vector3, radius: number, mat: THREE.Material, closed = false,
) {
  const pts: THREE.Vector3[] = [];
  const n = closed ? path.length : path.length - 1;
  for (let i = 0; i < n; i++) {
    const a = path[i], b = path[(i + 1) % path.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.035));
    for (let j = 0; j < steps; j++) pts.push(map(a[0] + ((b[0] - a[0]) * j) / steps, a[1] + ((b[1] - a[1]) * j) / steps));
  }
  if (!closed) pts.push(map(path[path.length - 1][0], path[path.length - 1][1]));
  const c = new THREE.CatmullRomCurve3(pts, closed, "centripetal");
  return new THREE.Mesh(new THREE.TubeGeometry(c, pts.length * 2, radius, 8, closed), mat);
}

/** Mirror a right-half outline [z, y] into a full symmetric outline. */
export const symmetric = (half: Pt[]): Pt[] => [...half, ...half.slice().reverse().map(([z, y]): Pt => [-z, y])];
