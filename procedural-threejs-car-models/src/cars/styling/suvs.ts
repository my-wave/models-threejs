import * as THREE from "three";
import type { CarBuilder } from "../CarBuilder";
import { circle, rounded, tube, type V2 } from "../geometry";
import { emblem, grille, headlamp, licensePlate, shrink, taillamp } from "../parts/lamps";
import { buildExhaust } from "../parts/details";
import type { createWheelFactory } from "../parts/wheels";
import { badges } from "./badges";

function roofRails(b: CarBuilder, top: number, material: "chrome" | "gloss" | "silver") {
  const gh = b.config.greenhouse;
  const s = b.surface;
  const x0 = s.x(gh.roofRear[0]) + 0.05;
  const x1 = s.x(gh.roofFront[0]) - 0.12;
  const z = s.halfWidth * 0.885 - gh.lean * (gh.roofPeak[1] - s.topAt((x0 + x1) / 2)) - 0.09;
  for (const side of [-1, 1]) {
    const pts = [
      new THREE.Vector3(x1 + 0.14, gh.roofFront[1] - 0.01, side * z),
      new THREE.Vector3(x1, top - 0.04, side * z),
      new THREE.Vector3((x0 + x1) / 2, top - 0.037, side * z),
      new THREE.Vector3(x0, top - 0.048, side * z),
      new THREE.Vector3(x0 - 0.1, gh.roofRear[1] - 0.01, side * z),
    ];
    b.add(tube(pts, 0.019, false, 8), material);
  }
}

function runningBoards(b: CarBuilder) {
  const s = b.surface;
  const a = s.axles[0] - s.archRadius - 0.05;
  const c = s.axles[1] + s.archRadius + 0.05;
  for (const side of [-1, 1]) {
    const z = side * (b.config.dimensions.width / 2 - 0.09);
    b.box([a - c, 0.05, 0.19], [(a + c) / 2, s.floor + 0.015, z], "plastic", 0.02);
    b.box([a - c - 0.06, 0.012, 0.11], [(a + c) / 2, s.floor + 0.043, z], "silver", 0.004);
  }
}

export function lc200(b: CarBuilder) {
  const s = b.surface;
  headlamp(
    b,
    [[0.51, 0.93], [0.86, 0.95], [0.85, 1.08], [0.54, 1.065]],
    [[[0.55, 0.95], [0.82, 0.965], [0.82, 1.05]]],
    [[0.62, 1.01, 0.037], [0.73, 1.015, 0.033]],
  );
  // massive grille with thick chrome bars
  const g: V2[] = [[-0.49, 1.08], [0.49, 1.08], [0.46, 0.91], [0.34, 0.66], [-0.34, 0.66], [-0.46, 0.91]];
  grille(b, rounded(g, 0.035), { pattern: "horizontal", spacing: 0.08, bar: 0.019, material: "chrome", frame: "chrome", frameRadius: 0.028 });
  b.strip("front", [[0.14, 0.68], [0.18, 1.07]], 0.015, "chrome", true, false, 4);
  grille(b, rounded([[-0.5, 0.58], [0.5, 0.58], [0.56, 0.43], [-0.56, 0.43]], 0.035), { pattern: "horizontal", spacing: 0.035, material: "plastic", frame: "gloss" });
  b.patch("front", rounded([[-0.48, 0.405], [0.48, 0.405], [0.4, 0.34], [-0.4, 0.34]], 0.02), "silver", 3);
  grille(b, [[0.6, 0.66], [0.84, 0.68], [0.83, 0.5], [0.65, 0.49]], { pattern: "horizontal", spacing: 0.06, mirror: true, frame: "chrome", frameRadius: 0.012 });
  b.patch("front", circle(0.75, 0.57, 0.045), "headLed", 4, true);
  emblem(b, "front", 1.0, badges.toyota, 0.21, 0.14);
  licensePlate(b, "front", 0.77, "LC 200");

  // wide hood with twin raised ridges
  for (const side of [-1, 1]) {
    const pts = [0.1, 0.4, 0.8, 1.15, 1.38].map((d) => {
      const x = s.x(d);
      return new THREE.Vector3(x, s.topAt(x) + 0.012, side * (0.42 + d * 0.1));
    });
    b.add(tube(pts, 0.026, false, 8), "paint");
  }

  taillamp(b, [[0.57, 0.98], [0.87, 0.97], [0.88, 1.23], [0.6, 1.2]], [[[0.62, 1.17], [0.84, 1.19]], [[0.62, 1.03], [0.84, 1.02]], [[0.73, 1.07], [0.73, 1.14]]]);
  b.strip("rear", [[-0.55, 1.12], [0.55, 1.12]], 0.028, "chrome");
  emblem(b, "rear", 1.2, badges.toyota, 0.16, 0.11);
  licensePlate(b, "rear", 0.98, "LC 200");
  b.patch("rear", rounded([[-0.84, 0.46], [0.84, 0.46], [0.82, 0.68], [-0.82, 0.68]], 0.05), "plastic", 2);
  buildExhaust(b, [0.6], 0.055, true);
  roofRails(b, b.config.dimensions.height, "silver");
  runningBoards(b);
}

