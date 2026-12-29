// src/core/Game.ts — renderer, loop, player motion, target preview and effects
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Easing } from '../anim/Tween';
import { Ball } from '../physics/Ball';
import { FIXED_DT, PhysicsWorld, type Impact } from '../physics/PhysicsWorld';
import { Bat } from '../rig/Bat';
import { PlayerRig } from '../rig/PlayerRig';
import { Racket } from '../rig/Racket';
import { buildCourt } from '../scene/Court';
import { BaseballMode } from '../sports/BaseballMode';
import { BasketballMode } from '../sports/BasketballMode';
import type { PlayerMotion, SportContext, SportMode } from '../sports/SportMode';
import { TennisMode } from '../sports/TennisMode';
import { InputHandler } from './InputHandler';
import { UIManager } from './UIManager';

const HOME = new THREE.Vector3(0, 1.7, 0);

interface Ripple {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  life: number;
  size: number;
}

class Footwork implements PlayerMotion {
  readonly eye = HOME.clone();
  private readonly from = HOME.clone();
  private readonly to = HOME.clone();
  private elapsed = 0;
  private duration = 1;

  moveTo(eye: THREE.Vector3, duration: number): void {
    this.from.copy(this.eye);
    this.to.copy(eye);
    this.elapsed = 0;
    this.duration = duration;
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.eye.lerpVectors(this.from, this.to, Easing.inOutQuad(Math.min(1, this.elapsed / this.duration)));
  }

  /** Drift back to the serving spot when there is nothing to chase. */
  recover(): void {
    if (this.elapsed > this.duration + 0.6 && this.eye.distanceToSquared(HOME) > 0.01) {
      this.moveTo(HOME, 0.4 + this.eye.distanceTo(HOME) * 0.3);
    }
  }

