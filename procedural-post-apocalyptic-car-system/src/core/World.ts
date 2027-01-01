/**
 * Orchestrates scene, environment, the eight cars, the render loop, season
 * blending, camera focus and picking. The React UI talks only to this class.
 */
import * as THREE from 'three';
import type { CarBase } from '../cars/CarBase';
import { CAR_REGISTRY, createCar } from '../cars';
import { disposeCarMaterials } from '../cars/materials';
import { disposeWheelCache } from '../cars/wheels';
import { createDamageConfig } from '../damage/DamageSystem';
import { createDebris } from '../environment/Debris';
import { createTerrain } from '../environment/Terrain';
import { sharedUniforms } from '../shaders/common';
import { CarModel, DamageState, Season } from '../types';
import { PostProcessing, type PostSettings } from './PostProcessing';
import { SceneManager } from './Scene';

export interface CarInfo {
  index: number;
  model: CarModel;
  label: string;
  state: DamageState;
  onSide: boolean;
  colorName: string;
  color: string;
  rust: number;
  fade: number;
  dent: number;
  wheelsMissing: number;
  wheelsFlat: number;
  windowsBroken: number;
  doorsMissing: number;
  dimensions: string;
}

interface Slot {
  model: CarModel;
  position: THREE.Vector3;
  rotationY: number;
  state: DamageState;
  onSide: boolean;
  seed: number;
}

const at = (x: number, z: number) => new THREE.Vector3(x, 0, z);

// Front row faces the camera, back row is staggered to stay visible
const LAYOUT: Omit<Slot, 'seed'>[] = [
  { model: CarModel.KiaRio, position: at(-8.2, 3.6), rotationY: 0.38, state: DamageState.LightlyDamaged, onSide: false },
  { model: CarModel.HyundaiSolaris, position: at(-2.9, 4.4), rotationY: -0.2, state: DamageState.HeavilyDamaged, onSide: false },
  { model: CarModel.ToyotaLandCruiser, position: at(2.6, 3.7), rotationY: 0.5, state: DamageState.LightlyDamaged, onSide: false },
  { model: CarModel.KiaOptima, position: at(8.2, 3.2), rotationY: -0.35, state: DamageState.Pristine, onSide: false },
  { model: CarModel.SkodaOctavia, position: at(-8.6, -4.6), rotationY: -0.5, state: DamageState.Burned, onSide: false },
  { model: CarModel.HyundaiCreta, position: at(-3.0, -4.3), rotationY: 1.0, state: DamageState.Flipped, onSide: true },
  { model: CarModel.VolkswagenTiguan, position: at(2.7, -4.8), rotationY: 0.25, state: DamageState.Totaled, onSide: false },
  { model: CarModel.BMWX5, position: at(8.5, -4.4), rotationY: -0.9, state: DamageState.Flipped, onSide: false },
];

export class World {
  private readonly manager: SceneManager;
  private readonly post: PostProcessing;
  private readonly cars: CarBase[] = [];
  private readonly slots: Slot[];
  private readonly resizeObserver: ResizeObserver;
  private raf = 0;
  private last = performance.now();
  private seasonTarget = 0;
  private envBaked = -1;
  private pixelRatio = Math.min(window.devicePixelRatio, 1.35);
  private frames = 0;
  private frameTime = 0;
  private flight: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private pointerStart = new THREE.Vector2();

  onStats: (fps: number, calls: number, triangles: number) => void = () => {};
  onPick: (index: number) => void = () => {};

