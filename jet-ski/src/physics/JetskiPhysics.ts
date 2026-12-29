// src/physics/JetskiPhysics.ts
import { MathUtils, Quaternion, Vector3 } from 'three';
import { JETSKI_CONFIG, type JetskiConfig } from '../config/JetskiConfig';
import type { InputState, JetskiEvent, JetskiEventType, JetskiState, WaterSampler } from '../types';

const EVENT_POOL = 16;
const { clamp, smoothstep, lerp } = MathUtils;

/**
 * 6-DOF jet-ski rigid body. Pure simulation: depends only on three.js math types,
 * a {@link WaterSampler} and the configuration, so it can be unit-tested headless.
 */
export class JetskiPhysics {
  /** Live state (mutated in place). */
  public readonly state: JetskiState;
  /** Pooled events; entries [0, eventCount) were raised by the last advance(). */
  public readonly events: readonly JetskiEvent[];
  public eventCount = 0;
  /** Simulation clock [s]. */
  public time = 0;

  private readonly water: WaterSampler;
  private readonly cfg: JetskiConfig;
  private readonly totalMass: number;
  private readonly areaScale: number;
  private readonly maxVolume: number;
  private readonly lastHeight: Float64Array;
  private hasHeights = false;
  private accumulator = 0;
  private airTime = 0;
  private restTime = 0;
  private sleepHeight = 0;
  private slamX = 0;
  private slamV = 0;
  private slamCooldown = 0;
  private landing = 0;
  private acceleration = 0;

  private readonly prevPosition = new Vector3();
  private readonly prevOrientation = new Quaternion();
  private readonly cgLocal = new Vector3();
  private readonly cgWorld = new Vector3();
  private readonly force = new Vector3();
  private readonly torque = new Vector3();
  private readonly f = new Vector3();
  private readonly r = new Vector3();
  private readonly world = new Vector3();
  private readonly pointVel = new Vector3();
  private readonly omegaWorld = new Vector3();
  private readonly normal = new Vector3();
  private readonly bodyVel = new Vector3();
  private readonly tmp = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly invQ = new Quaternion();
  private readonly dq = new Quaternion();

  public constructor(water: WaterSampler, config: JetskiConfig = JETSKI_CONFIG) {
    this.water = water;
    this.cfg = config;
    this.totalMass = config.mass.hull + config.mass.rider;

    // Scale column areas so that displaced mass equals total mass at y = 0: ρ Σ A d = m.
    let restVolume = 0;
    for (const s of config.buoyancy.samples) restVolume += s.area * Math.max(0, -s.y);
    this.areaScale = this.totalMass / config.waterDensity / restVolume;
    this.maxVolume = config.buoyancy.samples.reduce((v, s) => v + s.area * s.height, 0) * this.areaScale;
    this.lastHeight = new Float64Array(config.buoyancy.samples.length);

    this.events = Array.from({ length: EVENT_POOL }, (): JetskiEvent => ({
      type: 'spray', intensity: 0, impulse: 0, position: new Vector3(), time: 0,
    }));
    this.state = {
      position: new Vector3(),
      orientation: new Quaternion(),
      velocity: new Vector3(),
      angularVelocity: new Vector3(),
      heading: 0,
      pitch: 0,
      roll: 0,
      forwardSpeed: 0,
      nozzleAngle: 0,
      reverseBucket: 0,
      airborne: false,
      sleeping: false,
      riderLean: 0,
      riderSeated: 1,
      telemetry: {
        speedMs: 0, speedKmh: 0, throttle: 0, rpm: config.engine.idleRpm,
        sprayIntensity: 0, slam: 0, landing: 0, submersionRatio: 0,
      },
    };
    this.reset(0, 0, 0);
  }

