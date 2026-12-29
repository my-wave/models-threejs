import * as THREE from "three";
import { canvasTex } from "../bus/textures";
import { box, mesh } from "../bus/geo";

/** Procedural HDR sky + softbox environment used for image-based lighting. */
export function createEnvMap(renderer: THREE.WebGLRenderer, night: boolean) {
  const scene = new THREE.Scene();
  const sky = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      top: { value: new THREE.Color(night ? 0x02040c : 0x5d8fd0) },
      mid: { value: new THREE.Color(night ? 0x14203a : 0xe8eef5) },
      bot: { value: new THREE.Color(night ? 0x050505 : 0x55585c) },
    },
    vertexShader: `varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 p;
      void main(){ float h = normalize(p).y;
        vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.55)) : mix(mid*0.55, bot, pow(-h, 0.35));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), sky));
  const panel = (w: number, h: number, x: number, y: number, z: number, i: number, color = 0xffffff) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i), side: THREE.DoubleSide });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    scene.add(p);
  };
  const k = night ? 0.25 : 1;
  panel(30, 8, 0, 30, 6, 2.2 * k);
  panel(18, 5, 20, 12, 25, 3 * k);
  panel(14, 4, -28, 10, -18, 2.4 * k);
  panel(4, 14, 32, 8, -10, 2 * k);
  if (night) {
    panel(3, 3, -20, 8, 20, 4, 0xffb867);
    panel(3, 3, 18, 10, -24, 3, 0x86b4ff);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.02);
  pm.dispose();
  scene.traverse((o) => {
    const me = o as THREE.Mesh;
    if (me.isMesh) {
      me.geometry.dispose();
      (me.material as THREE.Material).dispose();
    }
  });
  return rt;
}

function noiseTex(base: number, spread: number, size = 512) {
  return canvasTex(size, size, (c) => {
    const img = c.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = base + (Math.random() - 0.5) * spread;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  });
}

export interface Street {
  group: THREE.Group;
  scroll: (dist: number) => void;
  setNight: (n: boolean) => void;
  /** Hide lamp posts that would stand between the camera and the bus. */
  cull: (cameraZ: number) => void;
}

export function createStreet(): Street {
  const g = new THREE.Group();
  const std = (color: number, roughness = 0.85, map?: THREE.Texture) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05, map: map ?? null });

  const asphaltMap = noiseTex(200, 80);
  asphaltMap.wrapS = asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(30, 8);
  const road = mesh(new THREE.PlaneGeometry(160, 13), std(0x55585d, 0.72, asphaltMap));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, 2.5);
  road.castShadow = false;
  g.add(road);

  // Road markings (scroll while driving)
  const marks = new THREE.Group();
  const paint = std(0xe9e9e4, 0.6);
  for (let x = -72; x <= 72; x += 6) marks.add(box(3, 0.006, 0.12, paint, x, 0.004, 3.4));
  g.add(marks);
  for (const z of [6.9, 7.15]) g.add(box(160, 0.006, 0.1, paint, 0, 0.004, z));
  g.add(box(160, 0.006, 0.12, std(0xd9a514), 0, 0.004, -1.75));

  // Kerb, pavement, lawn
  g.add(box(160, 0.18, 0.25, std(0x9a9a98), 0, 0.09, -3.25));
  const pave = noiseTex(215, 40, 256);
  pave.wrapS = pave.wrapT = THREE.RepeatWrapping;
  pave.repeat.set(60, 3);
  g.add(box(160, 0.14, 4.5, std(0x93908c, 0.9, pave), 0, 0.07, -5.6));
  g.add(box(160, 0.16, 9, std(0x56713a, 1), 0, 0.06, -12.35));
  g.add(box(160, 0.18, 0.25, std(0x9a9a98), 0, 0.09, 9.1));
  g.add(box(160, 0.14, 8, std(0x93908c, 0.9, pave), 0, 0.05, 13.2));

  // Procedural city blocks
  const windowMats: THREE.MeshStandardMaterial[] = [];
  const facade = (wall: string, cols: number, rows: number) => {
    const map = canvasTex(cols * 32, rows * 40, (c) => {
      c.fillStyle = wall;
      c.fillRect(0, 0, cols * 32, rows * 40);
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++) {
          c.fillStyle = `hsl(210, 18%, ${22 + Math.random() * 30}%)`;
          c.fillRect(i * 32 + 6, j * 40 + 8, 20, 26);
        }
    });
    const lit = canvasTex(cols * 32, rows * 40, (c) => {
      c.fillStyle = "#000";
      c.fillRect(0, 0, cols * 32, rows * 40);
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++)
          if (Math.random() < 0.28) {
            c.fillStyle = Math.random() < 0.7 ? "#ffcf87" : "#bcd8ff";
            c.fillRect(i * 32 + 6, j * 40 + 8, 20, 26);
          }
    });
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.7, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0 });
    windowMats.push(mat);
    return mat;
  };
  const walls = ["#c9c3b8", "#a8776a", "#d9d9d6", "#8d5a52", "#b9bec4", "#2d3036"];
  const blocks: [number, number, number, number][] = [
    [-52, -34, 12, 24],
    [-34, -28, 10, 15],
    [-13, -26, 20, 9],
    [10, -38, 9, 28],
    [24, -30, 12, 19],
    [43, -36, 10, 26],
    [-20, -52, 9, 30],
    [58, -24, 14, 11],
    [-44, 44, 16, 17],
    [-16, 52, 11, 27],
    [6, 46, 22, 10],
    [34, 54, 10, 24],
    [56, 40, 14, 15],
  ];
  blocks.forEach(([x, z, w, h], i) => {
    const mat = facade(walls[i % walls.length], Math.round(w * 0.9), Math.round(h / 1.4));
    const b = mesh(new THREE.BoxGeometry(w, h, 8), mat, false);
    b.position.set(x, h / 2, z);
    g.add(b);
    g.add(box(w + 0.3, 0.4, 8.3, std(0x4a4d52), x, h + 0.2, z));
  });

  // Street lamps
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd9a0, emissiveIntensity: 0 });
  const poleMat = std(0x777c82, 0.4);
  const lamps = new THREE.Group();
  g.add(lamps);
  for (let x = -40; x <= 40; x += 16) {
    const pole = mesh(new THREE.CylinderGeometry(0.06, 0.1, 6.5, 12), poleMat);
    pole.position.set(x + 7, 3.25, -7.4);
    lamps.add(pole);
    lamps.add(box(0.12, 0.1, 1.4, poleMat, x + 7, 6.5, -6.75));
    lamps.add(box(0.28, 0.08, 0.45, lampMat, x + 7, 6.43, -6.1, 0.03));
  }

  return {
    group: g,
    cull: (z) => (lamps.visible = z > -7),
    scroll: (d) => {
      marks.position.x = (((marks.position.x - d) % 6) - 6) % 6;
      asphaltMap.offset.x = (asphaltMap.offset.x + (d / 160) * 30) % 1;
    },
    setNight: (n) => {
      windowMats.forEach((w) => (w.emissiveIntensity = n ? 0.9 : 0));
      lampMat.emissiveIntensity = n ? 5 : 0;
    },
  };
}

export function createStudio() {
  const g = new THREE.Group();
  const floor = mesh(new THREE.CircleGeometry(30, 96), new THREE.MeshPhysicalMaterial({ color: 0x15171c, roughness: 0.78, metalness: 0, specularIntensity: 0.25 }), false);
  floor.receiveShadow = true;
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  g.add(floor);
  for (const [r, c] of [
    [8.2, 0x2f8cff],
    [12, 0x38404d],
  ]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.035, 128), new THREE.MeshBasicMaterial({ color: c }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    g.add(ring);
  }
  return g;
}

/** Engineering dimension lines verifying the real-world proportions. */
export function createDimensions() {
  const g = new THREE.Group();
  const lm = new THREE.LineBasicMaterial({ color: 0xffd34d, depthTest: false, transparent: true });
  const label = (text: string, p: THREE.Vector3) => {
    const map = canvasTex(512, 96, (c) => {
      c.fillStyle = "rgba(10,12,16,0.88)";
      c.beginPath();
      c.roundRect(4, 4, 504, 88, 20);
      c.fill();
      c.fillStyle = "#ffd34d";
      c.font = "600 46px Arial";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(text, 256, 50, 480);
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
    s.scale.set(1.9, 0.356, 1);
    s.position.copy(p);
    s.renderOrder = 11;
    g.add(s);
  };
  const dim = (a: THREE.Vector3, b: THREE.Vector3, tick: THREE.Vector3, text: string, off = new THREE.Vector3()) => {
    const pts = [a, b, a.clone().add(tick), a.clone().sub(tick), b.clone().add(tick), b.clone().sub(tick)];
    const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), lm);
    l.renderOrder = 10;
    g.add(l);
    label(text, a.clone().lerp(b, 0.5).add(off));
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  dim(V(-6.2, 3.9, 0), V(6.2, 3.9, 0), V(0, 0.15, 0), "Длина 12 400 мм", V(0, 0.25, 0));
  dim(V(-2.72, 0.08, 2.0), V(3.45, 0.08, 2.0), V(0, 0, 0.15), "База 6 170 мм", V(0, 0.1, 0.2));
  dim(V(6.9, 0, 1.275), V(6.9, 3.26, 1.275), V(0.12, 0, 0), "Высота 3 260 мм", V(0, 0.3, 0.6));
  dim(V(6.8, 3.55, -1.275), V(6.8, 3.55, 1.275), V(0, 0.12, 0), "Ширина 2 550 мм", V(0, 0.25, 0));
  dim(V(0.9, 0, 1.6), V(0.9, 0.34, 1.6), V(0.12, 0, 0), "Клиренс 340 мм", V(1.1, 0.05, 0));
  return g;
}
