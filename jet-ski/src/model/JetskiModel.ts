// src/model/JetskiModel.ts
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  DECK_FRAGMENT,
  DECK_VERTEX,
  PAINT_FRAGMENT,
  PAINT_VERTEX,
  WETSUIT_FRAGMENT,
  WETSUIT_VERTEX,
} from '../shaders';

/** Brand lime. */
export const LIME = 0xb8ff00;

/** Options for a neoprene (or skin) material. */
export interface WetsuitStyle {
  base?: number;
  sideStripe?: boolean;
  /** White band range in limb UV.y. */
  band?: readonly [number, number];
  neoprene?: boolean;
}

/**
 * Creates the custom shader materials and tracks every GPU resource so that a
 * single dispose() releases all of them.
 */
export class MaterialKit {
  private readonly resources = new Set<{ dispose(): void }>();
  private readonly lighting: Record<string, THREE.IUniform>;
  private readonly grip: THREE.Texture;

  public constructor(sunDirection: THREE.Vector3) {
    this.lighting = {
      uSunDir: { value: sunDirection.clone().normalize() },
      uSunColor: { value: new THREE.Color(1.15, 1.05, 0.9) },
      uSkyLight: { value: new THREE.Color(0.42, 0.52, 0.68) },
      uGroundLight: { value: new THREE.Color(0.08, 0.14, 0.17) },
    };
    this.grip = this.track(MaterialKit.createGripTexture());
  }

  /** Register a disposable resource. */
  public track<T extends { dispose(): void }>(resource: T): T {
    this.resources.add(resource);
    return resource;
  }

  /** Gel-coat paint. mode: 0 solid, 1 topsides, 2 deck, 3 bottom. */
  public paint(color: number, mode = 0, gloss = 90, metal = 0): THREE.ShaderMaterial {
    return this.track(
      new THREE.ShaderMaterial({
        vertexShader: PAINT_VERTEX,
        fragmentShader: PAINT_FRAGMENT,
        side: THREE.DoubleSide,
        uniforms: {
          ...this.lighting,
          uColor: { value: new THREE.Color(color) },
          uAccent: { value: new THREE.Color(LIME) },
          uMode: { value: mode },
          uGloss: { value: gloss },
          uMetal: { value: metal },
        },
      }),
    );
  }

  /** Matte black plastic (gripStrength 0) or traction mat (gripStrength 1). */
  public matte(color = 0x111214, gripStrength = 0, repeat: readonly [number, number] = [6, 6]): THREE.ShaderMaterial {
    return this.track(
      new THREE.ShaderMaterial({
        vertexShader: DECK_VERTEX,
        fragmentShader: DECK_FRAGMENT,
        side: THREE.DoubleSide,
        uniforms: {
          ...this.lighting,
          uColor: { value: new THREE.Color(color) },
          uGrip: { value: this.grip },
          uRepeat: { value: new THREE.Vector2(repeat[0], repeat[1]) },
          uGripStrength: { value: gripStrength },
        },
      }),
    );
  }

  /** Neoprene suit material. */
  public wetsuit(style: WetsuitStyle = {}): THREE.ShaderMaterial {
    const range = style.band ?? [-1, -1];
    return this.track(
      new THREE.ShaderMaterial({
        vertexShader: WETSUIT_VERTEX,
        fragmentShader: WETSUIT_FRAGMENT,
        uniforms: {
          ...this.lighting,
          uBase: { value: new THREE.Color(style.base ?? 0x121316) },
          uAccent: { value: new THREE.Color(LIME) },
          uTrim: { value: new THREE.Color(0xe8eef0) },
          uSideStripe: { value: style.sideStripe ? 1 : 0 },
          uBand: { value: new THREE.Vector2(range[0], range[1]) },
          uNeoprene: { value: style.neoprene === false ? 0 : 1 },
        },
      }),
    );
  }

  /** Release all tracked resources. */
  public dispose(): void {
    for (const r of this.resources) r.dispose();
    this.resources.clear();
  }

