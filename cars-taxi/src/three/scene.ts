import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { buildCamry } from "./camry";
import { buildCoolray } from "./coolray";
import type { Car } from "./common";
import { CarId, CarSpec } from "./spec";
import { canvasTexture, labelTexture } from "./textures";

export type Selection = CarId | "both";
export type View = "photo" | "side" | "front" | "rear" | "quarter" | "top";
export type Env = "day" | "evening" | "studio";

export interface Options {
  selection: Selection;
  env: Env;
  lights: boolean;
  hazards: boolean;
  drive: boolean;
  turntable: boolean;
  dimensions: boolean;
}

/** Softbox rig rendered into a PMREM so paint and chrome get crisp reflections. */
function environment(renderer: THREE.WebGLRenderer, kind: Env) {
  const s = new THREE.Scene();
  const night = kind === "evening";
  const day = kind === "day";
  const sky = canvasTexture(16, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    const stops = night ? ["#1b2740", "#4a5878", "#9a7a66", "#2a2624", "#0c0c0e"] : day ? ["#aebfd6", "#dfe7f0", "#ffffff", "#6c6a68", "#34332f"] : ["#8b929c", "#c9ced6", "#f1f2f4", "#4a4c52", "#17181a"];
    stops.forEach((col, i) => g.addColorStop([0, 0.3, 0.48, 0.56, 1][i], col));
    c.fillStyle = g;
    c.fillRect(0, 0, 16, 256);
  });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 24), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide })));
  const panel = (w: number, h: number, color: number, power: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(14, 4, 0xffffff, night ? 1.4 : 2.6, 0, 11, 0);
  panel(12, 1.6, night ? 0xffc48a : 0xffffff, night ? 2.5 : 2.2, 0, 4, -11);
  panel(12, 1.6, night ? 0x9ab8ff : 0xffffff, night ? 1.6 : 1.8, 0, 5, 11);
  panel(2, 6, 0xffffff, night ? 0.8 : 1.6, 12, 3, -3);
  panel(2, 6, night ? 0xffb066 : 0xffffff, 1.2, -12, 3, 4);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.01);
  pm.dispose();
  return rt.texture;
}

function noiseTexture(base: number, spread: number, repeat: number, srgb = true) {
  const t = canvasTexture(512, 512, (c) => {
    const img = c.createImageData(512, 512);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < img.data.length; i += 4) {
      const v = base + (rnd() - 0.5) * spread;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }, srgb);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}

/** Procedural winter street: granite façade, lit windows, snowy spruces, kerb and road markings. */
function street(glow: THREE.MeshStandardMaterial[]) {
  const g = new THREE.Group();
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const stone = std({ color: 0x85645e, map: noiseTexture(190, 110, 4), roughness: 0.5 });
  const frame = std({ color: 0x8d9096, metalness: 0.8, roughness: 0.4 });
  const pane = std({ color: 0x2a333f, roughness: 0.1, metalness: 0.7 });
  const warm = std({ color: 0x2a221c, emissive: 0xffb262, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.4 });
  glow.push(warm);
  const snow = std({ color: 0xdfe6ee, roughness: 0.85, map: noiseTexture(235, 40, 6) });
  // façade is behind the right side of the cars (+Z)
  box(30, 8, 0.4, stone, 0, 4, 7.4);
  for (let i = -6; i <= 6; i++) {
    const x = i * 2.2;
    box(1.35, 3.1, 0.06, frame, x, 2.2, 7.17);
    box(1.23, 2.98, 0.08, i % 3 === 0 ? warm : pane, x, 2.2, 7.15);
    box(0.05, 2.98, 0.1, frame, x, 2.2, 7.14);
    box(1.35, 1.6, 0.06, frame, x, 5.5, 7.17);
    box(1.23, 1.5, 0.08, (i + 6) % 4 === 1 ? warm : pane, x, 5.5, 7.15);
  }
  box(30, 0.14, 3.4, std({ color: 0x55565c, map: noiseTexture(160, 90, 8), roughness: 0.6 }), 0, 0.05, 5.6);
  box(30, 0.18, 0.2, std({ color: 0x77787d, roughness: 0.7 }), 0, 0.07, 3.85);
  box(30, 0.05, 0.7, snow, 0, 0.14, 6.8);
  const needle = std({ color: 0x183a2c, roughness: 0.9, flatShading: true });
  for (const x of [-9, -5.5, -2.2, 1.3, 4.6, 8.4]) {
    const tree = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const r = 0.62 - i * 0.072;
      const c = new THREE.Mesh(new THREE.ConeGeometry(r, 0.52, 11), needle);
      c.position.y = 0.45 + i * 0.27;
      c.rotation.y = i * 1.3;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.86, 0.3, 11), snow);
      cap.position.y = c.position.y + 0.135;
      cap.rotation.y = c.rotation.y;
      tree.add(c, cap);
    }
    tree.position.set(x, 0.1, 6.3);
    g.add(tree);
  }
  const paint = std({ color: 0xc98c12, roughness: 0.45 });
  const white = std({ color: 0xaeb2b8, roughness: 0.45 });
  box(16, 0.004, 0.1, paint, 0, 0.004, 1.55);
  for (let i = -6; i <= 6; i++) box(1.5, 0.004, 0.11, white, i * 2.6, 0.004, -2.6);
  return g;
}

