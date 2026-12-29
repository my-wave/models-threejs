// src/scene/Court.ts — enclosed court: procedural PBR textures, lights and fixtures
import * as THREE from 'three';
import { ROOM } from '../physics/PhysicsWorld';
import { KEY_LIGHT_DIR } from '../shaders/Shaders';

const WIDTH = ROOM.halfWidth * 2;
const LENGTH = ROOM.back - ROOM.front;
const MID_Z = (ROOM.back + ROOM.front) / 2;

/** Canvas addressed in metres. */
function canvasTexture(w: number, h: number, ppm: number, draw: (g: CanvasRenderingContext2D) => void, color = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w * ppm;
  c.height = h * ppm;
  const g = c.getContext('2d')!;
  g.scale(ppm, ppm);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, size: number): void {
  for (let i = 0; i < count; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
    g.fillRect(Math.random() * w, Math.random() * h, size, size);
  }
}

function floorMaps(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const plank = 0.14;
  const boards: { x: number; y: number; len: number; tone: number }[] = [];
  for (let x = 0; x < WIDTH; x += plank) {
    for (let y = -Math.random() * 2; y < LENGTH; ) {
      const len = 1.1 + Math.random() * 1.6;
      boards.push({ x, y, len, tone: Math.random() });
      y += len;
    }
  }
  // canvas y=0 maps to the front wall
  const cz = (z: number) => z - ROOM.front;
  const cx = (x: number) => x + ROOM.halfWidth;

  const map = canvasTexture(WIDTH, LENGTH, 128, (g) => {
    for (const b of boards) {
      g.fillStyle = `hsl(${29 + b.tone * 6}, ${52 + b.tone * 10}%, ${42 + b.tone * 13}%)`;
      g.fillRect(b.x, b.y, plank, b.len);
      g.strokeStyle = 'rgba(90,45,12,0.16)';
      g.lineWidth = 0.004;
      for (let i = 0; i < 4; i++) {
        const x = b.x + 0.012 + Math.random() * (plank - 0.024);
        g.beginPath();
        g.moveTo(x, b.y);
        g.bezierCurveTo(x + 0.02, b.y + b.len * 0.3, x - 0.02, b.y + b.len * 0.7, x, b.y + b.len);
        g.stroke();
      }
      g.fillStyle = 'rgba(40,18,4,0.45)';
      g.fillRect(b.x, b.y, 0.004, b.len);
      g.fillRect(b.x, b.y, plank, 0.004);
    }
    // painted court
    g.fillStyle = 'rgba(28,92,104,0.55)';
    g.fillRect(cx(-2.45), cz(ROOM.front), 4.9, 5.8);
    g.strokeStyle = '#f4efe2';
    g.lineWidth = 0.07;
    g.strokeRect(cx(-5.5), cz(ROOM.front) + 0.05, 11, 14.5);
    g.strokeRect(cx(-2.45), cz(ROOM.front) + 0.05, 4.9, 5.8);
    const line = (x0: number, z0: number, x1: number, z1: number) => {
      g.beginPath();
      g.moveTo(cx(x0), cz(z0));
      g.lineTo(cx(x1), cz(z1));
      g.stroke();
    };
    line(-5.5, -1.2, 5.5, -1.2);
    line(0, -1.2, 0, 2.55);
    g.beginPath();
    g.arc(cx(0), cz(ROOM.front) + 5.85, 1.8, 0, Math.PI);
    g.stroke();
    g.beginPath();
    g.arc(cx(0), cz(ROOM.front) + 1.5, 6.4, 0.12, Math.PI - 0.12);
    g.stroke();
  });

  const roughnessMap = canvasTexture(WIDTH, LENGTH, 48, (g) => {
    for (const b of boards) {
      const v = Math.round(62 + b.tone * 42);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(b.x, b.y, plank, b.len);
    }
    speckle(g, WIDTH, LENGTH, 9000, 0.05);
  }, false);
  return { map, roughnessMap };
}

