/** World-space black-powder smoke, impact dust and muzzle flash. */
import * as THREE from "three";
import { CONFIG } from "../config";
import { flashFrag, flashVert, smokeFrag, smokeVert } from "./shaders";

const S = CONFIG.smoke;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const jitter = (k: number) => new THREE.Vector3(rand(-k, k), rand(-k, k), rand(-k, k));

type Particle = {
  p: THREE.Vector3;
  v: THREE.Vector3;
  drag: number;
  rise: number;
  age: number;
  life: number;
  size0: number;
  size1: number;
  alpha: number;
  rot: number;
  spin: number;
  cell: number;
  color: THREE.Color;
};

/** four billowy puffs in a 2x2 atlas: R = shading, A = density */
function puffAtlas() {
  const S2 = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S2 * 2;
  const ctx = cv.getContext("2d")!;
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * S2 + S2 / 2;
    const oy = Math.floor(cell / 2) * S2 + S2 / 2;
    for (let i = 0; i < 110; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.pow(Math.random(), 0.7) * S2 * 0.28;
      const r = rand(S2 * 0.035, S2 * 0.17);
      const x = ox + Math.cos(a) * d;
      const y = oy + Math.sin(a) * d;
      // lumps higher in the puff catch more light
      const shade = Math.round(Math.max(20, Math.min(255, rand(40, 220) - (y - oy) * 1.1 + (Math.random() < 0.15 ? 90 : 0))));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${shade},${shade},${shade},0.34)`);
      g.addColorStop(0.65, `rgba(${shade},${shade},${shade},0.14)`);
      g.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.flipY = false;
  return t;
}

function flashTexture(kind: "star" | "plume") {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const c = cv.getContext("2d")!;
  c.globalCompositeOperation = "lighter";
  const blob = (x: number, y: number, rx: number, ry: number, ang: number, core: string) => {
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, core);
    g.addColorStop(0.45, "rgba(255,150,40,0.55)");
    g.addColorStop(1, "rgba(200,60,0,0)");
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 1, 0, 7);
    c.fill();
    c.restore();
  };
  if (kind === "star") {
    const n = 4 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.4, 0.4);
      const l = rand(40, 100);
      blob(128 + Math.cos(a) * l * 0.5, 128 + Math.sin(a) * l * 0.5, l * 0.6, rand(9, 24), a, "rgba(255,240,190,0.9)");
    }
    blob(128, 128, 46, 46, 0, "rgba(255,255,235,1)");
  } else {
    // tongue of flame running along +U
    for (let i = 0; i < 9; i++) blob(rand(40, 170), 128 + rand(-22, 22), rand(35, 85), rand(12, 36), rand(-0.3, 0.3), "rgba(255,225,150,0.8)");
    blob(40, 128, 45, 34, 0, "rgba(255,255,230,1)");
  }
  return new THREE.CanvasTexture(cv);
}

export class Effects {
  scene = new THREE.Scene();
  private list: Particle[] = [];
  private geo = new THREE.InstancedBufferGeometry();
  private aPos: THREE.InstancedBufferAttribute;
  private aData: THREE.InstancedBufferAttribute;
  private aColor: THREE.InstancedBufferAttribute;
  uniforms = {
    tDepth: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2() },
    uNear: { value: CONFIG.camera.near },
    uFar: { value: CONFIG.camera.far },
    tPuff: { value: puffAtlas() },
    uSoftness: { value: S.softness },
    uFlashPos: { value: new THREE.Vector3() },
    uFlash: { value: 0 },
  };
  private flashes: THREE.Group[] = [];
  private flashMats: THREE.ShaderMaterial[] = [];
  private active: THREE.Group | null = null;
  private flashAge = 9;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute("position", quad.attributes.position);
    this.geo.setAttribute("uv", quad.attributes.uv);
    const attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(S.maxParticles * n), n).setUsage(THREE.DynamicDrawUsage);
    this.aPos = attr(3);
    this.aData = attr(4);
    this.aColor = attr(3);
    this.geo.setAttribute("iPos", this.aPos);
    this.geo.setAttribute("iData", this.aData);
    this.geo.setAttribute("iColor", this.aColor);
    this.geo.instanceCount = 0;
    const mesh = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({ vertexShader: smokeVert, fragmentShader: smokeFrag, uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false }),
    );
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    // several shapes so that no two shots look the same
    const mat = (t: THREE.Texture) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: flashVert,
        fragmentShader: flashFrag,
        uniforms: { ...this.uniforms, tFlash: { value: t }, uIntensity: { value: 3 } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      this.flashMats.push(m);
      return m;
    };
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group(); // local +X = down the barrel
      const star = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), mat(flashTexture("star")));
      star.rotation.y = Math.PI / 2;
      star.position.x = 0.03;
      g.add(star);
      const plume = mat(flashTexture("plume"));
      for (let k = 0; k < 3; k++) {
        const geo = new THREE.PlaneGeometry(0.75, 0.34).translate(0.33, 0, 0).rotateX((k / 3) * Math.PI);
        g.add(new THREE.Mesh(geo, plume));
      }
      g.visible = false;
      g.children.forEach((c) => (c.renderOrder = 2));
      this.flashes.push(g);
      this.scene.add(g);
    }
  }

  private add(o: Partial<Particle> & { p: THREE.Vector3; v: THREE.Vector3; life: number }) {
    if (this.list.length >= S.maxParticles) this.list.shift();
    this.list.push({
      drag: 2, rise: 0.05, age: 0, size0: 0.05, size1: 0.5, alpha: 0.4,
      rot: rand(0, 6.28), spin: rand(-0.35, 0.35), cell: Math.floor(Math.random() * 4),
      color: new THREE.Color().setScalar(rand(0.25, 0.7)),
      ...o,
    });
  }

  muzzle(pos: THREE.Vector3, dir: THREE.Vector3) {
    // fast jet straight out of the bore
    for (let i = 0; i < S.jet; i++) {
      const k = i / S.jet;
      this.add({ p: pos.clone().addScaledVector(dir, k * 0.15), v: dir.clone().multiplyScalar(rand(3, 15)).add(jitter(0.5)), drag: 4.2, life: rand(2.5, 4.5), size0: 0.05, size1: rand(0.5, 0.95), alpha: 0.46 * S.opacity });
    }
    // rolling cloud in front of the shooter
    for (let i = 0; i < S.cloud; i++)
      this.add({ p: pos.clone().add(jitter(0.05)), v: dir.clone().multiplyScalar(rand(0.5, 5.5)).add(jitter(1.5)), drag: 2.4, rise: rand(0.02, 0.14), life: rand(4, 7.5), size0: 0.1, size1: rand(0.35, 1.25), alpha: rand(0.2, 0.46) * S.opacity });
    // thin veil that hangs about
    for (let i = 0; i < S.linger; i++)
      this.add({ p: pos.clone().addScaledVector(dir, rand(0.2, 1.4)).add(jitter(0.25)), v: dir.clone().multiplyScalar(rand(0.1, 0.8)).add(jitter(0.2)), drag: 0.9, rise: rand(0.0, 0.07), life: rand(8, 12), size0: 0.35, size1: rand(1.0, 2.2), alpha: 0.17 * S.opacity });

    if (this.active) this.active.visible = false;
    this.active = this.flashes[Math.floor(Math.random() * this.flashes.length)];
    this.active.position.copy(pos);
    this.active.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    this.active.rotateX(rand(0, Math.PI * 2));
    this.active.scale.set(rand(0.75, 1.25), rand(0.7, 1.3), rand(0.7, 1.3));
    this.active.visible = true;
    this.flashAge = 0;
    this.uniforms.uFlashPos.value.copy(pos);
  }

  breech(pos: THREE.Vector3) {
    for (let i = 0; i < S.breechPuffs; i++)
      this.add({ p: pos.clone().add(jitter(0.008)), v: jitter(0.07).add(new THREE.Vector3(0, 0.08, 0)), drag: 1.5, rise: 0.12, life: rand(1.2, 2.4), size0: 0.015, size1: rand(0.09, 0.18), alpha: 0.2 });
  }

  impact(pos: THREE.Vector3, normal: THREE.Vector3, color: number) {
    for (let i = 0; i < 9; i++)
      this.add({ p: pos.clone().addScaledVector(normal, 0.03), v: normal.clone().multiplyScalar(rand(0.3, 2.2)).add(jitter(0.6)), drag: 3.5, rise: -0.25, life: rand(0.6, 1.5), size0: 0.03, size1: rand(0.2, 0.45), alpha: 0.6, color: new THREE.Color(color) });
  }

  update(dt: number, camera: THREE.Camera) {
    this.flashAge += dt;
    const F = CONFIG.flash;
    if (this.active) this.active.visible = this.flashAge < F.duration;
    for (const m of this.flashMats) m.uniforms.uIntensity.value = 6 * Math.max(0, 1 - this.flashAge / F.duration) + 0.6;
    this.uniforms.uFlash.value = Math.max(0, 1 - this.flashAge / F.lightDuration) * 1.4;

    const wind = new THREE.Vector3(...S.wind);
    const target = new THREE.Vector3();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.age += dt;
      if (p.age > p.life) {
        this.list.splice(i, 1);
        continue;
      }
      // velocity relaxes towards the wind; buoyancy adds lift
      const k = 1 - Math.exp(-p.drag * dt);
      target.copy(wind);
      target.y += p.rise;
      p.v.lerp(target, k);
      const s = S.turbulence * dt * Math.min(1, p.age);
      p.v.x += Math.sin(p.p.y * 5.1 + p.rot * 3 + p.age) * s;
      p.v.y += Math.sin(p.p.z * 4.3 + p.cell * 1.7 + p.age * 0.7) * s * 0.6;
      p.v.z += Math.sin(p.p.x * 4.7 + p.rot * 2) * s;
      p.p.addScaledVector(p.v, dt);
      if (p.p.y < 0.04) p.p.y = 0.04;
      p.rot += p.spin * dt;
    }
    const cam = camera.position;
    this.list.sort((a, b) => b.p.distanceToSquared(cam) - a.p.distanceToSquared(cam));
    this.list.forEach((p, i) => {
      const t = p.age / p.life;
      const size = p.size0 + (p.size1 - p.size0) * (1 - Math.exp(-p.age * 1.6));
      const alpha = p.alpha * Math.min(1, p.age / 0.04) * Math.pow(1 - t, 1.3);
      this.aPos.setXYZ(i, p.p.x, p.p.y, p.p.z);
      this.aData.setXYZW(i, size, p.rot, alpha, p.cell);
      this.aColor.setXYZ(i, p.color.r, p.color.g, p.color.b);
    });
    this.geo.instanceCount = this.list.length;
    this.aPos.needsUpdate = this.aData.needsUpdate = this.aColor.needsUpdate = true;
  }

  get count() {
    return this.list.length;
  }
}
