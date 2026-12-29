// src/types.ts
import type { Quaternion, Vector3 } from 'three';

/** Camera presentation mode. */
export type CameraMode = 'pov' | 'chase';

/** Normalized, device-independent input. */
export interface InputState {
  /** Throttle 0..1. */
  throttle: number;
  /** Brake / reverse bucket 0..1. */
  brake: number;
  /** Steering -1 (left) .. 1 (right). */
  steer: number;
  /** Explicit rider lateral lean -1 (left) .. 1 (right). */
  lean: number;
  /** "Lean in" amount 0..1: rider commits body weight into the turn. */
  leanIn: number;
  /** True when the rider has been asked to stand. */
  stand: boolean;
  /** Edge-triggered: true for one sample when the camera toggle is pressed. */
  cameraToggle: boolean;
  /** Edge-triggered: true for one sample when a reset is requested. */
  reset: boolean;
  /** Camera orbit yaw rate, -1..1 (stick) plus mouse contribution. */
  orbitX: number;
  /** Camera orbit pitch rate, -1..1. */
  orbitY: number;
}

/** One directional Gerstner wave. */
export interface WaveParams {
  /** Vertical amplitude [m]. */
  amplitude: number;
  /** Wavelength [m]. */
  wavelength: number;
  /** Propagation direction on the XZ plane (normalized on use). */
  direction: readonly [number, number];
  /** Horizontal pinch factor 0..1 (horizontal amplitude = steepness * amplitude). */
  steepness: number;
  /** Phase speed [m/s]. */
  speed: number;
}

/** Water queries needed by physics and cameras. Free of rendering concerns. */
export interface WaterSampler {
  /** Surface height [m] at world XZ and time [s]. */
  getHeight(x: number, z: number, t: number): number;
  /** Unit surface normal at world XZ and time [s], written into `out`. */
  getNormal(x: number, z: number, t: number, out: Vector3): Vector3;
  /** Sum of wave amplitudes [m]; used to decide whether the sea is calm. */
  readonly amplitudeSum: number;
}

/** Per-step telemetry. */
export interface Telemetry {
  speedMs: number;
  speedKmh: number;
  /** Spooled jet throttle 0..1. */
  throttle: number;
  /** Engine revolutions per minute (for audio). */
  rpm: number;
  /** Spray intensity 0..1. */
  sprayIntensity: number;
  /** Current slam spring force normalized 0..1. */
  slam: number;
  /** Decaying landing intensity 0..1. */
  landing: number;
  /** Displaced volume / maximum displaceable volume. */
  submersionRatio: number;
}

/** Physics event categories. */
export type JetskiEventType = 'slam' | 'landing' | 'spray';

/** A discrete physics event. Instances are pooled: copy data you need to keep. */
export interface JetskiEvent {
  type: JetskiEventType;
  /** Normalized intensity 0..1. */
  intensity: number;
  /** Impulse magnitude [N·s]. */
  impulse: number;
  /** World position [m]. */
  position: Vector3;
  /** Simulation time [s]. */
  time: number;
}

/** Public simulation state. */
export interface JetskiState {
  /** World position of the hull origin (waterline centre) [m]. */
  position: Vector3;
  orientation: Quaternion;
  /** Centre-of-gravity velocity [m/s]. */
  velocity: Vector3;
  /** Body-frame angular velocity [rad/s] (x pitch, y yaw, z roll). */
  angularVelocity: Vector3;
  /** Heading [rad], positive to the left (CCW about +Y), 0 = -Z. */
  heading: number;
  /** Pitch [rad], positive bow up. */
  pitch: number;
  /** Roll [rad], positive right side up. */
  roll: number;
  /** Signed speed along the bow direction [m/s]. */
  forwardSpeed: number;
  /** Nozzle deflection [rad], positive steers right. */
  nozzleAngle: number;
  /** Reverse bucket position 0 (up) .. 1 (deployed). */
  reverseBucket: number;
  airborne: boolean;
  sleeping: boolean;
  /** Rider lean -1..1. */
  riderLean: number;
  /** Rider seated amount 0 (standing) .. 1 (seated). */
  riderSeated: number;
  telemetry: Telemetry;
}
