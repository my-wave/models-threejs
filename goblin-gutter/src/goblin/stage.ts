import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GoblinCharacter, type HitPart } from "./GoblinCharacter.js";

export interface Stage {
  goblin: GoblinCharacter;
  setSkeleton(v: boolean): void;
  setTurntable(v: boolean): void;
  setDark(v: boolean): void;
  setSpeed(v: number): void;
  setPaused(v: boolean): void;
  resetView(): void;
  dispose(): void;
}

// bone segments used to work out which body part was clicked: [part, from, to, radius]
const HIT_ZONES: [HitPart, string, string, number][] = [
  ["head", "head", "head", 0.2],
  ["chest", "chest", "neck", 0.17],
  ["abdomen", "hips", "chest", 0.13],
  ["arm_left", "upperArmL", "forearmL", 0.07],
  ["arm_left", "forearmL", "handL", 0.07],
  ["arm_right", "upperArmR", "forearmR", 0.07],
  ["arm_right", "forearmR", "handR", 0.07],
  ["leg_left", "thighL", "shinL", 0.08],
  ["leg_left", "shinL", "footL", 0.07],
  ["leg_right", "thighR", "shinR", 0.08],
  ["leg_right", "shinR", "footR", 0.07],
];

export function createStage(host: HTMLElement, onState: (name: string) => void): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap = pmrem.fromScene(room, 0.04).texture;
  scene.environment = envMap;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 1;
  controls.maxDistance = 9;
  controls.maxPolarAngle = Math.PI * 0.52;
  const resetView = () => {
    const narrow = host.clientWidth < 768;
    const d = narrow ? 5.9 : 4.7;
    controls.target.set(0, 0.82, 0);
    camera.position.set(Math.sin(0.3) * d, 1.55, Math.cos(0.3) * d);
    controls.update();
  };
  resetView();

  const hemi = new THREE.HemisphereLight(0xffffff, 0xb9b2a4, 0.7);
  const key = new THREE.DirectionalLight(0xfff1de, 2.3);
  key.position.set(2.2, 4, 2.8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.6, bottom: -2.2, near: 0.5, far: 10 });
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.015;
  key.shadow.radius = 5;
  const rim = new THREE.DirectionalLight(0xbfd2ff, 1.0);
  rim.position.set(-3, 2.5, -2.5);
  scene.add(hemi, key, rim);

  const floorMat = new THREE.ShadowMaterial({ opacity: 0.2 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 48), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // pebbles scroll underfoot during the walk so the in-place cycle reads as travel
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0xa39c8d, roughness: 0.95 });
  const pebbles = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.02, 0), pebbleMat, 90);
  pebbles.receiveShadow = pebbles.castShadow = true;
  const spots = Array.from({ length: 90 }, (_, i) => {
    const r = (n: number) => (Math.sin(i * n) * 43758.5453) % 1;
    return { x: r(12.9) * 2.4, z: r(78.2) * 2.4, s: 0.3 + Math.abs(r(39.4)), a: r(4.1) * 6 };
  });
  const dummy = new THREE.Object3D();
  let scroll = 0;
  const layPebbles = () => {
    spots.forEach((p, i) => {
      const z = ((((p.z - scroll + 2.4) % 4.8) + 4.8) % 4.8) - 2.4;
      dummy.position.set(p.x, 0.004, z);
      dummy.rotation.set(0, p.a, 0);
      const edge = Math.max(0, 1 - Math.hypot(p.x, z) / 2.4);
      dummy.scale.set(p.s, p.s * 0.45, p.s).multiplyScalar(Math.min(1, edge * 3));
      dummy.updateMatrix();
      pebbles.setMatrixAt(i, dummy.matrix);
    });
    pebbles.instanceMatrix.needsUpdate = true;
  };
  layPebbles();
  scene.add(pebbles);

  const goblin = new GoblinCharacter();
  goblin.onStateChange = onState;
  scene.add(goblin.root);
  const skeletonHelper = new THREE.SkeletonHelper(goblin.root);
  skeletonHelper.visible = false;
  scene.add(skeletonHelper);
  Object.assign(window, { goblin });

  const setDark = (dark: boolean) => {
    scene.background = new THREE.Color(dark ? 0x17181b : 0xeeede9);
    scene.fog = new THREE.Fog(scene.background, 8, 16);
    hemi.intensity = dark ? 0.25 : 0.7;
    rim.intensity = dark ? 2.6 : 1.0;
    scene.environmentIntensity = dark ? 0.25 : 0.55;
    floorMat.opacity = dark ? 0.45 : 0.2;
  };
  setDark(false);

  // click (not drag) on the goblin → hit reaction on that body part
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector2();
  const onDown = (e: PointerEvent) => down.set(e.clientX, e.clientY);
  const onUp = (e: PointerEvent) => {
    if (e.button !== 0 || down.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1),
      camera,
    );
    let best: HitPart | null = null;
    let bestScore = 0.06;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (const [part, from, to, radius] of HIT_ZONES) {
      goblin.root.getObjectByName(from)!.getWorldPosition(a);
      goblin.root.getObjectByName(to)!.getWorldPosition(b);
      if (from === to) {
        a.y += 0.07;
        b.copy(a).y += 0.001;
      }
      const score = Math.sqrt(ray.ray.distanceSqToSegment(a, b)) - radius;
      if (score < bestScore) {
        bestScore = score;
        best = part;
      }
    }
    if (best) goblin.playHitReaction(best);
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);

  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // shift the framing away from the control panel
    if (w >= 768) camera.setViewOffset(w, h, 150, 0, w, h);
    else camera.setViewOffset(w, h, 0, h * 0.135, w, h);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  let speed = 1;
  let paused = false;
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
    last = now;
    const delta = paused ? 0 : dt * speed;
    goblin.update(delta);
    if (goblin.currentName === "walk") {
      scroll -= goblin.walkSpeed * delta; // ground moves toward -Z
      layPebbles();
    }
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    goblin,
    setSkeleton(v) {
      skeletonHelper.visible = v;
      // x-ray the bones by drawing them over the mesh
      (skeletonHelper.material as THREE.LineBasicMaterial).depthTest = false;
    },
    setTurntable(v) {
      controls.autoRotate = v;
      controls.autoRotateSpeed = 2.2;
    },
    setDark,
    setSpeed: (v) => (speed = v),
    setPaused: (v) => (paused = v),
    resetView,
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      goblin.dispose();
      room.dispose();
      envMap.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
