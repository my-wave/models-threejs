import type * as THREE from "three";

/** [distance from the front-most point (m), height above ground (m)] */
export type ProfilePoint = [number, number];

export type CarId =
  | "camry" | "octavia" | "lc200" | "x5" | "wrangler"
  | "minigp" | "solaris" | "rio" | "sportage" | "focus";

export interface PaintConfig {
  id: string;
  name: string;
  color: string;
  /** "metallic" uses the full clearcoat flake spec; "solid" lowers metalness. */
  finish: "metallic" | "solid";
}

export interface Dimensions {
  /** Overall length, m */
  length: number;
  /** Overall width without mirrors, m */
  width: number;
  /** Overall height, m */
  height: number;
  wheelbase: number;
  groundClearance: number;
  frontOverhang: number;
}

export interface WheelConfig {
  /** Outer tyre radius, m */
  radius: number;
  /** Tyre section width, m */
  width: number;
  rimRadius: number;
  spokes: number;
  spokeStyle: "split" | "blade" | "solid" | "turbine";
  finish: "silver" | "black" | "machined";
  caliper: string;
  tread: "road" | "offroad";
  /** Tyre size designation shown in the UI */
  tyre: string;
}

export interface BodyConfig {
  /** Hood / beltline / deck curve, front to rear */
  top: ProfilePoint[];
  /** Body shell width if narrower than the overall width (external fenders) */
  shellWidth?: number;
  /** Space at the ends of the shell reserved for bumpers / spare wheel */
  frontInset?: number;
  rearInset?: number;
  /** Plan-view narrowing at the ends (0..1) and the length over which it happens */
  noseTaper: number;
  noseRound: number;
  tailTaper: number;
  tailRound: number;
  /** Lift of the floor line at the ends (approach / departure angle) */
  noseLift: number;
  tailLift: number;
  /** Black lower cladding */
  cladding: boolean;
}

export interface GreenhouseConfig {
  /** Windscreen base (distance from front) */
  cowl: number;
  roofFront: ProfilePoint;
  roofPeak: ProfilePoint;
  roofRear: ProfilePoint;
  /** Backlight base */
  rearBase: number;
  /** Side glass inclination: inward metres per metre of height */
  lean: number;
  /** Centres of the upright pillars */
  pillars: number[];
  /** Rear edge of the side glass, at the belt and at the roof */
  glassEnd: { belt: number; top: number; kink?: ProfilePoint };
  roof: "paint" | "black" | "white";
  surround: "chrome" | "black";
}

export interface ArchConfig {
  /** Radial clearance between tyre and arch, m */
  gap: number;
  style: "lip" | "cladding" | "fender";
  /** Visible width of the arch moulding, m */
  trim: number;
}

export interface CarConfig {
  id: CarId;
  brand: string;
  model: string;
  category: string;
  generation: string;
  cues: string[];
  dimensions: Dimensions;
  wheels: WheelConfig;
  body: BodyConfig;
  greenhouse: GreenhouseConfig;
  arches: ArchConfig;
  defaultPaint: string;
}

export interface CarInstance {
  group: THREE.Group;
  config: CarConfig;
  setPaint(paint: PaintConfig): void;
  setLights(on: boolean): void;
  dispose(): void;
}
