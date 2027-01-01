import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { buildRifle, type Rifle } from "./build";
import { applyPose, applyTranslations, CLOSED_ROUND, constraints, cycle, CYCLE_SECONDS, type Pose, type Round } from "./rig";

export type ViewName = "hero" | "right" | "left" | "action" | "under" | "stock" | "sights" | "fps" | "ads" | "ammo";
export type Shading = "pbr" | "clay" | "wire";
export type Backdrop = "black" | "studio";

export type Options = {
  shading: Shading;
  backdrop: Backdrop;
  blued: boolean;
  wraps: boolean;
  ammo: boolean;
  cutaway: boolean;
  pivots: boolean;
  dims: boolean;
  explode: number;
};

// camera position / target in centimetres
const VIEWS: Record<ViewName, [number[], number[], number?]> = {
  hero: [[-62, 34, 92], [12, -6, 0]],
  right: [[21, -3, 168], [21, -5, 0]],
  left: [[21, -3, -168], [21, -5, 0]],
  action: [[-19, 10, 36], [-5, -3.5, 0]],
  under: [[-2, -38, 30], [-10, -4.5, 0]],
  stock: [[-34, -8, 48], [-27, -7.5, 0]],
  sights: [[5, 15, 18], [21, 1.5, 0]],
  fps: [[-36, 12, -9], [16, -1, -9], 50],
  ads: [[-27, 3.75, 0], [81, 2.2, 0], 30],
  ammo: [[-2, -13, 42], [-2, -25, 4]],
};

