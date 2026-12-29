// src/config/JetskiConfig.ts
import type { WaveParams } from '../types';

/** One buoyancy column in body coordinates (origin at waterline centre, bow = -Z). */
export interface BuoyancySample {
  /** Lateral position [m], +right. */
  readonly x: number;
  /** Column bottom (hull surface) [m]. */
  readonly y: number;
  /** Longitudinal position [m], +aft. */
  readonly z: number;
  /** Relative waterplane area [m²]; rescaled so the craft floats at y = 0. */
  readonly area: number;
  /** Maximum column height [m] (reserve buoyancy). */
  readonly height: number;
}

/** Every tunable constant of the simulation. SI units. */
export const JETSKI_CONFIG = {
  /** Gravitational acceleration [m/s²]. */
  gravity: 9.81,
  /** Seawater density [kg/m³]. */
  waterDensity: 1025,
  /** Air density [kg/m³]. */
  airDensity: 1.225,

  mass: {
    /** Dry hull and engine [kg]. */
    hull: 420,
    /** Rider [kg]. */
    rider: 85,
    /** Hull CG in body coordinates [m]. */
    hullCg: [0, 0.1, 0.17] as const,
    /** Seated rider CG [m]. */
    riderCgSeated: [0, 0.82, 0.22] as const,
    /** Standing rider CG [m]. */
    riderCgStanding: [0, 1.05, 0.15] as const,
    /** Rider CG lateral travel at full lean [m]. */
    leanShift: 0.24,
  },

  /** Diagonal inertia tensor [kg·m²]: x = pitch, y = yaw, z = roll. */
  inertia: { pitch: 300, yaw: 330, roll: 75 },

  dimensions: { length: 3.3, beam: 1.2, draft: 0.25 },

  time: {
    /** Fixed physics step [s]. */
    step: 1 / 120,
    /** Max steps consumed per rendered frame. */
    maxSubsteps: 8,
  },

  buoyancy: {
    samples: [
      { x: 0, y: -0.12, z: -1.45, area: 0.14, height: 0.55 },
      { x: 0, y: -0.23, z: -0.8, area: 0.24, height: 0.7 },
      { x: 0, y: -0.25, z: 0.0, area: 0.25, height: 0.6 },
      { x: 0, y: -0.25, z: 0.8, area: 0.28, height: 0.6 },
      { x: -0.38, y: -0.14, z: -0.75, area: 0.3, height: 0.55 },
      { x: 0.38, y: -0.14, z: -0.75, area: 0.3, height: 0.55 },
      { x: -0.5, y: -0.13, z: 0.15, area: 0.36, height: 0.5 },
      { x: 0.5, y: -0.13, z: 0.15, area: 0.36, height: 0.5 },
      { x: -0.48, y: -0.14, z: 1.25, area: 0.26, height: 0.5 },
      { x: 0.48, y: -0.14, z: 1.25, area: 0.26, height: 0.5 },
      { x: 0, y: -0.23, z: 1.4, area: 0.2, height: 0.55 },
    ] as readonly BuoyancySample[],
    /** Vertical damping per m² of waterplane [N·s/m³]. */
    damping: 950,
    /** Depth at which damping is fully engaged [m]. */
    dampingDepth: 0.08,
    /** Fraction of the wave-slope component of pressure applied horizontally. */
    slopeCoupling: 0.2,
  },

  planing: {
    /** Planing surface area [m²]. */
    area: 0.75,
    /** Lift-curve slope [1/rad]. */
    liftSlope: 0.85,
    /** Built-in incidence of the running surface [rad]. */
    incidence: 0.05,
    /** Maximum effective angle of attack [rad]. */
    maxAngle: 0.2,
    /** Centre of pressure relative to the base CG [m] (+aft). */
    centerAft: 0.13,
    /** Lift cap as a fraction of weight. */
    maxWeightFraction: 0.7,
    /** Pitch where bow-up starts to spill lift [rad]. */
    stallPitchStart: 0.1,
    /** Pitch where lift is fully lost [rad]. */
    stallPitchEnd: 0.4,
  },

  engine: {
    /** Static bollard thrust [N]. */
    staticThrust: 1000,
    /** Speed at which thrust vanishes [m/s]. */
    topSpeed: 20.5,
    /** Exponent of the thrust fall-off curve. */
    falloffExponent: 3,
    /** Spool time constant [s]. */
    spoolTime: 0.3,
    /** Reverse thrust = thrust * (1 - bucketFactor * bucket). */
    bucketFactor: 1.45,
    /** Bucket travel rate [1/s]. */
    bucketRate: 3,
    /** Engine throttle used when only braking/reversing. */
    reverseThrottle: 0.65,
    idleRpm: 1500,
    maxRpm: 7800,
  },

  nozzle: {
    /** Position in body coordinates [m]. */
    position: [0, -0.12, 1.66] as const,
    /** Maximum deflection [rad] (25°). */
    maxAngle: (25 * Math.PI) / 180,
    /** Slew rate [rad/s] (60°/s). */
    rate: (60 * Math.PI) / 180,
  },

  drag: {
    /** Air drag coefficient. */
    airCd: 0.9,
    /** Frontal area when level [m²]. */
    frontalArea: 0.7,
    /** Extra frontal area at 90° pitch [m²]. */
    pitchArea: 1.6,
    /** Water drag area Cd·A in displacement mode [m²]. */
    hullCdADisplacement: 0.014,
    /** Water drag area Cd·A on the plane [m²]. */
    hullCdAPlaning: 0.0014,
    /** Speed range of the displacement → planing transition [m/s]. */
    planeStart: 4,
    planeEnd: 11,
    /** Keel side-slip resistance, linear [N·s/m]. */
    lateralLinear: 1500,
    /** Keel side-slip resistance, quadratic [N·s²/m²]. */
    lateralQuadratic: 320,
    /** Longitudinal offset of the side force aft of CG [m]. */
    lateralAft: 0.08,
  },

  rotation: {
    yawLinear: 190,
    yawQuadratic: 90,
    /** Extra yaw damping per m/s of speed [N·m·s²/m]. */
    yawSpeed: 2,
    rollLinear: 230,
    rollQuadratic: 70,
    pitchLinear: 520,
    pitchQuadratic: 120,
    /** Inward banking torque per (rad/s · m/s) [N·m]. */
    carveBank: 120,
    /** Cap on the banking torque [N·m]. */
    maxBankTorque: 520,
    /** Height of the centrifugal couple [m]. */
    centrifugalArm: 0.045,
    /** Hump-speed bow-up torque [N·m]. */
    humpTorque: 650,
    /** Hump speed [m/s]. */
    humpSpeed: 6,
    /** Planing trim target [rad]. */
    trimTarget: 0.095,
    /** Planing trim stiffness [N·m/rad]. */
    trimStiffness: 6000,
    /** Self-righting torque when heeled past 60° [N·m]. */
    rightingAssist: 7000,
    /** Extra roll stiffness while planing [N·m/rad]. */
    planingRollStiffness: 2300,
    /** Roll torque from rider lean while planing [N·m]. */
    leanTorque: 320,
  },

  slam: {
    /** Closing speed that triggers a slam [m/s]. */
    threshold: 1.9,
    /** Spring stiffness [1/s²]. */
    stiffness: 220,
    /** Spring damping [1/s]. */
    damping: 18,
    /** Force per metre of spring compression [N/m]. */
    force: 26000,
    /** Velocity injected per m/s above threshold [m/s]. */
    gain: 0.35,
    /** Minimum time between slams [s]. */
    cooldown: 0.35,
  },

  limits: {
    maxSpeed: 35,
    maxAngularSpeed: 6,
    sleepSpeed: 0.05,
    sleepAngular: 0.03,
    /** Amplitude sum below which the sea counts as calm [m]. */
    calmAmplitude: 0.04,
  },
} as const;

/** Type of the configuration object. */
export type JetskiConfig = typeof JETSKI_CONFIG;

/** Ocean wave set shared verbatim by CPU buoyancy and GLSL (exactly 4). */
export const DEFAULT_WAVES: readonly [WaveParams, WaveParams, WaveParams, WaveParams] = [
  { amplitude: 0.22, wavelength: 24, direction: [1, 0.35], steepness: 0.7, speed: 6.12 },
  { amplitude: 0.11, wavelength: 12.5, direction: [0.55, -0.83], steepness: 0.65, speed: 4.42 },
  { amplitude: 0.055, wavelength: 7, direction: [-0.25, 0.97], steepness: 0.6, speed: 3.31 },
  { amplitude: 0.028, wavelength: 4.3, direction: [0.9, 0.55], steepness: 0.55, speed: 2.59 },
];