  /** Place the craft at rest at world XZ [m] with a heading [rad]. */
  public reset(x: number, z: number, heading: number): void {
    const s = this.state;
    s.position.set(x, this.water.getHeight(x, z, this.time), z);
    s.orientation.setFromAxisAngle(this.tmp.set(0, 1, 0), heading);
    s.velocity.set(0, 0, 0);
    s.angularVelocity.set(0, 0, 0);
    s.nozzleAngle = 0;
    s.reverseBucket = 0;
    s.telemetry.throttle = 0;
    s.sleeping = false;
    s.airborne = false;
    s.heading = heading;
    s.pitch = s.roll = s.forwardSpeed = 0;
    this.prevPosition.copy(s.position);
    this.prevOrientation.copy(s.orientation);
    this.hasHeights = false;
    this.slamX = this.slamV = this.airTime = this.restTime = this.landing = 0;
  }

  /**
   * Consume frame time in fixed steps.
   * @param frameDt elapsed time [s]
   * @returns interpolation factor 0..1 between the previous and current step
   */
  public advance(frameDt: number, input: InputState): number {
    const { step, maxSubsteps } = this.cfg.time;
    this.eventCount = 0;
    if (Number.isFinite(frameDt) && frameDt > 0) this.accumulator += Math.min(frameDt, 0.25);
    let n = 0;
    while (this.accumulator >= step && n < maxSubsteps) {
      this.prevPosition.copy(this.state.position);
      this.prevOrientation.copy(this.state.orientation);
      this.step(step, input);
      this.accumulator -= step;
      n++;
    }
    if (this.accumulator >= step) this.accumulator = 0;
    return this.accumulator / step;
  }

  /** Render transform blended between the last two fixed steps. */
  public getInterpolated(alpha: number, position: Vector3, orientation: Quaternion): void {
    position.lerpVectors(this.prevPosition, this.state.position, alpha);
    orientation.slerpQuaternions(this.prevOrientation, this.state.orientation, alpha);
  }

  private emit(type: JetskiEventType, intensity: number, impulse: number, position: Vector3): void {
    if (this.eventCount >= EVENT_POOL) return;
    const e = this.events[this.eventCount++];
    e.type = type;
    e.intensity = clamp(intensity, 0, 1);
    e.impulse = impulse;
    e.position.copy(position);
    e.time = this.time;
  }

  /** Slew control surfaces, spool the engine and move the rider. */
  private updateControls(dt: number, input: InputState): void {
    const { engine, nozzle } = this.cfg;
    const s = this.state;
    const t = s.telemetry;
    // Nozzle: δ → steer·δmax, |dδ/dt| ≤ rate [rad/s].
    const target = clamp(input.steer, -1, 1) * nozzle.maxAngle;
    s.nozzleAngle += clamp(target - s.nozzleAngle, -nozzle.rate * dt, nozzle.rate * dt);
    s.reverseBucket += clamp(input.brake - s.reverseBucket, -engine.bucketRate * dt, engine.bucketRate * dt);
    // First-order spool lag: u ← u + (u* − u)(1 − e^(−dt/τ)).
    const demand = clamp(Math.max(input.throttle, input.brake * engine.reverseThrottle), 0, 1);
    t.throttle += (demand - t.throttle) * (1 - Math.exp(-dt / engine.spoolTime));

    const leanTarget = clamp(input.lean + input.steer * (0.45 + 0.55 * input.leanIn), -1, 1);
    s.riderLean += (leanTarget - s.riderLean) * (1 - Math.exp(-5 * dt));
    // Stand when asked, or when accelerating hard [m/s²].
    const seatedTarget = input.stand ? 0 : 1 - 0.75 * smoothstep(this.acceleration, 1.1, 1.8);
    s.riderSeated += (seatedTarget - s.riderSeated) * (1 - Math.exp(-3.5 * dt));
  }

  /** CG = (m_h·c_h + m_r·c_r) / (m_h + m_r), body frame [m]. */
  private updateCg(): void {
    const m = this.cfg.mass;
    const s = this.state;
    const rk = m.rider / this.totalMass;
    const hk = m.hull / this.totalMass;
    this.cgLocal.set(
      s.riderLean * m.leanShift * rk,
      m.hullCg[1] * hk + lerp(m.riderCgStanding[1], m.riderCgSeated[1], s.riderSeated) * rk,
      m.hullCg[2] * hk + lerp(m.riderCgStanding[2], m.riderCgSeated[2], s.riderSeated) * rk,
    );
  }

