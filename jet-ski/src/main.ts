// src/main.ts
import * as THREE from 'three';
import { InputController } from './input/InputController';
import { Jetski } from './Jetski';
import { SKY_FRAGMENT, SKY_VERTEX } from './shaders';
import { WaterSurface } from './water/WaterSurface';

const container = document.getElementById('app') ?? document.body;
const hud = document.getElementById('hud');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 3000);
const sunDirection = new THREE.Vector3(0.5, 0.55, 0.35).normalize();

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(1500, 48, 24),
  new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms: { uSunDir: { value: sunDirection } },
    side: THREE.BackSide,
    depthWrite: false,
  }),
);
sky.renderOrder = -1;
scene.add(sky);

// Lights serve the scenery only; the craft and rider use their own shaders.
const hemisphere = new THREE.HemisphereLight(0xbfd8ff, 0x123040, 1.4);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
sun.position.copy(sunDirection).multiplyScalar(100);
scene.add(hemisphere, sun);

const water = new WaterSurface(sunDirection);
scene.add(water.mesh);

// Slalom buoys give a sense of speed and a course to carve.
const buoyGeometry = new THREE.ConeGeometry(0.45, 1.3, 20);
const ringGeometry = new THREE.TorusGeometry(0.45, 0.16, 10, 24);
const orange = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.45 });
const yellow = new THREE.MeshStandardMaterial({ color: 0xffd21f, roughness: 0.45 });
const buoys = Array.from({ length: 24 }, (_, i) => {
  const buoy = new THREE.Group();
  const material = i % 2 ? orange : yellow;
  const cone = new THREE.Mesh(buoyGeometry, material);
  cone.position.y = 0.65;
  const ring = new THREE.Mesh(ringGeometry, material);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  buoy.add(cone, ring);
  buoy.position.set((i % 2 ? 9 : -9) + Math.sin(i * 1.7) * 3, 0, -25 - i * 24);
  scene.add(buoy);
  return buoy;
});

const jetski = new Jetski(scene, { water, sunDirection });
jetski.attachCamera(camera);
const input = new InputController(renderer.domElement);
const normal = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);

const onResize = (): void => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
};
window.addEventListener('resize', onResize);

let last = performance.now();
let time = 0;
let hudTimer = 0;
let frame = 0;

const animate = (now: number): void => {
  frame = requestAnimationFrame(animate);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (dt <= 0) return;
  time += dt;
  jetski.update(dt, input.sample(dt));
  for (const buoy of buoys) {
    const { x, z } = buoy.position;
    buoy.position.y = water.getHeight(x, z, time);
    buoy.quaternion.setFromUnitVectors(up, water.getNormal(x, z, time, normal));
  }
  sky.position.copy(camera.position);
  renderer.render(scene, camera);

  hudTimer -= dt;
  if (hud && hudTimer <= 0) {
    hudTimer = 0.1;
    const s = jetski.state;
    const t = s.telemetry;
    const status = s.airborne ? 'AIRBORNE' : s.reverseBucket > 0.5 ? 'REVERSE' : s.riderSeated < 0.5 ? 'STANDING' : 'SEATED';
    hud.textContent =
      `${t.speedKmh.toFixed(0).padStart(3)} km/h   ${Math.round(t.rpm / 100) * 100} rpm   ` +
      `${status}   ${jetski.getCameraMode() === 'pov' ? 'POV' : 'CHASE'}`;
  }
};
frame = requestAnimationFrame(animate);

window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  cancelAnimationFrame(frame);
  window.removeEventListener('resize', onResize);
  input.dispose();
  jetski.dispose();
  water.dispose();
  [buoyGeometry, ringGeometry, orange, yellow, sky.geometry, sky.material].forEach((r) => r.dispose());
  renderer.dispose();
});
