import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GoblinCharacter } from '../goblin/GoblinCharacter';

export type Stage = ReturnType<typeof createStage>;

export function createStage(host: HTMLDivElement, onHit: (part: string) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.touchAction = 'none';

  const scene = new THREE.Scene();
  const BG = 0xe9e8e6;
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 9, 18);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 1.5;
  controls.maxDistance = 10;
  controls.maxPolarAngle = Math.PI * 0.52;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfc6ba, 2.0));
  const key = new THREE.DirectionalLight(0xfff3e4, 1.9);
  key.position.set(2.2, 4.2, 2.8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 10 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xdfe9ff, 1.1);
  rim.position.set(-3, 2.5, -2.5);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({ color: 0xf1f0ee, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const goblin = new GoblinCharacter();
  scene.add(goblin.mesh);

  const skeleton = new THREE.SkeletonHelper(goblin.mesh);
  (skeleton.material as THREE.LineBasicMaterial).color.set(0xffffff);
  skeleton.visible = false;
  scene.add(skeleton);

  let speed = 1;
  let paused = false;
  let turntable = false;

  // frame the character, keeping clear of the control panel
  let userMoved = false;
  const resetView = () => {
    const { clientWidth: w, clientHeight: h } = host;
    const narrow = w < 768;
    const dist = Math.max(5.2, narrow ? 4.3 / Math.max(0.5, w / h) : 5.2);
    controls.target.set(0, 0.92, 0);
    camera.position.set(dist * 0.36, 0.92 + dist * 0.16, dist * 0.92);
    controls.update();
    userMoved = false;
  };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    if (w >= 768) camera.setViewOffset(w, h, 150, 0, w, h);
    else camera.setViewOffset(w, h, 0, h * 0.14, w, h);
    camera.updateProjectionMatrix();
    if (!userMoved) resetView();
  };
  controls.addEventListener('start', () => (userMoved = true));
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // click the model to hit that body part
  const ray = new THREE.Raycaster();
  let down: [number, number] | null = null;
  const onDown = (e: PointerEvent) => (down = [e.clientX, e.clientY]);
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
      camera,
    );
    const hit = ray.intersectObject(goblin.mesh, true).find((i) => i.object.userData.part);
    if (hit && goblin.playHitReaction(hit.object.userData.part)) onHit(hit.object.userData.part);
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((ms) => {
    timer.update(ms);
    const dt = Math.min(timer.getDelta(), 0.05);
    if (!paused) goblin.update(dt * speed);
    if (turntable) goblin.mesh.rotation.y += dt * 0.5;
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    goblin,
    resetView,
    setSpeed: (v: number) => (speed = v),
    setPaused: (v: boolean) => (paused = v),
    setTurntable: (v: boolean) => {
      turntable = v;
      if (!v) goblin.mesh.rotation.y = 0;
    },
    setSkeleton: (v: boolean) => {
      skeleton.visible = v;
      // fade the clay so the pivots are readable
      goblin.mesh.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const m = o.material as THREE.Material;
          m.transparent = v;
          m.opacity = v ? 0.45 : 1;
          m.needsUpdate = true;
        }
      });
      (skeleton.material as THREE.LineBasicMaterial).color.set(0xffffff);
    },
    setWireframe: (v: boolean) =>
      goblin.mesh.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.material as THREE.MeshStandardMaterial).wireframe = v;
      }),
    stats: () => ({ tris: renderer.info.render.triangles, calls: renderer.info.render.calls }),
    dispose: () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      goblin.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
