import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { Bus, disposeTree, type BusState } from "../bus/Bus";
import type { Variant } from "../bus/spec";
import { createDimensions, createEnvMap, createStreet, createStudio, type Street } from "./environment";

export interface ViewerState extends BusState {
  variant: Variant;
  night: boolean;
  scene: "street" | "studio";
  autoRotate: boolean;
  dimensions: boolean;
  bloom: boolean;
}

export type CameraPreset = "hero" | "front" | "doors" | "driver" | "rear" | "roof" | "wheel";

const PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  hero: { pos: [15.5, 3.8, -11], target: [0.4, 1.4, 0] },
  front: { pos: [15.5, 2.1, 0.01], target: [4, 1.7, 0] },
  doors: { pos: [6.5, 2.6, 16], target: [0, 1.4, 0] },
  driver: { pos: [0, 2.0, -18], target: [0, 1.6, 0] },
  rear: { pos: [-14.5, 4, 7.5], target: [-1, 1.5, 0] },
  roof: { pos: [11, 11.5, -9], target: [0.5, 2.2, 0] },
  wheel: { pos: [5.6, 0.95, 4.1], target: [3.45, 0.6, 1.1] },
};

export class Viewer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 400);
  private controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private bus: Bus;
  private street: Street;
  private studio: THREE.Group;
  private dims: THREE.Group;
  private sun = new THREE.DirectionalLight(0xfff2df, 2.4);
  private hemi = new THREE.HemisphereLight(0xcfe0ff, 0x3b3a38, 0.5);
  private headSpots: THREE.SpotLight[] = [];
  private cabin: THREE.PointLight[] = [];
  private envDay: THREE.WebGLRenderTarget;
  private envNight: THREE.WebGLRenderTarget;
  private state: ViewerState;
  private tween: { t: number; fromP: THREE.Vector3; fromT: THREE.Vector3; toP: THREE.Vector3; toT: THREE.Vector3 } | null = null;
  private clock = new THREE.Clock();
  private observer: ResizeObserver;

  constructor(private host: HTMLElement, state: ViewerState) {
    this.state = { ...state };
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(r.domElement);
    this.renderer = r;

    this.envDay = createEnvMap(r, false);
    this.envNight = createEnvMap(r, true);

    this.bus = new Bus(state.variant);
    this.street = createStreet();
    this.studio = createStudio();
    this.dims = createDimensions();
    this.scene.add(this.bus.group, this.street.group, this.studio, this.dims, this.hemi);

    this.sun.position.set(9, 16, -10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -11;
    sc.right = sc.top = 11;
    sc.far = 50;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);

    for (const z of [-0.95, 0.95]) {
      const s = new THREE.SpotLight(0xe6f0ff, 0, 30, 0.45, 0.6, 1.4);
      s.position.set(6.3, 0.95, z);
      s.target.position.set(16, 0, z * 1.4);
      this.scene.add(s, s.target);
      this.headSpots.push(s);
    }
    for (const x of [-3.5, 0, 3.2]) {
      const p = new THREE.PointLight(0xffe6c4, 0.8, 5, 1.6);
      p.position.set(x, 2.6, 0);
      this.scene.add(p);
      this.cabin.push(p);
    }

    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 45;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.autoRotateSpeed = 0.7;
    this.controls.addEventListener("start", () => (this.tween = null));

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.4, 1.4);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.applyState();
    this.goTo("hero", true);
    r.setAnimationLoop(() => this.frame());
  }

  setState(next: ViewerState) {
    const variantChanged = next.variant !== this.state.variant;
    this.state = { ...next };
    if (variantChanged) this.bus.setVariant(next.variant);
    this.applyState();
  }

  goTo(name: CameraPreset, instant = false) {
    const p = PRESETS[name];
    const toT = new THREE.Vector3(...p.target);
    const toP = new THREE.Vector3(...p.pos);
    // Pull back on narrow (portrait) screens so the whole bus stays visible.
    const aspect = this.camera.aspect;
    if (aspect < 1.4 && name !== "wheel" && name !== "front") {
      toP.sub(toT).multiplyScalar(Math.min(2.4, 1.4 / aspect)).add(toT);
      this.controls.maxDistance = Math.max(45, toP.distanceTo(toT));
    }
    if (instant) {
      this.camera.position.copy(toP);
      this.controls.target.copy(toT);
      this.controls.update();
    } else {
      this.tween = { t: 0, fromP: this.camera.position.clone(), fromT: this.controls.target.clone(), toP, toT };
    }
  }

  private applyState() {
    const { night, scene, autoRotate, dimensions, bloom, lights } = this.state;
    this.scene.environment = (night ? this.envNight : this.envDay).texture;
    this.scene.environmentIntensity = night ? 2.2 : 0.95;
    this.street.group.visible = scene === "street";
    this.studio.visible = scene === "studio";
    this.street.setNight(night);
    const bg = new THREE.Color(scene === "studio" ? (night ? 0x07090d : 0x2a303a) : night ? 0x0b1224 : 0xb9cbe0);
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(bg, scene === "studio" ? 30 : 50, scene === "studio" ? 80 : 130);
    this.sun.intensity = night ? 0.8 : 2.4;
    this.sun.color.set(night ? 0x8fa8ff : 0xfff2df);
    this.hemi.intensity = night ? 0.5 : 0.55;
    this.renderer.toneMappingExposure = night ? 1.1 : 1.0;
    this.bloom.enabled = bloom;
    this.bloom.strength = night ? 0.7 : 0.3;
    this.bloom.threshold = night ? 0.9 : 1.6;
    this.headSpots.forEach((s) => (s.intensity = lights ? (night ? 90 : 8) : 0));
    this.cabin.forEach((p) => (p.intensity = night ? 9 : 0.8));
    this.bus.materials.cabinLight.emissiveIntensity = night ? 1.8 : 0.8;
    const { interior, seat, floor } = this.bus.materials;
    for (const mat of [interior, seat, floor]) {
      mat.emissive.copy(mat.color).multiply(new THREE.Color(0xffd9a8));
      mat.emissiveIntensity = night ? 0.45 : 0;
    }
    // Lighter tint after dark so the lit saloon shows through the glazing.
    this.bus.materials.sideGlass.color.set(night ? 0xaebfcb : 0x52626e);
    this.bus.materials.doorGlass.color.set(night ? 0xc4d2da : 0x8196a2);
    this.controls.autoRotate = autoRotate;
    this.dims.visible = dimensions;
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private frame() {
    const raw = this.clock.getDelta();
    const dt = Math.min(raw, 0.05);
    const time = this.clock.elapsedTime;
    this.bus.update(dt, time, this.state);
    this.street.scroll(this.bus.speed * dt);
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + raw / 1.1);
      const k = tw.t * tw.t * (3 - 2 * tw.t);
      this.camera.position.lerpVectors(tw.fromP, tw.toP, k);
      this.controls.target.lerpVectors(tw.fromT, tw.toT, k);
      if (tw.t >= 1) this.tween = null;
    }
    this.controls.update();
    this.street.cull(this.camera.position.z);
    this.composer.render();
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.controls.dispose();
    this.bus.dispose();
    disposeTree(this.street.group);
    disposeTree(this.studio);
    this.envDay.dispose();
    this.envNight.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