  reset(): void {
    this.eye.copy(HOME);
    this.moveTo(HOME, 1);
  }
}

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(70, 1, 0.02, 80);
  private readonly world = new PhysicsWorld();
  private readonly footwork = new Footwork();
  private readonly ui = new UIManager();
  private readonly input: InputHandler;
  private readonly rig: PlayerRig;
  private readonly ball: Ball;
  private readonly modes: SportMode[];
  private mode: SportMode;
  private readonly marker: THREE.Mesh;
  private readonly ripples: Ripple[] = [];
  private rippleIndex = 0;
  private accumulator = 0;
  private last = 0;
  private shake = 0;
  private readonly aimDir = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    // PCFSoftShadowMap was removed from current Three.js; PCFShadowMap is now the soft-filtered variant.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    pmrem.dispose();
    buildCourt(this.scene);

    this.camera.rotation.order = 'YXZ';
    this.camera.position.copy(HOME);
    this.scene.add(this.camera);

    const racket = new Racket();
    const bat = new Bat();
    this.rig = new PlayerRig([racket, bat]);
    this.camera.add(this.rig.root);

    const placeholder = { kind: 'tennis' as const, radius: 0.035, drag: 0, magnus: 0, bounciness: 1, inertia: 0.5, spinDecay: 0, gravityScale: 1 };
    this.ball = new Ball(this.world, placeholder, this.scene);

    const ctx: SportContext = {
      camera: this.camera,
      world: this.world,
      ball: this.ball,
      rig: this.rig,
      player: this.footwork,
      aim: (out) => this.camera.getWorldDirection(out),
      onStrike: (point, power) => {
        this.shake = 0.004 + power * 0.012;
        this.spawnRipple(point, this.camera.getWorldDirection(this.aimDir).negate(), 0.12 + power * 0.12, 0xfff1b0);
      },
    };
    this.modes = [new TennisMode(ctx, racket), new BasketballMode(ctx), new BaseballMode(ctx, bat)];
    this.mode = this.modes[0];

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.09, 0.13, 40),
      new THREE.MeshBasicMaterial({ color: 0xff5a36, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.scene.add(this.marker);

    const ringGeo = new THREE.RingGeometry(0.7, 1, 40);
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.visible = false;
      this.scene.add(mesh);
      this.ripples.push({ mesh, life: 0, size: 1 });
    }

    this.input = new InputHandler(canvas, {
      onRelease: (power) => this.mode.release(power),
      onSport: (i) => this.selectSport(i),
      onNewBall: () => this.mode.reset(),
    });
    this.ui.onSelect((i) => this.selectSport(i));
    window.addEventListener('resize', this.resize);
    this.resize();
    this.selectSport(0);
  }

  start(): void {
    this.renderer.setAnimationLoop(this.frame);
  }

  private selectSport(index: number): void {
    this.mode = this.modes[index];
    this.footwork.reset();
    this.ball.configure(this.mode.ballSpec);
    this.mode.enter();
    this.ui.setSport(index, this.mode.name, this.mode.hint);
  }

  private resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // widen the vertical FOV on narrow screens so both hands stay visible
    this.camera.fov = aspect >= 1.4 ? 70 : Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(35)) * 1.4) / aspect)));
    this.camera.updateProjectionMatrix();
  };

  private frame = (now: number): void => {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : FIXED_DT;
    this.last = now;
    this.step(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private step(dt: number): void {
    this.input.update(dt);

    this.footwork.update(dt);
    if (this.mode.lockedPower === null) this.footwork.recover();
    const k = 1 - Math.exp(-22 * dt);
    this.camera.rotation.y += (this.input.yaw - this.camera.rotation.y) * k;
    this.camera.rotation.x += (this.input.pitch - this.camera.rotation.x) * k;
    this.shake *= Math.exp(-12 * dt);
    this.camera.rotation.z = Math.sin(now() * 70) * this.shake;
    this.camera.position.copy(this.footwork.eye);
    this.camera.updateMatrixWorld();

    this.accumulator += dt;
    while (this.accumulator >= FIXED_DT) {
      this.accumulator -= FIXED_DT;
      this.world.time += FIXED_DT;
      this.ball.fixedStep(this.onImpact);
      this.mode.fixedStep();
    }

    this.mode.update(dt);
    this.rig.update(dt);
    this.camera.updateMatrixWorld(true);
    this.ball.update(dt);
    if (this.ball.held) this.mode.carry();

    this.updatePreview();
    this.updateRipples(dt);
    const power = this.input.charging ? this.input.power : (this.mode.lockedPower ?? 0);
    this.ui.setPower(power);
    this.ui.setStatus(this.input.charging ? 'Release to play' : this.mode.status);
  }

  /** Simulate the shot with the real integrator and mark the first surface it reaches. */
  private updatePreview(): void {
    const power = this.input.charging ? this.input.power : (this.mode.lockedPower ?? 0.6);
    const { velocity, spin } = this.mode.launchParams(power);
    this.mode.launchOrigin(this.origin);
    let hit: Impact | null = null;
    this.world.predict({ pos: this.origin.clone(), vel: velocity, spin }, this.ball.spec, 4, (_s, _t, impact) => {
      hit = impact;
      return impact !== null;
    });
    const found = hit as Impact | null;
    this.marker.visible = found !== null;
    if (found) {
      const n = found.surface.normal;
      this.target.copy(found.point).addScaledVector(n, 0.012);
      this.marker.position.copy(this.target);
      this.marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    }
    this.ui.setTarget(found ? this.target : null, this.camera, this.origin.distanceTo(this.target));
  }

  private onImpact = (impact: Impact): void => {
    if (impact.speed < 1.2) return;
    this.spawnRipple(impact.point, impact.surface.normal, Math.min(0.6, this.ball.spec.radius + impact.speed * 0.018), 0xfff6e0);
  };

  private spawnRipple(point: THREE.Vector3, normal: THREE.Vector3, size: number, color: number): void {
    const r = this.ripples[this.rippleIndex++ % this.ripples.length];
    r.mesh.position.copy(point).addScaledVector(normal, 0.008);
    r.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    r.mesh.material.color.setHex(color);
    r.mesh.visible = true;
    r.size = size;
    r.life = 1;
  }

  private updateRipples(dt: number): void {
    for (const r of this.ripples) {
      if (!r.mesh.visible) continue;
      r.life -= dt * 2.2;
      r.mesh.visible = r.life > 0;
      r.mesh.scale.setScalar(r.size * (1.2 - r.life * r.life));
      r.mesh.material.opacity = Math.max(0, r.life) * 0.8;
    }
  }
}

const now = (): number => performance.now() / 1000;
