import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DIR_NORMAL, kelvinToColor, LIGHTING, PALETTE, T, ViewName, VIEWS } from './DungeonConfig';
import { Door, DungeonBuilder } from './DungeonBuilder';
import { createMaterialLibrary } from './ProceduralShaders';
import { valueNoise } from './ProceduralGeometries';

export interface SceneOptions {
  cutaway: boolean;
  grid: boolean;
  vaults: boolean;
  shadows: boolean;
  flicker: boolean;
  fog: number;
  kelvin: number;
  exposure: number;
}

export const DEFAULT_OPTIONS: SceneOptions = {
  cutaway: true,
  grid: false,
  vaults: false,
  shadows: true,
  flicker: true,
  fog: LIGHTING.fogDensity,
  kelvin: LIGHTING.torchKelvin,
  exposure: LIGHTING.exposure,
};

export interface DungeonStats { fps: number; triangles: number; calls: number }

export interface DungeonApp {
  setView(view: ViewName): void;
  setOptions(options: SceneOptions): void;
  dispose(): void;
}

const EMBERS_PER_TORCH = 9;

export function createDungeonApp(container: HTMLElement, onStats: (s: DungeonStats) => void): DungeonApp {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // geometry and lights are static: bake on demand
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LIGHTING.exposure;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.background);
  const fog = new THREE.FogExp2(PALETTE.background, LIGHTING.fogDensity);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(30, container.clientWidth / container.clientHeight, 0.1, 250);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.5;
  controls.maxDistance = 90;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.screenSpacePanning = false;

  /* ---------------- world ---------------- */
  const materials = createMaterialLibrary(renderer);
  const dungeon = new DungeonBuilder(materials).build();
  const workshop = new DungeonBuilder(materials).buildWorkshop();
  workshop.root.visible = false;
  scene.add(dungeon.root, workshop.root);

  /* ---------------- lighting ---------------- */
  const hemi = new THREE.HemisphereLight(0xa4a8bc, 0x4a3826, LIGHTING.hemiIntensity);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0xc4cfee, LIGHTING.moonIntensity);
  const centre = new THREE.Vector3(15 * T, 0, 14.5 * T);
  moon.position.copy(centre).add(new THREE.Vector3(7, 16, 10));
  moon.target.position.copy(centre);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 45 });
  moon.shadow.camera.updateProjectionMatrix();
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.02;
  scene.add(moon, moon.target);

  const torchColor = kelvinToColor(LIGHTING.torchKelvin);
  const torchLights = dungeon.torches.map((torch) => {
    const light = new THREE.PointLight(torchColor, LIGHTING.torchIntensity * torch.power, LIGHTING.torchDistance, 1.7);
    light.position.copy(torch.position);
    if (torch.shadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(LIGHTING.shadowMapSize, LIGHTING.shadowMapSize);
      light.shadow.camera.near = 0.12;
      light.shadow.camera.far = LIGHTING.torchDistance;
      light.shadow.bias = -0.006;
      light.shadow.normalBias = 0.025;
      light.shadow.radius = 3;
    }
    scene.add(light);
    return light;
  });
  // fill lights for the workshop (kept at 0 elsewhere so the light count never changes)
  const studio = [[2, 6], [9, 7]].map(([x, z]) => {
    const l = new THREE.PointLight(torchColor, 0, 9, 1.6);
    l.position.set(x * T, 2.2, z * T);
    scene.add(l);
    return l;
  });

  /* ---------------- embers ---------------- */
  const emberCount = dungeon.torches.length * EMBERS_PER_TORCH;
  const emberPos = new Float32Array(emberCount * 3);
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({ color: 0xffa040, size: 0.022, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  scene.add(embers);

  /* ---------------- state ---------------- */
  let options: SceneOptions = { ...DEFAULT_OPTIONS };
  let inWorkshop = false;
  let shadowsDirty = true;
  let tween: { start: number; fromP: THREE.Vector3; toP: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3 } | null = null;

  const viewPose = (name: ViewName) => {
    const v = VIEWS[name];
    const target = new THREE.Vector3(v.target[0] * T, v.target[1], v.target[2] * T);
    const fit = THREE.MathUtils.clamp(1.45 / camera.aspect, 1, 2.4);
    const offset = new THREE.Vector3().setFromSphericalCoords(v.dist * fit, THREE.MathUtils.degToRad(v.polar), THREE.MathUtils.degToRad(v.azimuth));
    return { target, position: target.clone().add(offset) };
  };

  const setView = (name: ViewName) => {
    const toWorkshop = name === 'workshop';
    if (toWorkshop !== inWorkshop) {
      inWorkshop = toWorkshop;
      dungeon.root.visible = !toWorkshop;
      workshop.root.visible = toWorkshop;
      embers.visible = !toWorkshop;
      shadowsDirty = true;
      const pose = viewPose(name);
      camera.position.copy(pose.position);
      controls.target.copy(pose.target);
      tween = null;
      return;
    }
    const pose = viewPose(name);
    tween = { start: performance.now(), fromP: camera.position.clone(), toP: pose.position, fromT: controls.target.clone(), toT: pose.target };
  };

  const setOptions = (next: SceneOptions) => {
    options = { ...next };
    dungeon.grid.visible = options.grid;
    workshop.grid.visible = options.grid || inWorkshop;
    dungeon.vaults.visible = options.vaults;
    renderer.toneMappingExposure = options.exposure;
    const color = kelvinToColor(options.kelvin);
    [...torchLights, ...studio].forEach((l) => l.color.copy(color));
    [...torchLights, moon].forEach((l) => { if (l.shadow) l.shadow.intensity = options.shadows ? 1 : 0; });
    shadowsDirty = true;
  };

  const initial = viewPose('overview');
  camera.position.copy(initial.position);
  controls.target.copy(initial.target);

  /* ---------------- interaction ---------------- */
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector2();
  const onDown = (e: PointerEvent) => {
    down.set(e.clientX, e.clientY);
    tween = null;
  };
  const pickDoor = (e: PointerEvent): Door | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const root = inWorkshop ? workshop.root : dungeon.root;
    const doors = inWorkshop ? workshop.doors : dungeon.doors;
    // only test door leaves: cheap, and small gates stay easy to click
    const hit = raycaster.intersectObjects(doors.map((d) => d.pivot), true)[0];
    return root.visible && hit ? ((hit.object.userData.door as Door) ?? null) : null;
  };
  const onUp = (e: PointerEvent) => {
    if (down.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > 5) return;
    const door = pickDoor(e);
    if (!door) return;
    // double doors swing together
    const all = [...dungeon.doors, ...workshop.doors];
    const mate = all.filter((d) => d.pivot.parent!.position.distanceTo(door.pivot.parent!.position) < 0.01 && d.pivot.parent!.parent === door.pivot.parent!.parent);
    const open = !door.open;
    mate.forEach((d) => (d.open = open));
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);
  const onWheel = () => (tween = null);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

  const resize = new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  resize.observe(container);

  /* ---------------- loop ---------------- */
  const clock = new THREE.Clock();
  const camDir = new THREE.Vector3();
  let frames = 0, statTime = 0;

  const animate = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;
    materials.time.value = time;

    if (tween) {
      const t = Math.min(1, (performance.now() - tween.start) / 1200);
      const k = t * t * (3 - 2 * t);
      camera.position.lerpVectors(tween.fromP, tween.toP, k);
      controls.target.lerpVectors(tween.fromT, tween.toT, k);
      if (t >= 1) tween = null;
    }
    controls.update();

    // fog thins as the camera pulls back so the overview stays readable
    const dist = camera.position.distanceTo(controls.target);
    fog.density = options.fog * Math.min(1, 18 / dist);

    // cutaway: hide the upper courses of walls that face the camera
    camDir.subVectors(camera.position, controls.target).setY(0).normalize();
    for (const cut of dungeon.cuts) {
      const [nx, nz] = DIR_NORMAL[cut.dir];
      const visible = !options.cutaway || camDir.x * nx + camDir.z * nz < 0.22;
      if (cut.upper.visible !== visible) {
        cut.upper.visible = visible;
        shadowsDirty = true;
      }
    }

    for (const door of [...dungeon.doors, ...workshop.doors]) {
      const goal = door.open ? door.swing * 1.75 : 0;
      const diff = goal - door.pivot.rotation.y;
      if (Math.abs(diff) > 0.002) {
        door.pivot.rotation.y += diff * Math.min(1, dt * 5);
        shadowsDirty = true;
      }
    }

    torchLights.forEach((light, i) => {
      const torch = dungeon.torches[i];
      const f = options.flicker
        ? 0.72 + valueNoise(time * 7 + torch.phase, 0, 0) * 0.42 + valueNoise(time * 19, torch.phase, 0) * 0.14
        : 1;
      light.intensity = inWorkshop ? 0 : LIGHTING.torchIntensity * torch.power * f;
      for (let p = 0; p < EMBERS_PER_TORCH; p++) {
        const s = torch.phase + p * 7.31;
        const life = (time * (0.45 + (p % 3) * 0.12) + s) % 1;
        const o = (i * EMBERS_PER_TORCH + p) * 3;
        emberPos[o] = torch.position.x + Math.sin(s + time * 2) * 0.09 * life;
        emberPos[o + 1] = torch.position.y - 0.05 + life * 0.65;
        emberPos[o + 2] = torch.position.z + Math.cos(s * 1.7 + time * 1.6) * 0.09 * life;
      }
    });
    emberGeo.attributes.position.needsUpdate = true;
    studio.forEach((l) => (l.intensity = inWorkshop ? 5 : 0));

    if (shadowsDirty) {
      renderer.shadowMap.needsUpdate = true;
      shadowsDirty = false;
    }
    renderer.render(scene, camera);

    frames++;
    statTime += dt;
    if (statTime > 0.5) {
      onStats({ fps: Math.round(frames / statTime), triangles: renderer.info.render.triangles, calls: renderer.info.render.calls });
      frames = 0;
      statTime = 0;
    }
  };
  renderer.setAnimationLoop(animate);

  return {
    setView,
    setOptions,
    dispose() {
      renderer.setAnimationLoop(null);
      resize.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      controls.dispose();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (o instanceof THREE.LineSegments) (o.material as THREE.Material).dispose();
        if (o instanceof THREE.Light) o.dispose();
      });
      emberMat.dispose();
      materials.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
