import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GoblinArcher } from "../goblin/GoblinArcher.js";

type Arrow = { obj: THREE.Group; vel: THREE.Vector3; life: number; stuck: boolean };

export function createViewer(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.38;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  camera.position.set(1.45, 1.85, 4.6);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.95, 0);
  controls.enableDamping = true;
  controls.minDistance = 1.2;
  controls.maxDistance = 11;
  controls.maxPolarAngle = Math.PI * 0.53;

  scene.add(new THREE.HemisphereLight("#fff6e8", "#8d7a62", 0.75));
  const key = new THREE.DirectionalLight("#fff0da", 2.5);
  key.position.set(2.5, 4.5, 3.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight("#cfe0ff", 1.3);
  rim.position.set(-3, 2.5, -3);
  scene.add(rim);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.28, 1.295, 90),
    new THREE.MeshBasicMaterial({ color: "#9c8a6c", transparent: true, opacity: 0.35 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.002;
  scene.add(ring);

  const goblin = new GoblinArcher();
  scene.add(goblin.root);
  const skeleton = new THREE.SkeletonHelper(goblin.root);
  skeleton.visible = false;
  scene.add(skeleton);

  const arrows: Arrow[] = [];
  goblin.onArrowRelease = (position, direction) => {
    const obj = goblin.createArrow();
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    // createArrow() has its origin at the nock; the callback gives a point mid-shaft
    obj.position.copy(position).addScaledVector(direction, -0.45);
    scene.add(obj);
    arrows.push({ obj, vel: direction.clone().multiplyScalar(11), life: 0, stuck: false });
  };

  let speed = 1;
  const focus = new THREE.Vector3();
  const timer = new THREE.Timer();
  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // keep the whole character in frame on narrow screens
    camera.fov = w / h < 0.9 ? Math.min(58, 32 / Math.max(0.5, w / h)) : 32;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  const step = (dt: number) => {
    goblin.update(dt);
    for (let i = arrows.length - 1; i >= 0; i--) {
      const a = arrows[i];
      a.life += dt;
      if (!a.stuck) {
        a.vel.y -= 4 * dt;
        a.obj.position.addScaledVector(a.vel, dt);
        const dir = a.vel.clone().normalize();
        a.obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        if (a.obj.position.y + dir.y * 0.88 <= 0) a.stuck = true;
      }
      if (a.life > 6) {
        scene.remove(a.obj);
        a.obj.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
        arrows.splice(i, 1);
      }
    }
  };

  renderer.setAnimationLoop(() => {
    timer.update();
    step(Math.min(timer.getDelta(), 0.05) * speed);
    // drift the camera along when the goblin is knocked back
    goblin.joints.pelvis.getWorldPosition(focus);
    const shift = (focus.z - controls.target.z) * 0.06;
    controls.target.z += shift;
    camera.position.z += shift;
    controls.update();
    renderer.render(scene, camera);
  });

  const views: Record<string, [number, number, number]> = {
    hero: [1.45, 1.85, 4.6],
    front: [0, 1.3, 4.6],
    side: [-4.8, 1.4, 0.2],
    back: [-1.4, 2.1, -4.4],
    face: [0.45, 1.7, 2.7],
  };

  return {
    goblin,
    setSpeed: (v: number) => (speed = v),
    setSkeleton: (v: boolean) => (skeleton.visible = v),
    setView(name: string) {
      camera.position.set(...views[name]);
      goblin.joints.pelvis.getWorldPosition(focus);
      camera.position.z += focus.z;
      controls.target.set(0, name === "face" ? 1.45 : 0.95, focus.z);
      controls.update();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      goblin.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export type Viewer = ReturnType<typeof createViewer>;
