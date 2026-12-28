/**
 * ParagliderPhysics.ts
 * ---------------------------------------------------------------------------
 * Flight model for a ram-air paraglider. No rendering code, no DOM.
 *
 * World frame : +Y up, -Z north, +X east (three.js convention).
 * Heading     : radians, clockwise from north (right turn = increasing).
 * Bank        : radians, positive = right wing down.
 * Surge       : radians, positive = canopy ahead of the pilot.
 *
 * Model
 *  - Point-mass 3-DOF flight path (V, gamma, chi) relative to the moving air.
 *  - Two half-wings, each with its own lift / drag coefficient (brakes).
 *  - Second order canopy roll / pitch response, pilot pendulum underneath.
 *  - Angle of attack from the lag between canopy attitude and flight path,
 *    which supplies flare, dynamic pitch and phugoid damping.
 */
import { MathUtils, Vector3 } from "three";

const { clamp, lerp, smoothstep } = MathUtils;

export interface ControlInput {
  /** 0 = hands up, 1 = full travel */
  brakeLeft: number;
  brakeRight: number;
  /** 0 = released, 1 = fully pushed */
  speedbar: number;
  /** -1 = lean left, +1 = lean right */
  weightShift: number;
  /** 0..1 lean back in the harness */
  leanBack: number;
}

export interface Thermal {
  x: number;
  z: number;
  /** core radius in metres */
  radius: number;
  /** core updraft in m/s */
  strength: number;
  /** altitude where the thermal tops out (cloud base) */
  top: number;
}

export interface PhysicsParams {
  pilotMass: number;
  gliderMass: number;
  wingArea: number;
  airDensity: number;
  gravity: number;
  /** trim airspeed, m/s */
  trimSpeed: number;
  trimGlideRatio: number;
  /** pilot-to-canopy distance, m */
  lineLength: number;
}

export const DEFAULT_PARAMS: PhysicsParams = {
  pilotMass: 80,
  gliderMass: 15,
  wingArea: 26,
  airDensity: 1.225,
  gravity: 9.81,
  trimSpeed: 38 / 3.6,
  trimGlideRatio: 9.3,
  lineLength: 6.4,
};

/** Air mass: steady horizontal wind plus Gaussian thermals with a sink ring. */
export class Atmosphere {
  readonly wind: Vector3;
  readonly thermals: Thermal[];

  constructor(wind: Vector3, thermals: Thermal[]) {
    this.wind = wind;
    this.thermals = thermals;
  }

  /** Thermals lean downwind with height. */
  thermalCenter(t: Thermal, y: number): { x: number; z: number } {
    const drift = clamp(y, 0, t.top) * 0.12;
    return { x: t.x + this.wind.x * drift, z: t.z + this.wind.z * drift };
  }

  verticalAt(p: Vector3): number {
    let w = 0;
    for (const t of this.thermals) {
      const c = this.thermalCenter(t, p.y);
      const r2 = ((p.x - c.x) ** 2 + (p.z - c.z) ** 2) / (t.radius * t.radius);
      if (r2 > 9) continue;
      const envelope = smoothstep(p.y, 20, 220) * (1 - smoothstep(p.y, t.top - 160, t.top));
      const core = Math.exp(-r2);
      const sinkRing = -0.18 * Math.exp(-((Math.sqrt(r2) - 1.7) ** 2) * 4);
      w += t.strength * (core + sinkRing) * envelope;
    }
    return w;
  }

  sample(p: Vector3, out: Vector3): Vector3 {
    return out.set(this.wind.x, this.verticalAt(p), this.wind.z);
  }
}

export type LandingQuality = "perfect" | "firm" | "crash";

export interface LandingReport {
  quality: LandingQuality;
  sinkRate: number;
  groundSpeed: number;
  flightTime: number;
  distance: number;
}

export interface GliderState {
  /** pilot eye position, world */
  position: Vector3;
  /** ground-referenced velocity */
  groundVelocity: Vector3;
  airspeed: number;
  verticalSpeed: number;
  heading: number;
  headingRate: number;
  flightPathAngle: number;
  canopyBank: number;
  canopyBankRate: number;
  canopySurge: number;
  canopySurgeRate: number;
  pilotRoll: number;
  pilotRollRate: number;
  pilotPitch: number;
  brakeLeft: number;
  brakeRight: number;
  speedbar: number;
  weightShift: number;
  angleOfAttack: number;
  liftCoefficient: number;
  dragCoefficient: number;
  liftForce: number;
  dragForce: number;
  gLoad: number;
  /** 0 = flying, 1 = fully stalled */
  stall: number;
  airVertical: number;
  heightAboveGround: number;
  flightTime: number;
  distance: number;
  landing: LandingReport | null;
}

