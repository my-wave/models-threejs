import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DwarfKnightCharacter } from "./dwarf";

export type ViewName = "reference" | "front" | "side" | "back" | "face" | "top";

const VIEWS: Record<ViewName, { pos: [number, number, number]; target: [number, number, number] }> = {
  reference: { pos: [-1.98, 1.24, 3.08], target: [0, 0.6, 0.08] },
  front: { pos: [0, 0.95, 3.05], target: [0, 0.72, 0] },
  side: { pos: [-3.05, 0.95, 0], target: [0, 0.72, 0] },
  back: { pos: [0.7, 1.15, -2.95], target: [0, 0.72, 0] },
  face: { pos: [-0.36, 1.28, 0.94], target: [0, 1.17, 0.05] },
  top: { pos: [-1.3, 3.0, 1.9], target: [0, 0.45, 0] },
};

function canvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function plankTexture() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return canvas(1024, 1024, (g) => {
    const rows = 8;
    const h = 1024 / rows;
    for (let r = 0; r < rows; r++) {
      const l = 17 + rnd() * 5;
      g.fillStyle = `hsl(11 44% ${l}%)`;
      g.fillRect(0, r * h, 1024, h);
      for (let i = 0; i < 90; i++) {
        g.strokeStyle = rnd() > 0.5 ? `rgba(20,6,3,${0.1 + rnd() * 0.25})` : `rgba(170,90,60,${rnd() * 0.14})`;
        g.lineWidth = 0.6 + rnd() * 2.4;
        const y = r * h + rnd() * h;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(340, y + rnd() * 10 - 5, 680, y + rnd() * 10 - 5, 1024, y);
        g.stroke();
      }
      g.fillStyle = "rgba(12,4,2,.75)";
      g.fillRect(0, r * h, 1024, 2.5);
      g.fillRect(rnd() * 1000, r * h, 2.5, h);
    }
  });
}

/** Demo scene reproducing the collectible photograph: studio sweep, dark table, display base. */
export class Stage {
  readonly character = new DwarfKnightCharacter();
  speed = 1;
  paused = false;
  showBase = true;
  autoRotate = false;
  onFrame?: (progress: number) => void;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  private controls: OrbitControls;
  private floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private base = new THREE.Group();
  private helper: THREE.SkeletonHelper;
  private clock = new THREE.Timer();
  private observer: ResizeObserver;
  private tween: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = "block";

    this.scene.background = new THREE.Color("#d6d6d4");
    this.scene.fog = new THREE.Fog("#d6d6d4", 7.5, 14);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight("#ffffff", "#5b3b2a", 0.5);
    const key = new THREE.DirectionalLight("#fff1df", 2.6);
    key.position.set(-1.8, 3.4, 2.4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -2.2;
    sc.right = sc.top = 2.2;
    sc.near = 0.5;
    sc.far = 9;
    key.shadow.bias = -0.0002;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 4;
    const rim = new THREE.DirectionalLight("#e4ebff", 1.15);
    rim.position.set(2.2, 2.0, -2.6);
    const fill = new THREE.DirectionalLight("#ffffff", 0.45);
    fill.position.set(2.6, 1.0, 1.8);
    this.scene.add(hemi, key, rim, fill);

    const planks = plankTexture();
    planks.wrapS = planks.wrapT = THREE.RepeatWrapping;
    planks.repeat.set(9, 9);
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshStandardMaterial({ map: planks, color: "#b09a90", roughness: 0.68, metalness: 0 }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.buildBase();

    this.character.init();
    this.scene.add(this.character.object, this.character.effects);
    this.helper = new THREE.SkeletonHelper(this.character.object);
    this.helper.visible = false;
    this.scene.add(this.helper);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.55;
    this.controls.maxDistance = 6;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.addEventListener("start", () => (this.tween = null));
    this.setView("reference", true);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private buildBase() {
    const black = new THREE.MeshStandardMaterial({ color: "#0b0b0d", roughness: 0.72, metalness: 0, envMapIntensity: 0.3 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.49, 0.065, 72), black);
    disc.position.y = -0.0335;
    disc.castShadow = disc.receiveShadow = true;
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.085, 0.016),
      [black, black, black, black, new THREE.MeshStandardMaterial({
        roughness: 0.5,
        metalness: 0.2,
        map: canvas(720, 170, (g) => {
          g.fillStyle = "#151517";
          g.fillRect(0, 0, 720, 170);
          g.fillStyle = "#e9e6df";
          g.textAlign = "center";
          g.font = "700 72px Georgia, serif";
          g.fillText("Forge & Valor", 360, 90);
          g.font = "600 30px Arial, sans-serif";
          g.fillText("C O L L E C T I B L E S", 360, 138);
        }),
      }), black],
    );
    const a = -0.3;
    plaque.position.set(Math.sin(a) * 0.49, -0.025, Math.cos(a) * 0.49);
    plaque.rotation.y = a;
    this.base.add(disc, plaque);
    this.scene.add(this.base);
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // widen the lens on portrait screens so the whole halberd stays in frame
    this.camera.fov = w / h < 0.9 ? Math.min(58, 32 / Math.max(0.55, w / h)) : 32;
    this.camera.updateProjectionMatrix();
  }

  setView(name: ViewName, instant = false) {
    const v = VIEWS[name];
    const pos = new THREE.Vector3(...v.pos);
    const target = new THREE.Vector3(...v.target);
    pos.sub(target).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.character.heading).add(target);
    if (instant) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
    } else this.tween = { pos, target };
  }

  setSkeletonVisible(on: boolean) {
    this.helper.visible = on;
  }

  /** Jump to a normalised time of the current clip. */
  scrub(p: number) {
    const a = this.character.engine.current;
    if (!a) return;
    a.paused = false;
    a.enabled = true;
    a.time = Math.min(0.999, p) * a.getClip().duration;
  }

  private frame() {
    this.clock.update();
    const raw = Math.min(this.clock.getDelta(), 0.05);
    const dt = this.paused ? 0 : raw * this.speed;
    this.character.update(dt);

    const def = this.character.engine.currentDef;
    const standing = !!def && ["idle", "crouch", "taunt"].includes(def.name);
    const turning = def?.turn !== undefined;
    this.base.visible = this.showBase && (standing || turning);
    this.floor.position.y = this.base.visible ? -0.066 : -0.001;

    // treadmill: scroll the planks under in-place locomotion so the feet stay planted
    const speed = this.character.groundSpeed;
    if (speed > 0) {
      const map = this.floor.material.map!;
      const tile = 24 / 9;
      map.offset.x = (map.offset.x + (Math.sin(this.character.heading) * speed * dt) / tile) % 1;
      map.offset.y = (map.offset.y - (Math.cos(this.character.heading) * speed * dt) / tile) % 1;
    }

    if (this.tween) {
      const k = 1 - Math.exp(-raw * 6);
      this.camera.position.lerp(this.tween.pos, k);
      this.controls.target.lerp(this.tween.target, k);
      if (this.camera.position.distanceTo(this.tween.pos) < 0.005) this.tween = null;
    }
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 1.4;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.onFrame?.(this.character.progress);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.controls.dispose();
    this.character.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