export class Viewer {
  readonly rifle: Rifle;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.01, 30);
  private controls: OrbitControls;
  private raf = 0;
  private last = performance.now();
  private ro: ResizeObserver;
  private clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.0004);
  private clay = new THREE.MeshStandardMaterial({ color: 0xb9b6b0, roughness: 0.72 });
  private wireMat = new THREE.MeshBasicMaterial({ color: 0x7dd3a8, wireframe: true, transparent: true, opacity: 0.28 });
  private original = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private hi = new Map<THREE.Material, THREE.Material>();
  private selected: string | null = null;
  private pivotGroup = new THREE.Group();
  private dimGroup = new THREE.Group();
  private flash: THREE.Group;
  private tween: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; f0: number; f1: number; k: number } | null = null;
  private cycleT = -1;
  private dirty = true;
  private inset = { left: 0, right: 0 };
  private view: ViewName = "hero";

  pose: Pose = { lever: 0, trigger: 0, cocked: 1, ladder: 0, range: 300 };
  round: Round = { ...CLOSED_ROUND };
  options: Options = {
    shading: "pbr", backdrop: "black", blued: false, wraps: true, ammo: true,
    cutaway: false, pivots: false, dims: false, explode: 0,
  };
  onPose: (p: Pose, cycling: boolean) => void = () => {};
  onSelect: (name: string | null) => void = () => {};

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);

    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.65;
    pm.dispose();

    const key = new THREE.DirectionalLight(0xfff1dd, 2.4);
    key.position.set(-0.5, 1.2, 1);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -0.8, right: 0.8, top: 0.5, bottom: -0.5, near: 0.1, far: 4 });
    key.shadow.bias = -0.0002;
    key.shadow.normalBias = 0.002;
    const rim = new THREE.DirectionalLight(0xbcd2ff, 1.8);
    rim.position.set(0.8, 0.6, -1.2);
    const fill = new THREE.DirectionalLight(0xffe7c8, 0.5);
    fill.position.set(0.4, -1, 0.5);
    this.scene.add(key, rim, fill);

    this.rifle = buildRifle();
    this.scene.add(this.rifle.root);
    this.rifle.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) this.original.set(m, m.material);
    });

    // muzzle flash
    this.flash = new THREE.Group();
    const fm = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.09 + (i % 3) * 0.04, 8, 1, true), fm);
      c.geometry.translate(0, 0.06, 0);
      c.rotation.set(i * 0.9, 0, -Math.PI / 2 + (i ? Math.sin(i * 2.4) * 0.7 : 0));
      this.flash.add(c);
    }
    const light = new THREE.PointLight(0xff9a3c, 2, 2);
    this.flash.add(light);
    this.flash.position.set(0.85, 0, 0);
    this.flash.visible = false;
    this.scene.add(this.flash);

    this.buildPivots();
    this.buildDims();
    this.scene.add(this.pivotGroup, this.dimGroup);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.04;
    this.controls.maxDistance = 6;

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.setView("hero", true);
    this.setOptions({});

    let down = [0, 0];
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
    el.addEventListener("pointerup", (e) => {
      if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) this.pick(e);
    });
    this.loop();
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // centre the subject in the area left free by the side panels
    const { left, right } = this.inset;
    this.camera.setViewOffset(w, h, (right - left) / 2, 0, w, h);
  }

  setInsets(left: number, right: number) {
    const narrow = this.host.clientWidth < 1024;
    this.inset = narrow ? { left: 0, right: 0 } : { left, right };
    this.resize();
    this.setView(this.view);
  }

  private buildPivots() {
    const names = ["GEO_Lever_Action", "GEO_Breech_Block", "GEO_Extractor", "GEO_Cocking_Indicator", "GEO_Trigger", "GEO_Sight_Ladder"];
    const mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false, transparent: true });
    for (const n of names) {
      const g = new THREE.Group();
      g.userData.target = n;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 0.08, 8), mat);
      rod.rotation.x = Math.PI / 2;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 12, 8), mat);
      g.add(rod, dot, this.label(n.replace("GEO_", ""), 0.009, "#fbbf24"));
      g.children[2].position.set(0, 0.008, 0.045);
      g.traverse((o) => (o.renderOrder = 10));
      this.pivotGroup.add(g);
    }
  }

  private label(text: string, height: number, color: string) {
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    ctx.font = "600 44px ui-monospace, monospace";
    c.width = Math.ceil(ctx.measureText(text).width) + 20;
    c.height = 60;
    ctx.font = "600 44px ui-monospace, monospace";
    ctx.fillStyle = color;
    ctx.fillText(text, 10, 46);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
    s.scale.set((height * c.width) / 60, height, 1);
    s.renderOrder = 11;
    return s;
  }

  private buildDims() {
    const mat = new THREE.LineBasicMaterial({ color: 0x0d9488 });
    const dim = (x0: number, x1: number, y: number, text: string) => {
      const pts = [x0, y, 0, x1, y, 0, x0, y - 0.012, 0, x0, y + 0.012, 0, x1, y - 0.012, 0, x1, y + 0.012, 0];
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const l = this.label(text, 0.028, "#0d9488");
      l.position.set((x0 + x1) / 2, y + 0.024, 0);
      this.dimGroup.add(new THREE.LineSegments(g, mat), l);
    };
    const box = new THREE.Box3();
    for (const n of ["GEO_Barrel", "GEO_Buttstock_Wood", "GEO_Steel_Buttplate"]) box.expandByObject(this.rifle.parts[n]);
    dim(0, 0.843, 0.085, "barrel 84.3 cm");
    dim(box.min.x, 0.843, -0.23, `overall ${((0.843 - box.min.x) * 100).toFixed(1)} cm`);
  }

  setView(name: ViewName, instant = false) {
    const [p, t, fov = 32] = VIEWS[name];
    const p1 = new THREE.Vector3(...(p as [number, number, number])).multiplyScalar(0.01);
    const t1 = new THREE.Vector3(...(t as [number, number, number])).multiplyScalar(0.01);
    this.view = name;
    // keep the whole subject in frame on narrow screens and beside open panels
    const free = (this.host.clientWidth - this.inset.left - this.inset.right) / (this.host.clientHeight || 1);
    if (name !== "fps" && name !== "ads" && free < 1.6)
      p1.sub(t1).multiplyScalar(1.6 / Math.max(0.45, free)).add(t1);
    if (instant) {
      this.camera.position.copy(p1);
      this.controls.target.copy(t1);
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
    } else {
      this.tween = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1, t1, f0: this.camera.fov, f1: fov, k: 0 };
    }
  }

  setOptions(o: Partial<Options>) {
    Object.assign(this.options, o);
    const s = this.options;
    const M = this.rifle.mats;
    const studio = s.backdrop === "studio";
    this.scene.background = new THREE.Color(studio ? 0xe9e8e5 : 0x030303);
    const tone = s.blued ? 0.34 : 1;
    M.steel.color.setRGB(0.85 * tone, 0.85 * tone, 0.87 * tone);
    M.bright.color.setRGB(2.0 * tone, 1.94 * tone, 1.86 * tone);
    M.edge.color.setRGB(s.blued ? 1.2 : 2.2, s.blued ? 1.18 : 2.14, s.blued ? 1.12 : 2.02);
    this.rifle.parts.GEO_Field_Wrap.visible = s.wraps;
    this.rifle.parts.GEO_Wrist_Wrap.visible = s.wraps;
    this.rifle.parts.GEO_Ammo_577_450.visible = s.ammo;
    this.renderer.localClippingEnabled = s.cutaway;
    const keep: THREE.Material[] = [M.inner, M.dark, M.brass, M.lead, M.paper, M.slot];
    for (const mat of Object.values(M) as THREE.Material[]) {
      const clip = s.cutaway && !keep.includes(mat);
      mat.clippingPlanes = clip ? [this.clip] : null;
      if (mat !== M.cloth) mat.side = s.cutaway ? THREE.DoubleSide : THREE.FrontSide;
      mat.needsUpdate = true;
    }
    this.pivotGroup.visible = s.pivots;
    this.dimGroup.visible = s.dims;
    this.paint();
    this.dirty = true;
  }

  setPose(p: Partial<Pose>) {
    if (this.cycleT >= 0) return;
    const prev = this.pose.lever;
    Object.assign(this.pose, p);
    // opening the lever re-cocks the tumbler
    if (p.lever !== undefined && p.lever > prev) this.pose.cocked = Math.max(this.pose.cocked, Math.min(1, p.lever / 20));
    if (p.trigger === 1 && this.pose.lever < 1) this.pose.cocked = 0;
    // the extractor eases the round out over the last 5° of travel
    const out = Math.max(0, Math.min(1, (this.pose.lever - 30) / 5));
    this.round = { ...CLOSED_ROUND, pos: [-1.4 * out, 0, 0], live: this.round.live };
    this.dirty = true;
    this.onPose({ ...this.pose }, false);
  }

  fire() {
    if (this.cycleT < 0) {
      this.pose.lever = 0;
      this.round = { ...CLOSED_ROUND };
      this.cycleT = 0;
    }
  }

  select(name: string | null) {
    this.selected = name;
    this.paint();
    this.onSelect(name);
  }

  private paint() {
    const sel = this.selected ? this.rifle.parts[this.selected] : null;
    const chosen = new Set<THREE.Object3D>();
    sel?.traverse((o) => chosen.add(o));
    const s = this.options.shading;
    this.original.forEach((mat, mesh) => {
      let m: THREE.Material | THREE.Material[] = s === "clay" ? this.clay : s === "wire" ? this.wireMat : mat;
      const decal = !Array.isArray(mat) && mat.transparent;
      mesh.visible = !(decal && s !== "pbr");
      if (sel && chosen.has(mesh) && sel !== this.rifle.root) {
        const glow = (x: THREE.Material) => {
          let h = this.hi.get(x);
          if (!h) {
            h = x.clone();
            const std = h as THREE.MeshStandardMaterial;
            if (std.emissive) {
              std.emissive.set(0xd97706);
              std.emissiveIntensity = 0.55;
            } else std.color.set(0xfbbf24);
            this.hi.set(x, h);
          }
          h.clippingPlanes = x.clippingPlanes;
          h.side = x.side;
          return h;
        };
        m = Array.isArray(m) ? m.map(glow) : glow(m);
      }
      mesh.material = m;
    });
  }

  private pick(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
    const hit = ray.intersectObject(this.rifle.root, true).find(
      (h) => (h.object as THREE.Mesh).isMesh && shown(h.object) && !(this.options.cutaway && h.point.z > 0.0004),
    );
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !this.rifle.parts[o.name]) o = o.parent;
    this.select(o?.name ?? null);
  }

  /** Writes the transforms for the current pose. */
  private update() {
    const { parts } = this.rifle;
    const e = this.options.explode;
    for (const g of [...Object.values(parts), ...parts.GEO_Ammo_577_450.children]) {
      const home = g.userData.home as number[];
      const ex = (g.userData.explode as number[] | undefined) ?? [0, 0, 0];
      g.position.set(home[0] + ex[0] * e, home[1] + ex[1] * e, home[2] + ex[2] * e);
    }
    applyPose(this.rifle, this.pose);
    applyTranslations(this.rifle, this.pose, this.round, e);
    this.rifle.root.updateMatrixWorld(true);
    for (const g of this.pivotGroup.children) parts[g.userData.target].getWorldPosition(g.position);
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;

    if (this.cycleT >= 0) {
      this.cycleT += dt / CYCLE_SECONDS;
      const done = this.cycleT >= 1;
      const c = cycle(Math.min(1, this.cycleT));
      Object.assign(this.pose, c.pose);
      this.round = c.round;
      this.flash.visible = c.flash > 0;
      this.flash.scale.setScalar(0.5 + c.flash);
      if (done) this.cycleT = -1;
      this.dirty = true;
      this.onPose({ ...this.pose }, !done);
    }
    if (this.dirty) {
      this.update();
      this.dirty = false;
    }
    if (this.tween) {
      const w = this.tween;
      w.k = Math.min(1, w.k + dt * 1.4);
      const k = w.k * w.k * (3 - 2 * w.k);
      this.camera.position.lerpVectors(w.p0, w.p1, k);
      this.controls.target.lerpVectors(w.t0, w.t1, k);
      this.camera.fov = w.f0 + (w.f1 - w.f0) * k;
      this.camera.updateProjectionMatrix();
      if (w.k >= 1) this.tween = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  /** GLB with the named hierarchy, true pivot origins and a baked firing-cycle clip. */
  async exportGLB() {
    const { root, parts, mats } = buildRifle();
    const nodes = ["GEO_Lever_Action", "GEO_Breech_Block", "GEO_Extractor", "GEO_Cocking_Indicator", "GEO_Trigger"];
    const frames = 150;
    const times: number[] = [];
    const q: Record<string, number[]> = Object.fromEntries(nodes.map((n) => [n, []]));
    const roundPos: number[] = [];
    const roundRot: number[] = [];
    const Z = new THREE.Vector3(0, 0, 1);
    const D = Math.PI / 180;
    for (let i = 0; i <= frames; i++) {
      const c = cycle(i / frames);
      const p = { ...this.pose, ...c.pose } as Pose;
      const k = constraints(p);
      times.push((i / frames) * CYCLE_SECONDS);
      const angles = [k.lever, k.block, k.extractor, k.indicator, -p.trigger * 13];
      nodes.forEach((n, j) => q[n].push(...new THREE.Quaternion().setFromAxisAngle(Z, angles[j] * D).toArray()));
      roundPos.push(...c.round.pos.map((v) => v * 0.01));
      roundRot.push(...new THREE.Quaternion().setFromAxisAngle(Z, c.round.rot).toArray());
    }
    const clip = new THREE.AnimationClip("Cycle_Action", CYCLE_SECONDS, [
      ...nodes.map((n) => new THREE.QuaternionKeyframeTrack(`${parts[n].uuid}.quaternion`, times, q[n])),
      new THREE.VectorKeyframeTrack(`${parts.GEO_Chambered_Round.uuid}.position`, times, roundPos),
      new THREE.QuaternionKeyframeTrack(`${parts.GEO_Chambered_Round.uuid}.quaternion`, times, roundRot),
    ]);
    if (this.options.blued) mats.steel.color.setRGB(0.4, 0.4, 0.41);
    root.traverse((o) => (o.userData = {}));
    const data = (await new GLTFExporter().parseAsync(root, { binary: true, animations: [clip] })) as ArrayBuffer;
    return new Blob([data], { type: "model/gltf-binary" });
  }

  screenshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL("image/png");
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
