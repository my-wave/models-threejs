import * as THREE from 'three';

export enum CarModel {
  KiaRio = 'kia_rio',
  HyundaiCreta = 'hyundai_creta',
  HyundaiSolaris = 'hyundai_solaris',
  SkodaOctavia = 'skoda_octavia',
  KiaOptima = 'kia_optima',
  VolkswagenTiguan = 'volkswagen_tiguan',
  ToyotaLandCruiser = 'toyota_land_cruiser',
  BMWX5 = 'bmw_x5',
}

export enum Season {
  Summer = 'summer',
  Winter = 'winter',
}

export enum DamageState {
  Pristine = 'pristine',
  LightlyDamaged = 'lightly_damaged',
  HeavilyDamaged = 'heavily_damaged',
  Totaled = 'totaled',
  Flipped = 'flipped',
  Burned = 'burned',
}

export type WheelName = 'FL' | 'FR' | 'RL' | 'RR';

export interface WheelPosition {
  name: WheelName;
  offset: THREE.Vector3;
  exists: boolean;
  flat: boolean;
  isBlock: boolean; // sitting on concrete block instead of tyre
}

export type WindowName =
  | 'windshield' | 'frontLeft' | 'frontRight' | 'rearLeft' | 'rearRight' | 'rearWindow';

export interface WindowState {
  name: WindowName;
  broken: boolean;
  frosted: boolean;
  missing: boolean; // completely gone, just an opening
}

export interface CarInstanceConfig {
  model: CarModel;
  season: Season;
  damage: DamageState;
  color: THREE.Color;
  colorName: string;
  rustLevel: number;         // 0.0 – 1.0
  paintFade: number;         // 0.0 – 1.0 (sun-bleach)
  dentIntensity: number;     // 0.0 – 1.0
  position: THREE.Vector3;
  rotationY: number;
  flipped: boolean;
  onSide: boolean;
  missingHood: boolean;
  missingDoorFL: boolean;
  missingDoorFR: boolean;
  missingDoorRL: boolean;
  missingDoorRR: boolean;
  missingTrunk: boolean;
  crashFront: boolean;
  crashRear: boolean;
  roofCrush: number;         // 0.0 – 1.0
  burned: boolean;
  headlightsOn: boolean;
  seed: number;              // drives every deterministic random choice
  wheels: WheelPosition[];
  windows: WindowState[];
}

export interface ShaderUniforms {
  uBaseColor: { value: THREE.Color };
  uSeason: { value: number };          // 0=summer, 1=winter
  uRustLevel: { value: number };
  uPaintFade: { value: number };
  uDentIntensity: { value: number };
  uTime: { value: number };
  uNoiseScale: { value: number };
}

export type BodyType = 'sedan' | 'liftback' | 'suv';

/** Real-world dimensions (metres) and styling parameters of one model. */
export interface CarSpec {
  model: CarModel;
  label: string;
  bodyType: BodyType;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  frontOverhang: number;
  wheelRadius: number;
  tyreWidth: number;
  clearance: number;
  /** Beltline / hood / deck height as [z as fraction of length (-0.5 rear … 0.5 nose), y]. */
  belt: [number, number][];
  /** Greenhouse key stations, z as fraction of length. */
  cowlZ: number;
  roofFrontZ: number;
  roofRearZ: number;
  rearBaseZ: number;
  bPillarZ: number;
  roofHalfWidth: number;
  noseRake: number;
  tailRake: number;
  noseBow: number;
  tailBow: number;
  spokes: number;
  roofRails: boolean;
  cladding: boolean;
  sideSteps: boolean;
}

/** Sub-groups every car exposes. */
export interface CarParts {
  body: THREE.Group;
  chassis: THREE.Group;
  wheels: THREE.Group[];
  glass: THREE.Group;
  interior: THREE.Group;
  lights: THREE.Group;
  trim: THREE.Group;
}
