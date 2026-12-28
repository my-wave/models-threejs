import * as THREE from "three";
import type { CarBuilder } from "../CarBuilder";
import { circle, prism, rounded, tube, type V2 } from "../geometry";
import { emblem, grille, headlamp, licensePlate, taillamp } from "../parts/lamps";
import { buildExhaust } from "../parts/details";
import { badges } from "./badges";
import { aprons } from "./sedans";

/** Small roof-edge spoiler above the hatch glass. */
function lipSpoiler(b: CarBuilder, length = 0.2) {
  const gh = b.config.greenhouse;
  const x = b.surface.x(gh.roofRear[0]) - 0.04;
  const w = b.surface.halfWidth - gh.lean * 0.45 - 0.12;
  const wing = prism([[-length, 0.005], [0.08, 0], [0.06, 0.028], [-length, 0.028]], w * 2, 0.01);
  const m = b.add(wing, "paint", [x, gh.roofRear[1] - 0.012, 0]);
  m.rotation.z = -0.03;
  b.box([0.02, 0.016, 0.28], [x - length - 0.005, gh.roofRear[1] + 0.004, 0], "tailLed", 0.005);
}

export function rio(b: CarBuilder) {
  headlamp(
    b,
    [[0.3, 0.665], [0.72, 0.68], [0.71, 0.765], [0.31, 0.71]],
    [[[0.34, 0.678], [0.64, 0.69], [0.68, 0.745]]],
    [[0.56, 0.72, 0.028], [0.45, 0.7, 0.018]],
  );
  // tiger nose: pinched in the middle
  const nose: V2[] = [[-0.3, 0.71], [-0.1, 0.715], [0, 0.695], [0.1, 0.715], [0.3, 0.71], [0.25, 0.625], [0.09, 0.615], [0, 0.635], [-0.09, 0.615], [-0.25, 0.625]];
  grille(b, nose, { pattern: "mesh", spacing: 0.035, material: "gunmetal", frame: "chrome", frameRadius: 0.011 });
  grille(b, rounded([[-0.42, 0.5], [0.42, 0.5], [0.5, 0.29], [-0.5, 0.29]], 0.06), { pattern: "horizontal", spacing: 0.05, material: "plastic", frame: "gloss" });
  grille(b, [[0.56, 0.52], [0.68, 0.53], [0.69, 0.32], [0.6, 0.31]], { pattern: "vertical", spacing: 0.035, mirror: true, frame: "gloss" });
  b.patch("front", circle(0.63, 0.38, 0.033), "headLed", 4, true);
  emblem(b, "front", 0.765, badges.kia, 0.13, 0.055);
  licensePlate(b, "front", 0.56, "RIO");
  aprons(b, 0.245, 0.31);

  taillamp(b, [[0.45, 0.88], [0.71, 0.87], [0.72, 1.04], [0.53, 1.02]], [[[0.52, 0.99], [0.68, 1.0], [0.68, 0.9], [0.55, 0.9]]]);
  emblem(b, "rear", 0.93, badges.kia, 0.14, 0.06);
  licensePlate(b, "rear", 0.7, "RIO");
  lipSpoiler(b);
  buildExhaust(b, [0.48], 0.035);
}

export function focus(b: CarBuilder) {
  headlamp(
    b,
    [[0.37, 0.65], [0.76, 0.665], [0.74, 0.77], [0.57, 0.74], [0.39, 0.705]],
    [[[0.41, 0.665], [0.6, 0.68], [0.7, 0.745]], [[0.62, 0.675], [0.72, 0.68]]],
    [[0.5, 0.69, 0.022], [0.63, 0.715, 0.028]],
  );
  const oct: V2[] = [[-0.27, 0.72], [0.27, 0.72], [0.36, 0.66], [0.3, 0.47], [0.2, 0.43], [-0.2, 0.43], [-0.3, 0.47], [-0.36, 0.66]];
  grille(b, rounded(oct, 0.03), { pattern: "mesh", spacing: 0.045, material: "gunmetal", frame: "chrome", frameRadius: 0.012 });
  grille(b, rounded([[-0.36, 0.37], [0.36, 0.37], [0.42, 0.27], [-0.42, 0.27]], 0.035), { pattern: "horizontal", spacing: 0.032, material: "plastic", frame: "gloss" });
  grille(b, [[0.52, 0.5], [0.72, 0.53], [0.73, 0.3], [0.56, 0.28]], { pattern: "horizontal", spacing: 0.07, mirror: true, frame: "gloss" });
  emblem(b, "front", 0.66, badges.ford, 0.15, 0.062);
  licensePlate(b, "front", 0.53, "FOCUS");
  aprons(b, 0.242, 0.3);

  taillamp(b, [[0.42, 0.88], [0.75, 0.86], [0.77, 0.99], [0.45, 0.98]], [[[0.48, 0.955], [0.73, 0.96]], [[0.48, 0.905], [0.62, 0.9], [0.68, 0.955]]]);
  emblem(b, "rear", 0.93, badges.ford, 0.14, 0.058);
  licensePlate(b, "rear", 0.72, "FOCUS");
  lipSpoiler(b, 0.22);
  buildExhaust(b, [-0.52, 0.52], 0.042);
}

