/** Renderer, lighting, animation state machine, camera, effects and model loading. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js"; // successor of RGBELoader
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import GUI from "lil-gui";
import { createBrasstalon } from "./rig";
import { bakeClips, CLIPS, type ClipName } from "./animations";

export type LoopName = "idle" | "walk" | "talk";
export type AttackName = "punch" | "kick" | "spin";
export type CameraName = "full" | "close" | "action";

export interface EngineState {
  loop: LoopName;
  attack: AttackName | null;
}

interface Callbacks {
  onProgress: (fraction: number) => void;
  onReady: () => void;
  onState: (s: EngineState) => void;
  onMessage: (text: string) => void;
}

const CAMERAS: Record<CameraName, { pos: [number, number, number]; target: [number, number, number] }> = {
  full: { pos: [3.4, 2.1, 6.5], target: [0, 1.05, 0] },
  close: { pos: [0.9, 2.5, 2.35], target: [0, 2.18, 0.15] },
  action: { pos: [-5.6, 1.15, 3.7], target: [0, 1.15, 0.2] },
};

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createEngine(container: HTMLElement, cb: Callbacks) {
  let disposed = false;

  /* -------------------------------- Renderer ------------------------------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was folded into PCF; `radius` softens it
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const background = canvasTexture(8, 512, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#111a35");
    grad.addColorStop(0.55, "#59405f");
    grad.addColorStop(0.72, "#b96f52");
    grad.addColorStop(1, "#24171f");
    g.fillStyle = grad;
    g.fillRect(0, 0, 8, 512);
  });
  scene.background = background;

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(...CAMERAS.full.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...CAMERAS.full.target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 1.5;
  controls.maxDistance = 11;
  controls.maxPolarAngle = Math.PI * 0.51;

  /* -------------------------------- Lighting ------------------------------- */
  const hemi = new THREE.HemisphereLight("#cfe0ff", "#4a2f25", 0.35);
  const key = new THREE.DirectionalLight("#fff0dc", 2.4);
  key.position.set(3.5, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.025;
  Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 4, bottom: -2.5, near: 1, far: 16 });
  const rim = new THREE.DirectionalLight("#ff9a45", 3);
  rim.position.set(-3, 3.5, -4);
  scene.add(hemi, key, rim);

  /* --------------------------------- Stage --------------------------------- */
  const matTexture = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = "#8a5a43";
    g.fillRect(0, 0, 1024, 1024);
    const ring = (r: number, width: number, color: string) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.arc(512, 512, r, 0, Math.PI * 2);
      g.stroke();
    };
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = i % 2 ? "rgba(255,225,190,.07)" : "rgba(30,10,5,.09)";
      g.fillRect((i * 373) % 1024, (i * 911 + i * i) % 1024, 7, 2);
    }
    ring(475, 38, "#2b2766");
    ring(440, 8, "#d9ab45");
    ring(200, 6, "rgba(239,220,174,.55)");
  });
  matTexture.anisotropy = 8;
  const mat = new THREE.Mesh(
    new THREE.CylinderGeometry(3.1, 3.2, 0.16, 96),
    [
      new THREE.MeshStandardMaterial({ color: "#2b1b22", roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ map: matTexture, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: "#111" }),
    ],
  );
  mat.position.y = -0.082;
  const shadowCatcher = new THREE.Mesh(new THREE.CircleGeometry(3.1, 96), new THREE.ShadowMaterial({ opacity: 0.38 }));
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.position.y = 0.002;
  shadowCatcher.receiveShadow = true;
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 1.8),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(128, 128, (g) => {
        const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
        grad.addColorStop(0, "rgba(0,0,0,.65)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
      }),
      transparent: true,
      depthWrite: false,
    }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.004;
  scene.add(mat, shadowCatcher, contact);

  /* ------------------------------ Impact effects --------------------------- */
  const shock = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1, 48),
    new THREE.MeshBasicMaterial({ color: "#ffe3a1", transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  shock.visible = false;
  scene.add(shock);
  const fluffMat = new THREE.MeshStandardMaterial({ color: "#d5772f", side: THREE.DoubleSide, roughness: 0.8 });
  const fluffGeo = new THREE.CircleGeometry(0.035, 6).scale(0.45, 1.6, 1);
  const fluff = Array.from({ length: 36 }, () => {
    const mesh = new THREE.Mesh(fluffGeo, fluffMat);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, velocity: new THREE.Vector3(), life: 0 };
  });
  let shockLife = 0;

  function impact(at: THREE.Vector3) {
    shock.position.copy(at);
    shock.visible = true;
    shockLife = 1;
    for (const f of fluff) {
      f.mesh.position.copy(at);
      f.velocity.randomDirection().multiplyScalar(0.5 + Math.random() * 1.4);
      f.life = 0.7 + Math.random() * 0.7;
      f.mesh.visible = true;
    }
  }

  function updateEffects(dt: number) {
    if (shockLife > 0) {
      shockLife -= dt * 3.2;
      shock.scale.setScalar(0.1 + (1 - shockLife) * 0.65);
      shock.quaternion.copy(camera.quaternion);
      (shock.material as THREE.MeshBasicMaterial).opacity = Math.max(0, shockLife);
      shock.visible = shockLife > 0;
    }
    for (const f of fluff) {
      if (f.life <= 0) continue;
      f.life -= dt;
      f.velocity.multiplyScalar(1 - 2.5 * dt).y -= 1.6 * dt;
      f.mesh.position.addScaledVector(f.velocity, dt);
      f.mesh.rotation.x += dt * 5;
      f.mesh.rotation.z += dt * 3;
      f.mesh.visible = f.life > 0;
    }
  }

  /* ------------------------- Character and animation ----------------------- */
  const state: EngineState = { loop: "idle", attack: null };
  const emit = () => cb.onState({ ...state });

  let model: THREE.Object3D;
  let mixer: THREE.AnimationMixer;
  let actions: Record<ClipName, THREE.AnimationAction>;
  let current: THREE.AnimationAction;
  let anchor: THREE.Object3D; // drives the contact shadow
  let strikers: Partial<Record<AttackName, THREE.Object3D>> = {};
  let hitDone = false;

  function fadeTo(name: ClipName, duration: number) {
    const next = actions[name];
    if (next === current) return;
    next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1).play();
    current.crossFadeTo(next, duration, false);
    current = next;
  }

  function setCharacter(object: THREE.Object3D, clips: Record<ClipName, THREE.AnimationClip>) {
    if (model) {
      mixer.stopAllAction();
      scene.remove(model);
    }
    model = object;
    scene.add(model);
    mixer = new THREE.AnimationMixer(model);
    actions = {} as Record<ClipName, THREE.AnimationAction>;
    for (const name of Object.keys(clips) as ClipName[]) {
      const action = mixer.clipAction(clips[name]);
      if (name === "punch" || name === "kick" || name === "spin") {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      actions[name] = action;
    }
    mixer.addEventListener("finished", () => {
      state.attack = null;
      state.loop = "idle";
      fadeTo("idle", 0.3);
      emit();
    });
    current = actions.idle;
    current.play();
    state.loop = "idle";
    state.attack = null;
    mixer.update(0);
    emit();
  }

  const rig = createBrasstalon();
  const proceduralClips = bakeClips(rig);
  function useProcedural() {
    anchor = rig.bones.hips;
    strikers = { punch: rig.bones.handR, kick: rig.bones.footR, spin: rig.bones.footR };
    setCharacter(rig.root, proceduralClips);
  }
  useProcedural();

  /** Attacks are uninterruptible: all input is ignored until the clip finishes. */
  function attack(name: AttackName) {
    if (state.attack) return;
    state.attack = name;
    hitDone = false;
    fadeTo(name, 0.22);
    emit();
  }

  function setLoop(name: LoopName) {
    if (state.attack) return;
    state.loop = name;
    fadeTo(name, 0.3);
    emit();
  }

  /* --------------------------------- Camera -------------------------------- */
  let flight: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  function setCamera(name: CameraName) {
    const preset = CAMERAS[name];
    const target = new THREE.Vector3(...preset.target);
    const pos = new THREE.Vector3(...preset.pos);
    // Step back on narrow (portrait) screens so the whole character fits.
    if (camera.aspect < 1) pos.sub(target).multiplyScalar(Math.min(1.8, 0.9 / camera.aspect)).add(target);
    flight = { pos, target };
  }
  controls.addEventListener("start", () => (flight = null));

  /* --------------------------- Optional GLB loading ------------------------ */
  const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  const gltf = new GLTFLoader().setDRACOLoader(draco);
  const patterns: Record<ClipName, RegExp> = {
    idle: /idle/i,
    walk: /walk|strut/i,
    talk: /talk|gestur|wave/i,
    spin: /spin|tornado|roundhouse|crescent/i,
    punch: /punch|jab|cross|hook/i,
    kick: /kick/i,
  };

  /** Loads a rigged .glb with named clips; on any problem the built-in rig stays. */
  async function loadModel(url: string) {
    try {
      const data = await gltf.loadAsync(url);
      if (disposed) return;
      const clips = {} as Record<ClipName, THREE.AnimationClip>;
      const missing: string[] = [];
      const used = new Set<THREE.AnimationClip>();
      for (const name of Object.keys(patterns) as ClipName[]) {
        const clip = data.animations.find((a) => !used.has(a) && patterns[name].test(a.name));
        if (clip) {
          clips[name] = clip;
          used.add(clip);
        } else missing.push(name);
      }
      if (missing.length) {
        cb.onMessage(`Model not used: missing clips for ${missing.join(", ")}.`);
        return;
      }
      const object = data.scene;
      const box = new THREE.Box3().setFromObject(object);
      object.scale.multiplyScalar(2.7 / (box.max.y - box.min.y || 1));
      box.setFromObject(object);
      object.position.y -= box.min.y;
      object.traverse((o) => {
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = false;
      });
      anchor = object.getObjectByName("mixamorigHips") ?? object;
      strikers = {
        punch: object.getObjectByName("mixamorigRightHand"),
        kick: object.getObjectByName("mixamorigRightFoot"),
        spin: object.getObjectByName("mixamorigRightFoot"),
      };
      setCharacter(object, clips);
      cb.onMessage("Custom model loaded.");
    } catch (error) {
      console.warn(error);
      if (!disposed) cb.onMessage("Could not load that model. Keeping the built-in rig.");
    }
  }

  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".glb";
  const loadFile = (file?: File) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadModel(url).finally(() => URL.revokeObjectURL(url));
  };
  picker.onchange = () => {
    loadFile(picker.files?.[0]);
    picker.value = "";
  };
  const onDrag = (e: DragEvent) => e.preventDefault();
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    loadFile(e.dataTransfer?.files[0]);
  };
  window.addEventListener("dragover", onDrag);
  window.addEventListener("drop", onDrop);

  /* ----------------------------------- GUI --------------------------------- */
  const gui = new GUI({ title: "Dojo controls", width: 260 });
  const settings = {
    punch: () => attack("punch"),
    kick: () => attack("kick"),
    spin: () => attack("spin"),
    state: "idle" as LoopName,
    speed: 1,
    full: () => setCamera("full"),
    close: () => setCamera("close"),
    action: () => setCamera("action"),
    hdri: true,
    hdriStrength: 0.65,
    key: true,
    rim: true,
    shadows: true,
    contact: true,
    exposure: 1.05,
    load: () => picker.click(),
    builtIn: useProcedural,
  };
  const fa = gui.addFolder("Actions");
  const buttons = [
    fa.add(settings, "punch").name("Punch  (1 / J)"),
    fa.add(settings, "kick").name("Kick  (2 / K)"),
    fa.add(settings, "spin").name("Spin Kick  (3 / L)"),
  ];
  const fs = gui.addFolder("Animation");
  const stateControl = fs
    .add(settings, "state", { Idle: "idle", "Walk strut": "walk", "Talk / gesture": "talk" })
    .name("Loop")
    .onChange(setLoop);
  fs.add(settings, "speed", 0.2, 1.5, 0.05).name("Speed");
  const fc = gui.addFolder("Camera");
  fc.add(settings, "full").name("Full body");
  fc.add(settings, "close").name("Close-up");
  fc.add(settings, "action").name("Action angle");
  const fl = gui.addFolder("Lighting & shadows").close();
  fl.add(settings, "hdri").name("HDRI").onChange((v: boolean) => (scene.environmentIntensity = v ? settings.hdriStrength : 0));
  fl.add(settings, "hdriStrength", 0, 2, 0.05).name("HDRI strength").onChange((v: number) => (scene.environmentIntensity = settings.hdri ? v : 0));
  fl.add(settings, "key").name("Key light").onChange((v: boolean) => (key.visible = v));
  fl.add(settings, "rim").name("Warm rim light").onChange((v: boolean) => (rim.visible = v));
  fl.add(settings, "shadows").name("Cast shadows").onChange((v: boolean) => (key.castShadow = shadowCatcher.visible = v));
  fl.add(settings, "contact").name("Contact shadow").onChange((v: boolean) => (contact.visible = v));
  fl.add(settings, "exposure", 0.4, 2, 0.05).name("Exposure").onChange((v: number) => (renderer.toneMappingExposure = v));
  const fm = gui.addFolder("Custom model").close();
  fm.add(settings, "load").name("Load .glb…");
  fm.add(settings, "builtIn").name("Use built-in rig");
  if (window.innerWidth < 720) {
    gui.close();
    gui.domElement.style.top = "76px";
    gui.domElement.style.width = "170px";
  }

  /* ------------------------------- Environment ----------------------------- */
  scene.environmentIntensity = settings.hdriStrength;
  const pmrem = new THREE.PMREMGenerator(renderer);
  let environment: THREE.WebGLRenderTarget | null = null;
  let ready = false;
  const finish = (texture?: THREE.Texture) => {
    if (ready || disposed) return texture?.dispose();
    ready = true;
    if (texture) {
      environment = pmrem.fromEquirectangular(texture);
      texture.dispose();
    } else {
      const room = new RoomEnvironment();
      environment = pmrem.fromScene(room, 0.04);
      room.dispose();
    }
    scene.environment = environment.texture;
    cb.onProgress(1);
    cb.onReady();
    const query = new URLSearchParams(window.location.search).get("model");
    if (query) loadModel(query);
  };
  cb.onProgress(0.15);
  // Local copy first, then the Poly Haven CDN, then a generated room. CC0 HDRI.
  const sources = [
    `${import.meta.env.BASE_URL}hdr/studio_small_09_1k.hdr`,
    "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr",
  ];
  const tryHdr = (i: number) => {
    if (i >= sources.length) return finish();
    new HDRLoader().load(
      sources[i],
      finish,
      (e) => e.total && !ready && cb.onProgress(0.15 + 0.8 * (e.loaded / e.total)),
      () => tryHdr(i + 1),
    );
  };
  tryHdr(0);
  const timeout = window.setTimeout(() => finish(), 8000);

  /* --------------------------------- Input --------------------------------- */
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const k = e.key.toLowerCase();
    if (k === " " || k === "arrowup") e.preventDefault();
    if (e.repeat) return;
    if (k === "1" || k === "j") attack("punch");
    else if (k === "2" || k === "k") attack("kick");
    else if (k === "3" || k === "l") attack("spin");
    else if (k === "w" || k === "arrowup") setLoop(state.loop === "walk" ? "idle" : "walk");
    else if (k === " ") setLoop(state.loop === "talk" ? "idle" : "talk");
  };
  // Stops Space from also "clicking" whichever button has focus.
  const onKeyUp = (e: KeyboardEvent) => e.key === " " && e.preventDefault();
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);

  /* ---------------------------------- Loop --------------------------------- */
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  if (camera.aspect < 1) setCamera("full");

  const timer = new THREE.Timer();
  timer.connect(document);
  const world = new THREE.Vector3();
  let frame = 0;
  let shownLoop = "";
  let shownAttack = false;

  function tick(time?: number) {
    frame = requestAnimationFrame(tick);
    timer.update(time);
    const dt = Math.min(timer.getDelta(), 0.05);
    mixer.update(dt * settings.speed);

    const active = state.attack;
    const hit = active && CLIPS[active].hit;
    if (active && hit && !hitDone && actions[active].time >= hit.at) {
      hitDone = true;
      const striker = strikers[active];
      if (striker) impact(striker.getWorldPosition(world));
    }
    updateEffects(dt);

    anchor.getWorldPosition(world);
    contact.position.set(world.x, 0.004, world.z);
    contact.scale.setScalar(THREE.MathUtils.clamp(1.6 - world.y * 0.6, 0.45, 1.1));

    if (flight) {
      const k = 1 - Math.exp(-6 * dt);
      camera.position.lerp(flight.pos, k);
      controls.target.lerp(flight.target, k);
      if (camera.position.distanceTo(flight.pos) < 0.01) flight = null;
    }
    controls.update();

    if (shownLoop !== state.loop) {
      settings.state = state.loop;
      stateControl.updateDisplay();
      shownLoop = state.loop;
    }
    if (shownAttack !== !!state.attack) {
      shownAttack = !!state.attack;
      for (const b of [...buttons, stateControl]) b.disable(shownAttack);
    }
    renderer.render(scene, camera);
  }
  tick();

  return {
    attack,
    setLoop,
    setCamera,
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      observer.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("dragover", onDrag);
      window.removeEventListener("drop", onDrop);
      gui.destroy();
      controls.dispose();
      timer.dispose();
      draco.dispose();
      environment?.dispose();
      pmrem.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        for (const material of [m.material].flat()) material?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
