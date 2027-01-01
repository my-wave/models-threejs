/** The test range: lights, floor, walls, crates, targets, bullet marks. */
import * as THREE from "three";
import { CRATES, ROOM, TARGETS } from "./layout";
import type { Surface } from "../physics/casings";

function canvasTex(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void, repeat?: [number, number]) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  draw(cv.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

function speckle(c: CanvasRenderingContext2D, s: number, n: number, light: number, r = 2) {
  for (let i = 0; i < n; i++) {
    const v = Math.random() > 0.5 ? 255 : 0;
    c.fillStyle = `rgba(${v},${v},${v},${Math.random() * light})`;
    c.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * r, 1 + Math.random() * r);
  }
}

const brick = (rep: [number, number]) =>
  canvasTex(512, (c, s) => {
    c.fillStyle = "#3b332e";
    c.fillRect(0, 0, s, s);
    for (let row = 0; row < 16; row++)
      for (let i = -1; i < 8; i++) {
        const l = 22 + Math.random() * 12;
        c.fillStyle = `hsl(${12 + Math.random() * 10},${28 + Math.random() * 12}%,${l}%)`;
        c.fillRect(i * 64 + (row % 2) * 32 + 2, row * 32 + 2, 60, 28);
      }
    speckle(c, s, 5000, 0.12);
  }, rep);

const planks = () =>
  canvasTex(512, (c, s) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = `hsl(28,${25 + Math.random() * 10}%,${22 + Math.random() * 9}%)`;
      c.fillRect(i * 64, 0, 64, s);
      c.fillStyle = "#1a120b";
      c.fillRect(i * 64, 0, 3, s);
      c.fillRect(i * 64, Math.random() * s, 64, 3);
    }
    for (let i = 0; i < 500; i++) {
      c.fillStyle = "rgba(20,10,4,0.25)";
      c.fillRect(Math.random() * s, Math.random() * s, 1, 10 + Math.random() * 60);
    }
    speckle(c, s, 2000, 0.1);
  }, [6, 3]);

const dirt = () =>
  canvasTex(512, (c, s) => {
    c.fillStyle = "#514a40";
    c.fillRect(0, 0, s, s);
    speckle(c, s, 16000, 0.18, 3);
    for (let i = 0; i < 90; i++) {
      c.fillStyle = `rgba(215,220,228,${Math.random() * 0.1})`; // trampled frost
      c.beginPath();
      c.ellipse(Math.random() * s, Math.random() * s, 5 + Math.random() * 28, 4 + Math.random() * 15, Math.random() * 3, 0, 7);
      c.fill();
    }
  }, [5, 22]);

const bullseye = (distance: number) =>
  canvasTex(512, (c) => {
    c.fillStyle = "#d9cfb4";
    c.fillRect(0, 0, 512, 512);
    speckle(c, 512, 3000, 0.08);
    for (let i = 5; i >= 1; i--) {
      c.beginPath();
      c.arc(256, 256, i * 46, 0, 7);
      c.fillStyle = i <= 2 ? "#151311" : "#d9cfb4";
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = i <= 2 ? "#d9cfb4" : "#151311";
      c.stroke();
    }
    c.fillStyle = "#b0261c";
    c.beginPath();
    c.arc(256, 256, 14, 0, 7);
    c.fill();
    c.fillStyle = "#151311";
    c.font = "bold 44px Georgia";
    c.fillText(`${distance} m`, 18, 496);
  });

export type HitInfo = { surface: Surface; target?: number; x?: number; y?: number };

export function buildScene(renderer: THREE.WebGLRenderer, env: THREE.Texture) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9aa7b4);
  scene.fog = new THREE.Fog(0x9aa7b4, 40, 130);
  scene.environment = env;
  scene.environmentIntensity = 0.5;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene.add(new THREE.HemisphereLight(0xcfdcec, 0x4a3c30, 1.1));
  const sun = new THREE.DirectionalLight(0xffdfb8, 2.1);
  sun.position.set(5, 11, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -6;
  sun.shadow.camera.right = sun.shadow.camera.top = 6;
  sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.004;
  scene.add(sun, sun.target);
  const muzzleLight = new THREE.PointLight(0xffa54a, 0, 22, 2);
  scene.add(muzzleLight);

  const solid: THREE.Object3D[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, surface: Surface) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    m.userData.surface = surface;
    scene.add(m);
    solid.push(m);
    return m;
  };
  const std = (map: THREE.Texture, roughness = 0.95) => new THREE.MeshStandardMaterial({ map, roughness });
  const W = ROOM.halfWidth * 2;
  const L = ROOM.back - ROOM.far;
  const midZ = (ROOM.back + ROOM.far) / 2;

  box(W, 1, ROOM.back + 1, 0, -0.5, (ROOM.back - 1) / 2, std(planks(), 0.75), "wood");
  box(W, 1, -1 - ROOM.far, 0, -0.5, (ROOM.far - 1) / 2, std(dirt()), "dirt");
  const side = std(brick([24, 2]));
  const end = std(brick([6, 2]));
  box(1, 4, L, -ROOM.halfWidth - 0.5, 2, midZ, side, "stone");
  box(1, 4, L, ROOM.halfWidth + 0.5, 2, midZ, side, "stone");
  box(W + 2, 4, 1, 0, 2, ROOM.back + 0.5, end, "stone");
  box(W + 2, 4, 1, 0, 2, ROOM.far - 0.5, end, "stone");

  const wood = std(planks(), 0.8);
  for (const c of CRATES) box(c.s, c.s, c.s, c.x, c.s / 2, c.z, wood, "wood").castShadow = true;

  const post = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.9 });
  TARGETS.forEach((t) => {
    const face = std(bullseye(t.distance), 0.9);
    const board = box(t.size, t.size, 0.05, t.x, 1.65, -t.distance - 0.025, post, "wood");
    (board as THREE.Mesh).material = [post, post, post, post, face, post];
    board.userData.target = t.distance;
    board.userData.centre = new THREE.Vector2(t.x, 1.65);
    board.castShadow = true;
    box(0.08, 1.65 - t.size / 2, 0.08, t.x, (1.65 - t.size / 2) / 2, -t.distance - 0.07, post, "wood").castShadow = true;
  });

  /* bullet holes */
  const holeTex = canvasTex(64, (c) => {
    const g = c.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.45, "rgba(12,8,5,0.95)");
    g.addColorStop(0.65, "rgba(150,130,100,0.6)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const holeMat = new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const holes: THREE.Mesh[] = [];
  const addHole = (p: THREE.Vector3, n: THREE.Vector3) => {
    const h = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.045), holeMat);
    h.position.copy(p).addScaledVector(n, 0.002);
    h.lookAt(p.clone().add(n));
    scene.add(h);
    holes.push(h);
    if (holes.length > 80) {
      const old = holes.shift()!;
      scene.remove(old);
      old.geometry.dispose();
    }
  };

  const ray = new THREE.Raycaster();
  const shoot = (origin: THREE.Vector3, dir: THREE.Vector3, range: number) => {
    ray.set(origin, dir);
    ray.far = range;
    scene.updateMatrixWorld();
    const hit = ray.intersectObjects(solid, false)[0];
    if (!hit) return null;
    const normal = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld);
    const u = hit.object.userData;
    const info: HitInfo = { surface: u.surface };
    if (u.target && normal.z > 0.5) {
      info.target = u.target;
      info.x = hit.point.x - u.centre.x;
      info.y = hit.point.y - u.centre.y;
    }
    addHole(hit.point, normal);
    return { point: hit.point, normal, info };
  };

  return { scene, sun, muzzleLight, shoot };
}
