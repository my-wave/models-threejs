/** Display scene: studio lighting, miniature base and camera, driving one TrollCharacter. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { TrollCharacter } from "../troll";
import { mulberry32 } from "../troll/weapons/textures";

export type ViewName = "hero" | "front" | "side" | "back" | "face";
export type Backdrop = "studio" | "dusk";

const VIEWS: Record<ViewName, [THREE.Vector3, THREE.Vector3]> = {
  hero: [new THREE.Vector3(-0.7, 2.1, 7.4), new THREE.Vector3(0, 1.15, 0)],
  front: [new THREE.Vector3(0, 1.7, 7.2), new THREE.Vector3(0, 1.2, 0)],
  side: [new THREE.Vector3(-7.4, 1.8, 0.2), new THREE.Vector3(0, 1.15, 0)],
  back: [new THREE.Vector3(1.8, 3, -6.8), new THREE.Vector3(0, 1.25, 0)],
  face: [new THREE.Vector3(-0.55, 2.05, 2.9), new THREE.Vector3(0, 1.88, 0.55)],
};

export class Viewer {
  readonly troll: TrollCharacter;
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private controls: OrbitControls;
  private timer = new THREE.Timer();
  private frame = 0;
  private observer: ResizeObserver;
  private skeletonHelper: THREE.SkeletonHelper;
  private socketHelpers: THREE.Object3D[] = [];
  private floor: THREE.Mesh;
  private goal: [THREE.Vector3, THREE.Vector3] | null = null;
  speed = 1;
  paused = false;
  turntable = false;
  onFrame?: (time: number, duration: number) => void;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    host.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight("#f4f7ff", "#6a5a48", 0.85);
    const key = new THREE.DirectionalLight("#fff0dc", 2.7);
    key.position.set(-3.5, 6, 4.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -3, near: 1, far: 16 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    const fill = new THREE.DirectionalLight("#cfe0ff", 0.7);
    fill.position.set(5, 2.5, 2);
    const rim = new THREE.DirectionalLight("#ffffff", 1.6);
    rim.position.set(2, 4, -5);
    this.scene.add(hemi, key, fill, rim);

    this.floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: "#b9b4ad", roughness: 0.75 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.buildBase();
    this.setBackdrop("studio");

    this.troll = new TrollCharacter();
    this.scene.add(this.troll.mesh);

    this.skeletonHelper = new THREE.SkeletonHelper(this.troll.mesh);
    this.skeletonHelper.visible = false;
    this.scene.add(this.skeletonHelper);
    for (const s of Object.values(this.troll.sockets.sockets)) {
      const axes = new THREE.AxesHelper(0.35);
      axes.userData.debug = true;
      (axes.material as THREE.Material).depthTest = false;
      axes.renderOrder = 10;
      axes.visible = false;
      s.add(axes);
      this.socketHelpers.push(axes);
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 16;
    this.controls.addEventListener("start", () => (this.goal = null));
    this.camera.position.copy(VIEWS.hero[0]);
    this.controls.target.copy(VIEWS.hero[1]);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.loop();
  }

  private buildBase() {
    const rnd = mulberry32(5);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.62, 0.07, 64), new THREE.MeshStandardMaterial({ color: "#3b2f1c", roughness: 1 }));
    soil.position.y = -0.04;
    soil.receiveShadow = true;
    const acrylic = new THREE.Mesh(
      new THREE.CylinderGeometry(2.05, 2.05, 0.13, 96),
      new THREE.MeshPhysicalMaterial({ color: "#eef6f8", transparent: true, opacity: 0.34, roughness: 0.03, clearcoat: 1, depthWrite: false }),
    );
    acrylic.position.y = -0.135;
    const edge = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.01, 8, 128), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.1, metalness: 0.3 }));
    edge.rotation.x = Math.PI / 2;
    edge.position.y = -0.07;

    const blade = new THREE.ConeGeometry(0.011, 1, 3);
    blade.translate(0, 0.5, 0);
    const count = 4200;
    const grass = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ roughness: 0.9 }), count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const colors = ["#6f6a2c", "#8d7a38", "#574a1f", "#a58c4b", "#4c5423"].map((c) => new THREE.Color(c));
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 1.56;
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 2.4, rnd() * 6, (rnd() - 0.5) * 2.4));
      m.compose(new THREE.Vector3(Math.cos(a) * r, -0.012, Math.sin(a) * r), q, new THREE.Vector3(1, 0.04 + rnd() * rnd() * 0.17, 1));
      grass.setMatrixAt(i, m);
      grass.setColorAt(i, colors[(rnd() * colors.length) | 0]);
    }
    grass.receiveShadow = true;
    this.scene.add(soil, grass, acrylic, edge);
  }

  setBackdrop(b: Backdrop) {
    const studio = b === "studio";
    this.scene.background = new THREE.Color(studio ? "#e6e7e6" : "#171a20");
    this.scene.fog = new THREE.Fog(studio ? "#e6e7e6" : "#171a20", 14, 34);
    (this.floor.material as THREE.MeshStandardMaterial).color.set(studio ? "#c4c0b9" : "#2a2b2e");
  }

  setView(name: ViewName) {
    this.goal = [VIEWS[name][0].clone(), VIEWS[name][1].clone()];
  }

  setDebug(o: { skeleton: boolean; sockets: boolean; wireframe: boolean }) {
    this.skeletonHelper.visible = o.skeleton;
    for (const h of this.socketHelpers) h.visible = o.sockets;
    for (const m of this.troll.mesh.material as THREE.MeshStandardMaterial[]) m.wireframe = o.wireframe;
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // keep the whole figure in frame on narrow screens
    this.camera.fov = w / h < 1 ? Math.min(60, 30 / Math.pow(w / h, 0.85)) : 30;
    this.camera.updateProjectionMatrix();
  }

  private loop = (now?: number) => {
    this.frame = requestAnimationFrame(this.loop);
    this.timer.update(now);
    const dt = Math.min(this.timer.getDelta(), 0.05);
    this.troll.update(this.paused ? 0 : dt * this.speed);
    if (this.goal) {
      const k = 1 - Math.exp(-dt * 6);
      this.camera.position.lerp(this.goal[0], k);
      this.controls.target.lerp(this.goal[1], k);
      if (this.camera.position.distanceTo(this.goal[0]) < 0.01) this.goal = null;
    }
    this.controls.autoRotate = this.turntable;
    this.controls.autoRotateSpeed = 2;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.onFrame?.(this.troll.time, this.troll.duration);
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.troll.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