export function x5(b: CarBuilder) {
  headlamp(
    b,
    [[0.43, 0.82], [0.87, 0.84], [0.85, 0.94], [0.43, 0.91]],
    [
      [[0.47, 0.875], [0.5, 0.838], [0.59, 0.84], [0.62, 0.875]],
      [[0.67, 0.88], [0.7, 0.845], [0.8, 0.85], [0.83, 0.895]],
    ],
    [[0.545, 0.88, 0.023], [0.75, 0.888, 0.023]],
  );
  // twin kidneys
  const kidney: V2[] = [[0.018, 0.92], [0.3, 0.945], [0.39, 0.86], [0.34, 0.68], [0.06, 0.655], [0.018, 0.71]];
  grille(b, rounded(kidney, 0.045), { pattern: "vertical", spacing: 0.04, bar: 0.0075, material: "chrome", frame: "chrome", frameRadius: 0.022, mirror: true });
  grille(b, rounded([[-0.45, 0.54], [0.45, 0.54], [0.54, 0.35], [-0.54, 0.35]], 0.05), { pattern: "mesh", spacing: 0.06, material: "plastic", frame: "gloss" });
  grille(b, [[0.62, 0.69], [0.84, 0.72], [0.8, 0.37], [0.64, 0.36]], { pattern: "horizontal", spacing: 0.09, mirror: true, frame: "gloss", frameRadius: 0.022 });
  b.patch("front", rounded([[-0.4, 0.33], [0.4, 0.33], [0.34, 0.375], [-0.34, 0.375]], 0.015), "silver", 4);
  emblem(b, "front", 0.975, badges.bmw, 0.085, 0.085);
  licensePlate(b, "front", 0.6, "X5");

  // L-shaped tail lamps
  taillamp(b, [[0.37, 1.04], [0.88, 1.0], [0.89, 1.18], [0.4, 1.13]], [[[0.42, 1.11], [0.84, 1.14], [0.85, 1.04]], [[0.45, 1.075], [0.74, 1.085]]]);
  emblem(b, "rear", 1.14, badges.bmw, 0.1, 0.1);
  licensePlate(b, "rear", 0.82, "X5");
  b.strip("rear", [[-0.6, 0.56], [0.6, 0.56]], 0.012, "chrome");
  buildExhaust(b, [-0.6, 0.6], 0.048, true);
  roofRails(b, b.config.dimensions.height, "gloss");
  // air breather behind the front wheel
  const x = b.surface.axles[0] - b.surface.archRadius - 0.16;
  b.sideLine([[x + 0.02, 0.86], [x - 0.04, 0.62], [x - 0.16, 0.42]], 0.012, "chrome", -0.01);
}

