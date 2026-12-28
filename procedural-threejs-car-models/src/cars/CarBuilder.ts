import * as THREE from "three";
import { BodySurface } from "./BodySurface";
import { box, drapedShape, mesh, shapeFrom, tube, type V2 } from "./geometry";
import type { MaterialKey, Materials } from "./materials";
import type { CarConfig } from "./types";

export type End = "front" | "rear";

/** Build context shared by all part generators. */
export class CarBuilder {
  readonly group = new THREE.Group();
  readonly surface: BodySurface;

  constructor(readonly config: CarConfig, readonly materials: Materials) {
    this.surface = new BodySurface(config);
  }

  add(geometry: THREE.BufferGeometry, material: MaterialKey, position?: [number, number, number], parent: THREE.Object3D = this.group) {
    const m = mesh(geometry, this.materials[material], material !== "glass" && material !== "lens");
    if (position) m.position.set(...position);
    parent.add(m);
    return m;
  }

  box(size: [number, number, number], position: [number, number, number], material: MaterialKey, radius = 0.015) {
    return this.add(box(...size, radius), material, position);
  }

  /** A 3D point on the nose or tail, lifted `offset` metres off the skin. */
  endPoint(end: End, z: number, y: number, offset = 0) {
    const dir = end === "front" ? 1 : -1;
    return new THREE.Vector3(this.surface.endX(z, y, dir) + dir * offset, y, z);
  }

  /** A 3D point on the flank; side = ±1. */
  sidePoint(side: number, x: number, y: number, offset = 0) {
    return new THREE.Vector3(x, y, side * (this.surface.sideZ(x, y) + offset));
  }

  /**
   * Wrap a [z, y] outline onto the nose/tail. `layer` stacks overlapping pieces.
   * With `mirror`, the outline is duplicated to the other half of the car.
   */
  patch(end: End, outline: V2[], material: MaterialKey, layer = 1, mirror = false, holes: V2[][] = []) {
    for (const s of mirror ? [1, -1] : [1]) {
      const shape = shapeFrom(outline.map(([z, y]) => [z * s, y]));
      for (const h of holes) shape.holes.push(shapeFrom(h.map(([z, y]) => [z * s, y])));
      const facing = new THREE.Vector3(end === "front" ? 1 : -1, 0, 0);
      this.add(drapedShape(shape, (z, y) => this.endPoint(end, z, y, layer * 0.0045), facing, 0.05), material);
    }
  }

  /** Raised strip or bezel following a [z, y] path on the nose/tail. */
  strip(end: End, path: V2[], radius: number, material: MaterialKey, mirror = false, closed = false, layer = 2) {
    const dense: V2[] = [];
    const n = closed ? path.length : path.length - 1;
    for (let i = 0; i < n; i++) {
      const a = path[i], b = path[(i + 1) % path.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05));
      for (let k = 0; k < steps; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
    }
    if (!closed) dense.push(path[path.length - 1]);
    for (const s of mirror ? [1, -1] : [1]) {
      const pts = dense.map(([z, y]) => this.endPoint(end, z * s, y, layer * 0.0045));
      this.add(tube(pts, radius, closed), material);
    }
  }

  /** Line along both flanks: panel gaps, chrome strips, character creases. */
  sideLine(path: V2[], radius: number, material: MaterialKey, offset = 0.001) {
    for (const s of [1, -1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < path.length - 1; i++) {
        const [x0, y0] = path[i], [x1, y1] = path[i + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.07));
        for (let k = 0; k < steps; k++) pts.push(this.sidePoint(s, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, offset));
      }
      const [x, y] = path[path.length - 1];
      pts.push(this.sidePoint(s, x, y, offset));
      this.add(tube(pts, radius, false, 5), material);
    }
  }
}