const LIFT_SLOPE = 4.0; // per radian, finite wing AR ~5
const ALPHA_TRIM = MathUtils.degToRad(8);
const INDUCED_K = 0.072; // 1 / (pi * e * AR)
const BRAKE_CL = 0.86;
const BRAKE_CD = 0.1;
/** distance from pilot eye to the feet when landing */
const GEAR_HEIGHT = 1.2;

export class ParagliderPhysics {
  readonly params: PhysicsParams;
  readonly atmosphere: Atmosphere;
  readonly state: GliderState;

  private readonly groundHeight: (x: number, z: number) => number;
  private readonly clTrim: number;
  private readonly cd0: number;
  private stallTimer = 0;
  private time = 0;

  private readonly air = new Vector3();
  private readonly probe = new Vector3();

  constructor(
    atmosphere: Atmosphere,
    groundHeight: (x: number, z: number) => number,
    params: PhysicsParams = DEFAULT_PARAMS,
  ) {
    this.atmosphere = atmosphere;
    this.groundHeight = groundHeight;
    this.params = params;

    // Solve the polar so that trim speed and glide ratio come out exactly.
    const { trimSpeed, trimGlideRatio, wingArea, airDensity } = params;
    const gamma = Math.atan(1 / trimGlideRatio);
    const q = 0.5 * airDensity * trimSpeed * trimSpeed;
    this.clTrim = (this.totalMass * params.gravity * Math.cos(gamma)) / (q * wingArea);
    this.cd0 = this.clTrim / trimGlideRatio - INDUCED_K * this.clTrim * this.clTrim;

    this.state = this.createState();
  }

  get totalMass(): number {
    return this.params.pilotMass + this.params.gliderMass;
  }

  private createState(): GliderState {
    return {
      position: new Vector3(),
      groundVelocity: new Vector3(),
      airspeed: this.params.trimSpeed,
      verticalSpeed: -this.params.trimSpeed / this.params.trimGlideRatio,
      heading: 0,
      headingRate: 0,
      flightPathAngle: -Math.atan(1 / this.params.trimGlideRatio),
      canopyBank: 0,
      canopyBankRate: 0,
      canopySurge: 0,
      canopySurgeRate: 0,
      pilotRoll: 0,
      pilotRollRate: 0,
      pilotPitch: 0,
      brakeLeft: 0,
      brakeRight: 0,
      speedbar: 0,
      weightShift: 0,
      angleOfAttack: ALPHA_TRIM,
      liftCoefficient: this.clTrim,
      dragCoefficient: this.clTrim / this.params.trimGlideRatio,
      liftForce: 0,
      dragForce: 0,
      gLoad: 1,
      stall: 0,
      airVertical: 0,
      heightAboveGround: 0,
      flightTime: 0,
      distance: 0,
      landing: null,
    };
  }

  private canopyPitch = 0;

  reset(position: Vector3, heading: number): void {
    Object.assign(this.state, this.createState());
    this.state.position.copy(position);
    this.state.heading = heading;
    this.state.heightAboveGround = position.y - this.groundHeight(position.x, position.z);
    this.canopyPitch = this.state.flightPathAngle + ALPHA_TRIM;
    this.stallTimer = 0;
    this.time = 0;
  }

