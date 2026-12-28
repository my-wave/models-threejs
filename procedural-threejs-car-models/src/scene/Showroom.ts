import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { CarFactory } from "../cars/CarFactory";
import { getPaint } from "../cars/paints";
import type { CarId, CarInstance } from "../cars/types";

export type ViewName = "hero" | "front" | "side" | "rear" | "top";

export interface ShowroomState {
  car: CarId;
  paints: Record<string, string>;
  lights: boolean;
  rotate: boolean;
  lineup: boolean;
}

const VIEWS: Record<ViewName, [number, number]> = {
  // [azimuth from nose, elevation] in radians
  hero: [0.66, 0.2], front: [0, 0.08], side: [Math.PI / 2, 0.02], rear: [Math.PI - 0.55, 0.22], top: [Math.PI / 2, 1.5],
};

function studioEnvironment(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(30, 16, 30), new THREE.MeshBasicMaterial({ color: "#30343c", side: THREE.BackSide })));
  const panel = (w: number, h: number, intensity: number, pos: [number, number, number], color = "#ffffff") => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel(14, 6, 2.2, [0, 7.8, 0]);
  panel(16, 1.4, 3.2, [0, 3, 10]);
  panel(16, 1.4, 2.4, [0, 3, -10], "#dce8ff");
  panel(3, 7, 2.2, [12, 2, 3]);
  panel(3, 7, 1.6, [-12, 2, -4], "#ffe6cf");
  panel(30, 14, 0.35, [0, -7.5, 0]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.035).texture;
  pmrem.dispose();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return texture;
}

function contactShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 20, 128, 128, 128);
  grad.addColorStop(0, "rgba(0,0,0,0.75)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.45)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

/** Owns renderer, lighting, camera and the set of cars on display. */
export class Showroom {
  readonly factory = new CarFactory();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  private controls: OrbitControls;
  private composer: EffectComposer;
  private cars = new Map<CarId, CarInstance>();
  private shadows = new THREE.Group();
  private shadowTexture = contactShadow();
  private platform = new THREE.Group();
  private observer: ResizeObserver;
  private state: ShowroomState | null = null;
  private view: ViewName = "hero";
  private goal: THREE.Vector3 | null = null;
  private targetGoal = new THREE.Vector3(0, 0.65, 0);

  constructor(private container: HTMLElement) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene.background = new THREE.Color("#0b0d11");
    this.scene.fog = new THREE.Fog("#0b0d11", 30, 70);
    this.scene.environment = studioEnvironment(renderer);

    const key = new THREE.DirectionalLight("#ffffff", 1.4);
    key.position.set(-2, 10, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12, far: 40 });
    const rim = new THREE.DirectionalLight("#9fc0ff", 0.8);
    rim.position.set(-7, 4, -6);
    this.scene.add(key, rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(60, 96),
      new THREE.MeshPhysicalMaterial({ color: "#14171d", roughness: 0.6, metalness: 0.2, envMapIntensity: 0.28 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.002;
    floor.receiveShadow = true;
    this.scene.add(floor, this.shadows, this.platform);

    for (const [radius, color] of [[3.4, "#3b82f6"], [3.75, "#334155"]] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.008, 8, 160), new THREE.MeshBasicMaterial({ color }));
      ring.rotation.x = Math.PI / 2;
      this.platform.add(ring);
    }

    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 55;
    this.controls.autoRotateSpeed = 0.8;
    this.controls.target.copy(this.targetGoal);
    this.controls.addEventListener("start", () => (this.goal = null));

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // cap specular "fireflies" so only lamps and bright highlights bloom gently
    this.composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main(){
          vec4 c = texture2D(tDiffuse, vUv);
          float peak = max(c.r, max(c.g, c.b));
          gl_FragColor = vec4(c.rgb * min(1.0, 2.6 / max(peak, 1e-4)), c.a);
        }`,
    }));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.3, 1.5));
    this.composer.addPass(new OutputPass());

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.setView("hero", true);

    const timer = new THREE.Timer();
    renderer.setAnimationLoop((time) => {
      timer.update(time);
      const k = 1 - Math.exp(-timer.getDelta() * 5);
      if (this.goal) {
        this.camera.position.lerp(this.goal, k);
        this.controls.target.lerp(this.targetGoal, k);
        if (this.camera.position.distanceTo(this.goal) < 0.02) this.goal = null;
      }
      this.controls.update();
      this.composer.render();
    });
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    // nudge the subject up, clear of the paint / view toolbar
    if (w >= 1024) this.camera.setViewOffset(w, h, 0, h * 0.045, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    if (this.state) this.setView(this.view, true);
  }

  setView(view: ViewName, immediate = false) {
    this.view = view;
    const lineup = this.state?.lineup ?? false;
    const [az, el] = lineup && view === "hero" ? [0.75, 0.5] : VIEWS[view];
    // fit the subject's bounding radius to the narrower field of view
    const radius = lineup ? 9.6 : 2.85;
    // on wide screens, keep the car between the side panels
    const { clientWidth } = this.container;
    const free = clientWidth >= 1280 ? Math.max(0.55, (clientWidth - 500) / clientWidth) : clientWidth >= 1024 ? 0.72 : 1;
    const vfov = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const hfov = Math.atan(Math.tan(vfov) * this.camera.aspect * free);
    const dist = radius / Math.sin(Math.min(hfov, vfov * 1.45));
    this.targetGoal.set(0, lineup ? 0 : 0.7, 0);
    const pos = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(dist).add(this.targetGoal);
    if (immediate) {
      this.camera.position.copy(pos);
      this.controls.target.copy(this.targetGoal);
      this.goal = null;
    } else this.goal = pos;
  }

  update(state: ShowroomState) {
    const previous = this.state;
    this.state = state;
    const layoutChanged = !previous || previous.lineup !== state.lineup || (!state.lineup && previous.car !== state.car);
    if (layoutChanged) this.rebuild(state);
    this.cars.forEach((car, id) => {
      car.setPaint(getPaint(state.paints[id]));
      car.setLights(state.lights);
    });
    this.controls.autoRotate = state.rotate;
    if (!previous || previous.lineup !== state.lineup) this.setView("hero", !previous);
  }

  private rebuild(state: ShowroomState) {
    const wanted = state.lineup ? this.factory.catalogue.map((c) => c.id) : [state.car];
    this.cars.forEach((car, id) => {
      if (!wanted.includes(id)) {
        car.dispose();
        this.cars.delete(id);
      }
    });
    this.shadows.children.forEach((s) => {
      const m = s as THREE.Mesh;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.shadows.clear();
    wanted.forEach((id, i) => {
      let car = this.cars.get(id);
      if (!car) {
        car = this.factory.create(id, { paint: state.paints[id], lights: state.lights });
        this.cars.set(id, car);
        this.scene.add(car.group);
      }
      // line-up: two rows of five, parked side by side
      const x = state.lineup ? (i < 5 ? 3.4 : -3.4) : 0;
      const z = state.lineup ? ((i % 5) - 2) * 3 : 0;
      car.group.position.set(x, 0, z);
      const { length, width } = car.config.dimensions;
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(length * 1.25, width * 1.5),
        new THREE.MeshBasicMaterial({ map: this.shadowTexture, transparent: true, depthWrite: false }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(x, 0.002, z);
      this.shadows.add(shadow);
    });
    this.platform.visible = !state.lineup;
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.controls.dispose();
    this.cars.forEach((c) => c.dispose());
    this.cars.clear();
    this.composer.passes.forEach((p) => p.dispose());
    this.composer.dispose();
    this.scene.environment?.dispose();
    this.shadowTexture.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