  /** Accumulate world force F [N] applied at world offset `r` from the CG: τ += r × F. */
  private apply(force: Vector3, offset: Vector3): void {
    this.force.add(force);
    this.torque.add(this.tmp.crossVectors(offset, force));
  }

  /** World offset from CG of a body-frame point, written into this.r. */
  private offset(x: number, y: number, z: number): Vector3 {
    return this.r.set(x, y, z).sub(this.cgLocal).applyQuaternion(this.state.orientation);
  }

  private step(dt: number, input: InputState): void {
    const cfg = this.cfg;
    const s = this.state;
    const q = s.orientation;
    const tel = s.telemetry;
    this.time += dt;
    const t = this.time;

    this.updateControls(dt, input);

    if (s.sleeping) {
      const active = input.throttle > 0.02 || input.brake > 0.02 || Math.abs(input.steer) > 0.02 || input.stand;
      const h = this.water.getHeight(s.position.x, s.position.z, t);
      if (!active && Math.abs(h - this.sleepHeight) < 0.01) {
        tel.rpm = cfg.engine.idleRpm;
        tel.sprayIntensity = tel.slam = tel.landing = 0;
        return;
      }
      s.sleeping = false;
      this.hasHeights = false;
    }

    this.updateCg();
    this.cgWorld.copy(this.cgLocal).applyQuaternion(q).add(s.position);
    this.force.set(0, 0, 0);
    this.torque.set(0, 0, 0);
    this.omegaWorld.copy(s.angularVelocity).applyQuaternion(q);
    this.forward.set(0, 0, -1).applyQuaternion(q);
    this.right.set(1, 0, 0).applyQuaternion(q);
    this.up.set(0, 1, 0).applyQuaternion(q);
    s.pitch = Math.asin(clamp(this.forward.y, -1, 1));
    s.roll = Math.atan2(this.right.y, this.up.y);
    this.invQ.copy(q).invert();
    this.bodyVel.copy(s.velocity).applyQuaternion(this.invQ);
    const vf = -this.bodyVel.z;
    s.forwardSpeed = vf;

    // ── Buoyancy: F = ρ g A d [N] per column, plus damping −c·A·v_rel [N]. ──
    const samples = cfg.buoyancy.samples;
    let wetCount = 0;
    let sternWet = false;
    let volume = 0;
    this.water.getNormal(s.position.x, s.position.z, t, this.normal);
    const slopeX = this.normal.x * cfg.buoyancy.slopeCoupling;
    const slopeZ = this.normal.z * cfg.buoyancy.slopeCoupling;
    let bowClosing = 0;
    let bowWet = false;

    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      this.offset(p.x, p.y, p.z);
      this.world.copy(this.cgWorld).add(this.r);
      const h = this.water.getHeight(this.world.x, this.world.z, t);
      const waterVy = this.hasHeights ? clamp((h - this.lastHeight[i]) / dt, -6, 6) : 0;
      this.lastHeight[i] = h;
      this.pointVel.crossVectors(this.omegaWorld, this.r).add(s.velocity);
      const depth = clamp(h - this.world.y, 0, p.height);
      if (i === 0) {
        bowWet = depth > 0;
        if (bowWet) {
          this.water.getNormal(this.world.x, this.world.z, t, this.f);
          // Closing speed into the wave face: −(v_point − v_water)·n [m/s].
          bowClosing = -(this.pointVel.x * this.f.x + (this.pointVel.y - waterVy) * this.f.y + this.pointVel.z * this.f.z);
        }
      }
      if (depth <= 0) continue;
      wetCount++;
      if (p.z > 0.7) sternWet = true;
      const area = p.area * this.areaScale;
      volume += area * depth;
      const buoy = cfg.waterDensity * cfg.gravity * area * depth;
      const damp = cfg.buoyancy.damping * area * Math.min(1, depth / cfg.buoyancy.dampingDepth) * (this.pointVel.y - waterVy);
      this.f.set(slopeX * buoy, Math.max(buoy - damp, -0.3 * buoy), slopeZ * buoy);
      this.apply(this.f, this.r);
    }
    this.hasHeights = true;

