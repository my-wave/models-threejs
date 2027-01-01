/**
 * Abstract car: builds body, chassis, wheels, glass, interior, lights and trim
 * from the analytic BodyShell, merges geometry per sub-group / removable part,
 * and applies the instance's damage configuration.
 *
 * Car frame: +Z forward, +Y up, +X = the car's left (driver) side. 1 unit = 1 m.
 */
import * as THREE from 'three';
import { DeformationManager, createRng, deformGeometry } from '../damage/DeformationManager';
import { createBodyPaintMaterial } from '../shaders/BodyPaint';
import { createGlassMaterial } from '../shaders/BrokenGlass';
import type { CarInstanceConfig, CarParts, CarSpec, WheelPosition, WindowName } from '../types';
import { BodyShell } from './BodyShell';
import { ALL_EDGES, box, grid, lerp, mergeAll, prep, rod, slab, smooth, v3, type EdgeFlags } from './geometry';
import { carMaterials, type CarMaterials } from './materials';
import { buildWheel, rideHeight } from './wheels';

type GroupKey = Exclude<keyof CarParts, 'wheels'>;
/** Front-face / rear-face point as [x, y] in metres. */
export type P2 = [number, number];
export type Quad = [P2, P2, P2, P2];
export type End = 1 | -1; // 1 = nose, -1 = tail

interface Bucket {
  group: GroupKey;
  name: string;
  material: THREE.Material;
  geometries: THREE.BufferGeometry[];
}

const UP = v3(0, 1, 0);

export abstract class CarBase {
  /** World placement (slot position and heading). */
  readonly group = new THREE.Group();
  /** Damage orientation: suspension tilt, flipped, on-side. */
  readonly rig = new THREE.Group();
  readonly parts: CarParts = {
    body: new THREE.Group(),
    chassis: new THREE.Group(),
    wheels: [],
    glass: new THREE.Group(),
    interior: new THREE.Group(),
    lights: new THREE.Group(),
    trim: new THREE.Group(),
  };

  protected readonly shell: BodyShell;
  protected readonly mats: CarMaterials;
  protected readonly paint: THREE.MeshPhysicalMaterial;
  protected readonly rng: () => number;
  private readonly deform: DeformationManager;
  private readonly buckets = new Map<string, Bucket>();
  private readonly ownMaterials: THREE.Material[] = [];

  constructor(readonly spec: CarSpec, readonly config: CarInstanceConfig) {
    this.shell = new BodyShell(spec);
    this.mats = carMaterials();
    this.rng = createRng(config.seed);
    this.deform = new DeformationManager(this.shell, config);
    this.paint = createBodyPaintMaterial({
      color: config.color,
      rustLevel: config.rustLevel,
      paintFade: config.paintFade,
      dentIntensity: config.dentIntensity,
      burn: config.burned ? 1 : 0,
      seed: (config.seed % 997) * 0.137,
    });
    this.ownMaterials.push(this.paint);
  }

  /** Model-specific face: grille, lamps, badges. */
  protected abstract buildFascia(): void;

