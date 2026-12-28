import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CarBuilder } from "../CarBuilder";
import { circle, prism, shapeFrom, type V2 } from "../geometry";
import type { MaterialKey } from "../materials";

const lathe = (profile: V2[], segments = 56) => {
  // profile is [radius, axial]; rotate so the axle points along +Z
  const g = new THREE.LatheGeometry(profile.map(([r, a]) => new THREE.Vector2(r, a)), segments);
  g.rotateX(Math.PI / 2);
  return g;
};

const merge = (parts: THREE.BufferGeometry[]) => {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const out = mergeGeometries(flat)!;
  new Set([...parts, ...flat]).forEach((p) => p.dispose());
  return out;
};

/** One wheel assembly with +Z as the outward face. Geometry is shared by all four corners. */
export function createWheelFactory(b: CarBuilder) {
  const w = b.config.wheels;
  const R = w.radius;
  const half = w.width / 2;
  const rim = w.rimRadius;
  const offroad = w.tread === "offroad";
  const depth = offroad ? 0.018 : 0.008;
  const Rt = R - depth;

  // Tyre carcass with bulged sidewalls
  const tyre = lathe([
    [rim - 0.004, -half * 0.8], [rim + 0.02, -half * 0.94], [(rim + Rt) / 2, -half], [Rt - 0.025, -half * 0.96],
    [Rt - 0.006, -half * 0.84], [Rt, -half * 0.6], [Rt, -half * 0.36], [Rt - 0.007, -half * 0.33], [Rt, -half * 0.3],
    [Rt, half * 0.3], [Rt - 0.007, half * 0.33], [Rt, half * 0.36], [Rt, half * 0.6], [Rt - 0.006, half * 0.84],
    [Rt - 0.025, half * 0.96], [(rim + Rt) / 2, half], [rim + 0.02, half * 0.94], [rim - 0.004, half * 0.8],
  ]);
  const ribs = [1.0, 0.955].map((k) => {
    const t = new THREE.TorusGeometry(rim + (Rt - rim) * (k === 1 ? 0.3 : 0.62), 0.0035, 6, 64);
    t.translate(0, 0, half * k - 0.001);
    return t;
  });

  // Tread blocks
  const blocks: THREE.BufferGeometry[] = [];
  const count = offroad ? 34 : 58;
  const pitch = (Math.PI * 2 * R) / count;
  const lanes = offroad ? [-0.64, 0, 0.64] : [-0.7, -0.16, 0.16, 0.7];
  for (let i = 0; i < count; i++) {
    lanes.forEach((lane, j) => {
      const wide = half * (offroad ? 0.52 : j === 0 || j === 3 ? 0.36 : 0.26);
      const g = new THREE.BoxGeometry(pitch * (offroad ? 0.64 : 0.72), depth + 0.004, wide);
      g.rotateY((lane === 0 ? 0 : -Math.sign(lane)) * (offroad ? 0.3 : 0.45));
      g.translate(0, Rt + depth / 2 - 0.002, lane * half);
      g.rotateZ(((i + (j % 2) * 0.5) / count) * Math.PI * 2);
      blocks.push(g);
    });
    if (offroad) {
      for (const side of [-1, 1]) {
        const g = new THREE.BoxGeometry(pitch * 0.5, 0.045, 0.02);
        g.translate(0, Rt - 0.025, side * half * 0.95);
        g.rotateZ((i / count) * Math.PI * 2);
        blocks.push(g);
      }
    }
  }
  const rubber = merge([tyre, ...ribs, ...blocks]);

  // Rim barrel and polished lip
  const face = half * 0.78;
  const barrel = lathe([
    [rim - 0.012, face], [rim - 0.03, face - 0.02], [rim - 0.034, -face], [rim - 0.004, -face],
  ]);
  barrel.scale(1, 1, 1);
  const lip = lathe([[rim - 0.028, face - 0.012], [rim - 0.018, face + 0.008], [rim - 0.002, face + 0.01], [rim + 0.006, face - 0.004], [rim - 0.004, face - 0.012]]);

  // Spokes
  const spokes: THREE.BufferGeometry[] = [];
  const hub = rim * 0.24;
  const outer = rim - 0.022;
  const style = w.spokeStyle;
  for (let i = 0; i < w.spokes; i++) {
    const angle = (i / w.spokes) * Math.PI * 2 + Math.PI / 2;
    const arc = (Math.PI * 2 * outer) / w.spokes;
    let shapes: V2[][];
    if (style === "split") {
      const t = Math.min(0.022, arc * 0.13);
      shapes = [-1, 1].map((k): V2[] => [
        [hub * 0.7, k * 0.006], [outer, k * arc * 0.2], [outer, k * arc * 0.2 + k * t], [hub * 0.7, k * 0.006 + k * t],
      ]);
    } else if (style === "blade") {
      const t = Math.min(0.034, arc * 0.34);
      shapes = [[[hub * 0.8, -t * 0.55], [outer, -t * 0.5], [outer, t * 0.5], [hub * 0.8, t * 0.55]]];
    } else if (style === "turbine") {
      shapes = [[[hub * 0.8, -0.018], [rim * 0.62, -arc * 0.02], [outer, arc * 0.2], [outer, arc * 0.58], [rim * 0.6, arc * 0.24], [hub * 0.8, 0.018]]];
    } else {
      shapes = [[[hub * 0.8, -0.026], [outer, -arc * 0.29], [outer, arc * 0.29], [hub * 0.8, 0.026]]];
    }
    for (const points of shapes) {
      const g = prism(points, 0.032, 0.007);
      g.rotateZ(angle);
      g.translate(0, 0, face - 0.02);
      spokes.push(g);
    }
  }
  const hubFace = lathe([[0, face + 0.012], [hub * 0.75, face + 0.008], [hub, face - 0.008], [hub * 1.05, face - 0.05]], 32);
  const spokeGeo = merge([...spokes, hubFace]);

  const nuts = merge(
    Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * Math.PI * 2;
      const g = new THREE.CylinderGeometry(0.009, 0.009, 0.016, 8);
      g.rotateX(Math.PI / 2);
      g.translate(Math.cos(a) * hub * 0.68, Math.sin(a) * hub * 0.68, face + 0.012);
      return g;
    }),
  );
  const badge = new THREE.CylinderGeometry(hub * 0.34, hub * 0.34, 0.008, 24);
  badge.rotateX(Math.PI / 2);

  // Ventilated, drilled brake disc and caliper
  const discShape = shapeFrom(circle(0, 0, rim * 0.8, rim * 0.8, 48));
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    discShape.holes.push(shapeFrom(circle(Math.cos(a) * rim * 0.62, Math.sin(a) * rim * 0.62, 0.007, 0.007, 8)));
  }
  const disc = new THREE.ExtrudeGeometry(discShape, { depth: 0.022, bevelEnabled: false });
  disc.translate(0, 0, -0.012);
  const caliperPts: V2[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -0.55 + (i / 8) * 1.1;
    caliperPts.push([Math.cos(a) * rim * 0.86, Math.sin(a) * rim * 0.86]);
  }
  for (let i = 8; i >= 0; i--) {
    const a = -0.55 + (i / 8) * 1.1;
    caliperPts.push([Math.cos(a) * rim * 0.56, Math.sin(a) * rim * 0.56]);
  }
  const caliper = prism(caliperPts, 0.075, 0.01);
  caliper.rotateZ(Math.PI * 0.85);

  const caliperMat = b.materials.red.clone();
  caliperMat.color.set(w.caliper);
  const spokeMat: MaterialKey = w.finish === "silver" ? "silver" : w.finish === "black" ? "gloss" : "gunmetal";

  // machined faces: bright inlay over a dark spoke
  let inlay: THREE.BufferGeometry | null = null;
  if (w.finish === "machined") {
    inlay = spokeGeo.clone();
    inlay.scale(0.985, 0.985, 0.2);
    inlay.translate(0, 0, face * 0.8 + 0.001);
  }

  return (withBrakes = true) => {
    const wheel = new THREE.Group();
    b.add(rubber, "rubber", undefined, wheel);
    b.add(barrel, "gunmetal", undefined, wheel).material = b.materials.gunmetal;
    b.add(lip, w.finish === "black" ? "gunmetal" : "chrome", undefined, wheel);
    b.add(spokeGeo, spokeMat, undefined, wheel);
    if (inlay) b.add(inlay, "silver", undefined, wheel);
    b.add(nuts, "chrome", undefined, wheel);
    b.add(badge, "chrome", [0, 0, face + 0.014], wheel);
    if (withBrakes) {
      b.add(disc, "steel", [0, 0, face - 0.085], wheel);
      const c = b.add(caliper, "red", [0, 0, face - 0.08], wheel);
      c.material = caliperMat;
    }
    return wheel;
  };
}

export function buildWheels(b: CarBuilder) {
  const make = createWheelFactory(b);
  const { wheels, dimensions } = b.config;
  const z = dimensions.width / 2 - wheels.width / 2 - 0.008;
  for (const x of b.surface.axles) {
    for (const side of [1, -1]) {
      const wheel = make();
      wheel.position.set(x, wheels.radius, side * z);
      if (side < 0) wheel.rotation.y = Math.PI;
      wheel.name = "wheel";
      b.group.add(wheel);
    }
  }
  return make;
}