  constructor(private readonly container: HTMLElement, season: Season) {
    this.manager = new SceneManager(container);
    const { renderer, scene, camera, controls } = this.manager;
    this.post = new PostProcessing(renderer, scene, camera);
    renderer.info.autoReset = false;

    this.seasonTarget = season === Season.Winter ? 1 : 0;
    sharedUniforms.uSeason.value = this.seasonTarget;

    this.slots = LAYOUT.map((s, i) => ({ ...s, seed: 4107 + i * 7919 }));
    scene.add(createTerrain(), createDebris(this.slots.map((s) => s.position)));
    this.slots.forEach((_, i) => this.buildCar(i));

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.overview(true);

    renderer.domElement.addEventListener('pointerdown', this.handleDown);
    renderer.domElement.addEventListener('pointerup', this.handleUp);
    controls.addEventListener('start', () => (this.flight = null));
    this.raf = requestAnimationFrame(this.tick);
  }

  // ─── Cars ────────────────────────────────────────────────────────────────

  private buildCar(index: number): void {
    const slot = this.slots[index];
    const previous = this.cars[index];
    if (previous) {
      this.manager.scene.remove(previous.group);
      previous.dispose();
    }
    const car = createCar(createDamageConfig({
      model: slot.model,
      state: slot.state,
      season: this.seasonTarget > 0.5 ? Season.Winter : Season.Summer,
      seed: slot.seed,
      position: slot.position,
      rotationY: slot.rotationY,
      onSide: slot.onSide,
    }));
    this.cars[index] = car;
    this.manager.scene.add(car.group);
    this.manager.requestShadowUpdate();
  }

  info(): CarInfo[] {
    return this.cars.map((car, index) => {
      const c = car.config;
      const s = CAR_REGISTRY[c.model].spec;
      return {
        index,
        model: c.model,
        label: s.label,
        state: c.damage,
        onSide: c.onSide,
        colorName: c.colorName,
        color: `#${c.color.getHexString()}`,
        rust: c.rustLevel,
        fade: c.paintFade,
        dent: c.dentIntensity,
        wheelsMissing: c.wheels.filter((w) => !w.exists).length,
        wheelsFlat: c.wheels.filter((w) => w.exists && w.flat).length,
        windowsBroken: c.windows.filter((w) => w.broken || w.missing).length,
        doorsMissing: [c.missingDoorFL, c.missingDoorFR, c.missingDoorRL, c.missingDoorRR].filter(Boolean).length,
        dimensions: `${s.length.toFixed(2)} × ${s.width.toFixed(2)} × ${s.height.toFixed(2)} m`,
      };
    });
  }

  /** Re-randomise every car with a fresh damage state. */
  reroll(): void {
    const states = [
      DamageState.Pristine, DamageState.LightlyDamaged, DamageState.LightlyDamaged, DamageState.HeavilyDamaged,
      DamageState.Totaled, DamageState.Flipped, DamageState.Flipped, DamageState.Burned,
    ];
    for (let i = states.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [states[i], states[j]] = [states[j], states[i]];
    }
    let flips = 0;
    this.slots.forEach((slot, i) => {
      slot.state = states[i];
      slot.onSide = states[i] === DamageState.Flipped && flips++ === 0;
      slot.seed = Math.floor(Math.random() * 1e9);
      this.buildCar(i);
    });
  }

  /** Change one car's damage state (same state again re-rolls its details). */
  setDamage(index: number, state: DamageState): void {
    const slot = this.slots[index];
    slot.onSide = state === DamageState.Flipped && slot.state === DamageState.Flipped && !slot.onSide;
    slot.state = state;
    slot.seed = Math.floor(Math.random() * 1e9);
    this.buildCar(index);
  }

  // ─── Camera ──────────────────────────────────────────────────────────────

  focus(index: number): void {
    const car = this.cars[index];
    const p = car.group.position;
    const heading = car.group.rotation.y + 0.75;
    const dist = this.manager.camera.aspect < 1 ? 11.5 : 7.2 * Math.max(1, 1.15 / this.manager.camera.aspect);
    this.flight = {
      target: new THREE.Vector3(p.x, 0.65, p.z),
      pos: new THREE.Vector3(p.x + Math.sin(heading) * dist, 2.7, p.z + Math.cos(heading) * dist),
    };
  }

