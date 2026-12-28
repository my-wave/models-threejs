/**
 * ParagliderController.ts
 * ---------------------------------------------------------------------------
 * Glues physics to geometry: renderer, fixed-step loop, POV camera and input.
 *
 * Usage:
 *   const sim = new ParagliderController(element, (t) => updateHud(t));
 *   sim.launch();
 *   sim.dispose();
 */
import * as THREE from "three";
import { Environment, LANDING_ZONE, SUN_DIRECTION, THERMALS } from "./Environment";
import { FlightAudio } from "./FlightAudio";
import { ParagliderGeometry, type RigPose } from "./ParagliderGeometry";
import {
  Atmosphere,
  ParagliderPhysics,
  type ControlInput,
  type LandingReport,
} from "./ParagliderPhysics";

const { clamp, lerp, smoothstep, degToRad } = THREE.MathUtils;

export type SimPhase = "ready" | "flying" | "paused" | "landed";

export interface Telemetry {
  phase: SimPhase;
  altitude: number;
  agl: number;
  vario: number;
  airspeed: number;
  groundSpeed: number;
  heading: number;
  glideRatio: number;
  bank: number;
  gLoad: number;
  brakeLeft: number;
  brakeRight: number;
  speedbar: number;
  weightShift: number;
  stall: number;
  lift: number;
  lzDistance: number;
  /** bearing to the landing zone relative to heading, radians */
  lzBearing: number;
  windSpeed: number;
  windFrom: number;
  flightTime: number;
  muted: boolean;
  landing: LandingReport | null;
}

export type VirtualControl = "left" | "right" | "bar" | "wing";

const FIXED_STEP = 1 / 120;
const BASE_FOV = 74;
const START = new THREE.Vector3(0, 620, 330);
const GAME_KEYS = new Set([
  "KeyA", "KeyD", "KeyW", "KeyS", "KeyQ", "KeyE", "KeyV", "KeyF", "Space",
  "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ShiftLeft", "ShiftRight",
]);