    const wasAirborne = s.airborne;
    s.airborne = wetCount === 0;
    const wet = clamp((wetCount / samples.length) * 1.7, 0, 1);
    tel.submersionRatio = volume / this.maxVolume;

    this.force.y -= this.totalMass * cfg.gravity;
    this.slamCooldown = Math.max(0, this.slamCooldown - dt);
    this.landing *= Math.exp(-3 * dt);

    if (s.airborne) {
      this.airTime += dt;
      this.slamX = this.slamV = 0;
    } else {
      if (wasAirborne && this.airTime > 0.15) {
        const vy = Math.max(0, -s.velocity.y);
        this.landing = clamp(vy / 5, 0, 1);
        this.emit('landing', this.landing, this.totalMass * vy, s.position);
      }
      this.airTime = 0;
      this.applyHydrodynamics(wet, vf);
      this.applySlam(dt, bowWet, bowClosing);
    }

    // ── Jet pump: T = T₀·u·(1 − (v/v_max)ⁿ) [N]; bucket scales by (1 − k·b). ──
    const e = cfg.engine;
    if (sternWet) {
      const falloff = 1 - Math.pow(clamp(vf / e.topSpeed, 0, 1), e.falloffExponent);
      const thrust = e.staticThrust * tel.throttle * falloff * (1 - e.bucketFactor * s.reverseBucket);
      // Deflected jet: F = T(−sin δ, 0, −cos δ) body frame, so yaw τ = T·L·sin δ.
      this.f.set(-Math.sin(s.nozzleAngle) * thrust, 0, -Math.cos(s.nozzleAngle) * thrust).applyQuaternion(q);
      const n = cfg.nozzle.position;
      this.apply(this.f, this.offset(n[0], n[1], n[2]));
    }

    this.integrate(dt, wet, vf);

    // ── Telemetry. ──
    s.heading = Math.atan2(-this.forward.x, -this.forward.z);
    const speed = Math.hypot(s.velocity.x, s.velocity.z);
    tel.speedMs = speed;
    tel.speedKmh = speed * 3.6;
    const load = Math.pow(tel.throttle, 0.8) * (sternWet ? 1 : 1.12);
    tel.rpm = e.idleRpm + (e.maxRpm - e.idleRpm) * Math.min(1, load);
    tel.slam = clamp((Math.max(0, this.slamX) * cfg.slam.force) / 2500, 0, 1);
    tel.landing = this.landing;
    tel.sprayIntensity = s.airborne ? 0 : clamp(smoothstep(speed, 2, 16) * (0.6 + 0.4 * tel.throttle) + tel.slam + this.landing, 0, 1);