export function minigp(b: CarBuilder) {
  const { surface: s, config } = b;
  // oval headlamps with full LED halo
  const lamp = circle(0.53, 0.66, 0.14, 0.105, 36);
  b.patch("front", lamp, "gloss", 1, true);
  b.strip("front", lamp, 0.016, "chrome", true, true);
  b.strip("front", circle(0.53, 0.66, 0.108, 0.08, 36), 0.009, "headLed", true, true, 3);
  b.patch("front", circle(0.53, 0.66, 0.052, 0.045), "reflector", 2, true);
  b.patch("front", circle(0.53, 0.66, 0.027), "headLed", 3, true);
  b.patch("front", lamp, "lens", 6, true);

  const hex: V2[] = [[-0.3, 0.68], [0.3, 0.68], [0.39, 0.56], [0.28, 0.43], [-0.28, 0.43], [-0.39, 0.56]];
  grille(b, rounded(hex, 0.04), { pattern: "mesh", spacing: 0.05, material: "gunmetal", frame: "gloss", frameRadius: 0.022 });
  b.strip("front", [[-0.34, 0.51], [0.34, 0.51]], 0.011, "red", false, false, 4);
  grille(b, rounded([[-0.38, 0.35], [0.38, 0.35], [0.42, 0.22], [-0.42, 0.22]], 0.03), { pattern: "horizontal", spacing: 0.04, material: "plastic", frame: "carbon" });
  grille(b, [[0.48, 0.45], [0.68, 0.48], [0.7, 0.23], [0.52, 0.22]], { pattern: "horizontal", spacing: 0.06, mirror: true, frame: "carbon" });
  emblem(b, "front", 0.745, badges.mini, 0.2, 0.072);
  emblem(b, "front", 0.585, badges.gp, 0.09, 0.055, 0.17);
  licensePlate(b, "front", 0.385, "JCW GP");
  b.box([0.14, 0.022, s.halfWidth * 1.6], [s.xFront - 0.08, s.floorAt(s.xFront) - 0.006, 0], "carbon", 0.008);
  // hood scoop
  const sx = s.x(0.62);
  b.box([0.22, 0.035, 0.4], [sx, s.topAt(sx) + 0.028, 0], "gloss", 0.015);

  // Union-flag inspired tail lamps
  taillamp(b, [[0.48, 0.74], [0.7, 0.75], [0.7, 0.99], [0.5, 0.98]], [[[0.52, 0.86], [0.68, 0.86]], [[0.6, 0.77], [0.6, 0.96]], [[0.53, 0.79], [0.67, 0.93]]]);
  emblem(b, "rear", 0.93, badges.mini, 0.2, 0.072);
  emblem(b, "rear", 0.83, badges.gp, 0.14, 0.085, -0.26);
  licensePlate(b, "rear", 0.66, "JCW GP");
  b.patch("rear", rounded([[-0.62, 0.25], [0.62, 0.25], [0.56, 0.45], [-0.56, 0.45]], 0.05), "carbon", 2);
  for (const z of [-0.36, -0.22, 0.22, 0.36]) b.box([0.16, 0.09, 0.014], [s.xRear + 0.03, 0.27, z], "carbon", 0.004);
  buildExhaust(b, [-0.085, 0.085], 0.063);

  // twin-blade GP wing with endplates
  const gh = config.greenhouse;
  const x = s.x(gh.roofRear[0]) - 0.08;
  const y = config.dimensions.height - 0.096;
  const half = s.halfWidth - 0.17;
  for (const side of [-1, 1]) {
    const blade = prism([[-0.2, 0.025], [0.09, 0], [0.08, 0.022], [-0.19, 0.055]], half - 0.1, 0.008);
    b.add(blade, "carbon", [x - 0.08, y + 0.005, (side * (half + 0.1)) / 2]);
    const plate = prism([[-0.3, -0.11], [-0.15, -0.09], [0.08, 0], [0.04, 0.045], [-0.28, 0.095]], 0.028, 0.008);
    b.add(plate, "carbon", [x - 0.08, y, side * half]);
    b.box([0.015, 0.02, half * 0.5], [x - 0.27, y + 0.045, side * half * 0.6], "red", 0.004);
  }
  // red-edged wheel-arch spats
  for (const [i, axle] of s.axles.entries()) {
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 16; k++) {
        const a = Math.PI * (0.18 + (0.64 * k) / 16);
        const r = s.archRadius + 0.055;
        const px = axle + Math.cos(a) * r;
        const py = config.wheels.radius + Math.sin(a) * r;
        pts.push(b.sidePoint(side, px, py, 0.02));
      }
      b.add(tube(pts, 0.007), i === 0 ? "red" : "chrome");
    }
  }
}
