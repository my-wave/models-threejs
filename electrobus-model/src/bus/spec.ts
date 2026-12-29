/** KAMAZ-6282 real-world dimensions (metres). +X = forward, +Y = up, +Z = right (door) side. */
export const SPEC = {
  length: 12.4,
  width: 2.55,
  height: 3.26,
  wheelbase: 6.17,
  clearance: 0.34,
  frontOverhang: 2.75,
  rearOverhang: 12.4 - 6.17 - 2.75, // 3.48
  tyreWidth: 0.275,
  tyreRadius: (22.5 * 0.0254 + 2 * 0.275 * 0.7) / 2, // 275/70 R22.5 ≈ 0.478
  rimRadius: (22.5 * 0.0254) / 2,
};

export const HW = SPEC.width / 2;
export const XF = SPEC.length / 2;
export const XR = -SPEC.length / 2;
export const FRONT_AXLE = XF - SPEC.frontOverhang;
export const REAR_AXLE = FRONT_AXLE - SPEC.wheelbase;
export const ARCH_R = 0.575;

/** Body levels */
export const Y = {
  floor: SPEC.clearance,
  sill: 1.3,
  winTop: 2.62,
  band: 2.74,
  signTop: 3.05,
  deck: 2.96,
};

/** Door openings on the right (+Z) side: [rearX, frontX] */
export const DOORS: [number, number][] = [
  [-4.8, -3.55],
  [-0.8, 0.55],
  [4.3, 5.55],
];

export type Variant = "classic" | "new";