  overview(immediate = false): void {
    const { camera, controls } = this.manager;
    const k = Math.max(1, Math.min(2.1, 1.5 / camera.aspect));
    const target = new THREE.Vector3(0, 0, 0.4);
    const pos = new THREE.Vector3(8.5, 9.2, 20.5).multiplyScalar(k);
    if (immediate) {
      camera.position.copy(pos);
      controls.target.copy(target);
      controls.update();
    } else this.flight = { pos, target };
  }

  private handleDown = (e: PointerEvent) => this.pointerStart.set(e.clientX, e.clientY);

  private handleUp = (e: PointerEvent) => {
    if (this.pointerStart.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > 5) return;
    const rect = this.manager.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1),
      this.manager.camera,
    );
    const hit = ray.intersectObjects(this.cars.map((c) => c.group), true)[0];
    if (!hit) return;
    let o: THREE.Object3D | null = hit.object;
    while (o && !o.userData.car) o = o.parent;
    if (o) this.onPick(this.cars.indexOf(o.userData.car as CarBase));
  };

  // ─── Settings / loop ─────────────────────────────────────────────────────

  setSeason(season: Season): void {
    this.seasonTarget = season === Season.Winter ? 1 : 0;
    this.cars.forEach((c) => (c.config.season = season));
  }

  configurePost(settings: PostSettings): void {
    this.post.configure(settings);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.manager.camera.aspect = w / h;
    this.manager.camera.fov = w < h ? 54 : 38; // keep the whole lot in frame on phones
    this.manager.camera.updateProjectionMatrix();
    this.post.setSize(w, h, this.pixelRatio);
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const raw = (now - this.last) / 1000;
    const dt = Math.min(raw, 0.1);
    this.last = now;
    sharedUniforms.uTime.value += dt;

    // Smooth season transition; re-bake reflections along the way
    const u = sharedUniforms.uSeason;
    if (u.value !== this.seasonTarget) {
      const step = dt / 1.6;
      u.value = this.seasonTarget > u.value ? Math.min(this.seasonTarget, u.value + step) : Math.max(this.seasonTarget, u.value - step);
    }
    this.manager.applySeason(u.value);
    if (Math.abs(u.value - this.envBaked) > 0.24 || (u.value === this.seasonTarget && this.envBaked !== u.value)) {
      this.manager.updateEnvironment();
      this.envBaked = u.value;
    }

    const { camera, controls, renderer } = this.manager;
    if (this.flight) {
      const k = 1 - Math.exp(-dt * 4);
      camera.position.lerp(this.flight.pos, k);
      controls.target.lerp(this.flight.target, k);
      if (camera.position.distanceTo(this.flight.pos) < 0.02) this.flight = null;
    }
    controls.update();

    renderer.info.reset();
    this.post.render();

    this.frames++;
    this.frameTime += raw;
    if (this.frameTime >= 1) {
      const fps = this.frames / this.frameTime;
      this.onStats(Math.round(fps), renderer.info.render.calls, renderer.info.render.triangles);
      this.adaptResolution(fps);
      this.frames = 0;
      this.frameTime = 0;
    }
  };

  /** Trade resolution for frame rate to hold ~60 fps. */
  private adaptResolution(fps: number): void {
    if (document.hidden) return;
    const max = Math.min(window.devicePixelRatio, 1.35);
    let next = this.pixelRatio;
    if (fps < 48) next = Math.max(0.7, next - 0.15);
    else if (fps > 58) next = Math.min(max, next + 0.05);
    if (next !== this.pixelRatio) {
      this.pixelRatio = next;
      this.resize();
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.manager.renderer.domElement.removeEventListener('pointerdown', this.handleDown);
    this.manager.renderer.domElement.removeEventListener('pointerup', this.handleUp);
    this.cars.forEach((c) => {
      this.manager.scene.remove(c.group);
      c.dispose();
    });
    this.post.dispose();
    this.manager.dispose();
    disposeWheelCache();
    disposeCarMaterials();
  }
}