export function sportage(b: CarBuilder) {
  // boomerang DRLs that sweep down the nose
  const boomerang: V2[] = [[0.55, 0.9], [0.66, 0.9], [0.8, 0.72], [0.74, 0.54], [0.66, 0.55], [0.69, 0.71]];
  b.patch("front", rounded(boomerang, 0.02), "gloss", 1, true);
  b.strip("front", [[0.59, 0.885], [0.65, 0.88], [0.77, 0.72], [0.72, 0.565]], 0.017, "headLed", true, false, 3);
  b.patch("front", rounded(boomerang, 0.02), "lens", 5, true);
  // full-width mask grille
  const mask: V2[] = [[-0.6, 0.84], [-0.2, 0.825], [0, 0.8], [0.2, 0.825], [0.6, 0.84], [0.66, 0.72], [0.55, 0.57], [-0.55, 0.57], [-0.66, 0.72]];
  grille(b, mask, { pattern: "mesh", spacing: 0.065, bar: 0.0065, material: "gunmetal", frame: "gloss", frameRadius: 0.016 });
  for (const z of [0.47, 0.55]) b.patch("front", circle(z, 0.75, 0.028), "headLed", 4, true);
  grille(b, rounded([[-0.5, 0.47], [0.5, 0.47], [0.56, 0.32], [-0.56, 0.32]], 0.04), { pattern: "horizontal", spacing: 0.05, material: "plastic", frame: "gloss" });
  b.patch("front", rounded([[-0.45, 0.3], [0.45, 0.3], [0.38, 0.345], [-0.38, 0.345]], 0.014), "silver", 3);
  emblem(b, "front", 0.885, badges.kia, 0.17, 0.065);
  licensePlate(b, "front", 0.515, "SPORTAGE");

  taillamp(b, [[0.46, 1.04], [0.83, 1.03], [0.84, 1.13], [0.46, 1.11]], [[[0.48, 1.09], [0.8, 1.1], [0.81, 1.04]], [[0.54, 1.055], [0.72, 1.06]]]);
  b.strip("rear", [[-0.46, 1.09], [0.46, 1.09]], 0.009, "tailLed");
  emblem(b, "rear", 1.015, badges.kia, 0.17, 0.065);
  licensePlate(b, "rear", 0.84, "SPORTAGE");
  b.patch("rear", rounded([[-0.78, 0.42], [0.78, 0.42], [0.76, 0.65], [-0.76, 0.65]], 0.05), "plastic", 2);
  b.patch("rear", rounded([[-0.45, 0.43], [0.45, 0.43], [0.4, 0.49], [-0.4, 0.49]], 0.014), "silver", 3);
  buildExhaust(b, [-0.55, 0.55], 0.04, true);
  roofRails(b, b.config.dimensions.height, "silver");
}