function dimensions(spec: CarSpec) {
  const g = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: 0x38d9ff, depthTest: false, transparent: true });
  const line = (a: number[], b: number[]) => {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), mat);
    l.renderOrder = 10;
    g.add(l);
  };
  const label = (text: string, x: number, y: number, z: number) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(text, "#7fe6ff", 54), depthTest: false, transparent: true }));
    s.scale.set(1.05, 0.23, 1);
    s.position.set(x, y, z);
    s.renderOrder = 11;
    g.add(s);
  };
  const dim = (a: number[], b: number[], text: string, tick: number[], off: number[] = [0, 0.1, 0]) => {
    line(a, b);
    for (const p of [a, b]) line(p.map((v, i) => v - tick[i]), p.map((v, i) => v + tick[i]));
    label(text, (a[0] + b[0]) / 2 + off[0], (a[1] + b[1]) / 2 + off[1], (a[2] + b[2]) / 2 + off[2]);
  };
  const L = spec.length / 2, z = -spec.width / 2 - 0.35, mm = (v: number) => `${Math.round(v * 1000)} mm`;
  dim([-L, 2.05, z], [L, 2.05, z], `L ${mm(spec.length)}`, [0, 0.07, 0]);
  dim([spec.rearAxle, 0.03, z], [spec.frontAxle, 0.03, z], `WB ${mm(spec.wheelbase)}`, [0, 0.07, 0], [0, -0.22, 0]);
  dim([L + 0.25, 0, z], [L + 0.25, spec.height, z], `H ${mm(spec.height)}`, [0.07, 0, 0], [0.5, 0, 0]);
  dim([-L - 0.25, spec.height + 0.15, -spec.width / 2], [-L - 0.25, spec.height + 0.15, spec.width / 2], `W ${mm(spec.width)}`, [0, 0.07, 0]);
  dim([-L + 0.2, 0, z], [-L + 0.2, spec.clearance, z], `GC ${mm(spec.clearance)}`, [0.07, 0, 0], [0, -0.32, 0]);
  return g;
}