  /** Advance the simulation by dt seconds (use a small fixed step, e.g. 1/120). */
  step(dt: number, input: ControlInput): void {
    const s = this.state;
    if (s.landing) return;
    this.time += dt;
    s.flightTime += dt;

    const { gravity: g, wingArea: S, airDensity: rho, lineLength } = this.params;
    const m = this.totalMass;

    // --- control actuators (arm speed, line stretch) ----------------------
    const follow = (cur: number, target: number, rate: number) =>
      cur + (target - cur) * (1 - Math.exp(-rate * dt));
    s.brakeLeft = follow(s.brakeLeft, clamp(input.brakeLeft, 0, 1), 7);
    s.brakeRight = follow(s.brakeRight, clamp(input.brakeRight, 0, 1), 7);
    s.speedbar = follow(s.speedbar, clamp(input.speedbar, 0, 1), 3);
    s.weightShift = follow(s.weightShift, clamp(input.weightShift, -1, 1), 3);

    const bl = s.brakeLeft;
    const br = s.brakeRight;
    const bSym = Math.min(bl, br);

    // --- stall development -------------------------------------------------
    // Deep symmetric brake held too long separates the flow.
    const deep = smoothstep(bSym, 0.72, 0.95);
    if (deep > 0 && s.speedbar < 0.2) {
      const slow = 1 - smoothstep(s.airspeed, 6.5, 9.5);
      this.stallTimer += dt * deep * (0.35 + 0.65 * slow);
    } else {
      this.stallTimer = Math.max(0, this.stallTimer - dt * (bSym < 0.4 ? 2.5 : 0.8));
    }
    this.stallTimer = Math.min(this.stallTimer, 3.5);
    const stallTarget =
      this.stallTimer > 2.2 || (s.stall > 0.5 && bSym > 0.55) ? 1 : 0;
    const previousStall = s.stall;
    s.stall = follow(s.stall, stallTarget, stallTarget > s.stall ? 2.5 : 1.4);

    // --- angle of attack ---------------------------------------------------
    // Canopy attitude trails the flight path through the pendulum.
    const alphaCommand =
      ALPHA_TRIM - s.speedbar * 0.06 + clamp(input.leanBack, 0, 1) * 0.008;
    const pitchTarget = s.flightPathAngle + alphaCommand;
    this.canopyPitch += (pitchTarget - this.canopyPitch) * (1 - Math.exp(-1.7 * dt));
    const alpha = clamp(this.canopyPitch - s.flightPathAngle, -0.02, 0.3);
    s.angleOfAttack = alpha;

    // --- coefficients per half wing ---------------------------------------
    // Pendulum stability: a steeply diving wing loads up and pulls itself out.
    const dive = Math.max(0, -s.flightPathAngle - 0.22) * (1 - s.stall);
    const clBase = this.clTrim + LIFT_SLOPE * (alpha - ALPHA_TRIM) + dive * 0.75;
    const half = (brake: number): { cl: number; cd: number } => {
      let cl = clBase + BRAKE_CL * brake * (1 - 0.12 * brake);
      cl = clamp(cl, 0.12, 1.45);
      let cd = this.cd0 + INDUCED_K * cl * cl + BRAKE_CD * brake * brake;
      cd += 0.004 * s.speedbar + 0.22 * dive * dive;
      cl = lerp(cl, 0.4, s.stall);
      cd = lerp(cd, 0.68, s.stall);
      return { cl, cd };
    };
    const left = half(bl);
    const right = half(br);
    const CL = 0.5 * (left.cl + right.cl);
    const CD = 0.5 * (left.cd + right.cd);

    // --- forces ------------------------------------------------------------
    const V = Math.max(s.airspeed, 2.5);
    const q = 0.5 * rho * V * V;
    let lift = q * S * CL;
    let drag = q * S * CD;
    // Flare energy bleed: an abrupt symmetric pull swings the pilot forward and
    // spends most of the surplus lift as drag instead of ballooning upward.
    const balloon =
      Math.max(0, lift - m * g * (1 + 0.04 * bSym)) * smoothstep(bSym, 0.2, 0.7) * (1 - s.stall);
    lift -= balloon * 0.95;
    drag += balloon * 0.6;
    s.liftCoefficient = CL;
    s.dragCoefficient = CD;
    s.liftForce = lift;
    s.dragForce = drag;
    s.gLoad = follow(s.gLoad, Math.hypot(lift, drag) / (m * g), 8);

    // --- air mass, sampled at both half wings ------------------------------
    const rx = Math.cos(s.heading);
    const rz = Math.sin(s.heading);
    this.probe.copy(s.position).x += rx * 4;
    this.probe.z += rz * 4;
    const upRight = this.atmosphere.verticalAt(this.probe);
    this.probe.copy(s.position).x -= rx * 4;
    this.probe.z -= rz * 4;
    const upLeft = this.atmosphere.verticalAt(this.probe);
    this.atmosphere.sample(s.position, this.air);
    const gust =
      this.air.y > 0.3
        ? Math.sin(this.time * 3.1) * Math.sin(this.time * 1.73 + 1.2) * this.air.y * 0.18
        : 0;
    this.air.y += gust;
    const previousAirVertical = s.airVertical;
    s.airVertical = follow(s.airVertical, this.air.y, 2.2);

    // --- roll: brake asymmetry, weight shift, thermal lift difference ------
    // Differential drag yaws the wing into the braked side and the roll follows.
    const dragYaw = right.cd - left.cd; // >0 yaws right
    const brakeTurn = 0.56 * (br - bl) + clamp(dragYaw * 1.1, -0.16, 0.16);
    const bankCommand = clamp(
      brakeTurn * (1 - 0.7 * s.stall) +
        0.17 * s.weightShift -
        (upRight - upLeft) * 0.11, // stronger lift under a tip pushes it up
      -0.82,
      0.82,
    );
    const wr = 2.1;
    s.canopyBankRate +=
      (wr * wr * (bankCommand - s.canopyBank) - 2 * 0.75 * wr * s.canopyBankRate) * dt;
    s.canopyBank += s.canopyBankRate * dt;

    // --- flight path -------------------------------------------------------
    const gamma = s.flightPathAngle;
    const dV = -drag / m - g * Math.sin(gamma);
    // A gust front changes lift for a moment before the glider settles.
    const gustLift = clamp((s.airVertical - previousAirVertical) / dt, -2, 2) * 0.25;
    const dGamma =
      (lift * Math.cos(s.canopyBank) - m * g * Math.cos(gamma) + m * gustLift) / (m * V);
    s.airspeed = clamp(s.airspeed + dV * dt, 2.5, 25);
    s.flightPathAngle = clamp(gamma + dGamma * dt, -1.35, 0.6);

    const turn =
      (lift * Math.sin(s.canopyBank)) /
      (m * V * Math.max(Math.cos(s.flightPathAngle), 0.35));
    s.headingRate = clamp(turn + dragYaw * 0.9 * (1 - s.stall), -1.4, 1.4);
    s.heading = MathUtils.euclideanModulo(s.heading + s.headingRate * dt, Math.PI * 2);

    // --- canopy surge (pitch pendulum) -------------------------------------
    const surgeTarget = -0.42 * s.stall;
    const ws = 1.75;
    s.canopySurgeRate +=
      (ws * ws * (surgeTarget - s.canopySurge) -
        2 * 0.32 * ws * s.canopySurgeRate +
        (dV / lineLength) * 0.9) *
      dt;
    // Stall recovery: the reattaching wing dives ahead of the pilot.
    if (previousStall > s.stall) s.canopySurgeRate += (previousStall - s.stall) * 0.9;
    s.canopySurge = clamp(s.canopySurge + s.canopySurgeRate * dt, -0.7, 0.6);

    // --- pilot pendulum: follows the canopy with inertia -------------------
    const wp = Math.sqrt((g * Math.max(s.gLoad, 0.4)) / lineLength) * 1.45;
    s.pilotRollRate +=
      (wp * wp * (s.canopyBank - s.pilotRoll) - 2 * 0.45 * wp * s.pilotRollRate) * dt;
    s.pilotRoll += s.pilotRollRate * dt;
    s.pilotPitch = follow(s.pilotPitch, -s.canopySurge * 0.5, 5);

    // --- integrate position ------------------------------------------------
    const horizontal = s.airspeed * Math.cos(s.flightPathAngle);
    s.groundVelocity.set(
      Math.sin(s.heading) * horizontal + this.air.x,
      s.airspeed * Math.sin(s.flightPathAngle) + this.air.y,
      -Math.cos(s.heading) * horizontal + this.air.z,
    );
    s.verticalSpeed = s.groundVelocity.y;
    s.position.addScaledVector(s.groundVelocity, dt);
    s.distance += Math.hypot(s.groundVelocity.x, s.groundVelocity.z) * dt;

    // --- ground contact ----------------------------------------------------
    const ground = this.groundHeight(s.position.x, s.position.z);
    s.heightAboveGround = s.position.y - ground - GEAR_HEIGHT;
    if (s.heightAboveGround <= 0) this.touchDown(ground);
  }

  private touchDown(ground: number): void {
    const s = this.state;
    const sinkRate = Math.max(0, -s.verticalSpeed);
    const groundSpeed = Math.hypot(s.groundVelocity.x, s.groundVelocity.z);
    const banked = Math.abs(s.pilotRoll) > 0.3;
    let quality: LandingQuality = "crash";
    if (sinkRate < 2 && groundSpeed < 5 && !banked) quality = "perfect";
    else if (sinkRate < 3.2 && groundSpeed < 12.5) quality = "firm";
    s.position.y = ground + GEAR_HEIGHT;
    s.heightAboveGround = 0;
    s.landing = {
      quality,
      sinkRate,
      groundSpeed,
      flightTime: s.flightTime,
      distance: s.distance,
    };
  }
}
