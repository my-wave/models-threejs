import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as S from "./shaders";
import elfData from "../assets/elf.glb.gz.bin?url&inline";
import propData from "../assets/props.glb.gz.bin?url&inline";
import { equipFor, isLoop, type PropName } from "./clips";

export type Stage = "studio" | "mat" | "clear";
export type View = "reference" | "front" | "back" | "face" | "hands" | "feet";

export interface Options {
  fx: boolean;
  weapons: boolean;
  skeleton: boolean;
  sockets: boolean;
  wireframe: boolean;
  rootMotion: boolean;
  speed: number;
  stage: Stage;
  autoFace: boolean;
}

export const FACE_KEYS = [
  "eyeBlinkLeft", "eyeBlinkRight", "browInnerUp", "browDownLeft", "browDownRight",
  "jawOpen", "mouthSmileLeft", "mouthSmileRight", "mouthPucker",
];

const VIEWS: Record<View, { p: [number, number, number]; t: [number, number, number] }> = {
  reference: { p: [4.65, 1.36, 1.97], t: [0, 0.84, 0.08] },
  front: { p: [0.35, 1.2, 5.0], t: [0, 0.85, 0] },
  back: { p: [-1.4, 1.55, -4.7], t: [0, 0.86, 0] },
  face: { p: [0.42, 1.69, 0.78], t: [0, 1.65, 0.02] },
  hands: { p: [1.15, 1.55, 1.05], t: [0, 1.3, 0.38] },
  feet: { p: [1.2, 0.65, 1.3], t: [0, 0.2, 0.02] },
};