  private static createGripTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d');
    if (g) {
      g.fillStyle = '#a0a0a0';
      g.fillRect(0, 0, 64, 64);
      g.strokeStyle = '#101010';
      g.lineWidth = 6;
      for (let i = -64; i <= 128; i += 32) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 64, 64);
        g.moveTo(i + 64, 0);
        g.lineTo(i, 64);
        g.stroke();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
  }
}

const LENGTH = 3.3;
const FOOTWELL_Y = 0.1;
const smooth = (a: number, b: number, x: number): number => THREE.MathUtils.smoothstep(x, a, b);
const lerp = THREE.MathUtils.lerp;
const stationZ = (t: number): number => -LENGTH / 2 + LENGTH * t;

const halfBeam = (t: number): number => {
  if (t < 0.45) return Math.max(0.012, 0.6 * Math.pow(Math.sin((Math.PI / 2) * (t / 0.45)), 0.85));
  return 0.6 - 0.1 * smooth(0.72, 1, t);
};
const keelY = (t: number): number => -0.25 + 0.5 * Math.pow(Math.max(0, 1 - t / 0.36), 2.3) + 0.05 * smooth(0.88, 1, t);
const chineY = (t: number): number => -0.12 + 0.4 * Math.pow(Math.max(0, 1 - t / 0.4), 2);
const sheerY = (t: number): number => 0.2 + 0.13 * Math.pow(Math.max(0, 1 - t / 0.6), 1.5);

/** Cross-section point: lateral fraction of the half beam and absolute height. */
type SectionPoint = readonly [number, number];

/** Right-side hull strips (keel to gunwale). Strips are separate so creases stay crisp. */
function hullStrips(t: number): SectionPoint[][] {
  const k = keelY(t);
  const c = chineY(t);
  const s = sheerY(t);
  const h = s - c;
  const a = lerp(k, c, 0.3);
  const b = lerp(k, c, 0.64);
  return [
    [[0, k], [0.3, a]],
    [[0.3, a], [0.34, a - 0.022]],
    [[0.34, a - 0.022], [0.6, b]],
    [[0.6, b], [0.64, b - 0.022]],
    [[0.64, b - 0.022], [0.85, c]],
    [[0.85, c], [0.91, c - 0.005]],
    [[0.91, c - 0.005], [0.945, c + 0.24 * h], [0.985, c + 0.52 * h], [1.005, c + 0.8 * h], [1, s]],
  ];
}

/** Right-side deck profile (gunwale to centreline), 7 points. */
function deckProfile(t: number): SectionPoint[] {
  const s = sheerY(t);
  const crown = t < 0.6 ? 0.27 * smooth(0, 0.3, t) + 0.015 : 0.285 - 0.215 * smooth(0.6, 0.9, t);
  const w = smooth(0.37, 0.47, t) * (1 - smooth(0.86, 0.93, t));
  const hood: SectionPoint[] = [
    [1, s], [0.95, s + 0.2 * crown + 0.01], [0.82, s + 0.52 * crown], [0.66, s + 0.76 * crown],
    [0.48, s + 0.9 * crown], [0.26, s + 0.98 * crown], [0, s + crown],
  ];
  const well: SectionPoint[] = [
    [1, s], [0.95, s + 0.085], [0.8, s + 0.085], [0.74, FOOTWELL_Y], [0.36, FOOTWELL_Y], [0.29, 0.4], [0, 0.42],
  ];
  return hood.map((p, i) => [lerp(p[0], well[i][0], w), lerp(p[1], well[i][1], w)]);
}

/** Deck surface height at station t and lateral fraction f (0 centre .. 1 gunwale). */
function deckHeight(t: number, f: number): number {
  const p = deckProfile(t);
  for (let i = 0; i < p.length - 1; i++) {
    if (f <= p[i][0] && f >= p[i + 1][0]) {
      const span = p[i][0] - p[i + 1][0];
      return lerp(p[i + 1][1], p[i][1], span > 1e-6 ? (f - p[i + 1][0]) / span : 0);
    }
  }
  return p[p.length - 1][1];
}

