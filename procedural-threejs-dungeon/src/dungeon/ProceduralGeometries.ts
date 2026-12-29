import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  COURSE_HEIGHT, MORTAR_GAP, PALETTE, Rng, STUB_COURSES, T, WALL_COURSES, WALL_HEIGHT, WALL_THICKNESS,
} from './DungeonConfig';
import type { SurfaceKind } from './ProceduralShaders';

const V3 = THREE.Vector3;
const M4 = THREE.Matrix4;

/* ------------------------------------------------------------------ */
/*  Part collector: merges thousands of parts into one mesh/material   */
/* ------------------------------------------------------------------ */

export interface PartOptions {
  color?: number | THREE.Color;
  /** local axis that wood grain follows */
  grain?: 'x' | 'y' | 'z';
  /** box-like part: enables edge wear / crevice darkening */
  edges?: boolean;
  /** cylindrical unwrap (for lathe parts) so grain follows the curve */
  cylindrical?: boolean;
  /** brightness jitter */
  vary?: number;
}

export class PartCollector {
  private parts = new Map<SurfaceKind, THREE.BufferGeometry[]>();
  readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  /** Takes ownership of `geometry`. */
  add(kind: SurfaceKind, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, opts: PartOptions = {}): void {
    let g = geometry;
    if (g.index) {
      g = g.toNonIndexed();
      geometry.dispose();
    }
    g.deleteAttribute('uv');
    g.clearGroups();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const n = pos.count;
    g.computeBoundingBox();
    const box = g.boundingBox!;
    const center = box.getCenter(new V3());
    const half = box.getSize(new V3()).multiplyScalar(0.5);
    const permute = (v: THREE.Vector3): [number, number, number] =>
      opts.grain === 'x' ? [v.y, v.x, v.z] : opts.grain === 'z' ? [v.x, v.z, v.y] : [v.x, v.y, v.z];

    const local = new Float32Array(n * 3);
    const halfArr = new Float32Array(n * 3);
    const color = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    const base = new THREE.Color(opts.color ?? 0xffffff);
    const vary = opts.vary ?? 0.12;
    base.multiplyScalar(1 + this.rng.range(-vary, vary));
    const s = this.rng.next();
    const h = opts.edges === false || opts.cylindrical ? [10, 10, 10] : permute(half);
    const p = new V3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      if (opts.cylindrical) {
        const r = Math.hypot(p.x, p.z);
        local.set([Math.atan2(p.x, p.z) * 0.27, p.y, r - 0.27], i * 3);
      } else {
        local.set(permute(p.sub(center)), i * 3);
      }
      halfArr.set(h, i * 3);
      color.set([base.r, base.g, base.b], i * 3);
      seed[i] = s;
    }
    g.setAttribute('aLocal', new THREE.BufferAttribute(local, 3));
    g.setAttribute('aHalf', new THREE.BufferAttribute(halfArr, 3));
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.applyMatrix4(matrix);
    let list = this.parts.get(kind);
    if (!list) this.parts.set(kind, (list = []));
    list.push(g);
  }

  build(materials: Record<SurfaceKind, THREE.Material>, name = 'parts'): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [kind, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, materials[kind]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

/** base * T(x,y,z) * R(rx,ry,rz) */
export function at(base: THREE.Matrix4, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 {
  const m = new M4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(1, 1, 1));
  return m.premultiply(base);
}

/* ------------------------------------------------------------------ */
/*  Primitive math                                                     */
/* ------------------------------------------------------------------ */

/** Convex box with chamfered edges and corners, optionally with irregular (hand-cut) corners. */
export function chamferBox(w: number, h: number, d: number, bevel: number, jitter = 0, rng?: Rng): THREE.BufferGeometry {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const b = Math.min(bevel, hx * 0.8, hy * 0.8, hz * 0.8);
  const corner: THREE.Vector3[][] = [];
  for (let i = 0; i < 8; i++) {
    const sx = i & 1 ? 1 : -1, sy = i & 2 ? 1 : -1, sz = i & 4 ? 1 : -1;
    const j = rng && jitter > 0 ? new V3(rng.range(-jitter, jitter), rng.range(-jitter, jitter), rng.range(-jitter, jitter)) : new V3();
    corner.push([
      new V3(sx * hx, sy * (hy - b), sz * (hz - b)).add(j),
      new V3(sx * (hx - b), sy * hy, sz * (hz - b)).add(j),
      new V3(sx * (hx - b), sy * (hy - b), sz * hz).add(j),
    ]);
  }
  const out: number[] = [];
  const e1 = new V3(), e2 = new V3(), nrm = new V3(), mid = new V3();
  const tri = (a: THREE.Vector3, p: THREE.Vector3, q: THREE.Vector3) => {
    nrm.crossVectors(e1.subVectors(p, a), e2.subVectors(q, a));
    mid.copy(a).add(p).add(q);
    const list = nrm.dot(mid) >= 0 ? [a, p, q] : [a, q, p];
    for (const v of list) out.push(v.x, v.y, v.z);
  };
  const quad = (a: THREE.Vector3, p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
    tri(a, p, q);
    tri(a, q, r);
  };
  const c = (x: number, y: number, z: number, axis: number) => corner[x + y * 2 + z * 4][axis];
  for (let s = 0; s < 2; s++) {
    quad(c(s, 0, 0, 0), c(s, 1, 0, 0), c(s, 1, 1, 0), c(s, 0, 1, 0));
    quad(c(0, s, 0, 1), c(1, s, 0, 1), c(1, s, 1, 1), c(0, s, 1, 1));
    quad(c(0, 0, s, 2), c(1, 0, s, 2), c(1, 1, s, 2), c(0, 1, s, 2));
  }
  for (let a = 0; a < 2; a++)
    for (let q = 0; q < 2; q++) {
      quad(c(0, a, q, 1), c(1, a, q, 1), c(1, a, q, 2), c(0, a, q, 2)); // x-parallel edges
      quad(c(a, 0, q, 0), c(a, 1, q, 0), c(a, 1, q, 2), c(a, 0, q, 2)); // y-parallel edges
      quad(c(a, q, 0, 0), c(a, q, 1, 0), c(a, q, 1, 1), c(a, q, 0, 1)); // z-parallel edges
    }
  for (let i = 0; i < 8; i++) tri(corner[i][0], corner[i][1], corner[i][2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

export function valueNoise(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const fx = f(x - ix), fy = f(y - iy), fz = f(z - iz);
  const l = THREE.MathUtils.lerp;
  const c = (a: number, b: number, d: number) => hash3(ix + a, iy + b, iz + d);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}

const box = (c: PartCollector, kind: SurfaceKind, m: THREE.Matrix4, w: number, h: number, d: number, opts: PartOptions = {}, bevel = 0.008) =>
  c.add(kind, chamferBox(w, h, d, bevel), m, opts);

const cyl = (c: PartCollector, kind: SurfaceKind, m: THREE.Matrix4, rTop: number, rBot: number, h: number, seg: number, opts: PartOptions = {}) =>
  c.add(kind, new THREE.CylinderGeometry(rTop, rBot, h, seg), m, { edges: false, ...opts });

const stud = (c: PartCollector, m: THREE.Matrix4, r = 0.016) =>
  c.add('iron', new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), m, { edges: false });

const torus = (c: PartCollector, m: THREE.Matrix4, r: number, tube: number, arc = Math.PI * 2) =>
  c.add('iron', new THREE.TorusGeometry(r, tube, 6, 20, arc), m, { edges: false });

/* ------------------------------------------------------------------ */
/*  Architecture: floor tile, wall module                              */
/* ------------------------------------------------------------------ */

export class TileBuilder {
  /** `m` is the tile centre at walking height. Slabs are bevelled, slightly irregular and offset. */
  static floor(c: PartCollector, m: THREE.Matrix4, color: number = PALETTE.floor): void {
    const rng = c.rng;
    const roll = rng.next();
    const rects: [number, number, number, number][] =
      roll < 0.68 ? [[0, 0, T, T]]
      : roll < 0.78 ? [[-T / 4, 0, T / 2, T], [T / 4, 0, T / 2, T]]
      : roll < 0.88 ? [[0, -T / 4, T, T / 2], [0, T / 4, T, T / 2]]
      : [[-T / 4, -T / 4, T / 2, T / 2], [T / 4, -T / 4, T / 2, T / 2], [-T / 4, T / 4, T / 2, T / 2], [T / 4, T / 4, T / 2, T / 2]];
    for (const [x, z, w, d] of rects) {
      const h = 0.09;
      c.add('floor', chamferBox(w - MORTAR_GAP, h, d - MORTAR_GAP, 0.012, 0.004, rng),
        at(m, x, -h / 2 + rng.range(-0.006, 0.003), z, 0, rng.range(-0.008, 0.008), rng.range(-0.008, 0.008)),
        { color, vary: 0.17 });
    }
  }

  /** Mortar bed + masonry body below a floor tile, down to `depth`. */
  static foundation(c: PartCollector, m: THREE.Matrix4, depth: number): void {
    box(c, 'stone', at(m, 0, -0.05 - (depth - 0.05) / 2, 0), T - 0.004, depth - 0.05, T - 0.004, { color: PALETTE.mortar, edges: false, vary: 0.03 }, 0.004);
  }
}

export interface WallModuleOptions {
  hasPrev: boolean;
  hasNext: boolean;
  /** randomly drop top-course stones for a ruined silhouette */
  ragged?: boolean;
  color?: number;
  courses?: number;
}

/**
 * 0.76 m wide masonry module. Local frame: x along wall, y up, +z faces the room.
 * Odd courses are offset by a quarter tile and straddle into the next module so
 * neighbouring modules interlock.
 */
export class WallModuleBuilder {
  static build(lower: PartCollector, upper: PartCollector, m: THREE.Matrix4, o: WallModuleOptions): void {
    const rng = lower.rng;
    const courses = o.courses ?? WALL_COURSES;
    const color = o.color ?? PALETTE.stone;
    for (let k = 0; k < courses; k++) {
      const target = k < STUB_COURSES ? lower : upper;
      const spans: [number, number][] = [];
      if (k % 2 === 0) {
        const j = rng.range(-0.06, 0.06);
        spans.push([-T / 2, j], [j, T / 2]);
      } else {
        spans.push([-T / 4, T / 4]);
        spans.push(o.hasNext ? [T / 4, (3 * T) / 4] : [T / 4, T / 2]);
        if (!o.hasPrev) spans.push([-T / 2, -T / 4]);
      }
      for (const [a, b] of spans) {
        if (o.ragged && k === courses - 1 && rng.next() < 0.28) continue;
        const w = b - a - MORTAR_GAP;
        const depth = WALL_THICKNESS * rng.range(0.94, 1.1);
        target.add('stone', chamferBox(w, COURSE_HEIGHT - MORTAR_GAP, depth, 0.016, 0.006, rng),
          at(m, (a + b) / 2, (k + 0.5) * COURSE_HEIGHT, rng.range(-0.006, 0.006)), { color, vary: 0.18 });
      }
    }
    // recessed mortar core
    const core = (col: PartCollector, y0: number, y1: number) =>
      box(col, 'stone', at(m, 0, (y0 + y1) / 2, 0), T, y1 - y0, WALL_THICKNESS * 0.68, { color: PALETTE.mortar, edges: false, vary: 0 }, 0.002);
    const stubH = Math.min(STUB_COURSES, courses) * COURSE_HEIGHT;
    core(lower, 0, stubH - 0.01);
    const top = (courses - (o.ragged ? 1 : 0)) * COURSE_HEIGHT - 0.012;
    if (top > stubH) core(upper, stubH - 0.01, top);
  }

  /** Square buttress column placed on a grid vertex. */
  static pilaster(lower: PartCollector, upper: PartCollector, m: THREE.Matrix4, height = WALL_HEIGHT + 0.05): void {
    const rng = lower.rng;
    const s = WALL_THICKNESS * 1.45;
    const n = Math.round(height / COURSE_HEIGHT);
    for (let k = 0; k < n; k++) {
      const target = k < STUB_COURSES ? lower : upper;
      const w = s * (k === 0 ? 1.18 : rng.range(0.94, 1.04));
      target.add('stone', chamferBox(w, height / n - MORTAR_GAP, w, 0.018, 0.005, rng), at(m, 0, (k + 0.5) * (height / n), 0), { color: PALETTE.stoneWarm });
    }
    box(upper, 'stone', at(m, 0, height + 0.035, 0), s * 1.25, 0.07, s * 1.25, { color: PALETTE.stoneWarm }, 0.018);
  }
}

/* ------------------------------------------------------------------ */
/*  Stairs                                                             */
/* ------------------------------------------------------------------ */

/** Subdivided rounded slab whose tread is worn into a shallow dish in the middle. */
function wornTread(w: number, h: number, d: number, radius: number, wear: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 16, 3, 8);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const p = new V3(), inner = new V3(), dir = new V3();
  const lim = new V3(w / 2 - radius, h / 2 - radius, d / 2 - radius);
  const min = lim.clone().negate();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    inner.copy(p).clamp(min, lim);
    dir.copy(p).sub(inner).normalize();
    p.copy(inner).addScaledVector(dir, radius);
    if (p.y > 0) {
      const lateral = Math.exp(-Math.pow(p.x / (Math.min(w, 1.1) * 0.22), 2));
      const front = THREE.MathUtils.smoothstep(p.z, -d * 0.4, d * 0.5);
      p.y -= wear * lateral * (0.45 + 0.55 * front);
      p.y -= valueNoise(p.x * 23, 0.5, p.z * 23) * 0.004;
    }
    pos.setXYZ(i, p.x, p.y, p.z);
    nor.setXYZ(i, dir.x, dir.y, dir.z);
  }
  return g;
}

export interface StairOptions {
  widthTiles: number;
  runTiles: number;
  rise: number;
  steps: number;
}

export class StairBuilder {
  /** `m` = footprint centre at the lower floor. The flight climbs toward local -z. */
  static build(c: PartCollector, m: THREE.Matrix4, o: StairOptions): void {
    const rng = c.rng;
    const W = o.widthTiles * T, L = o.runTiles * T;
    const riser = o.rise / o.steps, going = L / o.steps;
    const cap = 0.052, nose = 0.022;
    for (let i = 0; i < o.steps; i++) {
      const top = (i + 1) * riser;
      const zFront = L / 2 - i * going;
      const bodyH = top - cap;
      const blocks = o.widthTiles * 2;
      let x = -W / 2;
      for (let b = 0; b < blocks; b++) {
        const w = b === blocks - 1 ? W / 2 - x : (W / blocks) * rng.range(0.85, 1.15);
        c.add('stone', chamferBox(w - MORTAR_GAP, bodyH, going - 0.004, 0.009, 0.003, rng),
          at(m, x + w / 2, bodyH / 2, zFront - going / 2 - nose / 2), { color: PALETTE.stoneCool });
        x += w;
      }
      const slabs = o.widthTiles > 1 ? o.widthTiles : 1;
      const sw = W / slabs;
      for (let s = 0; s < slabs; s++) {
        const cx = -W / 2 + sw * (s + 0.5);
        const g = wornTread(sw - MORTAR_GAP, cap, going + nose, 0.016, 0);
        // wear is computed across the whole flight width so the dish is central
        const pos = g.getAttribute('position') as THREE.BufferAttribute;
        for (let v = 0; v < pos.count; v++) {
          if (pos.getY(v) <= 0) continue;
          const gx = pos.getX(v) + cx;
          const lat = Math.exp(-Math.pow(gx / (W * 0.2), 2));
          const front = THREE.MathUtils.smoothstep(pos.getZ(v), -going * 0.5, going * 0.5);
          pos.setY(v, pos.getY(v) - 0.022 * lat * (0.4 + 0.6 * front));
        }
        g.computeVertexNormals();
        c.add('floor', g, at(m, cx, top - cap / 2, zFront - (going + nose) / 2 + nose / 2), { color: PALETTE.floor });
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Arches                                                             */
/* ------------------------------------------------------------------ */

export interface ArchOptions {
  /** clear span in metres */
  span: number;
  spring: number;
  style: 'roman' | 'gothic';
  depth: number;
  ring: number;
  piers?: boolean;
  pierWidth?: number;
  color?: number;
}

function sectorGeometry(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1);
  s.absarc(cx, cy, r1, a0, a1, false);
  s.lineTo(cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0);
  s.absarc(cx, cy, r0, a1, a0, true);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 0.02, bevelEnabled: true, bevelSize: 0.009, bevelOffset: -0.009, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 5 });
  g.translate(0, 0, -(depth - 0.02) / 2);
  return g;
}

export class ArchBuilder {
  /** Arch in the local XY plane, centred on x = 0, standing on y = 0. Returns the apex height. */
  static build(c: PartCollector, m: THREE.Matrix4, o: ArchOptions): number {
    const { span, spring, style, depth, ring } = o;
    const color = o.color ?? PALETTE.stoneWarm;
    const half = span / 2;
    const R = style === 'roman' ? half : span * 0.82;
    const arcs: { cx: number; a0: number; a1: number }[] = [];
    if (style === 'roman') arcs.push({ cx: 0, a0: 0, a1: Math.PI });
    else {
      const cx = R - half;
      const apexAngle = Math.acos(-cx / R);
      arcs.push({ cx, a0: apexAngle, a1: Math.PI }, { cx: -cx, a0: 0, a1: Math.PI - apexAngle });
    }
    for (const arc of arcs) {
      const sweep = arc.a1 - arc.a0;
      let n = Math.max(3, Math.round((sweep * (R + ring / 2)) / 0.19));
      if (style === 'roman' && n % 2 === 0) n += 1; // odd count -> keystone
      for (let i = 0; i < n; i++) {
        const g0 = arc.a0 + (sweep * i) / n + 0.006 / R;
        const g1 = arc.a0 + (sweep * (i + 1)) / n - 0.006 / R;
        const key = style === 'roman' && i === (n - 1) / 2;
        c.add('stone', sectorGeometry(arc.cx, spring, R, R + ring * (key ? 1.25 : 1), g0, g1, depth * (key ? 1.15 : 1)), m, { color, edges: false, vary: 0.16 });
      }
    }
    if (style === 'gothic') {
      // apex keystone closes the V left where the two extradoses meet
      const cx = R - half;
      const a = Math.acos(-cx / R);
      const R1 = R + ring;
      const s = new THREE.Shape();
      s.moveTo(0, spring + Math.sin(a) * R - 0.004);
      s.lineTo(-cx - Math.cos(a) * R1, spring + Math.sin(a) * R1);
      s.lineTo(0, spring + Math.sqrt(R1 * R1 - cx * cx) + 0.035);
      s.lineTo(cx + Math.cos(a) * R1, spring + Math.sin(a) * R1);
      const key = new THREE.ExtrudeGeometry(s, { depth: depth * 1.08, bevelEnabled: false });
      key.translate(0, 0, -depth * 0.54);
      c.add('stone', key, m, { color, edges: false });
    }
    if (o.piers) {
      const pw = o.pierWidth ?? ring;
      const n = Math.max(1, Math.round(spring / COURSE_HEIGHT));
      for (const s of [-1, 1]) {
        for (let k = 0; k < n; k++) {
          c.add('stone', chamferBox(pw, spring / n - MORTAR_GAP, depth, 0.014, 0.004, c.rng), at(m, s * (half + pw / 2), (k + 0.5) * (spring / n), 0), { color });
        }
        box(c, 'stone', at(m, s * (half + pw / 2), spring - 0.025, 0), pw * 1.3, 0.055, depth * 1.22, { color }, 0.014);
      }
    }
    return style === 'roman' ? spring + R : spring + Math.sqrt(R * R - (R - half) * (R - half));
  }

  /** Coursed masonry filling the spandrels above a round arch up to `top`. */
  static fillAbove(c: PartCollector, m: THREE.Matrix4, width: number, outer: number, spring: number, top: number): void {
    const rng = c.rng;
    const n = Math.round((top - spring) / COURSE_HEIGHT);
    const h = (top - spring) / n;
    for (let k = 0; k < n; k++) {
      const dy = k * h + h * 0.45;
      const ex = dy < outer ? Math.sqrt(outer * outer - dy * dy) : 0;
      const spans: [number, number][] = ex > 0 ? [[-width / 2, -ex], [ex, width / 2]] : [[-width / 2, width / 2]];
      for (const [a, b] of spans) {
        let x = a;
        while (b - x > 0.03) {
          let w = rng.range(0.22, 0.42);
          if (b - x - w < 0.12) w = b - x;
          c.add('stone', chamferBox(w - MORTAR_GAP, h - MORTAR_GAP, WALL_THICKNESS, 0.014, 0.005, rng), at(m, x + w / 2, spring + (k + 0.5) * h, 0), { color: PALETTE.stone, vary: 0.17 });
          x += w;
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Door                                                               */
/* ------------------------------------------------------------------ */

export interface DoorLeaf {
  collector: PartCollector;
  hinge: THREE.Vector3; // local to door frame
  swing: number; // +1 / -1
}

const JAMB = 0.1;

export class DoorBuilder {
  /** Stone frame into `frame`, returns separately animatable wooden leaves. */
  static build(frame: PartCollector, m: THREE.Matrix4, widthTiles: 1 | 2): DoorLeaf[] {
    const total = widthTiles * T;
    const clear = total - JAMB * 2;
    const r = clear / 2;
    const spring = widthTiles === 1 ? 1.45 : 1.18;
    ArchBuilder.build(frame, m, { span: clear, spring, style: 'roman', depth: WALL_THICKNESS * 1.35, ring: JAMB, piers: true, pierWidth: JAMB });
    ArchBuilder.fillAbove(frame, m, total, r + JAMB, spring, WALL_HEIGHT);
    box(frame, 'stone', at(m, 0, 0.012, 0), clear, 0.045, WALL_THICKNESS * 1.5, { color: PALETTE.stoneCool }, 0.012);

    const leaves: DoorLeaf[] = [];
    const sides = widthTiles === 1 ? [-1] : [-1, 1];
    const leafW = widthTiles === 1 ? clear : clear / 2;
    for (const side of sides) {
      const c = new PartCollector(frame.rng);
      const hingeX = side * r;
      const dirX = -side; // from hinge toward the latch edge
      const count = Math.max(4, Math.round(leafW / 0.13));
      const pw = leafW / count;
      const topAt = (x: number) => spring + Math.sqrt(Math.max(0, (r - 0.012) ** 2 - Math.min(x * x, (r - 0.012) ** 2)));
      for (let i = 0; i < count; i++) {
        // x in door-centre coordinates
        const xa = hingeX + dirX * (i * pw), xb = hingeX + dirX * ((i + 1) * pw);
        const x0 = Math.max(Math.min(xa, xb) + 0.004, -r + 0.012), x1 = Math.min(Math.max(xa, xb) - 0.004, r - 0.012);
        const shape = new THREE.Shape();
        shape.moveTo(x0 - hingeX, 0.045);
        shape.lineTo(x1 - hingeX, 0.045);
        for (let s = 0; s <= 6; s++) {
          const x = x1 + ((x0 - x1) * s) / 6;
          shape.lineTo(x - hingeX, topAt(x));
        }
        const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.006, bevelOffset: -0.006, bevelThickness: 0.006, bevelSegments: 1 });
        g.translate(0, 0, -0.025);
        c.add('wood', g, new M4(), { grain: 'y', color: PALETTE.wood, vary: 0.2 });
      }
      const centre = (dirX * leafW) / 2;
      for (const face of [-1, 1]) {
        const z = face * 0.034;
        for (const y of [0.3, 0.82, spring - 0.04]) {
          box(c, 'iron', at(new M4(), centre, y, z), leafW - 0.015, 0.07, 0.012, {}, 0.004);
          // tapered strap-hinge tip
          box(c, 'iron', at(new M4(), dirX * (leafW - 0.06), y, z, 0, 0, Math.PI / 4), 0.062, 0.062, 0.012, {}, 0.003);
          const studs = Math.max(3, Math.round(leafW / 0.11));
          for (let s = 0; s < studs; s++) {
            stud(c, at(new M4(), dirX * (0.05 + (s * (leafW - 0.1)) / (studs - 1)), y, face * 0.04, 0, (face * Math.PI) / 2));
          }
        }
        // ring handle
        const hx = dirX * (leafW - 0.11);
        cyl(c, 'iron', at(new M4(), hx, 1.02, face * 0.04, 0, Math.PI / 2), 0.04, 0.045, 0.022, 10);
        stud(c, at(new M4(), hx, 1.02, face * 0.05, 0, (face * Math.PI) / 2), 0.022);
        torus(c, at(new M4(), hx, 0.955, face * 0.062), 0.062, 0.009);
      }
      for (const y of [0.3, 0.82, spring - 0.04]) cyl(c, 'iron', at(new M4(), 0, y, 0), 0.022, 0.022, 0.12, 10);
      leaves.push({ collector: c, hinge: new V3(hingeX, 0, 0), swing: -side });
    }
    return leaves;
  }
}

/* ------------------------------------------------------------------ */
/*  Barrel                                                             */
/* ------------------------------------------------------------------ */

export class BarrelBuilder {
  static build(c: PartCollector, m: THREE.Matrix4, scale = 1): void {
    const H = T * scale, rMid = 0.29 * scale, rEnd = 0.232 * scale, th = 0.028 * scale;
    const radius = (y: number) => rEnd + (rMid - rEnd) * (1 - Math.pow((y - H / 2) / (H / 2), 2));
    const STAVES = 18, SEG = 10;
    for (let i = 0; i < STAVES; i++) {
      const pts: THREE.Vector2[] = [];
      for (let k = 0; k <= SEG; k++) pts.push(new THREE.Vector2(radius((k / SEG) * H), (k / SEG) * H));
      for (let k = SEG; k >= 0; k--) pts.push(new THREE.Vector2(radius((k / SEG) * H) - th, (k / SEG) * H));
      pts.push(pts[0].clone());
      const len = (Math.PI * 2) / STAVES;
      const g = new THREE.LatheGeometry(pts, 2, i * len + 0.008, len - 0.016);
      const flat = g.toNonIndexed();
      g.dispose();
      flat.computeVertexNormals();
      c.add('wood', flat, m, { cylindrical: true, color: PALETTE.wood, vary: 0.22 });
    }
    // dark lining behind the stave joints
    const lining: THREE.Vector2[] = [];
    for (let k = 0; k <= SEG; k++) {
      const y = 0.05 * scale + (k / SEG) * (H - 0.1 * scale);
      lining.push(new THREE.Vector2(radius(y) - th * 0.85, y));
    }
    c.add('wood', new THREE.LatheGeometry(lining, 36), m, { cylindrical: true, color: 0x221c18 });

    // recessed plank lids
    for (const y of [0.045 * scale, H - 0.05 * scale]) {
      const R = radius(y) - th * 0.6;
      const planks = 4, pw = (R * 2) / planks;
      for (let p = 0; p < planks; p++) {
        const x0 = -R + p * pw + 0.003, x1 = -R + (p + 1) * pw - 0.003;
        const shape = new THREE.Shape();
        const e = (x: number) => Math.sqrt(Math.max(0, R * R - x * x));
        shape.moveTo(x0, -e(x0));
        for (let s = 1; s <= 5; s++) { const x = x0 + ((x1 - x0) * s) / 5; shape.lineTo(x, -e(x)); }
        for (let s = 0; s <= 5; s++) { const x = x1 - ((x1 - x0) * s) / 5; shape.lineTo(x, e(x)); }
        const g = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false });
        g.translate(0, 0, -0.011);
        c.add('wood', g, at(m, 0, y, 0, 0, -Math.PI / 2), { grain: 'y', edges: false, color: PALETTE.woodDark });
      }
    }
    // iron hoops: bottom, middle, top (each a raised band following the bulge)
    const band = 0.048 * scale;
    for (const y of [0.075 * scale, H / 2, H - 0.075 * scale]) {
      const a = y - band / 2, b = y + band / 2;
      const pts = [
        [radius(a) - 0.002, a], [radius(a) + 0.011, a + 0.003], [radius(y) + 0.012, y], [radius(b) + 0.011, b - 0.003], [radius(b) - 0.002, b],
      ].map(([r, yy]) => new THREE.Vector2(r, yy));
      const g = new THREE.LatheGeometry(pts, 36);
      const flat = g.toNonIndexed();
      g.dispose();
      flat.computeVertexNormals();
      c.add('iron', flat, m, { edges: false });
      for (const a2 of [0.4, 2.5, 4.6]) {
        stud(c, at(m, Math.sin(a2) * (radius(y) + 0.012), y, Math.cos(a2) * (radius(y) + 0.012), a2, Math.PI / 2), 0.011);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Table and furniture                                                */
/* ------------------------------------------------------------------ */

const taperedLeg = (c: PartCollector, m: THREE.Matrix4, x: number, z: number, h: number, top: number, bot: number) => {
  const g = new THREE.CylinderGeometry(top, bot, h, 4, 1).toNonIndexed();
  g.rotateY(Math.PI / 4);
  g.computeVertexNormals();
  c.add('wood', g, at(m, x, h / 2, z), { color: PALETTE.woodDark, edges: false });
};

export class TableBuilder {
  /** 1 x 2 tile footprint: 1.52 m along local x, 0.76 m along local z. */
  static build(c: PartCollector, m: THREE.Matrix4): void {
    const rng = c.rng;
    const L = 2 * T - 0.04, W = T - 0.04, H = 0.76, th = 0.065, planks = 4, gap = 0.007;
    const pw = (W - gap * (planks - 1)) / planks;
    for (let i = 0; i < planks; i++) {
      c.add('wood', chamferBox(L + rng.range(-0.02, 0.012), th, pw, 0.011, 0.0025, rng), at(m, rng.range(-0.008, 0.008), H - th / 2, -W / 2 + pw / 2 + i * (pw + gap)), { grain: 'x', color: PALETTE.wood, vary: 0.2 });
    }
    const lx = L / 2 - 0.17, lz = W / 2 - 0.11, legH = H - th;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) taperedLeg(c, m, sx * lx, sz * lz, legH, 0.072, 0.046);
      // end stretchers and top cleat
      box(c, 'wood', at(m, sx * lx, 0.17, 0), 0.06, 0.07, lz * 2, { grain: 'z', color: PALETTE.woodDark });
      box(c, 'wood', at(m, sx * lx, legH - 0.035, 0), 0.085, 0.065, W - 0.06, { grain: 'z', color: PALETTE.woodDark });
      // iron brackets on the top
      box(c, 'iron', at(m, sx * (L / 2 - 0.07), H + 0.001, 0), 0.05, 0.008, W + 0.008, {}, 0.003);
      for (let i = 0; i < planks; i++) stud(c, at(m, sx * (L / 2 - 0.07), H + 0.004, -W / 2 + pw / 2 + i * (pw + gap)), 0.012);
      // through-tenon pegs
      box(c, 'wood', at(m, sx * (lx + 0.075), 0.17, 0), 0.045, 0.1, 0.028, { grain: 'y', color: PALETTE.woodDark });
    }
    box(c, 'wood', at(m, 0, 0.17, 0), lx * 2 + 0.2, 0.065, 0.06, { grain: 'x', color: PALETTE.woodDark });
    for (const sz of [-1, 1]) box(c, 'wood', at(m, 0, legH - 0.05, sz * lz), lx * 2 - 0.08, 0.085, 0.035, { grain: 'x', color: PALETTE.woodDark });
    // diagonal braces
    for (const sx of [-1, 1]) box(c, 'wood', at(m, sx * (lx - 0.2), 0.37, 0, 0, 0, sx * 0.75), 0.5, 0.045, 0.045, { grain: 'x', color: PALETTE.woodDark });
  }
}

export class PropBuilder {
  static stool(c: PartCollector, m: THREE.Matrix4): void {
    cyl(c, 'wood', at(m, 0, 0.43, 0), 0.165, 0.155, 0.06, 14, { color: PALETTE.wood });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      cyl(c, 'wood', at(m, Math.sin(a) * 0.11, 0.2, Math.cos(a) * 0.11, a, -0.14), 0.026, 0.02, 0.42, 6, { color: PALETTE.woodDark });
    }
  }

  static bench(c: PartCollector, m: THREE.Matrix4, len = 1.3): void {
    box(c, 'wood', at(m, 0, 0.43, 0), len, 0.065, 0.3, { grain: 'x' });
    for (const s of [-1, 1]) {
      box(c, 'wood', at(m, s * (len / 2 - 0.14), 0.2, 0), 0.07, 0.4, 0.25, { color: PALETTE.woodDark });
    }
    box(c, 'wood', at(m, 0, 0.18, 0), len - 0.34, 0.06, 0.04, { grain: 'x', color: PALETTE.woodDark });
  }

  static crate(c: PartCollector, m: THREE.Matrix4, s = 0.6): void {
    const e = s * 0.11;
    for (const [rx, ry] of [[0, 0], [0, Math.PI / 2], [0, Math.PI], [0, -Math.PI / 2], [-Math.PI / 2, 0]] as const) {
      const face = at(m, 0, s / 2, 0, ry, rx);
      for (let i = 0; i < 4; i++) box(c, 'wood', at(face, -s / 2 + (s / 4) * (i + 0.5), 0, s / 2 - 0.022), s / 4 - 0.006, s - 0.01, 0.022, { vary: 0.22 }, 0.004);
      for (const k of [-1, 1]) {
        box(c, 'wood', at(face, 0, k * (s / 2 - e / 2), s / 2 - 0.006), s, e, 0.022, { grain: 'x', color: PALETTE.woodDark }, 0.005);
        box(c, 'wood', at(face, k * (s / 2 - e / 2), 0, s / 2 - 0.006), e, s - e * 2, 0.022, { color: PALETTE.woodDark }, 0.005);
        for (const j of [-1, 1]) stud(c, at(face, k * (s / 2 - e / 2), j * (s / 2 - e / 2), s / 2 + 0.004, 0, Math.PI / 2), 0.012);
      }
      box(c, 'wood', at(face, 0, 0, s / 2 - 0.008, 0, 0, Math.PI / 4), (s - e * 2) * 1.35, e * 0.8, 0.016, { grain: 'x', color: PALETTE.woodDark }, 0.004);
    }
  }

  static bucket(c: PartCollector, m: THREE.Matrix4): void {
    const pts = [[0, 0.02], [0.12, 0.02], [0.135, 0], [0.165, 0.28], [0.145, 0.28], [0.125, 0.07], [0, 0.07]].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(pts, 16).toNonIndexed();
    g.computeVertexNormals();
    c.add('wood', g, m, { cylindrical: true });
    for (const [y, r] of [[0.06, 0.143], [0.23, 0.16]]) torus(c, at(m, 0, y, 0, 0, Math.PI / 2), r, 0.008);
  }

  static mug(c: PartCollector, m: THREE.Matrix4): void {
    const pts = [[0, 0], [0.042, 0], [0.038, 0.12], [0.03, 0.12], [0.032, 0.02], [0, 0.02]].map(([x, y]) => new THREE.Vector2(x, y));
    c.add('wood', new THREE.LatheGeometry(pts, 12), m, { cylindrical: true });
    torus(c, at(m, 0.045, 0.062, 0, 0, 0, -Math.PI / 2), 0.03, 0.006, Math.PI);
    torus(c, at(m, 0, 0.09, 0, 0, Math.PI / 2), 0.04, 0.004);
  }

  static candle(c: PartCollector, m: THREE.Matrix4, h = 0.14): void {
    cyl(c, 'iron', at(m, 0, 0.008, 0), 0.05, 0.055, 0.016, 10);
    cyl(c, 'cloth', at(m, 0, h / 2 + 0.016, 0), 0.018, 0.022, h, 8, { color: PALETTE.wax });
  }

  static plate(c: PartCollector, m: THREE.Matrix4): void {
    cyl(c, 'iron', at(m, 0, 0.008, 0), 0.11, 0.08, 0.016, 16);
    cyl(c, 'cloth', at(m, 0.01, 0.035, 0), 0.04, 0.055, 0.045, 7, { color: 0x8a5a28 });
  }

  static bed(c: PartCollector, m: THREE.Matrix4, color: number): void {
    const L = 2 * T - 0.1, W = T - 0.06;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(c, 'wood', at(m, sx * (W / 2 - 0.035), sz < 0 ? 0.35 : 0.22, sz * (L / 2 - 0.035)), 0.07, sz < 0 ? 0.7 : 0.44, 0.07, { color: PALETTE.woodDark });
    for (const sx of [-1, 1]) box(c, 'wood', at(m, sx * (W / 2 - 0.035), 0.25, 0), 0.045, 0.14, L - 0.1, { grain: 'z' });
    box(c, 'wood', at(m, 0, 0.55, -(L / 2 - 0.035)), W - 0.1, 0.2, 0.035, { grain: 'x' });
    box(c, 'wood', at(m, 0, 0.3, L / 2 - 0.035), W - 0.1, 0.16, 0.035, { grain: 'x' });
    box(c, 'straw', at(m, 0, 0.33, 0), W - 0.09, 0.12, L - 0.1, { color: PALETTE.straw }, 0.04);
    box(c, 'cloth', at(m, 0, 0.405, 0.17), W - 0.05, 0.05, L * 0.66, { color, edges: false }, 0.022);
    box(c, 'cloth', at(m, 0, 0.42, -L / 2 + 0.22), W * 0.7, 0.1, 0.24, { color: 0xb8a98c, edges: false }, 0.045);
  }

  static bookshelf(c: PartCollector, m: THREE.Matrix4): void {
    const rng = c.rng;
    const W = T - 0.04, D = 0.3, H = 1.45;
    for (const s of [-1, 1]) box(c, 'wood', at(m, s * (W / 2 - 0.022), H / 2, 0), 0.044, H, D, { color: PALETTE.woodDark });
    box(c, 'wood', at(m, 0, H / 2, -D / 2 + 0.012), W - 0.06, H, 0.022, { color: 0x605048 });
    box(c, 'wood', at(m, 0, H + 0.025, 0.01), W + 0.05, 0.06, D + 0.05, { grain: 'x', color: PALETTE.woodDark });
    const colors = [0x6b2a24, 0x24445a, 0x3d5230, 0x7a5a2a, 0x46304f, 0x5a4632];
    for (let k = 0; k < 4; k++) {
      const y = 0.08 + k * 0.34;
      box(c, 'wood', at(m, 0, y, 0), W - 0.06, 0.035, D - 0.02, { grain: 'x' });
      let x = -W / 2 + 0.06;
      while (x < W / 2 - 0.1) {
        if (rng.next() < 0.16) {
          const pts = [[0, 0], [0.04, 0], [0.052, 0.045], [0.018, 0.09], [0.018, 0.13], [0.025, 0.14], [0, 0.14]].map(([a, b]) => new THREE.Vector2(a, b));
          c.add('cloth', new THREE.LatheGeometry(pts, 10), at(m, x + 0.05, y + 0.018, 0.04), { color: rng.next() < 0.5 ? 0x2a8a74 : 0x8a3a6a, edges: false });
          x += 0.11;
        } else {
          const w = rng.range(0.03, 0.06), h = rng.range(0.17, 0.27);
          box(c, 'cloth', at(m, x + w / 2, y + 0.018 + h / 2, rng.range(0, 0.04)), w - 0.004, h, 0.18, { color: colors[rng.int(0, colors.length - 1)] }, 0.006);
          x += w;
        }
      }
    }
  }

  static throne(c: PartCollector, m: THREE.Matrix4): void {
    const dark = 0x544a50;
    box(c, 'stone', at(m, 0, 0.06, 0), T * 1.2, 0.12, T * 0.95, { color: 0x6f6a70 }, 0.025);
    box(c, 'wood', at(m, 0, 0.33, 0), 0.7, 0.42, 0.56, { color: dark });
    box(c, 'cloth', at(m, 0, 0.57, 0.02), 0.54, 0.08, 0.48, { color: PALETTE.red }, 0.035);
    box(c, 'wood', at(m, 0, 1.12, -0.27), 0.68, 1.2, 0.09, { color: dark });
    box(c, 'cloth', at(m, 0, 1.08, -0.215), 0.44, 0.84, 0.04, { color: PALETTE.red }, 0.018);
    for (const s of [-1, 1]) {
      box(c, 'wood', at(m, s * 0.36, 0.74, 0), 0.1, 0.08, 0.6, { grain: 'z', color: dark });
      box(c, 'wood', at(m, s * 0.36, 0.55, 0.23), 0.09, 0.34, 0.09, { color: dark });
      box(c, 'wood', at(m, s * 0.37, 0.95, -0.27), 0.11, 1.7, 0.13, { color: dark });
      cyl(c, 'iron', at(m, s * 0.37, 1.93, -0.27), 0, 0.075, 0.28, 4);
      stud(c, at(m, s * 0.36, 0.78, 0.28), 0.055);
    }
    for (let i = -1; i <= 1; i++) cyl(c, 'iron', at(m, i * 0.19, 1.83 + (i === 0 ? 0.08 : 0), -0.27), 0, 0.055, i === 0 ? 0.38 : 0.22, 4);
    torus(c, at(m, 0, 1.6, -0.215), 0.1, 0.018);
  }

  static brazier(c: PartCollector, m: THREE.Matrix4): THREE.Vector3 {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      cyl(c, 'iron', at(m, Math.sin(a) * 0.11, 0.14, Math.cos(a) * 0.11, a, -0.68), 0.018, 0.022, 0.36, 6);
    }
    cyl(c, 'iron', at(m, 0, 0.67, 0), 0.022, 0.028, 0.9, 8);
    torus(c, at(m, 0, 0.62, 0, 0, Math.PI / 2), 0.035, 0.012);
    const pts = [[0, 0], [0.04, 0], [0.1, 0.09], [0.12, 0.16], [0.1, 0.16], [0.07, 0.07], [0, 0.05]].map(([x, y]) => new THREE.Vector2(x, y));
    c.add('iron', new THREE.LatheGeometry(pts, 14), at(m, 0, 1.11, 0), { edges: false });
    return new V3(0, 1.22, 0).applyMatrix4(m);
  }

  /** Wall sconce; `m` sits on the wall face with +z pointing into the room. */
  static wallTorch(c: PartCollector, m: THREE.Matrix4): THREE.Vector3 {
    box(c, 'iron', at(m, 0, 1.38, 0.012), 0.09, 0.26, 0.022, {}, 0.006);
    box(c, 'iron', at(m, 0, 1.36, 0.075), 0.028, 0.028, 0.13, {}, 0.006);
    torus(c, at(m, 0, 1.38, 0.155, 0, Math.PI / 2), 0.042, 0.011);
    cyl(c, 'wood', at(m, 0, 1.39, 0.16, 0, 0.18), 0.034, 0.022, 0.4, 8, { color: PALETTE.woodDark });
    cyl(c, 'cloth', at(m, 0, 1.58, 0.194, 0, 0.18), 0.05, 0.042, 0.1, 9, { color: 0x3a2a1a });
    torus(c, at(m, 0, 1.55, 0.189, 0, Math.PI / 2 + 0.18), 0.048, 0.007);
    return new V3(0, 1.61, 0.2).applyMatrix4(m);
  }

  static lantern(c: PartCollector, glow: THREE.Object3D[], glowMat: THREE.Material, m: THREE.Matrix4): THREE.Vector3 {
    for (const y of [0.012, 0.23]) box(c, 'iron', at(m, 0, y, 0), 0.15, 0.024, 0.15, {}, 0.006);
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(c, 'iron', at(m, x * 0.062, 0.12, z * 0.062), 0.014, 0.2, 0.014, {}, 0.003);
    cyl(c, 'iron', at(m, 0, 0.275, 0), 0.02, 0.085, 0.07, 4);
    torus(c, at(m, 0, 0.34, 0), 0.035, 0.007);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.16, 0.075), glowMat);
    core.applyMatrix4(at(m, 0, 0.12, 0));
    glow.push(core);
    return new V3(0, 0.3, 0).applyMatrix4(m);
  }

  /** Iron bar gate filling one tile edge, in the local XY plane. */
  static bars(c: PartCollector, m: THREE.Matrix4, width = T, height = 1.7): void {
    const n = Math.round(width / 0.13);
    for (let i = 0; i <= n; i++) {
      const x = -width / 2 + 0.025 + (i * (width - 0.05)) / n;
      cyl(c, 'iron', at(m, x, height / 2, 0), 0.014, 0.014, height, 7);
      cyl(c, 'iron', at(m, x, height + 0.04, 0), 0, 0.026, 0.09, 4);
    }
    for (const y of [0.14, height * 0.58, height - 0.08]) box(c, 'iron', at(m, 0, y, 0), width, 0.05, 0.04, {}, 0.006);
  }

  /** Shackle post with chain and ball. */
  static post(c: PartCollector, m: THREE.Matrix4): void {
    box(c, 'wood', at(m, 0, 0.5, 0), 0.2, 1.0, 0.2, {}, 0.025);
    box(c, 'iron', at(m, 0, 0.8, 0), 0.215, 0.05, 0.215, {}, 0.006);
    torus(c, at(m, 0, 0.75, 0.125), 0.03, 0.009);
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const y = Math.max(0.72 * (1 - t * 1.5), 0.014);
      torus(c, at(m, t * t * 0.14, y, 0.13 + t * 0.3, (i % 2) * 1.3, y > 0.02 ? 0.3 : Math.PI / 2), 0.027, 0.007);
    }
    c.add('iron', new THREE.SphereGeometry(0.095, 16, 12), at(m, 0.17, 0.095, 0.5), { edges: false });
  }

  static straw(c: PartCollector, m: THREE.Matrix4, radius = 0.42): void {
    const rng = c.rng;
    for (let i = 0; i < 260; i++) {
      const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * radius;
      const h = (1 - d / radius) * 0.09;
      box(c, 'straw', at(m, Math.cos(a) * d, rng.range(0.008, 0.012 + h), Math.sin(a) * d * 0.75, rng.next() * Math.PI, rng.range(-0.25, 0.25)), 0.007, 0.006, rng.range(0.1, 0.22), { color: PALETTE.straw, vary: 0.3 }, 0.001);
    }
  }

  static carpet(c: PartCollector, m: THREE.Matrix4, w: number, len: number): void {
    box(c, 'cloth', at(m, 0, 0.009, 0), w, 0.012, len, { color: PALETTE.carpet, edges: false }, 0.004);
    for (const s of [-1, 1]) {
      box(c, 'cloth', at(m, s * (w / 2 - 0.07), 0.017, 0), 0.045, 0.006, len - 0.02, { color: PALETTE.carpetTrim }, 0.002);
      for (let i = 0; i < w / 0.05; i++) box(c, 'cloth', at(m, -w / 2 + 0.025 + i * 0.05, 0.007, s * (len / 2 + 0.035)), 0.016, 0.008, 0.08, { color: PALETTE.carpetTrim }, 0.002);
    }
  }

  /** Gathered curtain hanging from a rod in the local XY plane. */
  static curtain(c: PartCollector, m: THREE.Matrix4, width: number, height: number): void {
    cyl(c, 'iron', at(m, 0, height, 0, 0, 0, Math.PI / 2), 0.018, 0.018, width + 0.14, 8);
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(width / 2, height, 24, 14);
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / (width / 2) + 0.5, v = pos.getY(i) / height + 0.5;
        const outer = s < 0 ? u : 1 - u; // 0 at the outer edge
        const tie = Math.exp(-Math.pow((v - 0.4) / 0.16, 2));
        const widthScale = 1 - 0.55 * tie - 0.1 * (1 - v);
        const x = s * (width / 2 - outer * (width / 2) * widthScale);
        pos.setXYZ(i, x, pos.getY(i) + height / 2, Math.sin(u * Math.PI * 9) * 0.04);
      }
      g.computeVertexNormals();
      const back = g.clone();
      const idx = back.index!;
      for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 2)); idx.setX(i + 2, a); }
      back.translate(0, 0, -0.008);
      back.computeVertexNormals();
      c.add('cloth', g, m, { color: PALETTE.carpet, edges: false, vary: 0 });
      c.add('cloth', back, m, { color: PALETTE.carpet, edges: false, vary: 0 });
    }
  }

  static bones(c: PartCollector, m: THREE.Matrix4): void {
    const rng = c.rng;
    c.add('cloth', new THREE.SphereGeometry(0.075, 12, 9), at(m, 0, 0.065, 0), { color: PALETTE.bone, edges: false });
    for (const s of [-1, 1]) c.add('cloth', new THREE.SphereGeometry(0.02, 8, 6), at(m, s * 0.028, 0.07, 0.066), { color: 0x15100c, edges: false });
    for (let i = 0; i < 9; i++) {
      const len = rng.range(0.1, 0.24);
      const bm = at(m, rng.range(-0.22, 0.22), 0.018, rng.range(-0.18, 0.22), rng.next() * 3.14, 0, Math.PI / 2);
      cyl(c, 'cloth', bm, 0.011, 0.011, len, 6, { color: PALETTE.bone });
      for (const s of [-1, 1]) c.add('cloth', new THREE.SphereGeometry(0.018, 6, 5), at(bm, 0, (s * len) / 2, 0), { color: PALETTE.bone, edges: false });
    }
  }

  /** Jagged, faceted rock column. Displacement is sampled in world space. */
  static rock(c: PartCollector, x: number, y: number, z: number, radius: number, height: number, color: number = PALETTE.rock): void {
    const g = new THREE.CylinderGeometry(radius * 0.6, radius, height, 9, 7);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const wx = x + px, wy = y + py + height / 2, wz = z + pz;
      const n = valueNoise(wx * 4.1, wy * 1.6, wz * 4.1);
      const n2 = valueNoise(wx * 9 + 7, wy * 5, wz * 9);
      const k = 0.65 + n * 0.6 + n2 * 0.22;
      const top = py > height * 0.49 ? (valueNoise(wx * 6, 3, wz * 6) - 0.4) * height * 0.3 : 0;
      pos.setXYZ(i, px * k, py + top + (n2 - 0.5) * 0.05, pz * k);
    }
    const flat = g.toNonIndexed();
    g.dispose();
    flat.computeVertexNormals();
    c.add('rock', flat, at(new M4(), x, y + height / 2, z, c.rng.next() * 0.3), { color, edges: false, vary: 0.14 });
  }

  static spikes(c: PartCollector, m: THREE.Matrix4): void {
    const rng = c.rng;
    for (const x of [-0.19, 0.19])
      for (const z of [-0.19, 0.19]) {
        const h = rng.range(0.42, 0.58);
        cyl(c, 'wood', at(m, x, h / 2, z), 0.035, 0.05, h, 7, { color: PALETTE.woodDark });
        cyl(c, 'iron', at(m, x, h + 0.08, z), 0, 0.042, 0.17, 6);
      }
  }

  /** Recessed stone niche with a ring of voussoirs (dark drain / hearth opening). */
  static niche(c: PartCollector, m: THREE.Matrix4, span = 0.6): void {
    ArchBuilder.build(c, at(m, 0, 0, 0.055), { span, spring: 0.28, style: 'roman', depth: 0.11, ring: 0.1, piers: true });
    const s = new THREE.Shape();
    s.moveTo(-span / 2, 0);
    s.lineTo(span / 2, 0);
    s.lineTo(span / 2, 0.28);
    s.absarc(0, 0.28, span / 2, 0, Math.PI, false);
    c.add('stone', new THREE.ShapeGeometry(s, 10), at(m, 0, 0, 0.032), { color: 0x0c0a09, edges: false, vary: 0 });
  }
}
