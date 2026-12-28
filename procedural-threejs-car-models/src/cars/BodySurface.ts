import { clamp, lerp, monotoneCurve } from "./math";
import type { CarConfig } from "./types";

/**
 * Analytic description of a body shell. +X is forward, +Y up, +Z to the right.
 * Every part (shell, glass, lamps, grilles, seams) samples this single source of truth.
 */
export class BodySurface {
  readonly halfLength: number;
  readonly halfWidth: number;
  readonly floor: number;
  readonly xFront: number;
  readonly xRear: number;
  readonly axles: [number, number];
  readonly archRadius: number;
  readonly wellZ: number;
  private readonly topCurve: (d: number) => number;

  constructor(readonly config: CarConfig) {
    const { dimensions: dim, body, wheels, arches } = config;
    this.halfLength = dim.length / 2;
    this.halfWidth = (body.shellWidth ?? dim.width) / 2;
    this.floor = dim.groundClearance;
    // default insets leave room for lamps, plates and tailpipes inside the quoted length
    this.xFront = this.halfLength - (body.frontInset ?? 0.036);
    this.xRear = -this.halfLength + (body.rearInset ?? 0.034);
    const front = this.halfLength - dim.frontOverhang;
    this.axles = [front, front - dim.wheelbase];
    this.archRadius = wheels.radius + arches.gap;
    this.wellZ = dim.width / 2 - wheels.width - 0.09;
    this.topCurve = monotoneCurve(body.top);
  }

  /** Convert "distance from front" (used in configs) to model X. */
  x = (d: number) => this.halfLength - d;

  topAt(x: number) {
    return this.topCurve(this.halfLength - x);
  }

  floorAt(x: number) {
    const { noseLift, tailLift } = this.config.body;
    const nose = clamp(1 - (this.xFront - x) / 0.5);
    const tail = clamp(1 - (x - this.xRear) / 0.65);
    return this.floor + noseLift * nose * nose + tailLift * tail * tail;
  }

  /** Lower edge of the outer skin, including the wheel arch cut-outs. */
  sillAt(x: number) {
    let y = this.floorAt(x);
    const r = this.config.wheels.radius;
    for (const axle of this.axles) {
      const dx = x - axle;
      if (Math.abs(dx) < this.archRadius) y = Math.max(y, r + Math.sqrt(this.archRadius ** 2 - dx * dx));
    }
    return y;
  }

  /** Plan-view half width: rounded corners plus subtle waisting between the arches. */
  widthAt(x: number) {
    const b = this.config.body;
    const corner = (dist: number, len: number, taper: number) => {
      if (dist >= len) return 1;
      const k = 1 - clamp(dist / len);
      return 1 - taper * (1 - Math.sqrt(Math.max(0, 1 - k * k)));
    };
    const mid = (this.axles[0] + this.axles[1]) / 2;
    const waist = 1 - 0.022 * Math.exp(-(((x - mid) / (this.config.dimensions.wheelbase * 0.24)) ** 2));
    return (
      this.halfWidth * waist *
      corner(this.xFront - x, b.noseRound, b.noseTaper) *
      corner(x - this.xRear, b.tailRound, b.tailTaper)
    );
  }

  /** Half cross-section from the centre of the floor to the centre of the deck, as [z, y]. */
  ring(x: number): [number, number][] {
    const w = this.widthAt(x);
    const floor = this.floorAt(x);
    const sill = this.sillAt(x);
    const top = this.topAt(x);
    const h = top - floor;
    const well = Math.min(this.wellZ, w * 0.8);
    const skin: [number, number][] = [
      [w * 0.95, floor + 0.01],
      [w * 0.99, floor + h * 0.14],
      [w * 1.0, floor + h * 0.34],
      [w * 0.992, floor + h * 0.52],
      [w * 0.962, floor + h * 0.66],
      [w * 0.988, floor + h * 0.75],
      [w * 0.968, floor + h * 0.87],
      [w * 0.93, top - 0.035],
    ];
    // keep the skin above the arch opening without collapsing triangles
    const clamped = skin.map(([z, y], i): [number, number] => [z, Math.min(Math.max(y, sill + i * 0.006), top - 0.03 + i * 0.001)]);
    return [
      [0, floor],
      [well, floor],
      [well, Math.max(sill + 0.004, floor + 0.004)],
      ...clamped,
      [w * 0.875, top - 0.006],
      [w * 0.76, top + 0.004],
      [w * 0.56, top + 0.008],
      [w * 0.3, top + 0.022],
      [0, top + 0.026],
    ];
  }

  /** Half width of the outer skin at height y. */
  sideZ(x: number, y: number) {
    const ring = this.ring(x);
    for (let i = 3; i < ring.length - 1; i++) {
      const [z0, y0] = ring[i];
      const [z1, y1] = ring[i + 1];
      if (y <= y1) return y <= y0 ? z0 : lerp(z0, z1, (y - y0) / Math.max(y1 - y0, 1e-6));
    }
    return ring[ring.length - 4][0];
  }

  private contains(x: number, z: number, y: number) {
    if (y < this.floorAt(x) - 1e-4) return false;
    if (z > this.sideZ(x, y) + 1e-4) return false;
    return y <= this.topAt(x) + 0.026;
  }

  /** X of the nose (dir = 1) or tail (dir = -1) surface at lateral position z, height y. */
  endX(z: number, y: number, dir: 1 | -1) {
    const az = Math.abs(z);
    const end = dir === 1 ? this.xFront : this.xRear;
    if (this.contains(end, az, y)) return end;
    let outside = end;
    let inside = end - dir * 1.3;
    for (let i = 0; i < 18; i++) {
      const mid = (outside + inside) / 2;
      if (this.contains(mid, az, y)) inside = mid;
      else outside = mid;
    }
    return inside;
  }
}