/** Parametric grid surface with smooth normals. */
function loft(
  rows: number,
  cols: number,
  point: (i: number, j: number, out: THREE.Vector3) => void,
  uv: (i: number, j: number) => readonly [number, number],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      point(i, j, v);
      positions.push(v.x, v.y, v.z);
      uvs.push(...uv(i, j));
    }
  }
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + cols;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('Failed to merge geometry');
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Loft of rounded-rectangle rings; used for the seat and steering cowl. */
function ringLoft(
  rings: ReadonlyArray<{ x: number; y: number; z: number; w: number; h: number }>,
  axis: 'y' | 'z',
  segments = 32,
): THREE.BufferGeometry {
  const se = (c: number): number => Math.sign(c) * Math.pow(Math.abs(c), 0.6);
  const n = rings.length;
  return loft(
    n + 2,
    segments + 1,
    (i, j, out) => {
      const r = rings[THREE.MathUtils.clamp(i - 1, 0, n - 1)];
      const k = i === 0 || i === n + 1 ? 0 : 1;
      const a = (j / segments) * Math.PI * 2;
      const u = se(Math.cos(a)) * r.w * 0.5 * k;
      const v = se(Math.sin(a)) * r.h * 0.5 * k;
      if (axis === 'z') out.set(r.x + u, r.y + v, r.z);
      else out.set(r.x + u, r.y, r.z + v);
    },
    (i, j) => [j / segments, i / (n + 1)],
  );
}

/** Procedural jet ski. Body frame: +Y up, -Z bow, +X starboard; origin on the waterline. */
export class JetskiModel {
  /** Root of the whole craft. */
  public readonly root = new THREE.Group();
  /** Steering nozzle pivot. */
  public readonly nozzle = new THREE.Group();
  /** Reverse bucket pivot. */
  public readonly reverseBucket = new THREE.Group();
  /** Handlebar pivot. */
  public readonly handlebar = new THREE.Group();

  private readonly kit: MaterialKit;
  private readonly display: CanvasRenderingContext2D | null;
  private readonly displayTexture: THREE.CanvasTexture;
  private readonly gripLocal = new THREE.Vector3(0.31, 0, 0.03);

  public constructor(kit: MaterialKit) {
    this.kit = kit;
    this.root.name = 'jetski';

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    this.display = canvas.getContext('2d');
    this.displayTexture = kit.track(new THREE.CanvasTexture(canvas));
    this.displayTexture.colorSpace = THREE.SRGBColorSpace;

    const white = kit.paint(0xf1f4f6, 0, 110);
    const lime = kit.paint(LIME, 0, 90);
    const black = kit.matte(0x0e0f11);
    const mat = kit.matte(0x17191c, 1, [7, 7]);
    const metal = kit.paint(0x5a6066, 0, 80, 0.35);

    this.buildHull(kit);
    this.buildDeckDetails(white, black, mat, lime);
    this.buildSeat(black, lime);
    this.buildConsole(white, black, lime);
    this.buildPropulsion(black, metal);
    this.drawDisplay(0, 0);
  }

  /** Turn the nozzle and handlebar; angle [rad], positive steers right. */
  public setSteering(angle: number): void {
    this.nozzle.rotation.y = angle;
    this.handlebar.rotation.y = -angle;
  }

  /** Reverse bucket position: 0 stowed, 1 deployed. */
  public setReverseBucket(amount: number): void {
    this.reverseBucket.rotation.x = -2.0 * (1 - amount);
  }