    this.updateSleep(dt, input);
    this.guard();
  }

  /** Planing lift, hull/keel/air drag and the handling torques (craft touching water). */
  private applyHydrodynamics(wet: number, vf: number): void {
    const cfg = this.cfg;
    const s = this.state;
    const q = s.orientation;
    const pl = cfg.planing;
    const d = cfg.drag;

    // Planing lift: L = ½ρv²·S·C_Lα·α [N], α = incidence + trim − flight-path angle.
    if (vf > 1) {
      const gamma = Math.atan2(s.velocity.y, Math.max(vf, 3));
      const alpha = clamp(pl.incidence + s.pitch - gamma, 0, pl.maxAngle);
      const stall = 1 - smoothstep(s.pitch, pl.stallPitchStart, pl.stallPitchEnd);
      const lift = Math.min(
        0.5 * cfg.waterDensity * vf * vf * pl.area * pl.liftSlope * alpha * stall * wet * smoothstep(vf, 2, 10),
        pl.maxWeightFraction * this.totalMass * cfg.gravity,
      );
      // Lift acts along the hull's own up axis, so banking carves and cannot tip the craft.
      this.f.copy(this.up).multiplyScalar(lift);
      this.apply(this.f, this.r.set(0, -0.35, pl.centerAft).applyQuaternion(q));
    }

    // Hull drag: D = ½ρ·CdA·v² [N]; CdA shrinks on the plane and grows with trim.
    const planing = smoothstep(Math.abs(vf), d.planeStart, d.planeEnd);
    const cda = lerp(d.hullCdADisplacement, d.hullCdAPlaning, planing) * (1 + 1.5 * Math.abs(Math.sin(s.pitch)));
    const longitudinal = 0.5 * cfg.waterDensity * cda * vf * Math.abs(vf) * wet + 4 * vf * wet;
    this.f.set(0, 0, longitudinal).applyQuaternion(q);
    this.apply(this.f, this.r.set(0, -0.3, 0).applyQuaternion(q));

    // Keel side-slip resistance: F = −(c₁v + c₂v|v|) [N].
    const vx = this.bodyVel.x;
    const limit = this.totalMass * 12;
    const side = clamp(-(d.lateralLinear * vx + d.lateralQuadratic * vx * Math.abs(vx)) * wet, -limit, limit);
    this.f.set(side, 0, 0).applyQuaternion(q);
    this.apply(this.f, this.r.set(0, -0.03, d.lateralAft).applyQuaternion(q));

    // Air drag: D = ½ρ·Cd·A(pitch)·|v|v [N].
    const area = d.frontalArea + d.pitchArea * Math.abs(Math.sin(s.pitch));
    this.f.copy(s.velocity).multiplyScalar(-0.5 * cfg.airDensity * d.airCd * area * s.velocity.length());
    this.force.add(this.f);
  }

  /** Bow slam modelled as a damped spring: ẍ = −kx − cẋ, F = K·x [N]. */
  private applySlam(dt: number, bowWet: boolean, closing: number): void {
    const c = this.cfg.slam;
    if (bowWet && closing > c.threshold && this.slamCooldown <= 0 && this.state.forwardSpeed > 2) {
      const excess = closing - c.threshold;
      this.slamV += c.gain * excess;
      this.slamCooldown = c.cooldown;
      this.world.copy(this.offset(0, -0.1, -1.45)).add(this.cgWorld);
      const impulse = this.totalMass * 0.25 * excess;
      this.emit('slam', excess / 3, impulse, this.world);
      this.emit('spray', 0.3 + excess / 3, impulse, this.world);
    }
    this.slamV += (-c.stiffness * this.slamX - c.damping * this.slamV) * dt;
    this.slamX += this.slamV * dt;
    if (this.slamX > 0) {
      this.f.set(0, this.slamX * c.force, 0);
      this.apply(this.f, this.offset(0, -0.1, -1.3));
    }
  }

  /** Semi-implicit Euler: v then x; Euler's equations for ω then q̇ = ½ q ⊗ ω. */
  private integrate(dt: number, wet: number, vf: number): void {
    const cfg = this.cfg;
    const s = this.state;
    const q = s.orientation;
    const rot = cfg.rotation;
    const lim = cfg.limits;
    const w = s.angularVelocity;

    const previous = s.velocity.length();
    s.velocity.addScaledVector(this.force, dt / this.totalMass);
    if (s.velocity.length() > lim.maxSpeed) s.velocity.setLength(lim.maxSpeed);
    this.acceleration += ((s.velocity.length() - previous) / dt - this.acceleration) * (1 - Math.exp(-4 * dt));
    this.cgWorld.addScaledVector(s.velocity, dt);

    const tb = this.torque.applyQuaternion(this.invQ); // body frame
    if (!s.airborne) {
      const speed = Math.abs(vf);
      tb.x -= (rot.pitchLinear * w.x + rot.pitchQuadratic * w.x * Math.abs(w.x)) * wet;
      tb.y -= (rot.yawLinear * w.y + rot.yawQuadratic * w.y * Math.abs(w.y) + rot.yawSpeed * speed * w.y) * wet;
      tb.z -= (rot.rollLinear * w.z + rot.rollQuadratic * w.z * Math.abs(w.z)) * wet;
      // Heel: hull carve banks inward, centrifugal couple m·v·ω·h pushes outward.
      const planing = smoothstep(speed, 2, 8);
      tb.z -= rot.leanTorque * s.riderLean * planing * wet;
      // A planing hull gains form stability: τ = −k·φ [N·m].
      tb.z -= rot.planingRollStiffness * s.roll * planing * wet;
      tb.z += clamp(rot.carveBank * w.y * clamp(vf, -5, 20), -rot.maxBankTorque, rot.maxBankTorque) * wet * planing;
      tb.z -= this.totalMass * vf * w.y * rot.centrifugalArm * wet;
      // Trim: hump-speed bow rise and a restoring moment toward the planing attitude.
      tb.x += rot.humpTorque * Math.exp(-(((vf - rot.humpSpeed) / 2.5) ** 2)) * wet;
      tb.x += rot.trimStiffness * (rot.trimTarget - s.pitch) * smoothstep(vf, 4, 12) * wet;
    }
    // Recovery from a capsize (keeps the craft rideable).
    if (this.up.y < 0.5) tb.z -= Math.sign(s.roll || 1) * rot.rightingAssist * (0.5 - this.up.y);

    // I·ω̇ = τ − ω × (I·ω)
    const I = cfg.inertia;
    const gx = w.y * (I.roll * w.z) - w.z * (I.yaw * w.y);
    const gy = w.z * (I.pitch * w.x) - w.x * (I.roll * w.z);
    const gz = w.x * (I.yaw * w.y) - w.y * (I.pitch * w.x);
    w.x += ((tb.x - gx) / I.pitch) * dt;
    w.y += ((tb.y - gy) / I.yaw) * dt;
    w.z += ((tb.z - gz) / I.roll) * dt;
    if (w.length() > lim.maxAngularSpeed) w.setLength(lim.maxAngularSpeed);

    this.dq.set(w.x, w.y, w.z, 0);
    this.dq.multiplyQuaternions(q, this.dq);
    q.set(q.x + 0.5 * dt * this.dq.x, q.y + 0.5 * dt * this.dq.y, q.z + 0.5 * dt * this.dq.z, q.w + 0.5 * dt * this.dq.w).normalize();

    s.position.copy(this.cgLocal).applyQuaternion(q).negate().add(this.cgWorld);
  }

  private updateSleep(dt: number, input: InputState): void {
    const lim = this.cfg.limits;
    const s = this.state;
    const still =
      this.water.amplitudeSum < lim.calmAmplitude &&
      s.velocity.length() < lim.sleepSpeed &&
      s.angularVelocity.length() < lim.sleepAngular &&
      s.telemetry.throttle < 0.02 &&
      input.throttle < 0.02 && input.brake < 0.02 && !input.stand;
    this.restTime = still ? this.restTime + dt : 0;
    if (this.restTime > 1) {
      s.sleeping = true;
      s.velocity.set(0, 0, 0);
      s.angularVelocity.set(0, 0, 0);
      this.sleepHeight = this.water.getHeight(s.position.x, s.position.z, this.time);
      this.restTime = 0;
    }
  }

  /** Recover from any non-finite value by restoring the previous pose at rest. */
  private guard(): void {
    const s = this.state;
    const sum =
      s.position.x + s.position.y + s.position.z +
      s.velocity.x + s.velocity.y + s.velocity.z +
      s.angularVelocity.x + s.angularVelocity.y + s.angularVelocity.z +
      s.orientation.x + s.orientation.y + s.orientation.z + s.orientation.w;
    if (Number.isFinite(sum)) return;
    s.position.copy(this.prevPosition);
    s.orientation.copy(this.prevOrientation);
    s.velocity.set(0, 0, 0);
    s.angularVelocity.set(0, 0, 0);
    this.slamX = this.slamV = this.acceleration = 0;
    this.hasHeights = false;
  }
}
