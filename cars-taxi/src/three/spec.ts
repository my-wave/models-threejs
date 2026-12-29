export type CarId = "camry" | "coolray";
export type Pt = [number, number];

/**
 * All units are metres. +X = forward, +Y = up, +Z = right side of the car.
 * Profile curves are [x, value] keyframes interpolated with a monotone cubic.
 */
export interface CarSpec {
  id: CarId;
  name: string;
  generation: string;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  clearance: number;
  frontAxle: number;
  rearAxle: number;
  track: number;
  wheelRadius: number;
  rimRadius: number;
  tireWidth: number;
  tire: string;
  archRadius: number;
  top: Pt[]; // hood / beltline / boot deck
  bottom: Pt[]; // underbody
  halfWidth: Pt[]; // plan view
  roof: Pt[]; // greenhouse side profile
  bowFront: number;
  bowRear: number;
  cabinInset: number; // greenhouse base width factor
  roofHalf: number;
  windshield: [number, number]; // x range [top, cowl]
  rearWindow: [number, number]; // x range [deck, top]
  sideWindows: Pt[][]; // [x, y] polygons
}

export const CAMRY: CarSpec = {
  id: "camry",
  name: "Toyota Camry",
  generation: "XV55 · 2015 facelift · sedan",
  length: 4.85,
  width: 1.825,
  height: 1.48,
  wheelbase: 2.775,
  clearance: 0.16,
  frontAxle: 1.45,
  rearAxle: -1.325,
  track: 1.575,
  wheelRadius: 0.332,
  rimRadius: 0.216,
  tireWidth: 0.215,
  tire: "215/60 R16",
  archRadius: 0.385,
  top: [
    [-2.425, 0.94], [-2.37, 1.035], [-2.22, 1.08], [-1.75, 1.085], [-1.3, 1.035], [-0.6, 0.985],
    [0.2, 0.975], [1.05, 0.985], [1.55, 0.93], [2.05, 0.862], [2.3, 0.8], [2.39, 0.74], [2.425, 0.69],
  ],
  bottom: [
    [-2.425, 0.45], [-2.32, 0.32], [-2.0, 0.23], [-1.2, 0.175], [0, 0.16], [1.6, 0.175],
    [2.2, 0.18], [2.36, 0.21], [2.425, 0.27],
  ],
  halfWidth: [
    [-2.425, 0.74], [-2.33, 0.835], [-2.1, 0.882], [-1.4, 0.9125], [0, 0.91], [1.45, 0.9125],
    [2.0, 0.885], [2.25, 0.82], [2.37, 0.735], [2.425, 0.64],
  ],
  roof: [
    [-1.82, 1.08], [-1.5, 1.23], [-1.15, 1.37], [-0.75, 1.45], [-0.3, 1.46], [0.1, 1.435],
    [0.4, 1.36], [0.75, 1.19], [1.12, 0.975],
  ],
  bowFront: 0.17,
  bowRear: 0.11,
  cabinInset: 0.885,
  roofHalf: 0.6,
  windshield: [0.17, 1.06],
  rearWindow: [-1.65, -0.88],
  sideWindows: [
    [[0.83, 1.015], [0.5, 1.22], [0.25, 1.325], [0.0, 1.37], [-0.235, 1.375], [-0.235, 1.015]],
    [[-0.33, 1.02], [-0.33, 1.375], [-0.7, 1.37], [-0.98, 1.315], [-0.98, 1.045]],
    [[-1.04, 1.05], [-1.04, 1.29], [-1.2, 1.23], [-1.43, 1.1], [-1.36, 1.072]],
  ],
};

export const COOLRAY: CarSpec = {
  id: "coolray",
  name: "Geely Coolray",
  generation: "SX11 · Binyue · crossover",
  length: 4.33,
  width: 1.8,
  height: 1.609,
  wheelbase: 2.6,
  clearance: 0.196,
  frontAxle: 1.265,
  rearAxle: -1.335,
  track: 1.55,
  wheelRadius: 0.347,
  rimRadius: 0.234,
  tireWidth: 0.215,
  tire: "215/55 R18",
  archRadius: 0.405,
  top: [
    [-2.165, 0.99], [-2.1, 1.15], [-1.9, 1.215], [-1.45, 1.2], [-0.9, 1.125], [0, 1.075],
    [1.05, 1.065], [1.6, 0.99], [1.98, 0.9], [2.11, 0.82], [2.165, 0.73],
  ],
  bottom: [
    [-2.165, 0.46], [-2.08, 0.34], [-1.8, 0.27], [-1.0, 0.205], [0, 0.196], [1.6, 0.21],
    [2.0, 0.23], [2.12, 0.26], [2.165, 0.31],
  ],
  halfWidth: [
    [-2.165, 0.74], [-2.07, 0.83], [-1.85, 0.875], [-1.3, 0.9], [0, 0.885], [1.25, 0.897],
    [1.8, 0.87], [2.03, 0.8], [2.12, 0.72], [2.165, 0.64],
  ],
  roof: [
    [-2.08, 1.17], [-1.85, 1.34], [-1.55, 1.465], [-1.1, 1.54], [-0.5, 1.572], [0.05, 1.56],
    [0.35, 1.5], [0.75, 1.295], [1.14, 1.055],
  ],
  bowFront: 0.15,
  bowRear: 0.1,
  cabinInset: 0.885,
  roofHalf: 0.62,
  windshield: [0.14, 1.08],
  rearWindow: [-2.03, -1.64],
  sideWindows: [
    [[0.8, 1.105], [0.5, 1.31], [0.25, 1.43], [0.0, 1.465], [-0.22, 1.47], [-0.22, 1.11]],
    [[-0.32, 1.115], [-0.32, 1.47], [-0.75, 1.47], [-1.04, 1.435], [-1.04, 1.165]],
    [[-1.11, 1.185], [-1.11, 1.425], [-1.45, 1.4], [-1.62, 1.385], [-1.38, 1.245]],
  ],
};

export const SPECS: Record<CarId, CarSpec> = { camry: CAMRY, coolray: COOLRAY };

/** Monotone cubic (PCHIP) interpolation – smooth, no overshoot. */
export function curve(keys: Pt[]) {
  const n = keys.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  const m = keys.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  });
  return (x: number) => {
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const t = (x - keys[i][0]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1]
    );
  };
}