function wallTexture(w: number, front: boolean): THREE.CanvasTexture {
  const h = ROOM.height;
  return canvasTexture(w, h, 110, (g) => {
    g.fillStyle = front ? '#d8d0bf' : '#cfc7b8';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 16000, 0.025);
    // timber wainscot
    const top = h - 2.3;
    if (!front) {
      for (let x = 0; x < w; x += 0.3) {
        g.fillStyle = `hsl(28, 42%, ${34 + Math.random() * 8}%)`;
        g.fillRect(x, top, 0.3, 2.3);
        g.fillStyle = 'rgba(30,14,4,0.5)';
        g.fillRect(x, top, 0.012, 2.3);
      }
      g.fillStyle = '#23395b';
      g.fillRect(0, top - 0.14, w, 0.14);
    } else {
      g.fillStyle = '#23495c';
      g.fillRect(0, h - 0.55, w, 0.55);
      g.strokeStyle = '#b63d2c';
      g.lineWidth = 0.07;
      g.beginPath();
      g.moveTo(0, h - 1.05);
      g.lineTo(w, h - 1.05);
      g.stroke();
      // target rings
      [0.85, 0.57, 0.29].forEach((r, i) => {
        g.beginPath();
        g.arc(w / 2, h - 2.4, r, 0, Math.PI * 2);
        g.fillStyle = i % 2 ? '#e7e0d0' : '#c4503a';
        g.fill();
      });
      g.strokeStyle = '#23395b';
      g.lineWidth = 0.05;
      g.strokeRect(w / 2 - 2.2, h - 4, 4.4, 2.95);
      g.fillStyle = 'rgba(35,57,91,0.8)';
      g.font = 'italic 800 0.55px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('COURTSIDE', w / 2, h - 4.55);
    }
    // block joints
    g.strokeStyle = 'rgba(60,50,35,0.13)';
    g.lineWidth = 0.012;
    for (let y = front ? h - 0.55 : top - 0.14; y > 0; y -= 1.1) g.strokeRect(-1, y, w + 2, 0);
    for (let x = w / 2 - 6 * 2.4; x < w; x += 2.4) g.strokeRect(x, 0, 0, front ? h - 4.9 : top - 0.14);
  });
}

export function buildCourt(scene: THREE.Scene): void {
  scene.background = new THREE.Color(0x2a241e);
  scene.fog = new THREE.Fog(0x8a7a66, 9, 46);

  const plane = (w: number, h: number, mat: THREE.Material, pos: [number, number, number], rx = 0, ry = 0) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.rotation.set(rx, ry, 0);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const std = (params: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(params);
  const wall = (w: number, front = false) => std({ map: wallTexture(w, front), roughness: 0.88 });
  const h = ROOM.height;

  const floor = floorMaps();
  plane(WIDTH, LENGTH, std({ ...floor, roughness: 0.95, metalness: 0 }), [0, 0, MID_Z], -Math.PI / 2);
  plane(WIDTH, h, wall(WIDTH, true), [0, h / 2, ROOM.front]);
  plane(WIDTH, h, wall(WIDTH), [0, h / 2, ROOM.back], 0, Math.PI);
  plane(LENGTH, h, wall(LENGTH), [-ROOM.halfWidth, h / 2, MID_Z], 0, Math.PI / 2);
  plane(LENGTH, h, wall(LENGTH), [ROOM.halfWidth, h / 2, MID_Z], 0, -Math.PI / 2);
  plane(WIDTH, LENGTH, std({ color: 0x8d877c, roughness: 1, emissive: 0x1d1a16 }), [0, h, MID_Z], Math.PI / 2);

  const box = (w: number, hh: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
  };
  const beam = std({ color: 0x3b332c, roughness: 0.7, metalness: 0.3 });
  const lamp = std({ color: 0xffffff, emissive: 0xfff0d2, emissiveIntensity: 2.4 });
  for (let z = ROOM.front + 2; z < ROOM.back; z += 3.6) {
    box(WIDTH, 0.28, 0.18, beam, 0, h - 0.14, z);
    for (const x of [-3.5, 0, 3.5]) box(1.5, 0.06, 0.4, lamp, x, h - 0.04, z + 1.6);
  }
  const trim = std({ color: 0x2a2019, roughness: 0.6 });
  box(WIDTH, 0.12, 0.04, trim, 0, 0.06, ROOM.front + 0.02);
  box(0.04, 0.12, LENGTH, trim, -ROOM.halfWidth + 0.02, 0.06, MID_Z);
  box(0.04, 0.12, LENGTH, trim, ROOM.halfWidth - 0.02, 0.06, MID_Z);

  // high side windows as glowing panels
  const glass = std({ color: 0x222222, emissive: 0xbcd8ff, emissiveIntensity: 0.9 });
  for (let z = ROOM.front + 2.5; z < ROOM.back - 1; z += 3.4) {
    for (const s of [-1, 1]) {
      box(0.05, 1.3, 2, glass, s * (ROOM.halfWidth - 0.01), 4.7, z);
      box(0.09, 1.3, 0.07, beam, s * (ROOM.halfWidth - 0.02), 4.7, z);
      box(0.09, 0.07, 2.1, beam, s * (ROOM.halfWidth - 0.02), 4.02, z);
      box(0.09, 0.07, 2.1, beam, s * (ROOM.halfWidth - 0.02), 5.38, z);
    }
  }

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x7a5a3c, 1.0));

  const key = new THREE.DirectionalLight(0xffdfb4, 1.9);
  key.target.position.set(0, 0, MID_Z);
  key.position.copy(KEY_LIGHT_DIR).multiplyScalar(18).add(key.target.position);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key, key.target);

  const bounce = new THREE.PointLight(0xffc98a, 14, 14, 2);
  bounce.position.set(0, 4.5, ROOM.front + 2.5);
  scene.add(bounce);
}
