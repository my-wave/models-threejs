import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CharacterController } from "./CharacterController";

export type CameraView = "front" | "three_quarter" | "side" | "back" | "portrait";

const VIEWS: Record<CameraView, { dir: [number, number, number]; dist: number; target: number }> = {
  front: { dir: [0, 0.08, 1], dist: 3.9, target: 0.94 },
  three_quarter: { dir: [0.7, 0.22, 0.7], dist: 4.1, target: 0.94 },
  side: { dir: [1, 0.1, 0], dist: 4.1, target: 0.94 },
  back: { dir: [0, 0.14, -1], dist: 3.9, target: 0.94 },
  portrait: { dir: [0.12, 0.02, 1], dist: 1.1, target: 1.56 },
};

export class Stage {
  readonly controller: CharacterController;
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  private controls: OrbitControls;
  private grid: THREE.Mesh;
  private skeletonHelper: THREE.SkeletonHelper;
  private frame = 0;
  private last = performance.now();
  private observer: ResizeObserver;
  private view: CameraView = "front";
  private container: HTMLElement;
  timeScale = 1;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = "block";

    const backdrop = new THREE.Color("#d9d9d7");
    this.scene.background = backdrop;
    this.scene.fog = new THREE.Fog(backdrop, 7, 16);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.scene.add(new THREE.HemisphereLight("#ffffff", "#8b8178", 0.55));
    const key = new THREE.DirectionalLight("#fff3e4", 2.1);
    key.position.set(1.8, 3.6, 2.8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -2.2;
    sc.right = sc.top = 2.2;
    sc.near = 1;
    sc.far = 9;
    key.shadow.bias = -0.0002;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 4;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight("#bcd4ff", 1.1);
    rim.position.set(-2.5, 2.2, -2.5);
    this.scene.add(rim);
    const fill = new THREE.DirectionalLight("#ffffff", 0.35);
    fill.position.set(-2.5, 1.2, 2.5);
    this.scene.add(fill);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 64),
      new THREE.MeshStandardMaterial({ color: "#cfcecb", roughness: 0.95 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.grid = this.createGrid();
    this.scene.add(this.grid);

    this.controller = new CharacterController();
    this.scene.add(this.controller.rig.group, this.controller.effects.group);
    this.skeletonHelper = new THREE.SkeletonHelper(this.controller.rig.group);
    this.skeletonHelper.visible = false;
    this.scene.add(this.skeletonHelper);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.5;
    this.controls.maxDistance = 9;
    this.controls.maxPolarAngle = Math.PI * 0.53;

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.tick();
  }

  private createGrid() {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uOffset: { value: new THREE.Vector2() } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        uniform vec2 uOffset; varying vec3 vW;
        void main(){
          vec2 p = (vW.xz + uOffset) / 0.5;
          vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          float fade = 1.0 - smoothstep(0.6, 3.2, length(vW.xz));
          float r = length(vW.xz);
          float ring = 1.0 - smoothstep(0.0, fwidth(r)*1.6, abs(r - 0.78));
          gl_FragColor = vec4(vec3(0.16,0.17,0.19), max(line*0.2, ring*0.32) * fade);
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.0015;
    return mesh;
  }

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.setView(this.view);
  }

  setView(view: CameraView) {
    this.view = view;
    const v = VIEWS[view];
    const narrow = Math.max(1, 0.75 / this.camera.aspect);
    const dir = new THREE.Vector3(...v.dir).normalize();
    this.controls.target.set(0, v.target, 0);
    this.camera.position.copy(this.controls.target).addScaledVector(dir, v.dist * narrow);
    this.controls.update();
  }

  setSkeletonVisible(v: boolean) {
    this.skeletonHelper.visible = v;
  }

  setWireframe(v: boolean) {
    this.controller.rig.materials.forEach((m) => (m.wireframe = v));
  }

  /** Advance the simulation and draw one frame. */
  step(dt: number) {
    const c = this.controller;
    c.update(dt);
    const offset = (this.grid.material as THREE.ShaderMaterial).uniforms.uOffset.value as THREE.Vector2;
    // the ground slides beneath the in-place walk cycle
    const h = c.rig.group.rotation.y;
    offset.x = (offset.x + Math.sin(h) * c.groundSpeed * dt) % 0.5;
    offset.y = (offset.y + Math.cos(h) * c.groundSpeed * dt) % 0.5;

    // gently follow the hips so knockdowns stay framed
    const hips = c.rig.bones.Hips.getWorldPosition(new THREE.Vector3());
    const goalY = this.view === "portrait" ? Math.max(0.3, hips.y + 0.6) : THREE.MathUtils.clamp(hips.y, 0.5, 0.94);
    const dy = (goalY - this.controls.target.y) * Math.min(1, dt * 3);
    this.controls.target.y += dy;
    this.camera.position.y += dy;

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private tick = () => {
    this.frame = requestAnimationFrame(this.tick);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.step(dt * this.timeScale);
  };

  stop() {
    cancelAnimationFrame(this.frame);
  }

  dispose() {
    this.stop();
    this.observer.disconnect();
    this.controls.dispose();
    this.controller.rig.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
