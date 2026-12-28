import type { CarConfig, CarId } from "./types";

export const CAR_CONFIGS: CarConfig[] = [
  {
    id: "camry", brand: "Toyota", model: "Camry", category: "Midsize Sedan", generation: "XV70",
    cues: ["Wide trapezoid lower grille", "Slim swept headlights", "Three-box sedan"],
    dimensions: { length: 4.885, width: 1.84, height: 1.445, wheelbase: 2.825, groundClearance: 0.145, frontOverhang: 0.975 },
    wheels: { radius: 0.334, width: 0.235, rimRadius: 0.232, spokes: 5, spokeStyle: "split", finish: "machined", caliper: "#777b82", tread: "road", tyre: "235/45 R18" },
    body: {
      top: [[0, 0.63], [0.07, 0.72], [0.3, 0.79], [0.95, 0.91], [1.45, 0.975], [2.6, 0.99], [3.9, 1.05], [4.4, 1.1], [4.75, 1.09], [4.885, 0.99]],
      noseTaper: 0.24, noseRound: 0.65, tailTaper: 0.18, tailRound: 0.5, noseLift: 0.07, tailLift: 0.12, cladding: false,
    },
    greenhouse: {
      cowl: 1.42, roofFront: [2.3, 1.405], roofPeak: [2.8, 1.445], roofRear: [3.45, 1.385], rearBase: 4.3,
      lean: 0.42, pillars: [2.85], glassEnd: { belt: 3.85, top: 3.45 }, roof: "paint", surround: "chrome",
    },
    arches: { gap: 0.045, style: "lip", trim: 0.025 },
    defaultPaint: "soul-red",
  },
  {
    id: "octavia", brand: "Škoda", model: "Octavia", category: "Liftback Sedan", generation: "A8",
    cues: ["Liftback roofline", "Vertical-slat chrome grille", "C-shaped tail lamps"],
    dimensions: { length: 4.689, width: 1.829, height: 1.47, wheelbase: 2.686, groundClearance: 0.14, frontOverhang: 0.89 },
    wheels: { radius: 0.32, width: 0.225, rimRadius: 0.22, spokes: 10, spokeStyle: "blade", finish: "silver", caliper: "#70747c", tread: "road", tyre: "225/45 R17" },
    body: {
      top: [[0, 0.65], [0.07, 0.75], [0.3, 0.815], [0.9, 0.93], [1.35, 0.995], [2.6, 1.01], [3.6, 1.06], [4.35, 1.12], [4.6, 1.1], [4.689, 0.99]],
      noseTaper: 0.22, noseRound: 0.55, tailTaper: 0.16, tailRound: 0.45, noseLift: 0.07, tailLift: 0.12, cladding: false,
    },
    greenhouse: {
      cowl: 1.32, roofFront: [2.15, 1.43], roofPeak: [2.65, 1.47], roofRear: [3.35, 1.415], rearBase: 4.45,
      lean: 0.4, pillars: [2.7], glassEnd: { belt: 3.9, top: 3.45 }, roof: "paint", surround: "chrome",
    },
    arches: { gap: 0.045, style: "lip", trim: 0.025 },
    defaultPaint: "racing-green",
  },
  {
    id: "lc200", brand: "Toyota", model: "Land Cruiser 200", category: "Full-size Off-Road SUV", generation: "J200 facelift",
    cues: ["Massive chrome grille", "Raised wide hood", "High ride height & running boards"],
    dimensions: { length: 4.95, width: 1.98, height: 1.955, wheelbase: 2.85, groundClearance: 0.23, frontOverhang: 0.955 },
    wheels: { radius: 0.4, width: 0.285, rimRadius: 0.25, spokes: 6, spokeStyle: "solid", finish: "silver", caliper: "#55585e", tread: "offroad", tyre: "285/60 R18" },
    body: {
      top: [[0, 0.99], [0.07, 1.11], [0.25, 1.17], [1.35, 1.27], [2.6, 1.27], [4.7, 1.29], [4.88, 1.24], [4.95, 1.05]],
      noseTaper: 0.16, noseRound: 0.55, tailTaper: 0.09, tailRound: 0.35, noseLift: 0.16, tailLift: 0.18, cladding: true,
    },
    greenhouse: {
      cowl: 1.48, roofFront: [2.08, 1.865], roofPeak: [2.9, 1.9], roofRear: [4.55, 1.855], rearBase: 4.91,
      lean: 0.2, pillars: [2.67, 3.7], glassEnd: { belt: 4.55, top: 4.45 }, roof: "paint", surround: "chrome",
    },
    arches: { gap: 0.065, style: "lip", trim: 0.075 },
    defaultPaint: "alpine-white",
  },
  {
    id: "x5", brand: "BMW", model: "X5", category: "Midsize Luxury SUV", generation: "G05",
    cues: ["Twin kidney grille", "Hofmeister kink", "Hexagonal LED signature"],
    dimensions: { length: 4.922, width: 2.004, height: 1.745, wheelbase: 2.975, groundClearance: 0.214, frontOverhang: 0.89 },
    wheels: { radius: 0.385, width: 0.275, rimRadius: 0.27, spokes: 5, spokeStyle: "split", finish: "machined", caliper: "#1d4ed8", tread: "road", tyre: "275/45 R20" },
    body: {
      top: [[0, 0.86], [0.07, 0.97], [0.3, 1.035], [1.3, 1.14], [1.6, 1.165], [3.5, 1.2], [4.6, 1.25], [4.84, 1.19], [4.922, 1.02]],
      noseTaper: 0.2, noseRound: 0.6, tailTaper: 0.14, tailRound: 0.45, noseLift: 0.13, tailLift: 0.16, cladding: true,
    },
    greenhouse: {
      cowl: 1.52, roofFront: [2.32, 1.695], roofPeak: [2.9, 1.722], roofRear: [4.25, 1.65], rearBase: 4.8,
      lean: 0.33, pillars: [2.95], glassEnd: { belt: 4.05, top: 4.05, kink: [4.27, 1.42] }, roof: "paint", surround: "black",
    },
    arches: { gap: 0.055, style: "cladding", trim: 0.06 },
    defaultPaint: "deep-blue",
  },
  {
    id: "wrangler", brand: "Jeep", model: "Wrangler Rubicon", category: "Rugged Off-Roader", generation: "JL Unlimited",
    cues: ["7-slot grille", "Exposed external fenders", "Tailgate-mounted spare"],
    dimensions: { length: 4.785, width: 1.875, height: 1.868, wheelbase: 3.008, groundClearance: 0.274, frontOverhang: 0.75 },
    wheels: { radius: 0.417, width: 0.285, rimRadius: 0.228, spokes: 7, spokeStyle: "solid", finish: "black", caliper: "#b91c1c", tread: "offroad", tyre: "285/70 R17" },
    body: {
      top: [[0.2, 1.13], [0.27, 1.17], [1.42, 1.27], [2.5, 1.27], [4.52, 1.27]],
      shellWidth: 1.62, frontInset: 0.2, rearInset: 0.29,
      noseTaper: 0.24, noseRound: 1.1, tailTaper: 0.02, tailRound: 0.1, noseLift: 0.12, tailLift: 0.08, cladding: false,
    },
    greenhouse: {
      cowl: 1.46, roofFront: [1.68, 1.83], roofPeak: [2.6, 1.868], roofRear: [4.42, 1.85], rearBase: 4.48,
      lean: 0.1, pillars: [2.5, 3.46], glassEnd: { belt: 4.3, top: 4.28 }, roof: "black", surround: "black",
    },
    arches: { gap: 0.085, style: "fender", trim: 0.11 },
    defaultPaint: "sunset",
  },
  {
    id: "minigp", brand: "Mini", model: "John Cooper Works GP", category: "Hot Hatch", generation: "F56 GP3",
    cues: ["Twin-blade rear wing", "Carbon wheel-arch spats", "Round headlights & floating roof"],
    dimensions: { length: 3.879, width: 1.762, height: 1.42, wheelbase: 2.495, groundClearance: 0.124, frontOverhang: 0.76 },
    wheels: { radius: 0.31, width: 0.225, rimRadius: 0.232, spokes: 8, spokeStyle: "turbine", finish: "machined", caliper: "#dc2626", tread: "road", tyre: "225/35 R18" },
    body: {
      top: [[0, 0.66], [0.07, 0.76], [0.3, 0.84], [1.0, 0.915], [2.2, 0.945], [3.45, 0.985], [3.77, 0.96], [3.879, 0.82]],
      shellWidth: 1.7,
      noseTaper: 0.18, noseRound: 0.5, tailTaper: 0.14, tailRound: 0.35, noseLift: 0.05, tailLift: 0.11, cladding: true,
    },
    greenhouse: {
      cowl: 1.14, roofFront: [1.66, 1.375], roofPeak: [2.3, 1.418], roofRear: [3.38, 1.38], rearBase: 3.78,
      lean: 0.22, pillars: [2.42], glassEnd: { belt: 3.32, top: 3.3 }, roof: "black", surround: "black",
    },
    arches: { gap: 0.038, style: "cladding", trim: 0.07 },
    defaultPaint: "nardo-grey",
  },
  {
    id: "solaris", brand: "Hyundai", model: "Solaris", category: "Subcompact Sedan", generation: "II (HCr)",
    cues: ["Cascading hexagon grille", "Compact three-box profile", "Horizontal tail lamps"],
    dimensions: { length: 4.405, width: 1.729, height: 1.47, wheelbase: 2.6, groundClearance: 0.16, frontOverhang: 0.87 },
    wheels: { radius: 0.31, width: 0.195, rimRadius: 0.207, spokes: 8, spokeStyle: "blade", finish: "silver", caliper: "#70747c", tread: "road", tyre: "195/55 R16" },
    body: {
      top: [[0, 0.64], [0.07, 0.745], [0.28, 0.81], [0.85, 0.93], [1.25, 0.995], [2.5, 1.02], [3.4, 1.07], [3.95, 1.125], [4.3, 1.115], [4.405, 1.0]],
      noseTaper: 0.22, noseRound: 0.55, tailTaper: 0.17, tailRound: 0.45, noseLift: 0.07, tailLift: 0.12, cladding: false,
    },
    greenhouse: {
      cowl: 1.22, roofFront: [2.02, 1.43], roofPeak: [2.48, 1.47], roofRear: [3.12, 1.41], rearBase: 3.88,
      lean: 0.37, pillars: [2.55], glassEnd: { belt: 3.48, top: 3.16 }, roof: "paint", surround: "black",
    },
    arches: { gap: 0.045, style: "lip", trim: 0.022 },
    defaultPaint: "silver",
  },
  {
    id: "rio", brand: "Kia", model: "Rio", category: "Subcompact Hatchback", generation: "IV (YB) hatch",
    cues: ["Narrow ‘tiger-nose’ grille", "Short rear overhang", "Upright hatch"],
    dimensions: { length: 4.065, width: 1.725, height: 1.45, wheelbase: 2.58, groundClearance: 0.14, frontOverhang: 0.84 },
    wheels: { radius: 0.31, width: 0.195, rimRadius: 0.207, spokes: 5, spokeStyle: "blade", finish: "machined", caliper: "#70747c", tread: "road", tyre: "195/55 R16" },
    body: {
      top: [[0, 0.64], [0.07, 0.74], [0.28, 0.8], [0.85, 0.92], [1.2, 0.98], [2.4, 1.005], [3.2, 1.05], [3.9, 1.09], [4.065, 0.9]],
      noseTaper: 0.22, noseRound: 0.55, tailTaper: 0.14, tailRound: 0.35, noseLift: 0.07, tailLift: 0.13, cladding: false,
    },
    greenhouse: {
      cowl: 1.18, roofFront: [1.96, 1.41], roofPeak: [2.45, 1.448], roofRear: [3.52, 1.39], rearBase: 3.98,
      lean: 0.32, pillars: [2.46], glassEnd: { belt: 3.45, top: 3.38 }, roof: "paint", surround: "black",
    },
    arches: { gap: 0.045, style: "lip", trim: 0.022 },
    defaultPaint: "racing-yellow",
  },
  {
    id: "sportage", brand: "Kia", model: "Sportage", category: "Compact Crossover", generation: "NQ5",
    cues: ["Boomerang DRLs", "Full-width black grille", "Contrast cladding"],
    dimensions: { length: 4.515, width: 1.865, height: 1.645, wheelbase: 2.68, groundClearance: 0.17, frontOverhang: 0.91 },
    wheels: { radius: 0.37, width: 0.235, rimRadius: 0.255, spokes: 5, spokeStyle: "turbine", finish: "machined", caliper: "#70747c", tread: "road", tyre: "235/55 R19" },
    body: {
      top: [[0, 0.8], [0.07, 0.92], [0.3, 0.99], [1.25, 1.095], [2.6, 1.125], [3.5, 1.17], [4.3, 1.21], [4.515, 1.0]],
      noseTaper: 0.2, noseRound: 0.6, tailTaper: 0.14, tailRound: 0.45, noseLift: 0.11, tailLift: 0.15, cladding: true,
    },
    greenhouse: {
      cowl: 1.33, roofFront: [2.08, 1.588], roofPeak: [2.6, 1.625], roofRear: [3.88, 1.555], rearBase: 4.4,
      lean: 0.33, pillars: [2.65], glassEnd: { belt: 3.72, top: 3.62, kink: [4.02, 1.38] }, roof: "black", surround: "chrome",
    },
    arches: { gap: 0.05, style: "cladding", trim: 0.065 },
    defaultPaint: "bronze",
  },
  {
    id: "focus", brand: "Ford", model: "Focus", category: "Compact Hatchback", generation: "Mk4",
    cues: ["Cab-rearward profile", "Octagonal mesh grille", "Split hatch tail lamps"],
    dimensions: { length: 4.378, width: 1.825, height: 1.454, wheelbase: 2.7, groundClearance: 0.14, frontOverhang: 0.87 },
    wheels: { radius: 0.323, width: 0.215, rimRadius: 0.222, spokes: 10, spokeStyle: "split", finish: "black", caliper: "#1d4ed8", tread: "road", tyre: "215/50 R17" },
    body: {
      top: [[0, 0.63], [0.07, 0.735], [0.3, 0.8], [0.95, 0.925], [1.36, 0.985], [2.6, 1.005], [3.5, 1.05], [4.2, 1.08], [4.378, 0.9]],
      noseTaper: 0.23, noseRound: 0.6, tailTaper: 0.16, tailRound: 0.4, noseLift: 0.06, tailLift: 0.13, cladding: false,
    },
    greenhouse: {
      cowl: 1.36, roofFront: [2.15, 1.42], roofPeak: [2.62, 1.454], roofRear: [3.68, 1.38], rearBase: 4.27,
      lean: 0.38, pillars: [2.72], glassEnd: { belt: 3.65, top: 3.45 }, roof: "paint", surround: "black",
    },
    arches: { gap: 0.045, style: "lip", trim: 0.022 },
    defaultPaint: "obsidian",
  },
];

export const getConfig = (id: CarId): CarConfig => {
  const config = CAR_CONFIGS.find((c) => c.id === id);
  if (!config) throw new Error(`Unknown car id: ${id}`);
  return config;
};