async function unpack(dataUrl: string): Promise<ArrayBuffer> {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // some servers/bundlers may already have inflated the payload
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.buffer;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

const parse = (buf: ArrayBuffer) =>
  new Promise<GLTF>((res, rej) => new GLTFLoader().parse(buf, "", res, rej));

interface Flying {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  gravity: number;
  age: number;
}

export class Engine {
  onFrame: (time: number, duration: number) => void = () => {};
  opts: Options;
  face: Record<string, number> = {};
  clipName = "reference_pose";
  playing = true;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.05, 60);
  private controls: OrbitControls;
  private timer = new THREE.Timer();
  private mixer?: THREE.AnimationMixer;
  private clips = new Map<string, THREE.AnimationClip>();
  private inPlace = new Map<string, THREE.AnimationClip>();
  private rootSpeed = new Map<string, number>();
  private action?: THREE.AnimationAction;
  private model?: THREE.Object3D;
  private bones = new Map<string, THREE.Object3D>();
  private morphMeshes: THREE.Mesh[] = [];
  private fxMeshes: THREE.Mesh[] = [];
  private meshes: THREE.Mesh[] = [];
  private props = new Map<PropName, { obj: THREE.Object3D; socket: THREE.Object3D; pos: THREE.Vector3; quat: THREE.Quaternion }>();
  private flying: Flying[] = [];
  private released = false;
  private hold = 0;
  private lastT = 0;
  private skeletonHelper?: THREE.SkeletonHelper;
  private socketMarkers: THREE.Object3D[] = [];
  private backdrop: THREE.Mesh;
  private disc: THREE.Mesh;
  private camGoal?: { p: THREE.Vector3; t: THREE.Vector3 };
  private time = 0;
  private sand: THREE.Points;
  private sandVel = new Float32Array(600 * 3);
  private sandAge = 99;
  private raf = 0;
  private ro: ResizeObserver;
  private disposed = false;

  private tendrilMat = new THREE.ShaderMaterial({
    vertexShader: S.tendrilVert, fragmentShader: S.tendrilFrag,
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 1.15 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  private moteMat = new THREE.ShaderMaterial({
    vertexShader: S.moteVert, fragmentShader: S.moteFrag,
    uniforms: { uTime: { value: 0 }, uHandL: { value: new THREE.Vector3() }, uHandR: { value: new THREE.Vector3() }, uScale: { value: 1000 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  private floorMat = new THREE.ShaderMaterial({
    vertexShader: S.floorVert, fragmentShader: S.floorFrag,
    uniforms: { uMat: { value: 0 }, uScroll: { value: new THREE.Vector2() }, uOpacity: { value: 1 } },
    transparent: true, depthWrite: false,
  });
  private floor: THREE.Mesh;
  private motes: THREE.Points;

  constructor(private host: HTMLElement, opts: Options) {
    this.opts = { ...opts };
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = "block";

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 9;
    this.controls.addEventListener("start", () => (this.camGoal = undefined));
    this.camera.position.set(...VIEWS.reference.p);
    this.controls.target.set(...VIEWS.reference.t);

    this.buildLights();

    this.backdrop = new THREE.Mesh(
      new THREE.SphereGeometry(25, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: S.backdropVert, fragmentShader: S.backdropFrag, side: THREE.BackSide, depthWrite: false,
        uniforms: { uTop: { value: new THREE.Color("#2b2521") }, uHorizon: { value: new THREE.Color("#8d7d6e") }, uBottom: { value: new THREE.Color("#171412") } },
      }),
    );
    this.scene.add(this.backdrop);

    this.floor = new THREE.Mesh(new THREE.CircleGeometry(3.4, 64).rotateX(-Math.PI / 2), this.floorMat);
    this.floor.position.y = -0.012;
    this.scene.add(this.floor);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(3, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.38, depthWrite: false }));
    shadow.position.y = -0.001;
    shadow.receiveShadow = true;
    this.scene.add(shadow);
    // clear acrylic display base, as under the figure in the reference
    this.disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.01, 72),
      new THREE.MeshPhysicalMaterial({ color: "#dfeae6", roughness: 0.06, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, depthWrite: false }),
    );
    this.disc.position.y = -0.006;
    this.scene.add(this.disc);

    // energy motes
    const mg = new THREE.BufferGeometry();
    const seed = new Float32Array(260 * 4).map(() => Math.random());
    mg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(260 * 3), 3));
    mg.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
    this.motes = new THREE.Points(mg, this.moteMat);
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);

    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
    this.sand = new THREE.Points(sg, new THREE.PointsMaterial({ color: "#d9b77a", size: 0.012, transparent: true }));
    this.sand.frustumCulled = false;
    this.sand.visible = false;
    this.scene.add(this.sand);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }

  private buildLights() {
    // procedural studio "HDRI": softboxes rendered into a PMREM environment map
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.14, 0.13), side: THREE.BackSide })));
    const box = (w: number, h: number, c: [number, number, number], p: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide }));
      m.position.set(...p);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    box(4, 3, [6, 5.4, 4.6], [4, 5, 4]);
    box(3, 5, [1.6, 1.9, 2.4], [-6, 2, 2]);
    box(5, 1, [5, 3.6, 2.4], [-2, 4, -6]);
    box(8, 8, [0.45, 0.4, 0.35], [0, -7, 0]);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(env, 0.03).texture;
    pm.dispose();
    this.scene.environmentIntensity = 0.75;

    const key = new THREE.DirectionalLight("#ffe6c8", 2.3);
    key.position.set(2.6, 4, 2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const c = key.shadow.camera;
    c.left = c.bottom = -2;
    c.right = c.top = 2;
    c.far = 10;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.012;
    const rim = new THREE.DirectionalLight("#ffc890", 2.0);
    rim.position.set(-2, 2.6, -3);
    const fill = new THREE.DirectionalLight("#b9ccff", 0.55);
    fill.position.set(-3, 1.5, 2);
    this.scene.add(key, rim, fill);
  }

  async load(progress: (s: string) => void) {
    progress("Unpacking character…");
    const [elfBuf, propBuf] = await Promise.all([unpack(elfData), unpack(propData)]);
    progress("Decoding PBR textures…");
    const [elf, props] = await Promise.all([parse(elfBuf), parse(propBuf)]);
    if (this.disposed) return [];
    this.model = elf.scene;
    this.scene.add(this.model);
    const aniso = this.renderer.capabilities.getMaxAnisotropy();

    elf.scene.traverse((o) => {
      this.bones.set(o.name, o);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      this.meshes.push(mesh);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) t.anisotropy = aniso;
      if (mat.name === "M_fx") {
        mesh.material = this.tendrilMat;
        mesh.castShadow = false;
        mesh.renderOrder = 3;
        this.fxMeshes.push(mesh);
      } else if (mat.name === "M_skin") {
        this.addSubsurface(mat);
      }
      if (mesh.morphTargetDictionary) this.morphMeshes.push(mesh);
    });
    elf.scene.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.pose());
    this.model.updateMatrixWorld(true);

    // modular weapons attach to the empty sockets while in bind pose
    for (const child of [...props.scene.children]) {
      const name = child.name.replace("PROP_", "") as PropName;
      const socket = this.bones.get(child.userData.socket as string);
      if (!socket) continue;
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.frustumCulled = false;
        }
      });
      this.scene.add(child);
      child.updateMatrixWorld(true);
      socket.attach(child);
      child.visible = false;
      this.props.set(name, { obj: child, socket, pos: child.position.clone(), quat: child.quaternion.clone() });
    }

    for (const id of ["hand_L", "hand_R", "back_socket", "hip_L"]) {
      const s = this.bones.get(id);
      if (!s) continue;
      const g = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.OctahedronGeometry(0.018), new THREE.MeshBasicMaterial({ color: "#5ff5d0", depthTest: false, wireframe: true }));
      const axes = new THREE.AxesHelper(0.07);
      (axes.material as THREE.Material).depthTest = false;
      g.add(ball, axes);
      g.renderOrder = 10;
      s.add(g);
      this.socketMarkers.push(g);
    }
    // leave non-deforming IK control bones out of the skeleton overlay
    const controls: [THREE.Object3D, THREE.Object3D][] = [...this.bones.values()]
      .filter((b) => /^(IK_|Pole_)/.test(b.name) && b.parent)
      .map((b) => [b, b.parent!]);
    for (const [b, parent] of controls) parent.remove(b);
    this.skeletonHelper = new THREE.SkeletonHelper(this.bones.get("Hips")!);
    for (const [b, parent] of controls) parent.add(b);
    this.scene.add(this.skeletonHelper);

    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of elf.animations) {
      this.clips.set(clip.name, clip);
      const still = clip.clone();
      still.tracks = still.tracks.filter((t) => t.name !== "Root.position");
      this.inPlace.set(clip.name, still);
      const root = clip.tracks.find((t) => t.name === "Root.position");
      if (root && root.values.length >= 6) {
        const n = root.values.length;
        this.rootSpeed.set(clip.name, (root.values[n - 1] - root.values[2]) / clip.duration);
      }
    }
    this.play(this.clipName, true);
    this.apply(this.opts);
    this.loop();
    return elf.animations.map((c) => c.name);
  }

  /** cheap screen-space-independent subsurface approximation for skin */
  private addSubsurface(mat: THREE.MeshStandardMaterial) {
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float sssNV = saturate(dot(normal, normalize(vViewPosition)));
         outgoingLight += diffuseColor.rgb * vec3(0.2, 0.06, 0.035) * (pow(1.0 - sssNV, 2.0) + 0.08);
         #include <opaque_fragment>`,
      );
    };
    mat.needsUpdate = true;
  }

  play(name: string, immediate = false) {
    this.clipName = name;
    if (!this.mixer) return;
    const clip = (this.opts.rootMotion ? this.clips : this.inPlace).get(name);
    if (!clip) return;
    const next = this.mixer.clipAction(clip);
    next.reset();
    next.setLoop(isLoop(name) ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    next.clampWhenFinished = true;
    next.play();
    if (this.action && this.action !== next) {
      if (immediate || !this.playing) this.action.stop();
      else this.action.crossFadeTo(next, 0.22, false);
    }
    this.action = next;
    this.hold = 0;
    this.playing = true;
    this.resetProps();
  }

  seek(t: number) {
    if (!this.action) return;
    this.playing = false;
    this.mixer?.stopAllAction();
    this.action.reset().play();
    this.action.time = t;
    this.resetProps();
  }

  private resetProps() {
    this.released = false;
    this.lastT = 0;
    for (const f of this.flying) this.scene.remove(f.obj);
    this.flying = [];
    this.sand.visible = false;
    this.sandAge = 99;
    const want = this.opts.weapons ? equipFor(this.clipName) : [];
    for (const [name, p] of this.props) {
      p.obj.visible = want.includes(name);
      if (p.obj.parent !== p.socket) p.socket.add(p.obj);
      p.obj.position.copy(p.pos);
      p.obj.quaternion.copy(p.quat);
    }
  }

  apply(o: Options) {
    const prev = this.opts;
    this.opts = { ...o };
    for (const m of this.fxMeshes) m.visible = o.fx;
    this.motes.visible = o.fx;
    if (this.skeletonHelper) this.skeletonHelper.visible = o.skeleton;
    for (const s of this.socketMarkers) s.visible = o.sockets;
    for (const m of this.meshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if ("wireframe" in mat) mat.wireframe = o.wireframe;
    }
    this.backdrop.visible = o.stage !== "clear";
    this.floor.visible = o.stage !== "clear";
    this.disc.visible = o.stage === "mat";
    this.floorMat.uniforms.uMat.value = o.stage === "mat" ? 1 : 0;
    if (prev.rootMotion !== o.rootMotion) this.play(this.clipName, true);
    else if (prev.weapons !== o.weapons) this.resetProps();
  }

  setView(v: View) {
    this.camGoal = { p: new THREE.Vector3(...VIEWS[v].p), t: new THREE.Vector3(...VIEWS[v].t) };
    if (this.camera.aspect < 0.8 && !["face", "hands", "feet"].includes(v)) {
      this.camGoal.p.sub(this.camGoal.t).multiplyScalar(0.8 / this.camera.aspect).add(this.camGoal.t);
    }
  }

  snapshot() {
    this.renderer.render(this.scene, this.camera);
    const a = document.createElement("a");
    a.href = this.renderer.domElement.toDataURL("image/png");
    a.download = `wood_elf_${this.clipName}.png`;
    a.click();
  }

  async downloadGlb() {
    const buf = await unpack(elfData);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "model/gltf-binary" }));
    a.download = "wood_elf_web.glb";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 36 : 28;
    this.camera.updateProjectionMatrix();
    this.moteMat.uniforms.uScale.value = (h * this.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
  }

  /* ---------------- per-clip events: releases, drops, sand */
  private events(t: number) {
    const crossed = (at: number) => this.lastT < at && t >= at;
    const n = this.clipName;
    const throwAt = n === "throw_axe" ? 0.63 : n === "throw_javelin" ? 0.7 : n === "shoot_bow" ? 1.5 : n === "shoot_crossbow" ? 1.12 : -1;
    if (throwAt > 0 && crossed(throwAt) && this.opts.weapons && !this.released) {
      this.released = true;
      const id: PropName = n === "throw_axe" ? "axe" : n === "throw_javelin" ? "javelin" : "arrow";
      const p = this.props.get(id);
      if (p) {
        const hand = p.socket.getWorldPosition(new THREE.Vector3());
        const fwd = new THREE.Vector3(0, 0, 1);
        let obj: THREE.Object3D;
        if (n === "shoot_crossbow") {
          obj = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.32, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#6b4a2b" }));
          obj.position.copy(hand).add(new THREE.Vector3(0, 0.07, 0.4));
          this.scene.add(obj);
        } else {
          this.scene.attach(p.obj);
          obj = p.obj;
        }
        const speed = id === "arrow" ? 9 : 5;
        this.flying.push({ obj, vel: fwd.multiplyScalar(speed).add(new THREE.Vector3(0, 0.5, 0)), spin: new THREE.Vector3(id === "axe" ? 14 : 0, 0, 0), gravity: 2.5, age: 0 });
      }
    }
    if ((n === "drop_left" || n === "drop_right") && crossed(0.5) && this.opts.weapons) {
      const p = this.props.get(n === "drop_left" ? "sword_L" : "sword_R");
      if (p) {
        this.scene.attach(p.obj);
        this.flying.push({ obj: p.obj, vel: new THREE.Vector3(n === "drop_left" ? 0.25 : -0.25, 0.2, 0), spin: new THREE.Vector3(2.5, 0, 0), gravity: 9.8, age: 0 });
      }
    }
    if (n === "blind_sand" && crossed(0.74)) {
      const origin = this.bones.get("hand_R")!.getWorldPosition(new THREE.Vector3());
      const pos = this.sand.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 600; i++) {
        pos.setXYZ(i, origin.x + (Math.random() - 0.5) * 0.05, origin.y + (Math.random() - 0.5) * 0.05, origin.z + (Math.random() - 0.5) * 0.05);
        this.sandVel.set([(Math.random() - 0.3) * 1.2, Math.random() * 1.1, 1.2 + Math.random() * 1.8], i * 3);
      }
      this.sandAge = 0;
      this.sand.visible = true;
      const held = this.props.get("sand");
      if (held) held.obj.visible = false;
    }
    this.lastT = t;
  }

  private simulate(dt: number) {
    for (const f of this.flying) {
      f.age += dt;
      if (f.obj.userData.socket) {
        // props have baked world-space origins: move and spin about their visual centre
        const box = new THREE.Box3().setFromObject(f.obj);
        if (box.min.y <= 0.005 && f.vel.y < 0) continue;
        const c = box.getCenter(new THREE.Vector3());
        if (f.spin.x) {
          const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), f.spin.x * dt);
          f.obj.position.sub(c).applyQuaternion(q).add(c);
          f.obj.quaternion.premultiply(q);
        }
      }
      f.vel.y -= f.gravity * dt;
      f.obj.position.addScaledVector(f.vel, dt);
      if (f.age > 2) f.obj.visible = false;
    }
    if (this.sandAge < 1.2) {
      this.sandAge += dt;
      const pos = this.sand.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 600; i++) {
        this.sandVel[i * 3 + 1] -= 4 * dt;
        for (let k = 0; k < 3; k++) this.sandVel[i * 3 + k] *= 1 - dt * 1.5;
        pos.setXYZ(i, pos.getX(i) + this.sandVel[i * 3] * dt, Math.max(0.004, pos.getY(i) + this.sandVel[i * 3 + 1] * dt), pos.getZ(i) + this.sandVel[i * 3 + 2] * dt);
      }
      pos.needsUpdate = true;
      (this.sand.material as THREE.PointsMaterial).opacity = 1 - this.sandAge / 1.2;
    } else this.sand.visible = false;
  }

  private updateFace(dt: number, t: number) {
    const n = this.clipName;
    const auto: Record<string, number> = {};
    if (this.opts.autoFace) {
      const phase = this.time % 3.7;
      const blink = phase < 0.16 ? Math.sin((phase / 0.16) * Math.PI) : 0;
      auto.eyeBlinkLeft = auto.eyeBlinkRight = blink;
      if (/^(hit_(?!react)|attack|impale|throw|shield|disarm|trip|parry)/.test(n)) {
        auto.browDownLeft = auto.browDownRight = 0.8;
        auto.jawOpen = /hit_two|impale|throw/.test(n) ? 0.35 : 0.1;
      }
      if (/^(hit_react|knockback)/.test(n)) {
        const k = Math.max(0, 1 - Math.abs(t - 0.25) * 2.2);
        auto.eyeBlinkLeft = auto.eyeBlinkRight = Math.max(blink, k);
        auto.jawOpen = k * 0.8;
        auto.browInnerUp = k;
      }
      if (n === "taunt") {
        auto.mouthSmileRight = 1;
        auto.mouthSmileLeft = 0.3;
        auto.browInnerUp = 0.4;
      }
      if (n === "run") auto.jawOpen = 0.25;
    }
    const k = 1 - Math.exp(-dt * 25);
    for (const m of this.morphMeshes) {
      const dict = m.morphTargetDictionary!;
      for (const key of FACE_KEYS) {
        const i = dict[key];
        if (i === undefined) continue;
        const target = Math.min(1, (auto[key] ?? 0) + (this.face[key] ?? 0));
        m.morphTargetInfluences![i] += (target - m.morphTargetInfluences![i]) * k;
      }
    }
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    this.timer.update();
    const real = Math.min(this.timer.getDelta(), 0.05);
    const dt = this.playing ? real * this.opts.speed : 0;
    this.time += real;
    this.mixer?.update(dt);
    let t = 0;
    if (this.action) {
      const dur = this.action.getClip().duration;
      t = this.action.time;
      if (this.playing) {
        this.events(t);
        this.simulate(dt);
        if (!isLoop(this.clipName) && t >= dur - 1e-4) {
          this.hold += real;
          if (this.hold > 0.9) {
            this.action.reset().play();
            this.hold = 0;
            this.resetProps();
          }
        }
      }
      this.onFrame(t, dur);
    }
    if (!this.opts.rootMotion && this.playing) {
      this.floorMat.uniforms.uScroll.value.y += (this.rootSpeed.get(this.clipName) ?? 0) * dt;
    }
    this.updateFace(real, t);
    this.tendrilMat.uniforms.uTime.value = this.time;
    this.moteMat.uniforms.uTime.value = this.time;
    this.bones.get("hand_L")?.getWorldPosition(this.moteMat.uniforms.uHandL.value);
    this.bones.get("hand_R")?.getWorldPosition(this.moteMat.uniforms.uHandR.value);
    if (this.camGoal) {
      const k = 1 - Math.exp(-real * 6);
      this.camera.position.lerp(this.camGoal.p, k);
      this.controls.target.lerp(this.camGoal.t, k);
      if (this.camera.position.distanceTo(this.camGoal.p) < 0.004) this.camGoal = undefined;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
