/** Glue: input, player, weapon events, physics, effects, sound, frame loop. */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CONFIG } from "./config";
import { Audio } from "./audio";
import { ColliderView } from "./debug";
import { Effects } from "./effects/particles";
import { CasingSim, initPhysics, type Casing, type Surface } from "./physics/casings";
import { Pipeline } from "./render";
import { EXTRACTED, MUZZLE, ViewModel } from "./weapon/viewModel";
import { Weapon } from "./weapon/stateMachine";
import { buildScene } from "./world/scene";
import { constrainPlayer, STATICS } from "./world/layout";

export type Hud = {
  state: string;
  chamber: string;
  lever: number;
  reserve: number;
  inHand: number;
  locked: boolean;
  slow: boolean;
  colliders: boolean;
  showState: boolean;
  aiming: boolean;
  fps: number;
  casings: number;
  hit: string;
};

const IMPACT_COLOR: Record<Surface, number> = { dirt: 0x5a4a38, wood: 0x8a6a45, stone: 0x8c6a5c, metal: 0x999999 };
const clamp = THREE.MathUtils.clamp;

export class Game {
  static async create(host: HTMLElement, onHud: (h: Hud) => void) {
    await initPhysics();
    return new Game(host, onHud);
  }

  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  camera = new THREE.PerspectiveCamera(CONFIG.camera.hipFov, 1, CONFIG.camera.near, CONFIG.camera.far);
  world;
  pipeline;
  fx = new Effects();
  audio = new Audio();
  weapon = new Weapon();
  view = new ViewModel();
  sim = new CasingSim(STATICS);
  private meshes = new Map<Casing, THREE.Object3D>();

  player = new THREE.Vector3(0, CONFIG.player.eyeHeight, 0);
  yaw = 0;
  pitch = 0;
  keys = new Set<string>();
  aimHeld = false;
  aim = 0;
  reloadBlend = 0;
  private sprint = 0;
  private bob = 0;
  private bobAmount = 0;
  private sway = new THREE.Vector2();
  private mouse = new THREE.Vector2();
  private recoil = new THREE.Vector2();
  private recoilGoal = new THREE.Vector2();
  private fovKick = 0;
  private flashAge = 9;
  private triggerAge = 9;

  locked = false;
  slow = false;
  colliders = false;
  showState = true;
  /** when true the rAF loop stops and tests call step() themselves */
  manual = false;
  lastHit = "";
  private fps = 60;
  private hudTimer = 0;
  private raf = 0;
  private last = 0;
  private wires: ColliderView;
  private everLocked = false;
  private dragLook = false;
  private cleanup: (() => void)[] = [];
  private host: HTMLElement;
  private onHud: (h: Hud) => void;

