import type { CarBuilder } from "../CarBuilder";
import { rounded, type V2 } from "../geometry";
import { emblem, grille, headlamp, licensePlate, taillamp } from "../parts/lamps";
import { buildExhaust } from "../parts/details";
import { badges } from "./badges";

/** Lower front splitter and rear diffuser shared by road cars. */
export function aprons(b: CarBuilder, frontY: number, rearY: number) {
  const w = b.surface.halfWidth;
  b.patch("rear", rounded([[-w * 0.68, rearY], [w * 0.68, rearY], [w * 0.6, rearY + 0.13], [-w * 0.6, rearY + 0.13]], 0.04), "plastic", 1);
  b.strip("front", [[-w * 0.6, frontY], [0, frontY - 0.008], [w * 0.6, frontY]], 0.014, "gloss");
}

export function camry(b: CarBuilder) {
  headlamp(
    b,
    [[0.33, 0.64], [0.78, 0.69], [0.77, 0.755], [0.34, 0.705]],
    [[[0.37, 0.655], [0.73, 0.695], [0.74, 0.74]]],
    [[0.5, 0.69, 0.024], [0.62, 0.7, 0.024]],
  );
  // slim upper slot with emblem
  grille(b, [[-0.3, 0.645], [0.3, 0.645], [0.34, 0.69], [-0.34, 0.69]], { pattern: "horizontal", spacing: 0.018, material: "chrome", frame: "chrome", frameRadius: 0.008 });
  b.strip("front", [[-0.34, 0.69], [-0.1, 0.675], [0, 0.668], [0.1, 0.675], [0.34, 0.69]], 0.011, "chrome", false, false, 3);
  // signature wide trapezoid
  grille(b, rounded([[-0.3, 0.59], [0.3, 0.59], [0.56, 0.27], [-0.56, 0.27]], 0.05), { pattern: "horizontal", spacing: 0.042, bar: 0.007, material: "gloss", frame: "gloss" });
  grille(b, [[0.56, 0.44], [0.74, 0.47], [0.75, 0.27], [0.66, 0.26]], { pattern: "horizontal", spacing: 0.05, mirror: true, frame: "chrome", frameRadius: 0.007 });
  emblem(b, "front", 0.695, badges.toyota, 0.14, 0.095);
  licensePlate(b, "front", 0.42, "CAMRY");
  aprons(b, 0.245, 0.3);

  taillamp(b, [[0.3, 0.9], [0.8, 0.89], [0.82, 0.99], [0.3, 0.965]], [[[0.32, 0.945], [0.77, 0.96]], [[0.55, 0.91], [0.77, 0.918], [0.77, 0.955]]]);
  b.strip("rear", [[-0.3, 0.955], [0.3, 0.955]], 0.012, "chrome");
  emblem(b, "rear", 0.91, badges.toyota, 0.13, 0.09);
  licensePlate(b, "rear", 0.73, "CAMRY");
  buildExhaust(b, [-0.55, 0.55], 0.05);
}

export function octavia(b: CarBuilder) {
  headlamp(
    b,
    [[0.33, 0.65], [0.76, 0.7], [0.75, 0.775], [0.36, 0.745]],
    [[[0.37, 0.668], [0.56, 0.69], [0.59, 0.73]], [[0.63, 0.7], [0.72, 0.712], [0.72, 0.755]]],
    [[0.45, 0.71, 0.027], [0.66, 0.737, 0.024]],
  );
  grille(b, rounded([[-0.29, 0.75], [0.29, 0.75], [0.32, 0.7], [0.23, 0.53], [-0.23, 0.53], [-0.32, 0.7]], 0.035), { pattern: "vertical", spacing: 0.034, bar: 0.0065, material: "gloss", frame: "chrome", frameRadius: 0.015 });
  grille(b, rounded([[-0.45, 0.45], [0.45, 0.45], [0.55, 0.27], [-0.55, 0.27]], 0.045), { pattern: "mesh", spacing: 0.05, material: "plastic", frame: "gloss" });
  grille(b, [[0.62, 0.5], [0.68, 0.5], [0.72, 0.3], [0.65, 0.3]], { pattern: "vertical", spacing: 0.04, mirror: true, frame: "gloss" });
  emblem(b, "front", 0.778, badges.skoda, 0.085, 0.085);
  licensePlate(b, "front", 0.485, "OCTAVIA");
  aprons(b, 0.245, 0.3);

  taillamp(b, [[0.36, 0.89], [0.77, 0.87], [0.79, 1.02], [0.4, 0.97]], [[[0.42, 0.955], [0.74, 0.99], [0.74, 0.9], [0.55, 0.905]]]);
  emblem(b, "rear", 0.95, badges.skoda, 0.09, 0.09);
  emblem(b, "rear", 0.84, (g, w, h) => {
    g.fillStyle = "#dfe4ea";
    g.font = `700 ${h * 0.72}px Arial`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("Š K O D A", w / 2, h / 2, w);
  }, 0.36, 0.055);
  licensePlate(b, "rear", 0.68, "OCTAVIA");
  b.strip("rear", [[-0.5, 0.45], [0.5, 0.45]], 0.008, "chrome");
  buildExhaust(b, [-0.5, 0.5], 0.04, true);
}

export function solaris(b: CarBuilder) {
  headlamp(
    b,
    [[0.38, 0.64], [0.72, 0.69], [0.7, 0.765], [0.44, 0.73]],
    [[[0.43, 0.658], [0.68, 0.695], [0.67, 0.74]]],
    [[0.53, 0.705, 0.031]],
  );
  const hex: V2[] = [[-0.24, 0.72], [0.24, 0.72], [0.37, 0.56], [0.25, 0.36], [-0.25, 0.36], [-0.37, 0.56]];
  grille(b, rounded(hex, 0.03), { pattern: "horizontal", spacing: 0.045, bar: 0.009, material: "chrome", frame: "chrome", frameRadius: 0.018 });
  // C-shaped fog lamp housings
  const fog: V2[] = [[0.47, 0.46], [0.69, 0.5], [0.69, 0.3], [0.54, 0.29]];
  grille(b, rounded(fog, 0.04), { pattern: "horizontal", spacing: 0.06, mirror: true, material: "plastic" });
  b.strip("front", [[0.5, 0.45], [0.66, 0.48], [0.66, 0.33]], 0.009, "chrome", true);
  b.patch("front", [[0.55, 0.36], [0.63, 0.37], [0.63, 0.41], [0.55, 0.4]], "headLed", 4, true);
  b.strip("front", [[-0.42, 0.31], [0.42, 0.31]], 0.016, "gloss");
  emblem(b, "front", 0.755, badges.hyundai, 0.12, 0.066);
  licensePlate(b, "front", 0.49, "SOLARIS");
  aprons(b, 0.265, 0.31);

  taillamp(b, [[0.32, 0.9], [0.72, 0.88], [0.75, 1.02], [0.34, 0.985]], [[[0.36, 0.965], [0.7, 0.99]], [[0.45, 0.92], [0.68, 0.915], [0.7, 0.95]]]);
  b.strip("rear", [[-0.32, 0.975], [0.32, 0.975]], 0.01, "chrome");
  emblem(b, "rear", 0.93, badges.hyundai, 0.11, 0.062);
  licensePlate(b, "rear", 0.72, "SOLARIS");
  buildExhaust(b, [0.5], 0.035);
}
