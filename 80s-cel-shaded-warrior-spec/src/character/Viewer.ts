import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { applySolved, bake, FPS } from "./bake";
import { CLIPS, STAND, turnClip, type ClipDef } from "./clips";
import { buildCharacterGeometry } from "./model";
import { solve, type FK, type Pose } from "./pose";
import { createSkeleton, PARENT } from "./rig";
import { celMaterial, createUniforms, outlineMaterial } from "./shaders";

THREE.ColorManagement.enabled = false;

export type ViewName = "ref" | "front" | "threeq" | "back" | "left" | "face";

export interface Status {
  time: number;
  duration: number;
  playing: boolean;
  clip: string;
  heading: number;
}

export class Viewer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(20, 1, 0.1, 100);
  controls: OrbitControls;
  uniforms = createUniforms();
  geometry: THREE.BufferGeometry;
  stats: { body: number; hair: number; props: number; total: number };

  private rig = createSkeleton();
  private holder = new THREE.Group();
  private mesh: THREE.SkinnedMesh;
  private hull: THREE.SkinnedMesh;
  private mixer: THREE.AnimationMixer;
  private action?: THREE.AnimationAction;
  private def: ClipDef = CLIPS[0];
  private cache = new Map<string, THREE.AnimationClip>();
  private helper: THREE.SkeletonHelper;
  private markers = new THREE.Group();
  private grid: THREE.GridHelper;
  private shadow: THREE.Mesh;
  private clock = new THREE.Timer();
  private raf = 0;
  private follow = new THREE.Vector3();
  private observer: ResizeObserver;
  private manual: { pose: Pose; fk: FK } | null = null;
  private heading = 0;
  playing = true;
  speed = 1;
  rootMotion = false;
  autoReturn = true;
  private holdTimer = 0;
  onStatus?: (s: Status) => void;
  onAutoClip?: (name: string) => void;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    host.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.8;
    this.controls.maxDistance = 14;

    const built = buildCharacterGeometry();
    this.geometry = built.geometry;
    this.stats = built.stats;
    this.mesh = new THREE.SkinnedMesh(this.geometry, celMaterial(this.uniforms));
    this.hull = new THREE.SkinnedMesh(this.geometry, outlineMaterial(this.uniforms));
    this.holder.add(this.rig.root, this.mesh, this.hull);
    this.scene.add(this.holder);
    this.holder.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.rig.list);
    for (const m of [this.mesh, this.hull]) {
      m.bind(skeleton, new THREE.Matrix4());
      m.frustumCulled = false;
    }

    this.grid = new THREE.GridHelper(40, 80, 0xc9c4bd, 0xdad6d0);
    (this.grid.material as THREE.Material).transparent = true;
    (this.grid.material as THREE.Material).opacity = 0.7;
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.36, 36), new THREE.MeshBasicMaterial({ color: 0x3a2a30, transparent: true, opacity: 0.14, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.002;
    this.scene.add(this.grid, this.shadow);

    this.helper = new THREE.SkeletonHelper(this.rig.root);
    this.helper.visible = false;
    this.scene.add(this.helper);
    this.buildMarkers();

    this.mixer = new THREE.AnimationMixer(this.holder);
    this.mixer.addEventListener("loop", () => this.commitTravel(this.clipTravel()));
    this.setView("ref");
    this.play("idle");

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.tick();
  }

  private buildMarkers() {
    const add = (bone: string, color: number, r: number, wire = false) => {
      const m = new THREE.Mesh(
        wire ? new THREE.OctahedronGeometry(r, 0) : new THREE.SphereGeometry(r, 10, 8),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, wireframe: wire }),
      );
      m.renderOrder = 10;
      m.userData.bone = bone;
      this.markers.add(m);
    };
    for (const n in PARENT) {
      if (n.startsWith("socket_") && n !== "socket_projectile") add(n, 0xffa400, 0.018, true);
      else if (n.startsWith("ik_")) add(n, 0x1677ff, 0.038, true);
      else if (n.startsWith("pole_")) add(n, 0x9b30d9, 0.028, true);
      else if (n.startsWith("hair_")) add(n, 0x00a878, 0.012);
    }
    this.markers.visible = false;
    this.scene.add(this.markers);
  }

  resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // keep the full figure visible on narrow screens
    this.camera.zoom = Math.min(1, (w / h) * 1.15);
    this.camera.updateProjectionMatrix();
  }

  setView(v: ViewName) {
    const c = this.holder.position.clone().add(this.rig.bones.root.position.clone().applyQuaternion(this.holder.quaternion));
    this.follow.copy(c);
    const views: Record<ViewName, [number, number, number]> = {
      // [azimuth from +Z, distance, look height]
      ref: [-90, 6.2, 0.93],
      front: [0, 6.2, 0.93],
      threeq: [-38, 6.2, 0.93],
      back: [180, 6.2, 0.93],
      left: [90, 6.2, 0.93],
      face: [-42, 1.8, 1.63],
    };
    const [az, d, h] = views[v];
    const a = (az * Math.PI) / 180;
    this.controls.target.set(c.x, h, c.z);
    this.camera.position.set(c.x + Math.sin(a) * d, h + d * 0.05, c.z + Math.cos(a) * d);
    this.controls.update();
  }

  private clipFor(def: ClipDef) {
    const key = `${def.name}|${def.turnTo ?? ""}|${def.fn === undefined}|${this.rootMotion}|${def.note}`;
    let c = this.cache.get(key);
    if (!c) this.cache.set(key, (c = bake(def, this.rootMotion)));
    return c;
  }

  private clipTravel() {
    if (!this.rootMotion || !this.action) return new THREE.Vector3();
    const track = this.action.getClip().tracks.find((t) => t.name === "root.position");
    if (!track) return new THREE.Vector3();
    const n = track.values.length;
    return new THREE.Vector3(track.values[n - 3], track.values[n - 2], track.values[n - 1]);
  }

  private commitTravel(local: THREE.Vector3) {
    this.holder.position.add(local.clone().applyQuaternion(this.holder.quaternion));
  }

  /** bank the current root offset / turn before switching clips */
  private settle() {
    if (!this.action) return;
    this.commitTravel(this.rig.bones.root.position.clone());
    if (this.def.turnTo !== undefined) {
      const q = this.rig.bones.root.quaternion;
      const yaw = 2 * Math.atan2(q.y, q.w);
      this.holder.rotation.y += yaw;
      this.heading = Math.round(THREE.MathUtils.radToDeg(this.holder.rotation.y));
      this.holder.rotation.y = THREE.MathUtils.degToRad(this.heading);
    }
    this.rig.bones.root.position.set(0, 0, 0);
    this.rig.bones.root.quaternion.identity();
  }

  play(name: string, fade = 0.16) {
    let def = CLIPS.find((c) => c.name === name);
    if (!def) return;
    const wasTurn = this.def.turnTo !== undefined;
    this.settle();
    this.manual = null;
    if (def.turnTo !== undefined) {
      // turn_X goes to an absolute compass heading from wherever she faces now
      let delta = ((((def.turnTo - this.heading) % 360) + 540) % 360) - 180;
      if (delta === -180) delta = 180;
      def = turnClip(def.name, Math.round(delta), def.turnTo);
    }
    const action = this.mixer.clipAction(this.clipFor(def));
    action.reset();
    action.setLoop(def.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = true;
    action.enabled = true;
    action.setEffectiveWeight(1);
    action.play();
    const prev = this.action;
    if (prev && prev !== action) {
      // crossfading across a root yaw / translation reset would pop
      if (fade > 0 && !wasTurn && !this.rootMotion && !prev.paused) action.crossFadeFrom(prev, fade, false);
      else prev.stop();
    }
    this.action = action;
    this.def = def;
    this.playing = true;
    this.holdTimer = 0;
  }

  seek(t: number) {
    if (!this.action) return;
    this.mixer.stopAllAction();
    this.action.reset().play();
    this.action.time = Math.min(t, this.action.getClip().duration - 0.0001);
    this.action.setEffectiveWeight(1);
    this.playing = false;
    this.manual = null;
  }

  setPlaying(p: boolean) {
    if (p && this.action) {
      if (this.manual) {
        this.manual = null;
        this.action.reset().play();
      } else if (!this.def.loop && this.action.time >= this.action.getClip().duration - 0.02) {
        this.play(this.def.name, 0);
      }
      this.action.paused = false;
    }
    this.playing = p;
  }

  step(dir: number) {
    if (!this.action) return;
    const dur = this.action.getClip().duration;
    this.seek(THREE.MathUtils.clamp((Math.round(this.action.time * FPS) + dir) / FPS, 0, dur));
  }

  setRootMotion(on: boolean) {
    this.settle();
    this.rootMotion = on;
    this.mixer.stopAllAction();
    this.action = undefined;
    this.play(this.def.name, 0);
  }

  recentre() {
    this.mixer.stopAllAction();
    this.action = undefined;
    this.holder.position.set(0, 0, 0);
    this.holder.rotation.set(0, 0, 0);
    this.heading = 0;
    this.rig.bones.root.position.set(0, 0, 0);
    this.rig.bones.root.quaternion.identity();
    this.play("idle", 0);
    this.setView("ref");
  }

  /** Rig inspector: drive the skeleton from sliders instead of a clip. */
  setManual(m: { pose: Pose; fk: FK } | null) {
    if (!m) {
      if (this.manual) this.play("idle", 0);
      return;
    }
    if (!this.manual) {
      this.settle();
      this.mixer.stopAllAction();
    }
    this.manual = m;
    this.playing = false;
    applySolved(this.rig.bones, solve(m.pose, { scale: { prop_sword: 1, prop_sword_back: 0, prop_dagger: 0, prop_bow: 0, prop_nock: 0, prop_crossbow: 0, prop_shield: 0, prop_axe: 0, prop_javelin: 0, prop_arrow: 0, prop_bolt: 0, prop_sand: 0 } }, m.fk));
  }

  standPose() {
    return STAND;
  }

  setOverlay(skeleton: boolean, controls: boolean, wireframe: boolean) {
    this.helper.visible = skeleton;
    this.markers.visible = controls;
    (this.mesh.material as THREE.ShaderMaterial).wireframe = wireframe;
    this.hull.visible = !wireframe;
  }

  private tick = () => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, this.clock.update().getDelta());
    if (!this.manual) this.mixer.update(this.playing ? dt * this.speed : 0);

    const a = this.action;
    if (a && this.playing && !this.manual && !this.def.loop && a.time >= a.getClip().duration - 0.001) {
      this.holdTimer += dt;
      const isTurn = this.def.turnTo !== undefined;
      if (isTurn || (this.autoReturn && !this.def.holds && this.holdTimer > 0.45)) {
        this.play("idle", isTurn ? 0 : 0.25);
        this.onAutoClip?.("idle");
      }
    }

    // camera follows root motion
    const root = this.rig.bones.root.position;
    const now = this.holder.position.clone().add(root.clone().applyQuaternion(this.holder.quaternion));
    const move = now.clone().sub(this.follow);
    this.camera.position.add(move);
    this.controls.target.add(move);
    this.follow.copy(now);
    this.holder.updateMatrixWorld(true);
    const hips = this.rig.bones.hips.getWorldPosition(new THREE.Vector3());
    this.shadow.position.set(hips.x, 0.002, hips.z);
    this.grid.position.set(Math.round(now.x * 2) / 2, 0, Math.round(now.z * 2) / 2);

    const tmp = new THREE.Vector3();
    if (this.markers.visible) {
      for (const m of this.markers.children) m.position.copy(this.rig.bones[m.userData.bone].getWorldPosition(tmp));
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.onStatus?.({
      time: a?.time ?? 0,
      duration: a?.getClip().duration ?? 1,
      playing: this.playing,
      clip: this.def.name,
      heading: this.heading,
    });
  };

  snapshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL("image/png");
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
