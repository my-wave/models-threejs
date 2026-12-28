import * as THREE from "three";
import type { CarBuilder } from "../CarBuilder";
import { box, cap, loft, mesh, prism, type V2 } from "../geometry";
import { stations } from "../math";

/** Lofted main body with wheel wells, sill cladding and the cabin tub. */
export function buildShell(b: CarBuilder) {
  const { surface: s, materials: m, config } = b;
  const edges = s.axles.flatMap((a) => [-1, 1].flatMap((k) => [a + k * (s.archRadius - 0.001), a + k * (s.archRadius + 0.003)]));
  const xs = stations(s.xRear, s.xFront, 170, edges);
  const rings = xs.map((x) => s.ring(x));

  const cabinFront = s.x(config.greenhouse.cowl) - 0.05;
  const cabinRear = s.x(config.greenhouse.rearBase) + 0.05;
  const n = rings[0].length;

  for (const side of [1, -1]) {
    const rows = rings.map((ring, i) => ring.map(([z, y]) => new THREE.Vector3(xs[i], y, z * side)));
    const geometry = loft(
      rows,
      (r, c) => {
        if (c < 3) return 1; // floor pan and wheel wells
        if (config.body.cladding && c < 4) return 1;
        const x = (xs[r] + xs[r + 1]) / 2;
        // cabin floor under the glass
        if (c >= n - 4 && x < cabinFront && x > cabinRear) return 2;
        return 0;
      },
      3,
      side === 1,
    );
    b.group.add(mesh(geometry, [m.paint, m.plastic, m.interior]));
  }

  for (const [x, dir] of [[s.xFront, 1], [s.xRear, -1]] as const) {
    const half = s.ring(x).slice(3);
    const ring: V2[] = [...half, ...half.slice(0, -1).reverse().map(([z, y]): V2 => [-z, y])];
    b.add(cap(ring, x, dir), "paint");
  }
}

/** Arch mouldings: thin lips, black cladding, or full external fenders. */
export function buildArches(b: CarBuilder) {
  const { surface: s, config } = b;
  const { style, trim } = config.arches;
  const R = s.archRadius;
  const cy = config.wheels.radius;

  s.axles.forEach((axle, index) => {
    for (const side of [1, -1]) {
      if (style === "fender") {
        // Flat-topped trapezoidal fender standing proud of the tub
        const inner: V2[] = [];
        for (let i = 0; i <= 16; i++) {
          const a = (i / 16) * Math.PI;
          inner.push([Math.cos(a) * R, Math.max(Math.sin(a) * R, -0.02)]);
        }
        const outer: V2[] = [
          [-R - trim * 1.1, -0.02], [-R * 0.66, R + trim * 0.72], [R * 0.66, R + trim * 0.72], [R + trim * 1.1, -0.02],
        ];
        const outline: V2[] = [...inner, ...outer];
        const zIn = s.wellZ;
        const zOut = config.dimensions.width / 2;
        b.add(prism(outline, zOut - zIn, 0.02), "plastic", [axle, cy, (side * (zIn + zOut)) / 2]);
        if (index === 0) {
          b.box([0.18, 0.025, 0.012], [axle + R * 0.2, cy + R + trim * 0.4, side * (zOut + 0.001)], "amber", 0.005);
        }
      } else {
        const outline: V2[] = [];
        const a0 = Math.asin(Math.max(-1, (s.floor - cy) / R));
        const N = 32;
        for (let i = 0; i <= N; i++) {
          const a = a0 + ((Math.PI - 2 * a0) * i) / N;
          outline.push([Math.cos(a) * (R + trim), Math.sin(a) * (R + trim)]);
        }
        for (let i = N; i >= 0; i--) {
          const a = a0 + ((Math.PI - 2 * a0) * i) / N;
          outline.push([Math.cos(a) * (R - 0.004), Math.sin(a) * (R - 0.004)]);
        }
        const geometry = prism(outline, 0.07, 0.008);
        // bend the moulding to follow the flank
        const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
        const proud = style === "cladding" ? 0.003 : 0.002;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i) + axle;
          const y = pos.getY(i) + cy;
          const z = s.sideZ(x, Math.min(y, s.topAt(x) - 0.04)) + proud - 0.035 + side * pos.getZ(i);
          pos.setXYZ(i, x, y, side * z);
        }
        if (side < 0) {
          // mirroring keeps winding correct because both z terms are negated
          geometry.computeVertexNormals();
        }
        b.add(geometry, style === "cladding" ? (config.id === "minigp" ? "carbon" : "plastic") : config.id === "lc200" ? "paint" : "gloss");
      }
    }
  });

  // central underbody so the car is never see-through between the wells
  const length = config.dimensions.wheelbase + R * 2;
  b.add(box(length, 0.18, s.wellZ * 1.8), "plastic", [(s.axles[0] + s.axles[1]) / 2, s.floor + 0.13, 0]);
  for (const axle of s.axles) {
    const shaft = new THREE.CylinderGeometry(0.035, 0.035, config.dimensions.width - config.wheels.width - 0.1, 12);
    shaft.rotateX(Math.PI / 2);
    b.add(shaft, "gunmetal", [axle, cy, 0]);
  }
}