  /** Grip position in root space; side -1 = left, 1 = right. */
  public getGripPosition(side: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.gripLocal).setX(this.gripLocal.x * side).applyQuaternion(this.handlebar.quaternion).add(this.handlebar.position);
  }

  /** Redraw the emissive instrument display. */
  public drawDisplay(speedKmh: number, rpm: number): void {
    const g = this.display;
    if (!g) return;
    g.fillStyle = '#03100c';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#b8ff00';
    g.textAlign = 'center';
    g.font = 'bold 64px monospace';
    g.fillText(Math.round(speedKmh).toString(), 128, 66);
    g.font = '18px monospace';
    g.fillText('km/h', 128, 88);
    const bars = Math.round((rpm / 8000) * 20);
    for (let i = 0; i < 20; i++) {
      g.fillStyle = i < bars ? (i > 15 ? '#ff5030' : '#b8ff00') : '#15352a';
      g.fillRect(10 + i * 12, 100, 9, 18);
    }
    this.displayTexture.needsUpdate = true;
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = this.root): THREE.Mesh {
    const mesh = new THREE.Mesh(this.kit.track(geometry), material);
    parent.add(mesh);
    return mesh;
  }

  private tube(points: THREE.Vector3[], radius: number, material: THREE.Material, parent: THREE.Object3D = this.root, segments = 32): void {
    const curve = new THREE.CatmullRomCurve3(points);
    this.add(new THREE.TubeGeometry(curve, segments, radius, 8, false), material, parent);
    const cap = this.kit.track(new THREE.SphereGeometry(radius, 8, 6));
    for (const end of [points[0], points[points.length - 1]]) {
      const m = new THREE.Mesh(cap, material);
      m.position.copy(end);
      parent.add(m);
    }
  }

  private buildHull(kit: MaterialKit): void {
    const stations = 72;
    const tOf = (i: number): number => {
      const u = i / (stations - 1);
      return u * u * 0.35 + u * 0.65;
    };
    const sections = Array.from({ length: stations }, (_, i) => ({ hull: hullStrips(tOf(i)), deck: deckProfile(tOf(i)) }));

    const strip = (pick: (i: number) => SectionPoint[], v: (j: number, n: number) => number): THREE.BufferGeometry[] =>
      [1, -1].map((side) => {
        const cols = pick(0).length;
        return loft(
          stations,
          cols,
          (i, j, out) => {
            const p = pick(i)[j];
            out.set(side * p[0] * halfBeam(tOf(i)), p[1], stationZ(tOf(i)));
          },
          (i, j) => [tOf(i), v(j, cols)],
        );
      });

    const bottom: THREE.BufferGeometry[] = [];
    for (let s = 0; s < 6; s++) bottom.push(...strip((i) => sections[i].hull[s], (j) => j));
    this.add(merge(bottom), kit.paint(0xdfe4e8, 3, 90));
    this.add(merge(strip((i) => sections[i].hull[6], (j, n) => j / (n - 1))), kit.paint(0xf1f4f6, 1, 120));

    // Deck shell: the rail is one smooth strip, every other facet keeps a crease.
    const deck: THREE.BufferGeometry[] = [];
    const ranges: ReadonlyArray<readonly [number, number]> = [[0, 2], [2, 3], [3, 4], [4, 5], [5, 6]];
    for (const [from, to] of ranges) {
      deck.push(...strip((i) => sections[i].deck.slice(from, to + 1), (j) => (from + j) / 6));
    }
    this.add(merge(deck), kit.paint(0xf1f4f6, 2, 110));

    // Transom (lime rear panel) and the tiny bow closure.
    const cap = (t: number): THREE.BufferGeometry => {
      const half: SectionPoint[] = [...hullStrips(t).flat(), ...deckProfile(t)];
      const loop: number[][] = half.map((p) => [p[0] * halfBeam(t), p[1]]);
      for (let i = half.length - 1; i >= 0; i--) loop.push([-half[i][0] * halfBeam(t), half[i][1]]);
      const pos: number[] = [];
      const z = stationZ(t);
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5) continue;
        pos.push(0, 0.05 + 0.25 * (1 - t), z, a[0], a[1], z, b[0], b[1], z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      g.computeVertexNormals();
      return g;
    };
    this.add(cap(1), kit.paint(LIME, 0, 70));
    this.add(cap(0), kit.paint(LIME, 0, 70));
  }

  private buildDeckDetails(white: THREE.Material, black: THREE.Material, mat: THREE.Material, lime: THREE.Material): void {
    // Bumper rub rails and bow pad.
    for (const side of [-1, 1]) {
      const rail: THREE.Vector3[] = [];
      for (let i = 0; i <= 30; i++) {
        const t = 0.015 + (i / 30) * 0.975;
        rail.push(new THREE.Vector3(side * (halfBeam(t) + 0.008), sheerY(t), stationZ(t)));
      }
      this.tube(rail, 0.026, black, this.root, 90);
    }
    const bow: THREE.Vector3[] = [-1, -0.5, 0, 0.5, 1].map((u) => {
      const t = 0.075 * Math.abs(u) + 0.004;
      return new THREE.Vector3(Math.sign(u) * (halfBeam(t) + 0.012), sheerY(t) - 0.005, stationZ(t) - 0.012 * (1 - Math.abs(u)));
    });
    this.tube(bow, 0.045, black);

    // Side bumper pads.
    for (const side of [-1, 1]) {
      const pad: THREE.Vector3[] = [0.48, 0.56, 0.64, 0.72].map(
        (t) => new THREE.Vector3(side * (halfBeam(t) + 0.025), sheerY(t) - 0.012, stationZ(t)),
      );
      this.tube(pad, 0.04, black);
    }

    // Conforming deck patch helper.
    const patch = (t0: number, t1: number, f0: number, f1: number, lift: number, material: THREE.Material): void => {
      const rows = 16;
      const cols = 16;
      const at = (i: number, j: number, out: THREE.Vector3): void => {
        const t = lerp(t0, t1, i / (rows - 1));
        const f = lerp(f0, f1, j / (cols - 1));
        out.set(f * halfBeam(t), deckHeight(t, Math.abs(f)) + lift, stationZ(t));
      };
      const tmp = new THREE.Vector3();
      this.add(loft(rows, cols, at, (i, j) => {
        at(i, j, tmp);
        return [tmp.x, tmp.z];
      }), material);
    };

    // Traction mats in the footwells and on the boarding platform.
    patch(0.49, 0.85, 0.39, 0.71, 0.006, mat);
    patch(0.49, 0.85, -0.71, -0.39, 0.006, mat);
    patch(0.925, 0.992, -0.8, 0.8, 0.008, mat);

    // Fuel / storage hatch with seam lines.
    patch(0.13, 0.28, -0.42, 0.42, 0.008, white);
    const seam = (pts: Array<readonly [number, number]>): void => {
      this.tube(
        pts.map(([t, f]) => new THREE.Vector3(f * halfBeam(t), deckHeight(t, Math.abs(f)) + 0.012, stationZ(t))),
        0.0045,
        black,
        this.root,
        48,
      );
    };
    seam([[0.13, -0.42], [0.13, 0], [0.13, 0.42]]);
    seam([[0.28, -0.42], [0.28, 0], [0.28, 0.42]]);
    seam([[0.13, -0.42], [0.18, -0.42], [0.23, -0.42], [0.28, -0.42]]);
    seam([[0.13, 0.42], [0.18, 0.42], [0.23, 0.42], [0.28, 0.42]]);
    seam([[0.155, -0.08], [0.155, 0], [0.155, 0.08]]);

    // Hood vents in lime.
    for (const f of [-0.6, 0.6]) {
      this.tube([0.18, 0.24, 0.31].map((t) => new THREE.Vector3(f * halfBeam(t), deckHeight(t, Math.abs(f)) + 0.008, stationZ(t))), 0.011, lime);
    }

    // Bow ride plate following the keel.
    this.add(
      loft(
        24,
        3,
        (i, j, out) => {
          const t = 0.05 + (i / 23) * 0.3;
          const x = (j - 1) * 0.045;
          out.set(x, keelY(t) - 0.008 + Math.abs(x) * 0.4, stationZ(t));
        },
        (i, j) => [i / 23, j / 2],
      ),
      black,
    );
  }

  private buildSeat(black: THREE.Material, lime: THREE.Material): void {
    const profile = [
      { z: -0.08, w: 0.16, top: 0.56 },
      { z: 0.02, w: 0.27, top: 0.64 },
      { z: 0.25, w: 0.3, top: 0.66 },
      { z: 0.55, w: 0.34, top: 0.655 },
      { z: 0.85, w: 0.35, top: 0.675 },
      { z: 1.05, w: 0.31, top: 0.67 },
      { z: 1.13, w: 0.22, top: 0.6 },
    ];
    this.add(ringLoft(profile.map((p) => ({ x: 0, y: (p.top + 0.39) / 2, z: p.z, w: p.w, h: p.top - 0.39 })), 'z'), this.kit.matte(0x131416, 0.35, [5, 8]));
    // Seat base skirt.
    this.add(
      ringLoft([-0.12, 0.2, 0.8, 1.18].map((z, i) => ({ x: 0, y: 0.415, z, w: i === 0 || i === 3 ? 0.26 : 0.37, h: 0.07 })), 'z'),
      black,
    );

    // Lime stitching dashes along both top edges.
    const curve = new THREE.CatmullRomCurve3(profile.map((p) => new THREE.Vector3(p.w * 0.41, p.top - 0.018, p.z)));
    const dash = this.kit.track(new THREE.BoxGeometry(0.008, 0.006, 0.026));
    const point = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    for (const side of [-1, 1]) {
      for (let i = 1; i < 34; i++) {
        curve.getPoint(i / 34, point);
        curve.getTangent(i / 34, tangent);
        const stitch = new THREE.Mesh(dash, lime);
        stitch.position.set(point.x * side, point.y, point.z);
        stitch.rotation.set(-Math.asin(tangent.y), Math.atan2(tangent.x * side, tangent.z), 0, 'YXZ');
        this.root.add(stitch);
      }
    }

    // Rear grab handle.
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    this.tube([v(-0.2, 0.34, 1.16), v(-0.2, 0.56, 1.24), v(-0.11, 0.63, 1.28), v(0.11, 0.63, 1.28), v(0.2, 0.56, 1.24), v(0.2, 0.34, 1.16)], 0.022, black);
    // Front grab handle (passenger strap across the seat nose).
    this.tube([v(-0.17, 0.44, 0.01), v(-0.13, 0.6, -0.08), v(0, 0.63, -0.11), v(0.13, 0.6, -0.08), v(0.17, 0.44, 0.01)], 0.016, black);
  }

  private buildConsole(white: THREE.Material, black: THREE.Material, lime: THREE.Material): void {
    this.add(
      ringLoft(
        [
          { x: 0, y: 0.4, z: -0.52, w: 0.42, h: 0.42 },
          { x: 0, y: 0.56, z: -0.49, w: 0.34, h: 0.32 },
          { x: 0, y: 0.72, z: -0.46, w: 0.25, h: 0.21 },
          { x: 0, y: 0.86, z: -0.43, w: 0.2, h: 0.14 },
          { x: 0, y: 0.98, z: -0.45, w: 0.13, h: 0.09 },
        ],
        'y',
      ),
      white,
    );
    // Instrument pod and emissive display.
    const pod = new THREE.Group();
    pod.position.set(0, 1.02, -0.45);
    pod.rotation.x = -0.75;
    this.root.add(pod);
    this.add(ringLoft([-0.05, -0.02, 0.02, 0.035].map((z, i) => ({ x: 0, y: 0, z, w: i === 0 ? 0.2 : 0.25, h: i === 0 ? 0.1 : 0.14 })), 'z'), black, pod);
    const screen = this.add(
      new THREE.PlaneGeometry(0.18, 0.09),
      this.kit.track(new THREE.MeshBasicMaterial({ map: this.displayTexture, toneMapped: false })),
      pod,
    );
    screen.position.z = 0.038;

    // Handlebar.
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    const bar = this.handlebar;
    bar.position.set(0, 1.01, -0.29);
    this.root.add(bar);
    this.tube([v(0, -0.14, -0.08), v(0, -0.02, -0.02), v(0, 0.015, -0.01)], 0.035, black, bar, 8);
    this.tube([v(-0.37, 0, 0.035), v(-0.24, 0, 0.02), v(-0.09, 0.02, -0.01), v(0.09, 0.02, -0.01), v(0.24, 0, 0.02), v(0.37, 0, 0.035)], 0.016, black, bar);
    for (const side of [-1, 1]) {
      this.tube([v(side * 0.255, 0, 0.022), v(side * 0.38, 0, 0.037)], 0.025, black, bar, 4);
      this.add(new THREE.TorusGeometry(0.027, 0.006, 6, 16), lime, bar).position.set(side * 0.248, 0, 0.022);
      bar.children[bar.children.length - 1].rotation.y = Math.PI / 2;
    }
    this.add(new THREE.BoxGeometry(0.11, 0.04, 0.07), black, bar).position.set(0, 0.025, -0.01);
    // Throttle lever (right) and brake/reverse lever (left).
    this.tube([v(0.23, 0.0, 0.0), v(0.25, -0.012, -0.045), v(0.34, -0.018, -0.052)], 0.0085, lime, bar, 12);
    this.tube([v(-0.23, 0.0, 0.0), v(-0.25, -0.012, -0.045), v(-0.34, -0.018, -0.052)], 0.008, black, bar, 12);
    // Kill switch and coiled lanyard to the rider's left wrist.
    this.add(new THREE.CylinderGeometry(0.018, 0.018, 0.025, 10), lime, bar).position.set(-0.19, 0.022, 0.012);
    const path = new THREE.QuadraticBezierCurve3(v(-0.19, 0.035, 0.012), v(-0.19, -0.14, 0.13), v(-0.32, 0.005, 0.085));
    const coil: THREE.Vector3[] = [];
    for (let i = 0; i <= 160; i++) {
      const p = path.getPoint(i / 160);
      const a = (i / 160) * Math.PI * 2 * 22;
      coil.push(p.add(new THREE.Vector3(Math.cos(a) * 0.009, Math.sin(a) * 0.009, 0)));
    }
    this.tube(coil, 0.0028, black, bar, 320);
  }

  private buildPropulsion(black: THREE.Material, metal: THREE.Material): void {
    // Intake grate under the aft hull.
    const bar = this.kit.track(new THREE.BoxGeometry(0.014, 0.014, 0.46));
    for (let i = -3; i <= 3; i++) {
      const m = new THREE.Mesh(bar, black);
      m.position.set(i * 0.035, -0.258 + Math.abs(i) * 0.012, 0.98);
      this.root.add(m);
    }
    for (const z of [0.74, 1.22]) this.add(new THREE.BoxGeometry(0.25, 0.022, 0.028), black).position.set(0, -0.235, z);
    // Stern ride plate.
    this.add(new THREE.BoxGeometry(0.32, 0.018, 0.34), metal).position.set(0, -0.232, 1.55);

    this.nozzle.position.set(0, -0.11, 1.66);
    this.root.add(this.nozzle);
    const shell = new THREE.CylinderGeometry(0.07, 0.085, 0.18, 20, 1, true);
    shell.rotateX(Math.PI / 2);
    shell.translate(0, 0, 0.07);
    this.add(shell, black, this.nozzle);
    this.add(new THREE.TorusGeometry(0.07, 0.012, 8, 20), black, this.nozzle).position.z = 0.16;

    this.reverseBucket.position.set(0, -0.03, 1.77);
    this.root.add(this.reverseBucket);
    const bucket = new THREE.CylinderGeometry(0.105, 0.105, 0.23, 20, 1, true, -Math.PI / 2, Math.PI);
    bucket.rotateZ(Math.PI / 2);
    bucket.translate(0, -0.08, 0.04);
    this.add(bucket, black, this.reverseBucket);
    for (const x of [-0.115, 0.115]) {
      this.tube([new THREE.Vector3(x, 0, 0), new THREE.Vector3(x, -0.08, 0.05)], 0.014, black, this.reverseBucket, 4);
    }
    this.setReverseBucket(0);
  }
}
