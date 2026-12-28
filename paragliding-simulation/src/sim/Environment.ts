/** Procedural alpine world: sky, terrain, forest, clouds, thermal markers. */
import * as THREE from "three";
import type { Atmosphere, Thermal } from "./ParagliderPhysics";

const { clamp, lerp, smoothstep } = THREE.MathUtils;

export const SUN_DIRECTION = new THREE.Vector3(0.45, 0.68, 0.38).normalize();
export const LANDING_ZONE = new THREE.Vector2(120, -620);

export const THERMALS: Thermal[] = [
  { x: 130, z: -40, radius: 110, strength: 3.6, top: 1300 },
  { x: -650, z: -700, radius: 140, strength: 4.2, top: 1450 },
  { x: 820, z: -1250, radius: 130, strength: 4.6, top: 1500 },
  { x: -300, z: -2200, radius: 160, strength: 3.8, top: 1400 },
  { x: 900, z: 400, radius: 120, strength: 3.2, top: 1250 },
  { x: -1100, z: 700, radius: 150, strength: 4.0, top: 1450 },
];

const TERRAIN_SIZE = 14000;
const SEGMENTS = 240;
const SKY_HORIZON = 0xbdd6ea;

function hash(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function noise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  return lerp(
    lerp(hash(xi, zi), hash(xi + 1, zi), u),
    lerp(hash(xi, zi + 1), hash(xi + 1, zi + 1), u),
    v,
  );
}

function fbm(x: number, z: number): number {
  let value = 0;
  let amp = 0.5;
  for (let i = 0; i < 5; i++) {
    value += amp * noise(x, z);
    x = x * 2.03 + 11.7;
    z = z * 2.03 + 5.3;
    amp *= 0.5;
  }
  return value;
}

function rawHeight(x: number, z: number): number {
  const meander = Math.sin(z * 0.0011) * 280;
  const flank = smoothstep(Math.abs(x - meander), 450, 2600);
  const ridge = 1 - Math.abs(fbm(x * 0.0009, z * 0.0009) * 2 - 1);
  const hills = fbm(x * 0.0026 + 7, z * 0.0026) * 70;
  let h = hills + flank * (ridge * ridge * 620 + fbm(x * 0.004, z * 0.004) * 150);
  const toZone = Math.hypot(x - LANDING_ZONE.x, z - LANDING_ZONE.y);
  h = lerp(32, h, smoothstep(toZone, 130, 360));
  return h;
}

export class Environment {
  readonly group = new THREE.Group();
  private readonly heights = new Float32Array((SEGMENTS + 1) * (SEGMENTS + 1));
  private readonly sky: THREE.Mesh;
  private readonly motes: { points: THREE.Points; thermal: Thermal; seeds: Float32Array }[] = [];
  private readonly birds: { mesh: THREE.LineSegments; thermal: Thermal; phase: number }[] = [];
  private readonly windsock = new THREE.Group();