export class ParagliderController {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.06, 32000);
  private readonly environment: Environment;
  private readonly glider: ParagliderGeometry;
  private readonly physics: ParagliderPhysics;
  private readonly atmosphere: Atmosphere;
  private readonly audio = new FlightAudio();
  private readonly resizeObserver: ResizeObserver;

  private readonly keys = new Set<string>();
  private readonly virtual = new Set<VirtualControl>();
  private readonly input: ControlInput = {
    brakeLeft: 0,
    brakeRight: 0,
    speedbar: 0,
    weightShift: 0,
    leanBack: 0,
  };

  private phase: SimPhase = "ready";
  private frame = 0;
  private lastTime = performance.now();
  private accumulator = 0;
  private clock = 0;
  private hudTimer = 0;
  private instrumentTimer = 0;

  private headYaw = 0;
  private headPitch = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private dragPointer: number | null = null;

  private readonly pivotOffset = new THREE.Vector3();

  constructor(
    private readonly container: HTMLElement,
    private readonly onTelemetry: (t: Telemetry) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    const canvas = this.renderer.domElement;
    canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:grab";
    container.appendChild(canvas);

    this.environment = new Environment(this.scene);
    this.atmosphere = new Atmosphere(new THREE.Vector3(1.4, 0, 1.6), THERMALS);
    this.physics = new ParagliderPhysics(this.atmosphere, this.environment.heightAt);
    this.glider = new ParagliderGeometry(SUN_DIRECTION);
    this.glider.root.rotation.order = "YXZ";
    this.camera.rotation.order = "YXZ";
    this.glider.root.add(this.camera);
    this.scene.add(this.glider.root);

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.restart("ready");
    this.frame = requestAnimationFrame(this.loop);
  }

  /* ----------------------------- public API ------------------------------ */

  launch(): void {
    this.audio.start();
    if (this.phase === "landed") this.restart("flying");
    // bring the eyes down from the wing check to the horizon
    if (this.phase === "ready") this.lookPitch = degToRad(-3);
    this.phase = "flying";
    this.publish();
  }

  restart(phase: SimPhase = "flying"): void {
    this.physics.reset(START, 0);
    Object.assign(this.input, { brakeLeft: 0, brakeRight: 0, speedbar: 0, weightShift: 0, leanBack: 0 });
    this.accumulator = 0;
    this.lookYaw = this.headYaw = 0;
    // on the start screen the pilot checks the wing
    this.lookPitch = this.headPitch = phase === "ready" ? degToRad(48) : degToRad(-3);
    this.phase = phase;
    this.publish();
  }

  togglePause(): void {
    if (this.phase === "flying") this.phase = "paused";
    else if (this.phase === "paused") this.phase = "flying";
    this.publish();
  }

  toggleMute(): void {
    this.audio.muted = !this.audio.muted;
    this.publish();
  }

  setVirtualControl(control: VirtualControl, active: boolean): void {
    if (active) this.virtual.add(control);
    else this.virtual.delete(control);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.resizeObserver.disconnect();
    this.audio.dispose();
    this.glider.dispose();
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /* -------------------------------- input -------------------------------- */

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (GAME_KEYS.has(e.code)) {
      e.preventDefault();
      this.keys.add(e.code);
      return;
    }
    if (e.repeat) return;
    if (e.code === "KeyR") this.restart("flying");
    else if (e.code === "KeyP" || e.code === "Escape") this.togglePause();
    else if (e.code === "KeyM") this.toggleMute();
    else if (e.code === "KeyC") {
      this.lookYaw = 0;
      this.lookPitch = degToRad(-3);
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.virtual.clear();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.dragPointer = e.pointerId;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = "grabbing";
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.dragPointer) return;
    this.lookYaw = clamp(this.lookYaw - e.movementX * 0.0038, degToRad(-115), degToRad(115));
    this.lookPitch = clamp(this.lookPitch - e.movementY * 0.0038, degToRad(-72), degToRad(84));
  };

  private readonly onPointerUp = (): void => {
    this.dragPointer = null;
    this.renderer.domElement.style.cursor = "grab";
  };

  private down(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  private readInput(dt: number): void {
    const both = this.down("Space", "ArrowDown");
    const left = both || this.down("KeyA", "ArrowLeft") || this.virtual.has("left");
    const right = both || this.down("KeyD", "ArrowRight") || this.virtual.has("right");
    // Shift limits travel for gentle, thermalling inputs
    const limit = this.down("ShiftLeft", "ShiftRight") ? 0.35 : 1;

    const travel = (value: number, pulled: boolean) =>
      pulled
        ? value > limit
          ? Math.max(limit, value - dt * 1.8)
          : Math.min(limit, value + dt * 1.05)
        : Math.max(0, value - dt * 1.9);

    this.input.brakeLeft = travel(this.input.brakeLeft, left);
    this.input.brakeRight = travel(this.input.brakeRight, right);
    const bar = this.down("KeyW", "ArrowUp") || this.virtual.has("bar");
    this.input.speedbar = clamp(this.input.speedbar + (bar ? dt * 0.9 : -dt * 1.6), 0, 1);
    this.input.leanBack = this.down("KeyS") ? 1 : 0;
    if (this.down("KeyS")) this.input.speedbar = 0;
    this.input.weightShift = (this.down("KeyE") ? 1 : 0) - (this.down("KeyQ") ? 1 : 0);
  }

  /* --------------------------------- loop -------------------------------- */

  private resize(): void {
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private readonly loop = (now: number): void => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = clamp((now - this.lastTime) / 1000, 0, 0.05);
    this.lastTime = now;
    const paused = this.phase === "paused";
    if (!paused) this.clock += dt;

    if (this.phase === "flying") {
      this.readInput(dt);
      this.accumulator += dt;
      while (this.accumulator >= FIXED_STEP) {
        this.physics.step(FIXED_STEP, this.input);
        this.accumulator -= FIXED_STEP;
      }
      if (this.physics.state.landing) {
        this.phase = "landed";
        this.publish();
      }
    }

    this.updateRig();
    this.updateCamera(dt);
    this.environment.update(this.clock, this.camera.getWorldPosition(this.pivotOffset), this.atmosphere);

    const s = this.physics.state;
    this.audio.update(s.airspeed, s.verticalSpeed, this.phase === "flying");

    this.instrumentTimer -= dt;
    if (this.instrumentTimer <= 0) {
      this.instrumentTimer = 0.2;
      this.glider.pilot.drawInstrument({
        altitude: s.position.y,
        agl: Math.max(0, s.heightAboveGround),
        vario: s.verticalSpeed,
        airspeed: s.airspeed,
        heading: s.heading,
      });
    }
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.08;
      this.publish();
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updateRig(): void {
    const s = this.physics.state;
    const root = this.glider.root;
    root.rotation.set(s.pilotPitch, -s.heading, -s.pilotRoll);

    // swing the pilot about a pivot at canopy height
    const length = this.physics.params.lineLength;
    this.pivotOffset.set(0, length, 0).applyEuler(root.rotation);
    root.position.copy(s.position).sub(this.pivotOffset);
    root.position.y += length;

    const pose: RigPose = {
      brakeLeft: s.brakeLeft,
      brakeRight: s.brakeRight,
      // the canopy leads the pilot; exaggerated slightly so it reads in POV
      relativeRoll: clamp((s.canopyBank - s.pilotRoll) * 1.25, -0.5, 0.5),
      relativeSurge: clamp(s.canopySurge + s.pilotPitch * 0.5, -0.65, 0.55),
      speedbar: s.speedbar,
      weightShift: s.weightShift,
      stall: s.stall,
      airspeed: this.phase === "ready" ? 4 : s.airspeed,
      time: this.clock,
      aspect: this.camera.aspect,
    };
    this.glider.update(pose);
  }

  private updateCamera(dt: number): void {
    const s = this.physics.state;
    const glanceUp = this.down("KeyV") || this.virtual.has("wing");
    const glanceDown = this.down("KeyF");
    const ease = 1 - Math.exp(-11 * dt);
    this.headYaw = lerp(this.headYaw, glanceUp || glanceDown ? 0 : this.lookYaw, ease);
    this.headPitch = lerp(
      this.headPitch,
      glanceUp ? degToRad(68) : glanceDown ? degToRad(-53) : this.lookPitch,
      ease,
    );

    // buffeting grows with airspeed and stall
    const flying = this.phase === "flying" ? 1 : 0;
    const t = this.clock;
    const buffet =
      flying * (Math.pow(s.airspeed / 10.5, 2.4) * 0.0011 + s.stall * 0.012 + Math.abs(s.gLoad - 1) * 0.0015);
    const jx = (Math.sin(t * 47.3) + Math.sin(t * 29.1 + 1.7)) * 0.5 * buffet;
    const jy = (Math.sin(t * 53.9 + 0.6) + Math.sin(t * 33.7)) * 0.5 * buffet;
    const jz = Math.sin(t * 39.2 + 2.2) * buffet * 0.8;

    // centrifugal tilt on top of the pendulum swing
    const tilt = -s.pilotRoll * 0.08 - s.canopyBankRate * 0.05;
    this.camera.rotation.set(this.headPitch + jy, this.headYaw + jx, tilt + jz);

    // neck: the eyes move forward and down when looking down
    const lookDown = smoothstep(-this.headPitch, 0, 1.1);
    const sag = clamp(s.gLoad - 1, -0.5, 1) * 0.035;
    this.camera.position.set(Math.sin(-this.headYaw) * 0.05 + jx * 0.6, jy * 0.6 - lookDown * 0.02 - sag, -lookDown * 0.09);

    const speedKick = clamp((s.airspeed - 10.6) * 1.5, -4, 11);
    const diveKick = clamp((-s.verticalSpeed - 2) * 0.9, 0, 6);
    const fov = clamp(BASE_FOV + speedKick + diveKick, 68, 92);
    const next = lerp(this.camera.fov, fov, 1 - Math.exp(-3 * dt));
    if (Math.abs(next - this.camera.fov) > 0.005) {
      this.camera.fov = next;
      this.camera.updateProjectionMatrix();
    }
  }

  private publish(): void {
    const s = this.physics.state;
    const groundSpeed = Math.hypot(s.groundVelocity.x, s.groundVelocity.z);
    const sink = -s.verticalSpeed;
    const dx = LANDING_ZONE.x - s.position.x;
    const dz = LANDING_ZONE.y - s.position.z;
    const bearing = Math.atan2(dx, -dz) - s.heading;
    const wind = this.atmosphere.wind;
    this.onTelemetry({
      phase: this.phase,
      altitude: s.position.y,
      agl: Math.max(0, s.heightAboveGround),
      vario: s.verticalSpeed,
      airspeed: s.airspeed,
      groundSpeed,
      heading: s.heading,
      glideRatio: sink > 0.15 ? Math.min(99, groundSpeed / sink) : Infinity,
      bank: s.canopyBank,
      gLoad: s.gLoad,
      brakeLeft: s.brakeLeft,
      brakeRight: s.brakeRight,
      speedbar: s.speedbar,
      weightShift: s.weightShift,
      stall: s.stall,
      lift: s.airVertical,
      lzDistance: Math.hypot(dx, dz),
      lzBearing: Math.atan2(Math.sin(bearing), Math.cos(bearing)),
      windSpeed: Math.hypot(wind.x, wind.z),
      windFrom: THREE.MathUtils.euclideanModulo(Math.atan2(-wind.x, wind.z), Math.PI * 2),
      flightTime: s.flightTime,
      muted: this.audio.muted,
      landing: s.landing,
    });
  }
}