export class Showroom {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 120);
  private controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private cars: (Car & { holder: THREE.Group; dims: THREE.Group })[];
  private envs: Record<Env, THREE.Texture>;
  private glow: THREE.MeshStandardMaterial[] = [];
  private streetSet = street(this.glow);
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private hemi = new THREE.HemisphereLight(0xdde6ff, 0x302a24, 0.5);
  private road: THREE.MeshPhysicalMaterial;
  private beams: THREE.SpotLight[] = [];
  private opts!: Options;
  private view: View = "photo";
  private goal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private raf = 0;
  private clock = new THREE.Timer();
  private ro: ResizeObserver;

  constructor(private host: HTMLElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(r.domElement);
    this.envs = { day: environment(r, "day"), evening: environment(r, "evening"), studio: environment(r, "studio") };

    this.cars = [buildCamry(), buildCoolray()].map((car) => {
      const holder = new THREE.Group();
      const dims = dimensions(car.spec);
      holder.add(car.group, dims);
      car.group.traverse((o) => {
        if (o instanceof THREE.Mesh && !o.userData.noShadow && !(o.material as THREE.Material).transparent) o.castShadow = o.receiveShadow = true;
      });
      // soft contact shadow
      const blob = canvasTexture(256, 128, (c) => {
        c.filter = "blur(14px)";
        c.fillStyle = "rgba(0,0,0,0.85)";
        c.beginPath();
        c.roundRect(30, 30, 196, 68, 26);
        c.fill();
      });
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(car.spec.length * 1.25, car.spec.width * 1.65), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.006;
      holder.add(shadow);
      // headlight pools
      for (const s of [-1, 1]) {
        const beam = new THREE.SpotLight(0xfff0d0, 0, 9, 0.42, 0.7, 1.4);
        beam.position.set(car.spec.length / 2 + 0.03, 0.72, s * 0.62);
        beam.target.position.set(car.spec.length / 2 + 4, 0, s * 0.8);
        holder.add(beam, beam.target);
        this.beams.push(beam);
      }
      this.scene.add(holder);
      return { ...car, holder, dims };
    });

    // wet road: mirror under a translucent asphalt layer
    const mirror = new Reflector(new THREE.CircleGeometry(18, 64), { textureWidth: 1024, textureHeight: 1024, color: 0x777777 });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = -0.004;
    this.road = new THREE.MeshPhysicalMaterial({ color: 0x3a3d42, roughness: 0.4, map: noiseTexture(180, 130, 14), transparent: true, opacity: 0.86 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(18, 64), this.road);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(mirror, ground, this.streetSet);

    this.sun.position.set(4, 8, -5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: 1, far: 24 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 4;
    this.scene.add(this.sun, this.hemi);

    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 34;
    this.controls.addEventListener("start", () => (this.goal = null));

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.45, 1.15);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
  }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.opts) this.setView(this.view, true);
  }

  setOptions(o: Options) {
    const prev = this.opts;
    this.opts = o;
    const night = o.env === "evening";
    const look = {
      day: { bg: 0xaab4c2, sun: 2.4, sunColor: 0xfff4e6, hemi: 1.1, road: 0.9, rough: 0.4, env: 1.15, bloom: 0.12, lamp: 0.34 },
      evening: { bg: 0x141a29, sun: 1.3, sunColor: 0xffd2a0, hemi: 0.8, road: 0.84, rough: 0.34, env: 1.25, bloom: 0.34, lamp: 1 },
      studio: { bg: 0x666c77, sun: 2.0, sunColor: 0xffffff, hemi: 0.6, road: 0.93, rough: 0.5, env: 1.05, bloom: 0.2, lamp: 0.75 },
    }[o.env];
    this.scene.environment = this.envs[o.env];
    this.scene.environmentIntensity = look.env;
    this.scene.background = new THREE.Color(look.bg);
    this.scene.fog = new THREE.Fog(this.scene.background, 34, 70);
    this.streetSet.visible = o.env !== "studio";
    this.sun.intensity = look.sun;
    this.sun.color.set(look.sunColor);
    this.hemi.intensity = look.hemi;
    this.road.opacity = look.road;
    this.road.roughness = look.rough;
    this.bloom.strength = look.bloom;
    this.bloom.threshold = night ? 1.3 : 1.7;
    this.glow.forEach((m) => (m.emissiveIntensity = night ? 0.9 : 0.12));
    this.controls.autoRotate = o.turntable;
    this.controls.autoRotateSpeed = 0.9;

    this.cars.forEach((c) => {
      const shown = o.selection === "both" || o.selection === c.spec.id;
      c.holder.visible = shown;
      c.holder.position.x = o.selection === "both" ? (c.spec.id === "camry" ? 2.75 : -2.75) : 0;
      c.dims.visible = o.dimensions;
      const m = c.mats;
      const on = o.lights;
      const k = on ? look.lamp : 0;
      m.headlamp.emissiveIntensity = 2.2 * k;
      m.drl.emissiveIntensity = 2 * k + 0.05;
      m.tail.emissiveIntensity = 1.1 * k + 0.08;
      m.tailLed.emissiveIntensity = 3 * k + 0.15;
      m.fog.emissiveIntensity = 1.1 * k;
    });
    this.beams.forEach((b) => (b.intensity = o.lights ? (night ? 22 : 2) : 0));
    if (!prev || prev.selection !== o.selection || prev.dimensions !== o.dimensions) this.setView(this.view, !prev);
  }

  setView(view: View, instant = false) {
    this.view = view;
    const sel = this.opts.selection;
    const both = sel === "both";
    const dirs: Record<View, [number, number, number]> = {
      photo: sel === "coolray" ? [0, 0.085, -1] : [0.6, 0.2, -0.78],
      side: [0, 0.06, -1],
      front: [1, 0.16, 0],
      rear: [-1, 0.22, 0],
      quarter: [-0.7, 0.3, -0.68],
      top: [0, 1, -0.02],
    };
    const dir = new THREE.Vector3(...dirs[view]).normalize();
    // fit the projected footprint into the viewport
    const L = both ? 10.3 : 5.0;
    const horiz = Math.hypot(dir.x, dir.z) || 1;
    const spanW = view === "front" || view === "rear" ? 2.5 : Math.abs(dir.z / horiz) * L + Math.abs(dir.x / horiz) * 2.0;
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const pad = this.opts.dimensions ? 1.45 : 1.14;
    const dist = Math.min(32, Math.max((spanW * pad) / (2 * t * this.camera.aspect), ((view === "top" ? 3.2 : 2.5) * pad) / (2 * t)) + 1.1);
    const target = new THREE.Vector3(0, view === "top" ? 0 : 0.72, 0);
    const pos = target.clone().addScaledVector(dir, dist);
    if (instant) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.goal = null;
    } else this.goal = { pos, target };
  }

  start() {
    const tick = () => {
      this.raf = requestAnimationFrame(tick);
      this.clock.update();
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const time = this.clock.getElapsed();
      if (this.goal) {
        const k = 1 - Math.exp(-dt * 5);
        this.camera.position.lerp(this.goal.pos, k);
        this.controls.target.lerp(this.goal.target, k);
        if (this.camera.position.distanceTo(this.goal.pos) < 0.02) this.goal = null;
      }
      for (const c of this.cars) {
        for (const w of c.wheels) {
          if (this.opts.drive) w.spin.rotation.z -= w.side * dt * 7;
          if (w.front) {
            const steer = this.opts.drive ? Math.sin(time * 0.9) * 0.22 : 0;
            w.root.rotation.y += (steer - w.root.rotation.y) * Math.min(1, dt * 6);
          }
        }
        c.mats.amber.emissiveIntensity = this.opts.hazards ? (Math.sin(time * 9) > 0 ? 4 : 0.1) : 0.2;
      }
      this.controls.update();
      this.composer.render();
    };
    tick();
  }

  snapshot() {
    this.composer.render();
    return this.renderer.domElement.toDataURL("image/png");
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