  build(): this {
    this.buildBody();
    this.buildGreenhouse();
    this.buildInterior();
    this.buildChassis();
    this.buildTrim();
    this.buildFascia();
    this.flush();
    this.buildWheels();
    this.applyMissingParts();

    const { body, chassis, glass, interior, lights, trim, wheels } = this.parts;
    const named = { body, chassis, glass, interior, lights, trim };
    for (const [name, g] of Object.entries(named)) g.name = name;
    this.rig.add(body, chassis, glass, interior, lights, trim, ...wheels);
    this.group.add(this.rig);
    this.group.userData.car = this;
    this.settle();
    this.group.position.copy(this.config.position);
    this.group.rotation.y = this.config.rotationY;
    return this;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.geometry.userData.shared) o.geometry.dispose();
    });
    this.ownMaterials.forEach((m) => m.dispose());
  }

  // ─── Bucketing ───────────────────────────────────────────────────────────

  protected add(group: GroupKey, name: string, material: THREE.Material, ...geometries: THREE.BufferGeometry[]): void {
    // Only removable parts and glass keep their own mesh; all static pieces of a
    // sub-group are merged per material to keep draw calls low.
    const removable = group === 'glass' || /^(door|hood|trunk|bumperF)/.test(name);
    if (!removable) name = group;
    const key = `${group}/${name}/${material.uuid}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { group, name, material, geometries: [] };
      this.buckets.set(key, bucket);
    }
    bucket.geometries.push(...geometries);
  }

  private flush(): void {
    for (const b of this.buckets.values()) {
      b.geometries.forEach((g) => deformGeometry(g, this.shell, this.deform));
      const mesh = new THREE.Mesh(mergeAll(b.geometries), b.material);
      mesh.name = b.name;
      const isGlass = b.group === 'glass';
      mesh.castShadow = !isGlass;
      mesh.receiveShadow = true;
      if (isGlass) mesh.renderOrder = 2;
      this.parts[b.group].add(mesh);
    }
    this.buckets.clear();
  }

  // ─── Surface primitives ──────────────────────────────────────────────────

  /** Strip of flank between two height functions. */
  protected flank(
    side: 1 | -1,
    z0: number,
    z1: number,
    lo: (z: number) => number,
    hi: (z: number) => number,
    rows: number,
    edges: EdgeFlags = {},
    offset = 0,
  ): THREE.BufferGeometry {
    const s = this.shell;
    return grid(
      (u, v) => {
        const z = lerp(z0, z1, u);
        const y = lerp(lo(z), Math.max(lo(z), hi(z)), v);
        return v3(side * (s.sideX(z, y) + offset), y, z);
      },
      s.zSamples(z0, z1),
      rows,
      v3(side, 0, 0),
      edges,
    );
  }

  /** Hood / boot lid / ledge patch; `t0..t1` spans -1 (right) … 1 (left). */
  private top(z0: number, z1: number, t0: number, t1: number, edges: EdgeFlags = {}): THREE.BufferGeometry {
    const s = this.shell;
    return grid(
      (u, v) => {
        const z = lerp(z0, z1, u);
        const t = lerp(t0, t1, v);
        const y = s.belt(z);
        return v3(t * s.sideX(z, y), y + s.crown * (1 - t * t), z);
      },
      Math.max(1, Math.ceil((z1 - z0) / 0.06)),
      Math.max(1, Math.ceil((t1 - t0) * 10)),
      UP,
      edges,
    );
  }

  /** Nose or tail face between height fractions and across fractions. */
  private face(end: End, v0: number, v1: number, t0: number, t1: number, edges: EdgeFlags = {}): THREE.BufferGeometry {
    const s = this.shell;
    const z = end === 1 ? s.nose : s.tail;
    const belt = s.belt(z);
    return grid(
      (u, w) => {
        const t = lerp(t0, t1, u);
        const y = lerp(s.bottom(z), belt + s.crown * (1 - t * t), lerp(v0, v1, w));
        return v3(t * s.sideX(z, Math.min(y, belt)), y, z);
      },
      Math.max(2, Math.ceil((t1 - t0) * 14)),
      Math.max(2, Math.ceil((v1 - v0) * 14)),
      v3(0, 0, end),
      edges,
    );
  }

  // ─── Body shell ──────────────────────────────────────────────────────────

  private buildBody(): void {
    const s = this.shell;
    const p = this.paint;
    const suv = this.spec.bodyType === 'suv';
    const belt = (z: number) => s.belt(z);
    const bottom = (z: number) => s.bottom(z);
    const doorBottom = (z: number) => Math.min(Math.max(s.sill + 0.13, s.bottom(z) + 0.05), s.belt(z) - 0.1);
    const { doorFrontZ: dF, doorMidZ: dM, doorRearZ: dR } = s;

    for (const side of [1, -1] as const) {
      const L = side === 1 ? 'L' : 'R';
      this.add('body', 'shell', p,
        this.flank(side, dF, s.nose, bottom, belt, 16, { u0: true }),
        this.flank(side, s.tail, dR, bottom, belt, 16, { u1: true }),
        this.flank(side, dR, dF, bottom, doorBottom, 3, { v1: true }),
      );
      this.add('body', `doorF${L}`, p, this.flank(side, dM, dF, doorBottom, belt, 14, ALL_EDGES));
      this.add('body', `doorR${L}`, p, this.flank(side, dR, dM, doorBottom, belt, 14, ALL_EDGES));
      // Rounded shoulders: fender tops and the ledge under the side glass
      const t = (a: number, b: number): [number, number] => (side === 1 ? [a, b] : [-b, -a]);
      this.add('body', 'shell', p,
        this.top(s.cowlZ, s.nose, ...t(0.83, 1)),
        this.top(s.rearBaseZ, s.cowlZ, ...t(0.9, 1)),
        this.top(s.tail, s.rearBaseZ, ...t(0.8, 1)),
      );
    }

    // Hood
    this.add('body', 'hood', p, this.top(s.cowlZ + 0.03, s.nose - 0.06, -0.83, 0.83, ALL_EDGES));
    this.add('body', 'shell', p,
      this.top(s.cowlZ, s.cowlZ + 0.03, -0.83, 0.83),
      this.top(s.nose - 0.06, s.nose, -0.83, 0.83),
      this.face(1, 0, 1, -1, 1),
    );

    // Tail: boot lid (sedan / liftback) or tailgate skin (SUV)
    const split = suv ? 0.45 : 0.62;
    if (s.rearBaseZ - s.tail > 0.14) {
      this.add('body', 'trunk', p, this.top(s.tail + 0.03, s.rearBaseZ - 0.03, -0.8, 0.8, ALL_EDGES));
      this.add('body', 'shell', p,
        this.top(s.tail, s.tail + 0.03, -0.8, 0.8),
        this.top(s.rearBaseZ - 0.03, s.rearBaseZ, -0.8, 0.8),
      );
    } else {
      this.add('body', 'shell', p, this.top(s.tail, s.rearBaseZ, -0.8, 0.8));
    }
    this.add('body', 'trunk', p, this.face(-1, split, 1, -0.76, 0.76, { u0: true, u1: true, v0: true }));
    this.add('body', 'shell', p,
      this.face(-1, 0, split, -1, 1, { v1: true }),
      this.face(-1, split, 1, -1, -0.76, { u1: true }),
      this.face(-1, split, 1, 0.76, 1, { u0: true }),
    );
  }

  // ─── Greenhouse: roof, pillars, glass ────────────────────────────────────

  private buildGreenhouse(): void {
    const s = this.shell;
    const p = this.paint;
    const type = this.spec.bodyType;
    const dM = s.doorMidZ;

    // Roof
    this.add('body', 'shell', p, grid(
      (u, v) => {
        const t = v * 2 - 1;
        const q = 1 - t * t;
        const z = lerp(s.roofRearZ - 0.06 * q, s.roofFrontZ + 0.07 * q, u);
        const zc = lerp(s.roofRearZ, s.roofFrontZ, u);
        return v3(t * s.cabinX(zc, 1), s.roofY + s.crown * q + 0.012 * Math.sin(Math.PI * u) * q, z);
      },
      24, 14, UP,
    ));

    const rearSill = type === 'suv' ? 0.09 : 0.02;
    const rearHead = type === 'suv' ? 0.88 : 0.98;

    // Windshield and backlight
    const screen = (end: End, v0: number, v1: number) =>
      grid(
        (u, w) => {
          const t = u * 2 - 1;
          const q = 1 - t * t;
          const v = lerp(v0, v1, w);
          const edgeZ = end === 1 ? s.frontZ(v) : s.rearZ(v);
          const z = edgeZ + end * (end === 1 ? 0.07 : 0.06) * q;
          return v3(t * s.cabinX(edgeZ, v), s.cabinY(edgeZ, v) + s.crown * q, z);
        },
        18, 12, v3(0, 0.5, end),
        ALL_EDGES,
      );
    this.pane('windshield', 'windshield', screen(1, 0, 1));
    this.pane('rearWindow', 'rearWindow', screen(-1, rearSill, rearHead));
    if (type === 'suv') {
      for (const [a, b] of [[0, rearSill], [rearHead, 1]] as const) this.add('body', 'shell', p, screen(-1, a, b));
    }

    // Side glass and pillars share one parametric side plane
    const lo = 0.045;
    const hi = 0.9;
    const plane = (
      side: 1 | -1, za: (v: number) => number, zb: (v: number) => number,
      v0: number, v1: number, edges: EdgeFlags = {}, offset = 0,
    ) =>
      grid(
        (u, w) => {
          const v = lerp(v0, v1, w);
          const a = za(v);
          const z = lerp(a, Math.max(a, zb(v)), u);
          return v3(side * (s.cabinX(z, v) + offset), s.cabinY(z, v), z);
        },
        14, 8, v3(side, 0, 0), edges,
      );

    const front = (v: number) => s.frontZ(v);
    const rear = (v: number) => s.rearZ(v);
    const at = (z: number) => () => z;
    const rearGlassBack = (v: number) =>
      type === 'suv' ? Math.max(s.doorRearZ + 0.1, rear(v) + 0.12) : Math.max(rear(v) + (type === 'liftback' ? 0.28 : 0.2), s.doorRearZ - 0.12);

    for (const side of [1, -1] as const) {
      const L = side === 1 ? 'L' : 'R';
      const FR = side === 1 ? 'Left' : 'Right';
      this.pane(`front${FR}` as WindowName, `front${FR}`, plane(side, at(dM + 0.035), (v) => front(v) - 0.075, lo, hi, ALL_EDGES));
      this.pane(`rear${FR}` as WindowName, `rear${FR}`, plane(side, rearGlassBack, at(dM - 0.045), lo, hi, ALL_EDGES));

      // A-pillar, roof rail
      this.add('body', 'shell', p,
        plane(side, (v) => front(v) - 0.075, front, 0, 1),
        plane(side, rear, front, hi, 1),
      );
      // Belt weather-strip and B-pillar
      this.add('trim', 'seals', this.mats.gloss,
        plane(side, rear, (v) => front(v) - 0.075, 0, lo),
        plane(side, at(dM - 0.045), at(dM + 0.035), lo, hi, {}, 0.003),
      );

      if (type === 'suv') {
        const dpost = (v: number) => rear(v) + 0.17;
        this.add('body', 'shell', p,
          plane(side, (v) => rearGlassBack(v) - 0.085, rearGlassBack, lo, hi),
          plane(side, rear, dpost, lo, hi),
        );
        this.pane(`rear${FR}` as WindowName, `quarter${L}`, plane(side, dpost, (v) => rearGlassBack(v) - 0.085, lo, hi, ALL_EDGES));
      } else {
        this.add('body', 'shell', p, plane(side, rear, rearGlassBack, lo, hi, { u1: true }));
      }
    }
  }

  private pane(state: WindowName, name: string, geo: THREE.BufferGeometry): void {
    const w = this.config.windows.find((x) => x.name === state);
    if (w?.missing) {
      geo.dispose();
      return;
    }
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const size = new THREE.Vector2(0.1, 0.1);
    for (let i = 0; i < uv.count; i++) size.set(Math.max(size.x, uv.getX(i)), Math.max(size.y, uv.getY(i)));
    const big = name === 'windshield' || name === 'rearWindow';
    const material = createGlassMaterial({
      broken: w?.broken ?? false,
      frosted: w?.frosted ?? false,
      size,
      seed: (this.config.seed % 1000) + name.length * 7.3 + name.charCodeAt(name.length - 1),
      silhouette: big ? 0 : 0.35,
      dirt: this.config.damage === 'pristine' ? 0.25 : 0.4 + this.config.rustLevel * 0.5,
      hole: this.config.dentIntensity > 0.6 ? 0.2 + this.rng() * 0.2 : this.rng() * 0.14,
    });
    this.ownMaterials.push(material);
    this.add('glass', name, material, geo);
  }

  // ─── Interior ────────────────────────────────────────────────────────────

  private buildInterior(): void {
    const s = this.shell;
    const { fabric, cabinPlastic } = this.mats;
    const floor = s.sill + 0.12;
    const width = (s.hw - 0.13) * 2;
    const cabinLen = s.cowlZ - s.rearBaseZ;
    const beltMid = s.belt(s.doorMidZ);

    this.add('interior', 'cabin', cabinPlastic,
      box(width, 0.03, cabinLen - 0.2, 0, floor, s.rearBaseZ + cabinLen / 2),
      box(width, s.belt(s.cowlZ) - floor - 0.12, 0.05, 0, (floor + s.belt(s.cowlZ) - 0.12) / 2, s.cowlZ - 0.02),
      // Dashboard slab, instrument hood, centre console
      slab(width, 0.2, 0.3, 0.07).translate(0, s.belt(s.cowlZ) - 0.14, s.cowlZ - 0.15),
      slab(0.34, 0.1, 0.12, 0.04).translate(0.37, s.belt(s.cowlZ) - 0.05, s.cowlZ - 0.27),
      slab(0.22, 0.26, 0.75, 0.05).translate(0, floor + 0.13, s.doorMidZ + 0.25),
      rod(v3(0.37, s.belt(s.cowlZ) - 0.17, s.cowlZ - 0.24), v3(0.37, s.belt(s.cowlZ) - 0.08, s.cowlZ - 0.44), 0.025),
    );

    const wheel = new THREE.TorusGeometry(0.17, 0.021, 10, 28);
    wheel.rotateX(-0.42);
    wheel.translate(0.37, s.belt(s.cowlZ) - 0.08, s.cowlZ - 0.45);
    this.add('interior', 'cabin', cabinPlastic, prep(wheel), box(0.32, 0.03, 0.03, 0.37, s.belt(s.cowlZ) - 0.08, s.cowlZ - 0.45, -0.42));

    const backTop = Math.min(beltMid + 0.17, s.roofY - 0.25);
    const seatY = floor + 0.2;
    const backH = backTop - seatY;
    const seat = (x: number, z: number, w: number, headrests: number[]) => {
      this.add('interior', 'seats', fabric,
        slab(w, 0.14, 0.46, 0.05, 0.025).translate(x, seatY, z + 0.18),
        slab(w, backH, 0.13, 0.08, 0.03).rotateX(-0.2).translate(x, seatY + backH / 2, z - 0.08),
        ...headrests.map((hx) => slab(0.22, 0.15, 0.1, 0.05, 0.025).translate(hx, backTop + 0.09, z - 0.17)),
      );
    };
    const frontZ = s.doorMidZ + 0.16;
    seat(0.38, frontZ, 0.48, [0.38]);
    seat(-0.38, frontZ, 0.48, [-0.38]);
    seat(0, Math.max(s.doorRearZ + 0.08, s.rearBaseZ + 0.32), width - 0.26, [-0.4, 0.4]);
  }

  // ─── Chassis and engine bay ──────────────────────────────────────────────

  private wheelX(): number {
    return this.shell.hw - this.spec.tyreWidth / 2 - 0.035;
  }

  private buildChassis(): void {
    const s = this.shell;
    const m = this.mats;
    const R = this.spec.wheelRadius;
    const y = s.sill + 0.08;
    const wx = this.wheelX();
    const inner = (wx - this.spec.tyreWidth / 2 - 0.05) * 2;
    const between = this.spec.wheelbase - s.archR * 2;

    this.add('chassis', 'frame', m.chassis,
      box((s.hw - 0.09) * 2, 0.035, between, 0, y, (s.axleF + s.axleR) / 2),
      box(inner, 0.03, s.archR * 2, 0, y + 0.1, s.axleR),
      box(inner, 0.03, s.nose - s.axleF + s.archR - 0.2, 0, y, (s.nose - 0.2 + s.axleF - s.archR) / 2),
      box(inner, 0.03, s.axleR - s.archR - s.tail - 0.08, 0, y + 0.18, (s.axleR - s.archR + s.tail + 0.08) / 2),
      // Longitudinal rails, transmission tunnel and cross members
      box(0.09, 0.09, this.spec.length - 0.75, 0.43, y - 0.03, 0),
      box(0.09, 0.09, this.spec.length - 0.75, -0.43, y - 0.03, 0),
      box(0.24, 0.1, between, 0, y + 0.04, (s.axleF + s.axleR) / 2),
      box(inner, 0.07, 0.09, 0, y - 0.02, s.axleF - 0.28),
      box(inner, 0.07, 0.09, 0, y - 0.02, s.axleR + 0.3),
      // Fuel tank
      slab(0.72, 0.16, 0.5, 0.05).translate(-0.05, y - 0.02, s.axleR + 0.55),
      // Boot floor
      box(inner, 0.02, Math.max(0.1, s.rearBaseZ - s.tail - 0.1), 0, R + 0.16, (s.rearBaseZ + s.tail + 0.1) / 2),
    );

    // Exhaust run with muffler
    const ex = (x: number, yy: number, z: number) => v3(x, yy, z);
    this.add('chassis', 'exhaust', m.exhaust,
      rod(ex(0.2, y - 0.05, s.axleF - 0.2), ex(-0.2, y - 0.06, s.doorMidZ), 0.032),
      rod(ex(-0.2, y - 0.06, s.doorMidZ), ex(-0.3, y - 0.04, s.axleR + 0.1), 0.032),
      rod(ex(-0.3, y - 0.04, s.axleR + 0.1), ex(-0.5, y + 0.06, s.axleR - s.archR), 0.032),
      rod(ex(-0.25, y + 0.06, s.axleR - s.archR - 0.06), ex(-0.6, y + 0.06, s.axleR - s.archR - 0.06), 0.085, 14),
      rod(ex(-0.55, y + 0.06, s.axleR - s.archR - 0.06), ex(-0.56, y + 0.04, s.tail + 0.06), 0.034),
    );

    // Suspension: rear torsion beam, front lower arms, springs and dampers
    for (const za of [s.axleF, s.axleR]) {
      for (const side of [1, -1]) {
        this.add('chassis', 'suspension', m.chassis,
          rod(v3(side * 0.32, y, za + 0.2), v3(side * (wx - 0.08), R - 0.09, za), 0.027),
          rod(v3(side * 0.32, y, za - 0.16), v3(side * (wx - 0.08), R - 0.09, za), 0.027),
          rod(v3(side * 0.2, R, za), v3(side * (wx - 0.06), R, za), 0.024),
          rod(v3(side * (wx - 0.17), R - 0.06, za - 0.05), v3(side * (wx - 0.24), R + s.archR - 0.02, za - 0.07), 0.022),
        );
        const helix: THREE.Vector3[] = [];
        for (let i = 0; i <= 80; i++) {
          const a = (i / 80) * Math.PI * 2 * 5.5;
          helix.push(v3(side * (wx - 0.2) + Math.cos(a) * 0.065, R - 0.02 + (i / 80) * (s.archR - 0.04), za - 0.055 + Math.sin(a) * 0.065));
        }
        this.add('chassis', 'springs', m.spring, prep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 110, 0.012, 5)));

        const liner = new THREE.CylinderGeometry(s.archR - 0.004, s.archR - 0.004, 0.36, 22, 1, true, 0, Math.PI);
        liner.rotateZ(Math.PI / 2);
        liner.translate(side * (s.halfWidth(za) - 0.2), R, za);
        this.add('chassis', 'liners', m.plastic, prep(liner));
        this.add('chassis', 'liners', m.plastic, box(0.02, s.archR, s.archR * 2, side * (s.halfWidth(za) - 0.38), R + s.archR / 2, za));
      }
      this.add('chassis', 'suspension', m.chassis, rod(v3(-0.45, R - 0.04, za - 0.14), v3(0.45, R - 0.04, za - 0.14), 0.035));
    }

    // Engine bay (visible when the hood is gone)
    const top = s.belt(s.axleF) - 0.1;
    const ez = s.axleF + 0.04;
    this.add('chassis', 'engine', m.engine,
      slab(0.52, 0.3, 0.42, 0.06, 0.02).translate(0.06, top - 0.25, ez),
      slab(0.42, 0.09, 0.3, 0.03).translate(0.06, top - 0.065, ez),
      rod(v3(-0.18, top - 0.12, ez + 0.23), v3(0.32, top - 0.12, ez + 0.23), 0.045),
      rod(v3(-0.4, top - 0.18, ez), v3(-0.2, top - 0.25, ez), 0.07),
      box(0.72, 0.34, 0.05, 0, top - 0.22, s.nose - 0.24),
    );
    this.add('chassis', 'engine', m.plastic,
      slab(0.24, 0.17, 0.2, 0.03).translate(0.48, top - 0.16, ez + 0.12),
      slab(0.3, 0.12, 0.28, 0.05).translate(-0.44, top - 0.1, ez + 0.08),
      slab(0.22, 0.04, 0.2, 0.05).translate(0.06, top - 0.005, ez),
      rod(v3(-0.4, top - 0.1, ez + 0.08), v3(-0.1, top - 0.04, ez + 0.05), 0.045),
    );
  }

  // ─── Trim ────────────────────────────────────────────────────────────────

  private buildTrim(): void {
    const s = this.shell;
    const m = this.mats;
    const R = this.spec.wheelRadius;

    // Lower bumper lips and diffuser
    for (const end of [1, -1] as const) {
      const z = end === 1 ? s.nose : s.tail;
      const name = end === 1 ? 'bumperF' : 'bumperR';
      const w = s.sideX(z, s.bottom(z) + 0.08);
      const y = s.bottom(z);
      this.frontPatch(name, 'trim', m.plastic, [[-w, y - 0.035], [w, y - 0.035], [w, y + 0.1], [-w, y + 0.1]], 0.012, false, end);
      for (const side of [1, -1] as const) {
        this.add('trim', name, m.plastic, this.flank(side,
          end === 1 ? s.nose - 0.34 : s.tail, end === 1 ? s.nose : s.tail + 0.34,
          (zz) => s.bottom(zz) - 0.035, (zz) => s.bottom(zz) + 0.1, 3, {}, 0.012));
      }
    }

    for (const side of [1, -1] as const) {
      const L = side === 1 ? 'L' : 'R';
      // Rocker panel
      this.add('trim', 'rocker', m.plastic, this.flank(side, s.axleR + s.archR, s.axleF - s.archR,
        () => s.sill - 0.015, () => s.sill + (this.spec.cladding ? 0.12 : 0.055), 3, {}, 0.01));

      // Wheel-arch cladding on crossovers
      if (this.spec.cladding) {
        for (const za of [s.axleF, s.axleR]) {
          const a0 = Math.asin((s.sill + 0.03 - R) / s.archR);
          this.add('trim', 'arches', m.plastic, grid(
            (u, v) => {
              const a = lerp(a0, Math.PI - a0, u);
              const r = s.archR + lerp(-0.012, 0.07, v);
              const z = za + Math.cos(a) * r;
              const y = R + Math.sin(a) * r;
              return v3(side * (s.sideX(z, y) + 0.006 + 0.012 * Math.sin(Math.PI * v)), y, z);
            },
            36, 3, v3(side, 0, 0),
          ));
        }
      }

      // Door handles
      for (const [door, z] of [[`doorF${L}`, s.doorMidZ + 0.18], [`doorR${L}`, s.doorRearZ + 0.28]] as const) {
        const y = s.belt(z) - 0.13;
        this.add('trim', door, m.chrome, slab(0.03, 0.036, 0.17, 0.012, 0.006).translate(side * (s.sideX(z, y) + 0.012), y, z));
      }

      // Side mirrors (often smashed off on wrecks)
      if (this.rng() > this.config.dentIntensity * 0.45) {
        const z = s.doorFrontZ - 0.07;
        const y = s.belt(z) + 0.07;
        const x = s.sideX(z, s.belt(z));
        this.add('trim', `doorF${L}`, this.paint, slab(0.21, 0.13, 0.1, 0.055, 0.03).translate(side * (x + 0.12), y, z));
        this.add('trim', `doorF${L}`, m.plastic, rod(v3(side * (x - 0.04), y - 0.07, z), v3(side * (x + 0.07), y - 0.02, z), 0.022));
        this.add('trim', `doorF${L}`, m.headOff, box(0.17, 0.095, 0.006, side * (x + 0.12), y, z - 0.053));
      }

      // Roof rails
      if (this.spec.roofRails) {
        const x = side * (this.spec.roofHalfWidth - 0.07);
        const top = s.roofY + s.crown * 0.55;
        const a = s.roofRearZ + 0.06;
        const b = s.roofFrontZ - 0.04;
        const path = new THREE.CatmullRomCurve3([
          v3(x, top - 0.02, a), v3(x, top + 0.06, a + 0.14), v3(x, top + 0.075, (a + b) / 2), v3(x, top + 0.055, b - 0.14), v3(x, top - 0.02, b),
        ]);
        this.add('trim', 'rails', m.chrome, prep(new THREE.TubeGeometry(path, 30, 0.018, 7)));
      }

      if (this.spec.sideSteps) {
        const len = this.spec.wheelbase - s.archR * 2 - 0.06;
        const zc = (s.axleF + s.axleR) / 2;
        this.add('trim', 'steps', m.chrome, slab(0.17, 0.06, len, 0.025).translate(side * (s.hw - 0.01), s.sill - 0.04, zc));
        this.add('trim', 'steps', m.plastic, box(0.11, 0.012, len - 0.1, side * (s.hw - 0.01), s.sill - 0.008, zc));
      }
    }

    // Wipers
    const y0 = s.belt(s.cowlZ) + s.crown + 0.014;
    for (const x of [0.5, -0.12]) {
      this.add('trim', 'wipers', m.plastic, rod(v3(x, y0, s.cowlZ + 0.08), v3(x - 0.52, y0 + 0.025, s.cowlZ + 0.045), 0.009, 6));
    }
    // Shark-fin antenna
    this.add('trim', 'antenna', m.gloss, slab(0.035, 0.08, 0.2, 0.015).rotateX(0.25).translate(0, s.roofY + s.crown + 0.025, s.roofRearZ + 0.18));

    // Number plates
    const yf = s.bottom(s.nose) + 0.17;
    this.frontPatch('plates', 'trim', m.plate, [[-0.26, yf - 0.056], [0.26, yf - 0.056], [0.26, yf + 0.056], [-0.26, yf + 0.056]], 0.028, false);
    const yr = lerp(s.bottom(s.tail), s.belt(s.tail), this.spec.bodyType === 'suv' ? 0.58 : 0.5);
    this.frontPatch('plates', 'trim', m.plate, [[-0.26, yr - 0.056], [0.26, yr - 0.056], [0.26, yr + 0.056], [-0.26, yr + 0.056]], 0.022, false, -1);
    // Exhaust tip
    this.add('trim', 'tip', m.exhaust, rod(v3(-0.56, s.bottom(s.tail) + 0.04, s.tail + 0.22), v3(-0.56, s.bottom(s.tail) + 0.04, s.tail + 0.02), 0.045, 14));
  }

  // ─── Fascia helpers for subclasses ───────────────────────────────────────

  /**
   * Quad on the nose (end = 1) or tail (end = -1) face, given as
   * inner-bottom, outer-bottom, outer-top, inner-top. `mirror` adds -x copy.
   */
  protected frontPatch(
    name: string, group: GroupKey, material: THREE.Material, quad: Quad,
    offset = 0.008, mirror = true, end: End = 1,
  ): void {
    const s = this.shell;
    const zEnd = end === 1 ? s.nose : s.tail;
    const [a, b, c, d] = quad;
    for (const side of mirror ? [1, -1] : [1]) {
      this.add(group, name, material, grid(
        (u, v) => {
          const x0 = lerp(a[0], d[0], v);
          const y0 = lerp(a[1], d[1], v);
          const x1 = lerp(b[0], c[0], v);
          const y1 = lerp(b[1], c[1], v);
          const y = lerp(y0, y1, u);
          const limit = s.sideX(zEnd, Math.min(y, s.belt(zEnd))) - 0.004;
          const x = THREE.MathUtils.clamp(lerp(x0, x1, u), -limit, limit);
          return v3(side * x, y, zEnd + end * offset);
        },
        14, 5, v3(0, 0, end),
      ));
    }
  }

  protected rearPatch(name: string, material: THREE.Material, quad: Quad, offset = 0.01, mirror = true, group: GroupKey = 'lights'): void {
    this.frontPatch(name, group, material, quad, offset, mirror, -1);
  }

  /** Lamp cluster wrapping round the corner onto the flank. */
  protected wrapLamp(end: End, material: THREE.Material, length: number, y0: number, y1: number, taper = 0.6): void {
    const s = this.shell;
    const tip = end === 1 ? s.nose : s.tail;
    for (const side of [1, -1] as const) {
      this.add('lights', end === 1 ? 'head' : 'tail', material, grid(
        (u, v) => {
          const z = tip - end * length * (1 - u);
          const mid = (y0 + y1) / 2;
          const h = lerp(1 - taper, 1, smooth(0, 1, u));
          const y = lerp(mid + (y0 - mid) * h, mid + (y1 - mid) * h, v) + (1 - u) * (y1 - y0) * 0.25;
          return v3(side * (s.sideX(z, Math.min(y, s.belt(z))) + 0.007), Math.min(y, s.belt(z) + 0.004), z);
        },
        10, 4, v3(side, 0, 0),
      ));
    }
  }

  /** Tube following a polyline drawn on the nose / tail face. */
  protected line(
    name: string, material: THREE.Material, points: P2[], radius = 0.01,
    closed = false, end: End = 1, offset = 0.018,
  ): void {
    const z = (end === 1 ? this.shell.nose : this.shell.tail) + end * offset;
    const pts = points.map(([x, y]) => v3(x, y, z));
    if (closed) pts.push(pts[0].clone());
    // Subdivide so the tube follows the bowed bumper
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    this.add('trim', name, material, prep(new THREE.TubeGeometry(path, Math.max(24, pts.length * 14), radius, 6)));
  }

  /** Row of vertical grille slats between x0 and x1. */
  protected slats(x0: number, x1: number, count: number, y0: number, y1: number, width = 0.014, offset = 0.017): void {
    for (let i = 0; i < count; i++) {
      const x = lerp(x0, x1, count === 1 ? 0.5 : i / (count - 1));
      this.frontPatch('grille', 'trim', this.mats.chrome,
        [[x - width / 2, y0], [x + width / 2, y0], [x + width / 2, y1], [x - width / 2, y1]], offset, false);
    }
  }

  /** Horizontal grille bar. */
  protected bar(y: number, halfWidth: number, thickness: number, material: THREE.Material = this.mats.chrome, offset = 0.018): void {
    this.frontPatch('grille', 'trim', material,
      [[-halfWidth, y - thickness / 2], [halfWidth, y - thickness / 2], [halfWidth, y + thickness / 2], [-halfWidth, y + thickness / 2]],
      offset, false);
  }

  /** Round manufacturer roundel (ring + recessed disc). */
  protected badge(y: number, radius: number, end: End = 1, stretch = 1): void {
    const z = (end === 1 ? this.shell.nose : this.shell.tail) + end * 0.03;
    const ring = new THREE.TorusGeometry(radius, radius * 0.16, 8, 24);
    ring.scale(stretch, 1, 1);
    ring.translate(0, y, z);
    const disc = new THREE.CircleGeometry(radius * 0.95, 24);
    disc.scale(stretch, 1, 1);
    if (end === -1) disc.rotateY(Math.PI);
    disc.translate(0, y, z - end * 0.004);
    this.add('trim', 'badge', this.mats.chrome, prep(ring));
    this.add('trim', 'badge', this.mats.gloss, prep(disc));
  }

  protected lampMaterial(kind: 'head' | 'tail'): THREE.Material {
    const m = this.mats;
    const wrecked = this.config.burned || this.rng() < this.config.dentIntensity * 0.35;
    if (wrecked) return m.headDead;
    if (kind === 'head') return this.config.headlightsOn ? m.headLit : m.headOff;
    return this.config.headlightsOn ? m.tailLit : m.tailOff;
  }

  // ─── Wheels, damage, resting pose ────────────────────────────────────────

  private buildWheels(): void {
    const s = this.shell;
    const x = this.wheelX();
    for (const w of this.config.wheels) {
      const front = w.name[0] === 'F';
      const left = w.name[1] === 'L';
      w.offset.set(left ? x : -x, this.spec.wheelRadius, front ? s.axleF : s.axleR);
      const wheel = buildWheel(this.spec, w, this.mats);
      wheel.position.copy(w.offset);
      // Random steering angle and spin so parked wrecks don't look cloned
      const steer = front ? ((this.config.seed % 11) - 5) * 0.045 : 0;
      wheel.rotation.y = (left ? 0 : Math.PI) + (w.exists ? steer : 0);
      this.parts.wheels.push(wheel);
    }
  }

  private applyMissingParts(): void {
    const c = this.config;
    const hidden = new Set<string>();
    if (c.missingHood) hidden.add('hood');
    if (c.missingTrunk) hidden.add('trunk');
    if (c.missingDoorFL) hidden.add('doorFL').add('frontLeft');
    if (c.missingDoorFR) hidden.add('doorFR').add('frontRight');
    if (c.missingDoorRL) hidden.add('doorRL').add('rearLeft');
    if (c.missingDoorRR) hidden.add('doorRR').add('rearRight');
    if (c.crashFront && c.dentIntensity > 0.7) hidden.add('bumperF');
    const { body, glass, trim } = this.parts;
    for (const group of [body, glass, trim]) {
      for (const child of group.children) if (hidden.has(child.name)) child.visible = false;
    }
  }

  /** Tilt on the suspension, or roll onto side / roof, then rest on ground. */
  private settle(): void {
    const c = this.config;
    const R = this.spec.wheelRadius;
    const drop = (n: WheelPosition['name']) => {
      const w = c.wheels.find((x) => x.name === n);
      return w ? R - rideHeight(this.spec, w) : 0;
    };
    const [fl, fr, rl, rr] = [drop('FL'), drop('FR'), drop('RL'), drop('RR')];
    const pitch = (fl + fr - rl - rr) / 2 / this.spec.wheelbase;
    const roll = (fl + rl - fr - rr) / 2 / (this.wheelX() * 2);

    const jitter = ((c.seed % 13) - 6) * 0.007;
    if (c.flipped) this.rig.rotation.set(jitter, 0, Math.PI + jitter * 0.6);
    else if (c.onSide) this.rig.rotation.set(jitter * 0.5, 0, (c.seed % 2 ? 1 : -1) * (Math.PI / 2 + 0.03));
    else {
      this.rig.rotation.set(pitch, 0, -roll);
      this.rig.position.y = -(fl + fr + rl + rr) / 4;
      return;
    }
    this.rig.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(this.rig, true);
    this.rig.position.set(-(bounds.min.x + bounds.max.x) / 2, -bounds.min.y - 0.025, 0);
  }
}