  constructor(private readonly scene: THREE.Scene) {
    scene.fog = new THREE.FogExp2(SKY_HORIZON, 0.00016);
    scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x5c5340, 1.35));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
    sun.position.copy(SUN_DIRECTION);
    scene.add(sun);

    for (let i = 0; i <= SEGMENTS; i++) {
      for (let j = 0; j <= SEGMENTS; j++) {
        this.heights[j * (SEGMENTS + 1) + i] = rawHeight(this.gridCoord(i), this.gridCoord(j));
      }
    }

    this.sky = this.createSky();
    this.group.add(this.sky);
    this.createTerrain();
    this.createForest();
    this.createClouds();
    this.createLandingZone();
    scene.add(this.group);
  }

  private gridCoord(i: number): number {
    return (i / SEGMENTS - 0.5) * TERRAIN_SIZE;
  }

  /** Height of the rendered terrain (triangle-exact interpolation). */
  readonly heightAt = (x: number, z: number): number => {
    const step = TERRAIN_SIZE / SEGMENTS;
    const gx = clamp((x + TERRAIN_SIZE / 2) / step, 0, SEGMENTS - 1e-4);
    const gz = clamp((z + TERRAIN_SIZE / 2) / step, 0, SEGMENTS - 1e-4);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const row = SEGMENTS + 1;
    const h00 = this.heights[j * row + i];
    const h10 = this.heights[j * row + i + 1];
    const h01 = this.heights[(j + 1) * row + i];
    const h11 = this.heights[(j + 1) * row + i + 1];
    return fx + fz <= 1
      ? h00 + (h10 - h00) * fx + (h01 - h00) * fz
      : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  };

  private createSky(): THREE.Mesh {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        sunDirection: { value: SUN_DIRECTION },
        horizon: { value: new THREE.Color(SKY_HORIZON) },
        zenith: { value: new THREE.Color(0x1f5fb8) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 sunDirection;
        uniform vec3 horizon;
        uniform vec3 zenith;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = mix(horizon, zenith, pow(clamp(d.y, 0.0, 1.0), 0.55));
          float s = max(dot(d, sunDirection), 0.0);
          col += vec3(1.0, 0.85, 0.6) * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.18);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(15000, 32, 20), material);
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    return sky;
  }

  private createTerrain(): void {
    const plane = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, SEGMENTS, SEGMENTS);
    plane.rotateX(-Math.PI / 2);
    const pos = plane.getAttribute("position") as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) pos.setY(v, this.heights[v]);
    const geometry = plane.toNonIndexed();
    plane.dispose();

    const p = geometry.getAttribute("position") as THREE.BufferAttribute;
    const colors = new Float32Array(p.count * 3);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const color = new THREE.Color();
    const fields = [0x6f9a3c, 0x8fae47, 0xb9a852, 0x557f34, 0x7a9440, 0x9a7b4a];

    for (let v = 0; v < p.count; v += 3) {
      a.fromBufferAttribute(p, v);
      b.fromBufferAttribute(p, v + 1);
      c.fromBufferAttribute(p, v + 2);
      const cx = (a.x + b.x + c.x) / 3;
      const cy = (a.y + b.y + c.y) / 3;
      const cz = (a.z + b.z + c.z) / 3;
      const slope = 1 - b.sub(a).cross(c.sub(a)).normalize().y;

      if (cy < 95 && slope < 0.04) {
        const patch = hash(Math.floor((cx + cz * 0.3) / 140), Math.floor((cz - cx * 0.3) / 190));
        color.setHex(fields[Math.floor(patch * fields.length)]);
      } else if (cy > 540 + fbm(cx * 0.01, cz * 0.01) * 120 && slope < 0.3) {
        color.setHex(0xeef3f8);
      } else if (slope > 0.2 || cy > 430) {
        color.setHex(0x7d776f);
      } else {
        color.setHex(fbm(cx * 0.006, cz * 0.006) > 0.5 ? 0x3d6330 : 0x66863a);
      }
      color.multiplyScalar(0.9 + hash(cx, cz) * 0.2);
      for (let k = 0; k < 3; k++) color.toArray(colors, (v + k) * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    this.group.add(
      new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true })),
    );

    // river along the valley floor
    const river: number[] = [];
    const index: number[] = [];
    let n = 0;
    for (let z = -6500; z <= 6500; z += 40) {
      const x = Math.sin(z * 0.0011) * 280 - 170 + Math.sin(z * 0.006) * 40;
      for (const dx of [-11, 11]) river.push(x + dx, this.heightAt(x, z) + 1.6, z);
      if (n > 0) {
        const i = n * 2;
        index.push(i - 2, i, i - 1, i - 1, i, i + 1);
      }
      n++;
    }
    const water = new THREE.BufferGeometry();
    water.setAttribute("position", new THREE.Float32BufferAttribute(river, 3));
    water.setIndex(index);
    water.computeVertexNormals();
    this.group.add(
      new THREE.Mesh(
        water,
        new THREE.MeshPhongMaterial({ color: 0x2f7590, shininess: 90, side: THREE.DoubleSide }),
      ),
    );
  }

  private createForest(): void {
    const count = 9000;
    const geometry = new THREE.ConeGeometry(4.5, 14, 6);
    geometry.translate(0, 7, 0);
    const trees = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      count,
    );
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    for (let k = 0; k < count * 8 && placed < count; k++) {
      const x = (hash(k, 1.3) - 0.5) * 6000;
      const z = (hash(k, 9.1) - 0.5) * 7000 - 500;
      const y = this.heightAt(x, z);
      if (y > 440 || fbm(x * 0.0045 + 3, z * 0.0045) < 0.5) continue;
      if (Math.hypot(x - LANDING_ZONE.x, z - LANDING_ZONE.y) < 200) continue;
      dummy.position.set(x, y - 1, z);
      dummy.scale.setScalar(0.6 + hash(k, 4.4) * 0.8);
      dummy.updateMatrix();
      trees.setMatrixAt(placed, dummy.matrix);
      trees.setColorAt(placed, color.setHSL(0.3 + hash(k, 2) * 0.05, 0.42, 0.14 + hash(k, 3) * 0.09));
      placed++;
    }
    trees.count = placed;
    trees.frustumCulled = false;
    this.group.add(trees);

    // village houses give a sense of scale near the landing field
    const walls = new THREE.BoxGeometry(10, 7, 14).translate(0, 3.5, 0);
    const roof = new THREE.ConeGeometry(10, 5, 4).rotateY(Math.PI / 4).scale(0.9, 1, 1.15).translate(0, 9.5, 0);
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xe8dfcb });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0xa4432f });
    for (let k = 0; k < 60; k++) {
      const x = 330 + hash(k, 21) * 320;
      const z = -900 + hash(k, 22) * 420;
      const house = new THREE.Group();
      house.add(new THREE.Mesh(walls, wallMat), new THREE.Mesh(roof, roofMat));
      house.position.set(x, this.heightAt(x, z), z);
      house.rotation.y = hash(k, 23) * Math.PI;
      this.group.add(house);
    }
  }

  private createClouds(): void {
    const puff = new THREE.IcosahedronGeometry(1, 2);
    const material = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0xaab4c2,
      transparent: true,
      opacity: 0.9,
    });
    const makeCloud = (x: number, y: number, z: number, size: number, seed: number) => {
      const cloud = new THREE.InstancedMesh(puff, material, 16);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < 16; i++) {
        const r = hash(seed, i) * size;
        const a = hash(i, seed + 3) * Math.PI * 2;
        const s = size * (0.25 + hash(seed + 7, i) * 0.3) * (1 - (r / size) * 0.4);
        dummy.position.set(Math.cos(a) * r, s * 0.25, Math.sin(a) * r);
        dummy.scale.set(s, s * 0.6, s);
        dummy.updateMatrix();
        cloud.setMatrixAt(i, dummy.matrix);
      }
      cloud.position.set(x, y, z);
      cloud.computeBoundingSphere();
      this.group.add(cloud);
    };

    THERMALS.forEach((t, k) => {
      makeCloud(t.x + 100, t.top + 130, t.z + 100, t.radius * 0.95, k + 1);

      const n = 140;
      const seeds = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) seeds[i] = hash(i, k + 40);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const points = new THREE.Points(
        geometry,
        new THREE.PointsMaterial({
          color: 0xfff6d8,
          size: 1.1,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        }),
      );
      points.frustumCulled = false;
      this.group.add(points);
      this.motes.push({ points, thermal: t, seeds });

      const wing = new THREE.BufferGeometry();
      wing.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          [-1.6, 0.3, 0.4, -0.7, 0.1, -0.2, -0.7, 0.1, -0.2, 0, 0, 0, 0, 0, 0, 0.7, 0.1, -0.2, 0.7, 0.1, -0.2, 1.6, 0.3, 0.4],
          3,
        ),
      );
      for (let b = 0; b < 3; b++) {
        const mesh = new THREE.LineSegments(wing, new THREE.LineBasicMaterial({ color: 0x14161a }));
        mesh.frustumCulled = false;
        this.group.add(mesh);
        this.birds.push({ mesh, thermal: t, phase: b * 2.1 + k });
      }
    });

    for (let i = 0; i < 26; i++) {
      makeCloud(
        (hash(i, 50) - 0.5) * 11000,
        1500 + hash(i, 51) * 250,
        (hash(i, 52) - 0.5) * 11000,
        90 + hash(i, 53) * 160,
        i + 60,
      );
    }
  }

  private createLandingZone(): void {
    const { x, y: z } = LANDING_ZONE;
    const y = this.heightAt(x, z) + 0.6;
    [30, 20, 10].forEach((r, i) => {
      const ring = new THREE.Mesh(
        new THREE.CircleGeometry(r, 48),
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffffff : 0xe8432e }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, y + i * 0.15, z);
      this.group.add(ring);
    });
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.25, 12),
      new THREE.MeshLambertMaterial({ color: 0xdddddd }),
    );
    pole.position.set(x + 38, y + 6, z);
    const sock = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 1.3, 7, 12, 1, true).rotateZ(-Math.PI / 2).translate(3.5, 0, 0),
      new THREE.MeshLambertMaterial({ color: 0xff7a1a, side: THREE.DoubleSide }),
    );
    this.windsock.add(sock);
    this.windsock.position.set(x + 38, y + 12, z);
    this.group.add(pole, this.windsock);
  }

  update(time: number, cameraPosition: THREE.Vector3, atmosphere: Atmosphere): void {
    this.sky.position.copy(cameraPosition);
    const wind = atmosphere.wind;
    this.windsock.rotation.y = Math.atan2(-wind.z, wind.x) + Math.sin(time * 2.3) * 0.12;

    for (const { points, thermal, seeds } of this.motes) {
      const attr = points.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const span = thermal.top - 150;
        const y = 100 + ((seeds[i * 3] * span + time * thermal.strength) % span);
        const c = atmosphere.thermalCenter(thermal, y);
        const r = seeds[i * 3 + 1] * thermal.radius;
        const a = seeds[i * 3 + 2] * Math.PI * 2 + time * 0.12;
        attr.setXYZ(i, c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r);
      }
      attr.needsUpdate = true;
    }

    for (const { mesh, thermal, phase } of this.birds) {
      const y = 620 + Math.sin(time * 0.07 + phase) * 160 + phase * 14;
      const c = atmosphere.thermalCenter(thermal, y);
      const a = time * 0.22 + phase;
      const r = thermal.radius * 0.55;
      mesh.position.set(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r);
      mesh.rotation.set(0, -a + Math.PI, -0.3);
      mesh.scale.set(1.3, 1 + Math.sin(time * 3 + phase * 5) * 1.4, 1.3);
    }
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