  constructor(host: HTMLElement, onHud: (h: Hud) => void) {
    this.host = host;
    this.onHud = onHud;
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(r.domElement);
    const pm = new THREE.PMREMGenerator(r);
    this.world = buildScene(r, pm.fromScene(new RoomEnvironment(), 0.03).texture);
    this.pipeline = new Pipeline(r);
    this.world.scene.add(this.view.group);

    this.wires = new ColliderView(STATICS);
    this.view.root.add(this.wires.rifle);
    this.world.scene.add(this.wires.world);
    this.bind();
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  private on(target: EventTarget, type: string, fn: (e: never) => void) {
    target.addEventListener(type, fn as EventListener);
    this.cleanup.push(() => target.removeEventListener(type, fn as EventListener));
  }

  private bind() {
    const canvas = this.renderer.domElement;
    this.on(window, "resize", () => this.resize());
    this.on(window, "keydown", (e: KeyboardEvent) => {
      if (e.code === "Space") e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat) this.key(e.code);
    });
    this.on(window, "keyup", (e: KeyboardEvent) => this.keys.delete(e.code));
    this.on(window, "blur", () => {
      this.keys.clear();
      this.aimHeld = false;
    });
    this.on(canvas, "contextmenu", (e: Event) => e.preventDefault());
    this.on(canvas, "mousedown", (e: MouseEvent) => {
      if (!this.locked) return void this.lock();
      if (e.button === 0) this.fire();
      if (e.button === 2) this.aimHeld = true;
    });
    this.on(window, "mouseup", (e: MouseEvent) => {
      if (e.button === 2) this.aimHeld = false;
    });
    this.on(document, "pointerlockchange", () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.everLocked = true;
      if (!this.locked) {
        this.aimHeld = false;
        this.keys.clear();
      }
      this.pushHud();
    });
    this.on(document, "pointerlockerror", () => this.useFallback());
    this.on(window, "keydown", (e: KeyboardEvent) => {
      if (e.code === "Escape" && this.dragLook) {
        this.locked = false;
        this.pushHud();
      }
    });
    this.on(document, "mousemove", (e: MouseEvent) => {
      if (this.locked) this.look(e.movementX, e.movementY);
    });
  }

  lock() {
    void this.audio.unlock();
    if (this.dragLook) {
      this.locked = true;
      return this.pushHud();
    }
    try {
      const r = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      r?.catch(() => this.useFallback());
    } catch {
      this.useFallback();
    }
  }

  /** embedded pages may refuse pointer lock: play with plain mouse movement instead */
  private useFallback() {
    if (this.everLocked) return;
    this.dragLook = true;
    this.locked = true;
    this.pushHud();
  }

  look(dx: number, dy: number) {
    const P = CONFIG.player;
    const s = P.mouseSensitivity * THREE.MathUtils.lerp(1, P.aimSensitivityScale, this.aim);
    this.yaw -= dx * s;
    this.pitch = clamp(this.pitch - dy * s, -1.45, 1.45);
    this.mouse.x += dx;
    this.mouse.y += dy;
  }

  key(code: string) {
    if (code === "KeyR") this.weapon.reload();
    if (code === "KeyX") this.weapon.interrupt();
    if (code === "KeyT") this.weapon.refill();
    if (code === "KeyB") this.slow = !this.slow;
    if (code === "KeyC") this.colliders = !this.colliders;
    if (code === "KeyH") this.showState = !this.showState;
    this.pushHud();
  }

  fire() {
    if (this.weapon.trigger() || this.weapon.state === "spent") this.triggerAge = 0;
    this.handleEvents();
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
    const v = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.pipeline.setSize(v.x, v.y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** rifle space -> world space for the current frame */
  toWorld(local: THREE.Vector3) {
    this.view.root.updateWorldMatrix(true, false);
    return local.clone().applyMatrix4(this.view.root.matrixWorld);
  }

  private onShot() {
    const R = CONFIG.recoil;
    // the bullet leaves along the view centre, which the sights are aligned to
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const spread = THREE.MathUtils.degToRad(CONFIG.ballistics.hipSpread) * (1 - this.aim);
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.normalize();
    const hit = this.world.shoot(this.camera.position, dir, CONFIG.ballistics.range);
    if (hit) {
      this.fx.impact(hit.point, hit.normal, IMPACT_COLOR[hit.info.surface]);
      const d = this.camera.position.distanceTo(hit.point);
      this.audio.play(hit.info.surface === "wood" ? "thud" : "steel", { gain: clamp(4 / d, 0.08, 0.6), rate: 0.8, delay: d / 343, wet: 0.4 });
      if (hit.info.target) {
        const cm = (v: number) => Math.abs(v * 100).toFixed(1);
        this.lastHit = `${hit.info.target} m target: ${cm(hit.info.x!)} cm ${hit.info.x! < 0 ? "left" : "right"}, ${cm(hit.info.y!)} cm ${hit.info.y! < 0 ? "low" : "high"}`;
      } else this.lastHit = "";
    } else this.lastHit = "";

    const muzzle = this.toWorld(MUZZLE);
    const bore = this.toWorld(MUZZLE.clone().setX(2)).sub(muzzle).normalize();
    this.fx.muzzle(muzzle, bore);
    this.world.muzzleLight.position.copy(muzzle).addScaledVector(bore, 0.6).y += 0.2;
    this.flashAge = 0;
    this.audio.shot();
    this.view.fireKick();
    const kick = THREE.MathUtils.degToRad(R.cameraPitch);
    const yaw = THREE.MathUtils.degToRad(R.cameraYaw) * (Math.random() - 0.35) * 2;
    this.recoilGoal.x += yaw;
    this.recoilGoal.y += kick * (1 - R.cameraKeep);
    this.pitch = clamp(this.pitch + kick * R.cameraKeep, -1.45, 1.45);
    this.fovKick = 1;
  }

  private handleEvents() {
    for (const e of this.weapon.drain()) {
      if (e === "fire") this.onShot();
      else if (e === "dry") this.audio.play("dry", { gain: 0.7 });
      else if (e === "leverOpen") {
        this.audio.play("lever_open", { gain: 0.6 });
        this.audio.play("block_drop", { gain: 0.5, delay: CONFIG.timing.leverOpen * 0.6 });
      } else if (e === "extract") this.audio.play("extract", { gain: 0.7 });
      else if (e === "eject") this.eject();
      else if (e === "grab") this.audio.play("dry", { gain: 0.15, rate: 0.6 });
      else if (e === "insert") this.audio.play("insert", { gain: 0.9 });
      else if (e === "leverClose") this.audio.play("lever_close", { gain: 0.65, delay: CONFIG.timing.leverClose * 0.65 });
    }
  }

  private eject() {
    const C = CONFIG.casing;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), EXTRACTED.pitch);
    const p = new THREE.Vector3(C.halfLength, 0, 0).applyQuaternion(q).add(EXTRACTED.pos);
    const j = (a: readonly number[], b: readonly number[]) =>
      new THREE.Vector3(...(a.map((v, i) => v + (Math.random() - 0.5) * 2 * b[i]) as [number, number, number]));
    const c = this.sim.eject(p, q, j(C.velocity, C.velocityJitter), j(C.spin, C.spinJitter));
    const mesh = this.view.makeCasingMesh();
    mesh.add(this.wires.casing());
    this.world.scene.add(mesh);
    this.meshes.set(c, mesh);
    this.fx.breech(this.toWorld(new THREE.Vector3(-0.015, 0.012, 0)));
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    if (this.manual) return;
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    // paused while the menu is up
    this.step(this.locked ? dt * (this.slow ? CONFIG.debug.slowMotion : 1) : 0, dt);
  };

  /** advance the simulation by dt (game time) and draw */
  step(dt: number, realDt = dt, draw = true) {
    const P = CONFIG.player;
    const w = this.weapon;

    // movement
    const f = (this.keys.has("KeyW") ? 1 : 0) - (this.keys.has("KeyS") ? 1 : 0);
    const s = (this.keys.has("KeyD") ? 1 : 0) - (this.keys.has("KeyA") ? 1 : 0);
    const moving = f !== 0 || s !== 0;
    const sprinting = moving && f > 0 && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"));
    if (sprinting && w.reloading) w.interrupt();
    if (moving) {
      const speed = (sprinting ? P.sprintSpeed : P.walkSpeed) * THREE.MathUtils.lerp(1, P.aimSpeedScale, this.aim);
      const len = Math.hypot(f, s);
      this.player.x += ((-Math.sin(this.yaw) * f + Math.cos(this.yaw) * s) / len) * speed * dt;
      this.player.z += ((-Math.cos(this.yaw) * f - Math.sin(this.yaw) * s) / len) * speed * dt;
      constrainPlayer(this.player, P.radius);
      this.bob += dt * speed * 3.4;
    }
    this.bobAmount += ((moving ? (sprinting ? 1.8 : 1) : 0.12) - this.bobAmount) * Math.min(1, dt * 8);

    w.update(dt);
    const approach = (v: number, goal: number, time: number) => clamp(v + Math.sign(goal - v) * (dt / time), 0, 1);
    const aimGoal = this.aimHeld && !w.reloading && !sprinting ? 1 : 0;
    this.aim = approach(this.aim, aimGoal, CONFIG.aim.time);
    this.reloadBlend = approach(this.reloadBlend, w.reloading ? 1 : 0, CONFIG.timing.reloadPoseBlend);
    this.sprint = approach(this.sprint, sprinting ? 1 : 0, 0.25);

    // mouse-lag sway
    const k = 1 - Math.exp(-10 * dt);
    this.sway.x += (clamp(this.mouse.x * 0.0009, -0.06, 0.06) - this.sway.x) * k;
    this.sway.y += (clamp(this.mouse.y * 0.0009, -0.05, 0.05) - this.sway.y) * k;
    this.mouse.set(0, 0);

    // camera recoil: fast attack, slow recovery
    const R = CONFIG.recoil;
    this.recoil.lerp(this.recoilGoal, 1 - Math.exp(-R.cameraAttack * dt));
    this.recoilGoal.multiplyScalar(Math.exp(-R.cameraRecover * dt));
    this.fovKick *= Math.exp(-12 * dt);
    this.triggerAge += dt;
    this.view.trigger = this.triggerAge < 0.16 ? 1 : 0;

    const a = THREE.MathUtils.smoothstep(this.aim, 0, 1);
    this.camera.position.copy(this.player);
    this.camera.position.y += Math.abs(Math.sin(this.bob)) * 0.022 * this.bobAmount * (1 - a);
    this.camera.rotation.set(this.pitch + this.recoil.y, this.yaw + this.recoil.x, 0, "YXZ");
    this.camera.fov = THREE.MathUtils.lerp(CONFIG.camera.hipFov, CONFIG.camera.aimFov, a) + this.fovKick * R.fovPunch;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    this.view.update(dt, w, { aim: this.aim, reload: this.reloadBlend, sprint: this.sprint, bob: this.bob, bobAmount: this.bobAmount, swayX: this.sway.x, swayY: this.sway.y });
    this.view.group.position.copy(this.camera.position);
    this.view.group.quaternion.copy(this.camera.quaternion);
    this.view.group.updateMatrixWorld(true);
    this.handleEvents();

    // physics follows the rifle and its moving parts
    const wp = new THREE.Vector3();
    const wq = new THREE.Quaternion();
    this.view.root.matrixWorld.decompose(wp, wq, new THREE.Vector3());
    const impacts = this.sim.update(dt, wp, wq, w.lever);
    for (const c of this.sim.casings) {
      const m = this.meshes.get(c);
      m?.position.copy(c.pos);
      m?.quaternion.copy(c.quat);
    }
    for (const [c, m] of this.meshes) {
      if (!this.sim.casings.includes(c)) {
        this.world.scene.remove(m);
        this.meshes.delete(c);
      }
    }
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    for (const i of impacts.slice(0, 3)) {
      const rel = i.pos.clone().sub(this.camera.position);
      const gain = clamp((i.speed / 2.5) * (1.4 / (0.6 + rel.length())), 0.03, 0.8);
      const pan = rel.normalize().dot(right);
      const rate = { metal: 1.25, stone: 1.05, wood: 0.82, dirt: 0.65 }[i.surface] * (0.92 + Math.random() * 0.16);
      if (i.surface === "dirt") this.audio.play("thud", { gain: gain * 0.7, rate: 1.4, pan });
      this.audio.play(Math.random() > 0.5 ? "brass1" : "brass2", { gain: gain * (i.surface === "dirt" ? 0.25 : 1), rate, pan, wet: 0.12 });
      if (i.surface === "wood") this.audio.play("thud", { gain: gain * 0.35, rate: 1.8, pan });
    }

    // lights and particles
    this.flashAge += dt;
    this.world.muzzleLight.intensity = CONFIG.flash.lightIntensity * Math.max(0, 1 - this.flashAge / CONFIG.flash.lightDuration);
    this.world.sun.target.position.copy(this.player);
    this.world.sun.position.set(this.player.x + 5, 11, this.player.z + 4);
    this.fx.update(dt, this.camera);
    this.wires.set(this.colliders);
    this.wires.update(w.lever);
    for (const [, m] of this.meshes) {
      const o = m.getObjectByName("collider");
      if (o) o.visible = this.colliders;
    }
    if (draw) this.pipeline.render(this.world.scene, this.camera, this.fx);

    this.hudTimer -= realDt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.pushHud();
    }
  }

  pushHud() {
    const w = this.weapon;
    this.onHud({
      state: w.state === "spent" && w.chamber === "empty" ? "spent (empty)" : w.state,
      chamber: w.chamber,
      lever: w.lever,
      reserve: w.reserve,
      inHand: w.inHand,
      locked: this.locked,
      slow: this.slow,
      colliders: this.colliders,
      showState: this.showState,
      aiming: this.aim > 0.02,
      fps: Math.round(this.fps),
      casings: this.sim.casings.length,
      hit: this.lastHit,
    });
  }

  /** Smallest view depth of any rifle / hand vertex inside the view (near-plane check). */
  closestVisibleDepth() {
    const v = new THREE.Vector3();
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    let min = Infinity;
    this.view.group.updateMatrixWorld(true);
    this.view.group.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse);
        const d = -v.z;
        if (d > 0 && d < min && Math.abs(v.y) <= d * t && Math.abs(v.x) <= d * t * this.camera.aspect) min = d;
      }
    });
    return min;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.cleanup.forEach((f) => f());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