export function wrangler(b: CarBuilder, makeWheel: ReturnType<typeof createWheelFactory>) {
  const s = b.surface;
  const { dimensions } = b.config;

  // flat upright grille face with 7 slots
  b.patch("front", [[-0.5, 0.64], [0.5, 0.64], [0.57, 1.12], [-0.57, 1.12]], "paint", 1);
  for (let i = -3; i <= 3; i++) {
    const z = i * 0.094;
    const slot: V2[] = [[z - 0.028, 0.71], [z + 0.028, 0.71], [z + 0.028, 1.02], [z - 0.028, 1.02]];
    grille(b, rounded(slot, 0.028), { pattern: "horizontal", spacing: 0.04, bar: 0.004, material: "plastic", frame: "gunmetal", frameRadius: 0.009 });
  }
  // round headlamps
  for (const side of [-1, 1]) {
    const z = side * 0.46;
    const lamp = circle(z, 0.93, 0.105);
    b.patch("front", lamp, "gloss", 3);
    b.patch("front", shrink(lamp, 0.62), "reflector", 4);
    b.patch("front", shrink(lamp, 0.3), "headLed", 5);
    b.strip("front", shrink(lamp, 0.82), 0.011, "headLed", false, true, 5);
    b.strip("front", lamp, 0.018, "plastic", false, true, 5);
    b.patch("front", lamp, "lens", 8);
  }
  emblem(b, "front", 1.08, badges.jeep, 0.17, 0.07);

  // steel bumpers, skid plate, tow hooks, fog lamps
  const half = dimensions.width / 2;
  const nose = s.halfLength;
  b.box([0.2, 0.17, half * 1.58], [nose - 0.1, 0.58, 0], "plastic", 0.045);
  b.box([0.05, 0.11, 0.5], [nose - 0.14, 0.455, 0], "silver", 0.02);
  licensePlate(b, "front", 0.6, "RUBICON").position.x = nose + 0.002;
  for (const side of [-1, 1]) {
    const lamp = new THREE.CylinderGeometry(0.05, 0.05, 0.03, 24);
    lamp.rotateZ(Math.PI / 2);
    b.add(lamp, "headLed", [nose - 0.005, 0.59, side * 0.52]);
    const hook = new THREE.TorusGeometry(0.045, 0.016, 8, 20);
    b.add(hook, "red", [nose - 0.064, 0.68, side * 0.34]);
    // frame horns connecting the bumper
    b.box([0.2, 0.1, 0.1], [nose - 0.22, 0.56, side * 0.4], "plastic");
  }
  const tail = -s.halfLength;
  b.box([0.2, 0.19, half * 1.7], [s.xRear - 0.06, 0.58, 0], "plastic", 0.04);

  // tail lamps: upright boxes
  for (const side of [-1, 1]) {
    const z = side * 0.7;
    b.box([0.06, 0.28, 0.14], [s.xRear - 0.018, 1.06, z], "gloss", 0.02);
    b.box([0.02, 0.23, 0.095], [s.xRear - 0.05, 1.06, z], "tailDim", 0.008);
    b.box([0.012, 0.18, 0.025], [s.xRear - 0.062, 1.06, z], "tailLed", 0.004);
  }

  // tailgate spare wheel: its outer face sets the overall length
  const spare = makeWheel(false);
  spare.rotation.y = -Math.PI / 2;
  spare.position.set(tail + b.config.wheels.width / 2 + 0.005, 1.08, 0.08);
  b.group.add(spare);
  b.box([0.12, 0.28, 0.28], [s.xRear - 0.04, 1.08, 0.08], "plastic", 0.03);
  b.box([0.02, 0.025, 0.2], [s.xRear - 0.02, 1.62, 0.08], "tailLed", 0.006);
  licensePlate(b, "rear", 0.76, "JEEP").position.z = -0.54;

  // hood latches, hinges, vents, rock rails, snorkel-style cowl
  for (const side of [-1, 1]) {
    const lx = s.x(0.55);
    const p = b.sidePoint(side, lx, s.topAt(lx) - 0.07, 0.012);
    b.box([0.07, 0.11, 0.035], [p.x, p.y, p.z], "plastic", 0.012);
    for (const d of [1.62, 2.66]) {
      for (const y of [1.14, 0.82]) {
        const h = b.sidePoint(side, s.x(d), y, 0.014);
        b.box([0.14, 0.045, 0.03], [h.x, h.y, h.z], "plastic", 0.01);
      }
    }
    const rail = new THREE.CylinderGeometry(0.055, 0.055, 1.62, 16);
    rail.rotateZ(Math.PI / 2);
    const mid = (s.axles[0] + s.axles[1]) / 2;
    b.add(rail, "plastic", [mid, s.floor + 0.07, side * (half - 0.11)]);
    b.box([1.5, 0.02, 0.1], [mid, s.floor + 0.125, side * (half - 0.11)], "gunmetal", 0.005);
  }
  b.sideLine([[s.x(1.0), 1.06], [s.x(1.3), 1.08]], 0.02, "plastic", 0.004);
  const vx = s.x(0.75);
  b.box([0.3, 0.015, 0.34], [vx, s.topAt(vx) + 0.028, 0], "plastic", 0.006);
  emblem(b, "rear", 1.17, badges.rubicon, 0.32, 0.055, -0.46);
}
