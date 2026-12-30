/**
 * Builds the troll: SDF-sculpted skin plus procedural fur, harness, trophies, jewellery, face
 * and hair, all merged into one skinned geometry.
 */
import * as THREE from "three";
import { BONES, FINGER, J, bodyPrims, footPrims, handPrims, headPrims, hp, jawPrims, mirror, sign, type Side } from "./anatomy";
import { Sculpt, ball, cone, type Influence, type SculptResult, type V3 } from "./sdf";
import { SkinAccumulator } from "./SkinAccumulator";
import { boneMaterial, eyeMaterial, furMaterial, hairMaterial, ironMaterial, leatherMaterial, skinMaterial, smoothMaterial } from "./TrollShaders";
import { gridSurface, tube } from "./weapons/geometry";
import { mulberry32 } from "./weapons/textures";

export const MAT = { skin: 0, fur: 1, hair: 2, leather: 3, bone: 4, iron: 5, smooth: 6, eye: 7 } as const;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const va = (a: V3) => V(a[0], a[1], a[2]);
const C = (hex: string) => new THREE.Color(hex);
const clamp = THREE.MathUtils.clamp;

const SKIN = C("#646035");
const SKIN_WARM = C("#665a36");
const SKIN_DARK = C("#3c3a20");
const SKIN_BELLY = C("#777046");

export class TrollGeometryBuilder {
  private acc: SkinAccumulator;
  private rnd = mulberry32(1337);
  private body = new Sculpt(bodyPrims());
  /** trunk and thighs only, so belts and straps never catch on the arms */
  private trunk = new Sculpt(bodyPrims().filter((p) => /pelvis|spine|thigh|neck|clavicle/.test(p.bone)));
  private arms = new Sculpt(bodyPrims().filter((p) => /upperarm|forearm/.test(p.bone)));
  private skull!: THREE.BufferGeometry;
  private noise = (p: THREE.Vector3, f: number) =>
    Math.sin(p.x * f + Math.sin(p.z * f * 1.7)) * Math.sin(p.y * f * 1.3 + p.x * f * 0.6) * Math.sin(p.z * f * 0.9 + p.y * f * 0.4);

  constructor() {
    this.acc = new SkinAccumulator(new Map(BONES.map((b, i) => [b.name, i])));
  }

  createMaterials(): THREE.Material[] {
    const m: THREE.Material[] = [];
    m[MAT.skin] = skinMaterial();
    m[MAT.fur] = furMaterial(0.065);
    m[MAT.hair] = hairMaterial();
    m[MAT.leather] = leatherMaterial();
    m[MAT.bone] = boneMaterial();
    m[MAT.iron] = ironMaterial();
    m[MAT.smooth] = smoothMaterial();
    m[MAT.eye] = eyeMaterial();
    return m;
  }

  build(): THREE.BufferGeometry {
    this.skull = this.makeSkull();
    this.buildSkin();
    this.buildHead();
    this.buildMantle();
    this.buildLoincloth();
    this.buildBelt();
    this.buildHarness();
    this.buildArmGear();
    this.buildNails();
    const g = this.acc.build();
    this.skull.dispose();
    return g;
  }

  /* ------------------------------------------------------------------ skin */
  private skinColor(p: THREE.Vector3, ao: number) {
    const c = SKIN.clone();
    c.lerp(SKIN_BELLY, clamp(1 - p.distanceTo(V(0, 1.45, 0.25)) / 0.55, 0, 1));
    c.lerp(SKIN_WARM, clamp((0.45 - p.y) / 0.35, 0, 1) * 0.7);
    c.lerp(SKIN_WARM, clamp((Math.abs(p.x) - 0.8) / 0.2, 0, 1) * clamp((0.9 - p.y) / 0.25, 0, 1));
    c.lerp(SKIN_DARK, clamp(this.noise(p, 6.5) * 1.3 + (p.z < -0.3 ? 0.25 : 0), 0, 0.7));
    return c.multiplyScalar(0.42 + 0.68 * Math.pow(ao, 1.1));
  }

  private pinkMask(p: THREE.Vector3) {
    const q = V((p.x + 0.46) / 1.0, (p.y - 2.02) / 1.05, (p.z - 0.04) / 1.15);
    const tatter = p.y < 2.02 ? Math.pow(Math.abs(Math.sin(p.x * 21 + p.z * 8)), 3) * 0.085 - 0.035 : 0;
    return clamp(0.5 + (0.28 - q.length() - tatter) * 3.6, 0, 1);
  }

  private addSculpt(r: SculptResult, color?: (p: THREE.Vector3, ao: number) => THREE.Color, patchFn?: (p: THREE.Vector3) => number) {
    this.acc.add(r.geometry, MAT.skin, r.weights, {
      color: (p, _n, i) => (color ?? ((q: THREE.Vector3, a: number) => this.skinColor(q, a)))(p, r.ao[i]),
      data: (p) => [0, 1, patchFn ? patchFn(p) : 0],
    });
  }

  private buildSkin() {
    const body = this.body.mesh(0.024, 0.045);
    // raised ragged salmon hide over the right hump
    const flap = this.offsetRegion(body, (p) => this.pinkMask(p), 0.022, 0.2);
    this.acc.add(flap.geometry, MAT.skin, flap.weights, {
      color: (p, _n, i) => this.skinColor(p, flap.ao[i]),
      data: (_p, i) => [0, flap.mask[i] - 0.06, 1],
    });
    this.addSculpt(body, undefined, (p) => this.pinkMask(p));
    for (const s of ["L", "R"] as Side[]) {
      this.addSculpt(new Sculpt(handPrims(s)).mesh(0.0115, 0.018));
      this.addSculpt(new Sculpt(footPrims(s), 0.004).mesh(0.0155, 0.035));
    }
  }

  private offsetRegion(r: SculptResult, mask: (p: THREE.Vector3, n: THREE.Vector3) => number, offset: number, min: number) {
    const gp = r.geometry.getAttribute("position");
    const gn = r.geometry.getAttribute("normal");
    const gi = r.geometry.getIndex()!;
    const p = V(0, 0, 0);
    const n = V(0, 0, 0);
    const m = new Float32Array(gp.count);
    for (let i = 0; i < gp.count; i++) m[i] = mask(p.fromBufferAttribute(gp, i), n.fromBufferAttribute(gn, i));
    const remap = new Int32Array(gp.count).fill(-1);
    const pos: number[] = [];
    const nor: number[] = [];
    const index: number[] = [];
    const weights: Influence[][] = [];
    const maskOut: number[] = [];
    const ao: number[] = [];
    for (let t = 0; t < gi.count; t += 3) {
      const tri = [gi.getX(t), gi.getX(t + 1), gi.getX(t + 2)];
      if (Math.max(m[tri[0]], m[tri[1]], m[tri[2]]) < min) continue;
      for (const v of tri) {
        if (remap[v] < 0) {
          remap[v] = pos.length / 3;
          p.fromBufferAttribute(gp, v);
          n.fromBufferAttribute(gn, v);
          p.addScaledVector(n, offset);
          pos.push(p.x, p.y, p.z);
          nor.push(n.x, n.y, n.z);
          weights.push(r.weights[v]);
          maskOut.push(m[v]);
          ao.push(r.ao[v]);
        }
        index.push(remap[v]);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geometry.setIndex(index);
    return { geometry, weights, mask: maskOut, ao };
  }

  /* ---------------------------------------------------------------- helpers */
  /** Reverse winding when a parametric surface faces inward, so shading and fur shells go outward. */
  private faceOutward(g: THREE.BufferGeometry, outward: (p: THREE.Vector3) => THREE.Vector3) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    let score = 0;
    for (let i = 0; i < p.count; i += 7) {
      const q = V(0, 0, 0).fromBufferAttribute(p, i);
      score += Math.sign(outward(q).dot(V(0, 0, 0).fromBufferAttribute(n, i)));
    }
    if (score >= 0) return;
    const index = g.getIndex()!;
    for (let i = 0; i < index.count; i += 3) {
      const b = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, b);
    }
    g.computeVertexNormals();
  }

  private wAt = (p: THREE.Vector3) => this.body.weightsAt(p.x, p.y, p.z, 0.05);

  private sphere(c: THREE.Vector3, r: number, mat: number, color: THREE.ColorRepresentation, w: string | Influence[], scale?: V3) {
    const g = new THREE.SphereGeometry(r, 10, 8);
    if (scale) g.scale(...scale);
    g.translate(c.x, c.y, c.z);
    this.acc.add(g, mat, typeof w === "string" ? w : () => w, { color });
  }

  private tubeOnBody(points: THREE.Vector3[], radius: number | ((t: number) => number), mat: number, color: string, seg = 40, bone?: string) {
    this.acc.add(tube(points, radius, seg, 7), mat, bone ?? ((p) => this.wAt(p)), { color });
  }

  private orient(g: THREE.BufferGeometry, at: THREE.Vector3, dir: THREE.Vector3) {
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize()));
    g.translate(at.x, at.y, at.z);
    return g;
  }

  private spike(at: THREE.Vector3, dir: THREE.Vector3, r: number, len: number, mat: number, color: string, bone: string | Influence[], sides = 7) {
    const g = new THREE.ConeGeometry(r, len, sides);
    g.translate(0, len / 2, 0);
    this.acc.add(this.orient(g, at, dir), mat, typeof bone === "string" ? bone : () => bone, { color });
  }

  /** Ribbon strand used for beard, hair and ragged pelt edges. */
  private strands(
    roots: { p: THREE.Vector3; dir: THREE.Vector3; w: Influence[] }[],
    length: [number, number],
    width: number,
    droop: number,
    colors: string[],
  ) {
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    const weights: Influence[][] = [];
    const cols: THREE.Color[] = [];
    const rnd = this.rnd;
    for (const root of roots) {
      const L = length[0] + rnd() * (length[1] - length[0]);
      const d = root.dir.clone().add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.55)).normalize();
      let side = d.clone().cross(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize();
      if (side.lengthSq() < 0.1) side = V(1, 0, 0);
      const n = d.clone().cross(side).normalize();
      const color = C(colors[(rnd() * colors.length) | 0]);
      const base = pos.length / 3;
      for (let s = 0; s <= 3; s++) {
        const t = s / 3;
        const c = root.p.clone().addScaledVector(d, L * t);
        c.y -= droop * L * t * t;
        const wd = width * (1 - t * 0.92) * 0.5;
        for (const k of [-1, 1]) {
          pos.push(c.x + side.x * wd * k, c.y + side.y * wd * k, c.z + side.z * wd * k);
          nor.push(n.x * 0.4 + root.dir.x * 0.6, n.y * 0.4 + root.dir.y * 0.6 + 0.2, n.z * 0.4 + root.dir.z * 0.6);
          weights.push(root.w);
          cols.push(color.clone().multiplyScalar(0.55 + t * 0.8));
        }
      }
      for (let s = 0; s < 3; s++) {
        const a = base + s * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    this.acc.add(g, MAT.hair, weights, { color: (_p, _n, i) => cols[i] });
  }

  /** Pick random surface points of a sculpt that pass `filter`. */
  private scatter(r: SculptResult, count: number, filter: (p: THREE.Vector3, n: THREE.Vector3) => boolean, dir?: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Vector3) {
    const gp = r.geometry.getAttribute("position");
    const gn = r.geometry.getAttribute("normal");
    const ids: number[] = [];
    const p = V(0, 0, 0);
    const n = V(0, 0, 0);
    for (let i = 0; i < gp.count; i++) if (filter(p.fromBufferAttribute(gp, i), n.fromBufferAttribute(gn, i))) ids.push(i);
    const out: { p: THREE.Vector3; dir: THREE.Vector3; w: Influence[] }[] = [];
    if (!ids.length) return out;
    for (let k = 0; k < count; k++) {
      const i = ids[(this.rnd() * ids.length) | 0];
      const q = V(0, 0, 0).fromBufferAttribute(gp, i);
      const nn = V(0, 0, 0).fromBufferAttribute(gn, i);
      q.x += (this.rnd() - 0.5) * 0.012;
      q.z += (this.rnd() - 0.5) * 0.012;
      out.push({ p: q, dir: (dir ? dir(q, nn) : nn.clone()).normalize(), w: r.weights[i] });
    }
    return out;
  }

  /* ------------------------------------------------------------------ head */
  private buildHead() {
    const skinHead = (p: THREE.Vector3, ao: number) => {
      const y = p.y - hp(0, 0, 0)[1];
      const z = p.z - hp(0, 0, 0)[2];
      const c = this.skinColor(p, ao);
      // ruddy nose and lips, shadowed sockets
      c.lerp(C("#7d4f37"), clamp(1 - Math.hypot(p.x, y + 0.035, z - 0.29) / 0.09, 0, 1) * 0.8);
      if (y < -0.085 && y > -0.17 && z > 0.2) c.lerp(C("#5d3b2b"), 0.6);
      const eye = Math.hypot(Math.abs(p.x) - 0.092, y - 0.017, z - 0.23);
      c.multiplyScalar(1 - clamp(1 - (eye - 0.03) / 0.05, 0, 1) * 0.45);
      return c;
    };
    const head = new Sculpt(headPrims()).mesh(0.0088, 0.02);
    const jaw = new Sculpt(jawPrims()).mesh(0.0088, 0.02);
    this.addSculpt(head, skinHead);
    this.addSculpt(jaw, skinHead);

    // mouth cavity + tongue
    this.sphere(va(hp(0, -0.14, 0.14)), 0.1, MAT.smooth, "#2a0b08", "head", [1.15, 0.38, 1]);
    this.sphere(va(hp(0, -0.152, 0.19)), 0.07, MAT.smooth, "#7c3a34", "jaw", [1.1, 0.3, 1.3]);

    // teeth
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.022;
      const z = 0.305 - x * x * 4.2;
      const r = Math.abs(i) === 2 ? 0.012 : 0.0095;
      this.spike(va(hp(x, -0.152, z)), V(x * 0.8, 1, 0.12), r, 0.027 + (i & 1) * 0.008, MAT.bone, "#cdb67c", "jaw", 5);
      if (i !== 0) this.spike(va(hp(x * 0.95, -0.096, z - 0.035)), V(0, -1, 0.1), 0.009, 0.026, MAT.bone, "#bfa66d", "head", 5);
    }

    for (const s of ["L", "R"] as Side[]) {
      const k = sign(s);
      // tusks
      const pts = [va(hp(k * 0.098, -0.175, 0.27)), va(hp(k * 0.13, -0.135, 0.33)), va(hp(k * 0.147, -0.065, 0.337)), va(hp(k * 0.14, 0.005, 0.313))];
      const tusk = tube(pts, (t) => 0.031 * Math.pow(1 - t, 0.75) + 0.0025, 24, 10);
      this.acc.add(tusk, MAT.bone, "jaw", {
        color: (p) => C("#8d6c3c").lerp(C("#e4d4a4"), clamp((p.y - hp(0, -0.16, 0)[1]) / 0.11, 0, 1)),
      });

      // eyeball
      const eyeC = va(mirror(J.eye, s));
      const eye = new THREE.SphereGeometry(0.038, 24, 18);
      eye.rotateX(Math.PI / 2);
      eye.translate(eyeC.x, eyeC.y, eyeC.z);
      const look = V(k * 0.08, -0.05, 1).normalize();
      const angle = (p: THREE.Vector3) => p.clone().sub(eyeC).normalize().angleTo(look);
      this.acc.add(eye, MAT.eye, `eye_${s}`, {
        color: (p) => {
          const a = angle(p);
          return a < 0.16 ? C("#120802") : a < 0.55 ? C("#ffae14") : C("#8a7440");
        },
        data: (p) => [0, angle(p) > 0.16 && angle(p) < 0.55 ? 1 : 0, 0],
      });
      // eyelids
      for (const [from, to] of [[0, 0.34], [0.72, 1]]) {
        const lid = new THREE.SphereGeometry(0.0435, 20, 8, 0, Math.PI * 2, from * Math.PI, (to - from) * Math.PI);
        lid.rotateZ(k * (from === 0 ? 0.32 : 0.12));
        lid.rotateX(from === 0 ? 0.22 : -0.1);
        lid.translate(eyeC.x, eyeC.y, eyeC.z - 0.001);
        this.acc.add(lid, MAT.skin, "head", { color: SKIN_DARK });
      }

      // pointed bat ears
      const root = va(hp(k * 0.165, 0.01, 0.055));
      const tip = va(hp(k * 0.405, 0.175, -0.035));
      const axis = tip.clone().sub(root);
      const upDir = V(-k * 0.45, 1, 0).normalize();
      const ear = gridSurface(
        16,
        18,
        (u, v) => {
          const a = u * Math.PI * 2;
          const w = 0.086 * Math.pow(1 - v, 0.75) * (1 + Math.sin(v * Math.PI) * 0.3) + 0.002;
          const th = 0.026 * (1 - v) + 0.003;
          const cup = Math.cos(a) * Math.cos(a) * w * 0.55;
          return root
            .clone()
            .addScaledVector(axis, v)
            .addScaledVector(upDir, Math.cos(a) * w + Math.sin(v * Math.PI) * 0.02)
            .add(V(0, 0, Math.sin(a) * th + cup - w * 0.25));
        },
        { closed: true, flip: k < 0 },
      );
      this.acc.add(ear, MAT.skin, "head", {
        color: (p, n) => {
          const c = this.skinColor(p, 0.95);
          if (n.z > 0.2) c.lerp(C("#8a5a44"), 0.55);
          return c;
        },
      });
      // ear ring
      const ring = new THREE.TorusGeometry(0.026, 0.006, 8, 18);
      const rp = root.clone().addScaledVector(axis, 0.42).add(V(0, -0.072, 0));
      ring.translate(rp.x, rp.y, rp.z);
      this.acc.add(ring, MAT.iron, "head", { color: "#b9b3a4" });
    }

    // nose ridge warts
    for (const [x, y, z, r] of [[0.028, 0.0, 0.318, 0.011], [-0.11, 0.075, 0.235, 0.01], [0.12, -0.02, 0.228, 0.009]])
      this.sphere(va(hp(x, y, z)), r, MAT.skin, "#6a5832", "head");

    const HAIR = ["#2e1b0e", "#47291a", "#5b3820", "#20120a"];
    const o = hp(0, 0, 0);
    // jaw beard and chin tuft
    this.strands(
      this.scatter(
        jaw,
        850,
        (p, n) => p.y - o[1] < -0.19 || (Math.abs(p.x) > 0.125 && p.y - o[1] < -0.09 && n.y < 0.5),
        (p, n) => V(n.x * 0.5 + p.x * 0.6, -0.9, n.z * 0.45 - 0.05),
      ),
      [0.055, 0.14],
      0.012,
      0.18,
      HAIR,
    );
    // sideburns
    this.strands(
      this.scatter(head, 340, (p) => Math.abs(p.x) > 0.13 && p.y - o[1] < 0.02 && p.z - o[2] < 0.12 && p.y - o[1] > -0.16, (p, n) => V(n.x * 0.6 + p.x, -0.8, n.z * 0.4 - 0.2)),
      [0.06, 0.12],
      0.012,
      0.3,
      HAIR,
    );
    // coarse mop on the crown, swept back
    this.strands(
      this.scatter(
        head,
        900,
        (p) => p.y - o[1] > 0.14 - Math.max(0, 0.1 - (p.z - o[2])) * 0.55 && p.z - o[2] < 0.19,
        (p, n) => V(n.x * 0.9, n.y * 0.55, n.z * 0.3 - 0.75 + p.x * 0.1),
      ),
      [0.05, 0.115],
      0.014,
      0.35,
      HAIR,
    );
    // eyebrows
    this.strands(
      this.scatter(head, 150, (p, n) => n.z > 0.3 && p.y - o[1] > 0.08 && p.y - o[1] < 0.115 && p.z - o[2] > 0.2 && Math.abs(p.x) > 0.03, (p) => V(p.x * 6, 0.45, 0.35)),
      [0.025, 0.055],
      0.007,
      0.2,
      HAIR,
    );
  }

  /* ----------------------------------------------------------------- mantle */
  private buildMantle() {
    const coarse = this.body.mesh(0.04, 0.055);
    const headClear = (p: THREE.Vector3) => clamp((0.38 - p.z) * 8, 0, 1);
    const mantleMask = (p: THREE.Vector3) => {
      const level = 1.93 + 0.34 * clamp(p.z, -0.5, 0.35) - 0.08 * Math.abs(p.x) - (p.x > 0.15 ? (p.x - 0.15) * 0.2 : 0);
      let m = 0.5 + (p.y - level) * 3.4;
      m = Math.min(m, 0.5 + (0.69 - Math.abs(p.x)) * 4);
      m -= clamp((this.pinkMask(p) - 0.2) * 2.4, 0, 1);
      return m * headClear(p);
    };
    const fur = this.offsetRegion(coarse, mantleMask, 0.012, 0.15);
    this.acc.add(fur.geometry, MAT.fur, fur.weights, {
      color: (p) => C("#3b2214").lerp(C("#5a3a22"), clamp(this.noise(p, 9) * 1.6 + 0.3, 0, 1)),
      data: (_p, i) => [0, fur.mask[i], 0],
      shells: 11,
    });
    const fr: SculptResult = { geometry: fur.geometry.clone(), weights: fur.weights, ao: new Float32Array(fur.ao) };
    this.strands(
      this.scatter(fr, 1100, (p) => mantleMask(p) > 0.42, (p, n) => V(n.x + p.x * 0.4, n.y * 0.5 - 0.3, n.z - 0.3)),
      [0.06, 0.13],
      0.016,
      0.45,
      ["#3a2213", "#55361f", "#6c4729", "#27170d"],
    );

    // spotted pelt over the left shoulder
    const spotMask = (p: THREE.Vector3) => {
      const d = V(p.x - 0.56, (p.y - 1.86) * 0.95, (p.z - 0.16) * 0.8).length();
      return clamp(0.5 + (0.3 - d) * 3.5, 0, 1) * headClear(p);
    };
    const hide = this.offsetRegion(coarse, spotMask, 0.038, 0.15);
    const fine = this.subdivide(hide);
    this.acc.add(fine.geometry, MAT.fur, fine.weights, {
      color: (p) => {
        const s = Math.sin(p.x * 34 + Math.sin(p.y * 17) * 2) * Math.sin(p.y * 31 + p.z * 9) * Math.sin(p.z * 29 + p.x * 11);
        return s > 0.16 ? C("#2a160b") : C("#8a5c33");
      },
      data: (p) => [0, spotMask(p), 0],
      shells: 4,
      shellMax: 0.28,
    });
    // bone toggles along the pelt hem
    for (let i = 0; i < 4; i++) {
      const q = this.body.project(V(0.52 + i * 0.09, 1.66 + i * 0.025, 0.3), 0.055);
      this.spike(q, V(0.2, -1, 0.3), 0.022, 0.1, MAT.bone, "#d8c79a", this.wAt(q));
    }
  }

  private subdivide(r: { geometry: THREE.BufferGeometry; weights: Influence[][] }) {
    const g = r.geometry;
    const gp = g.getAttribute("position");
    const gn = g.getAttribute("normal");
    const gi = g.getIndex()!;
    const pos: number[] = Array.from(gp.array as Float32Array);
    const nor: number[] = Array.from(gn.array as Float32Array);
    const weights = [...r.weights];
    const cache = new Map<string, number>();
    const mid = (a: number, b: number) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      let v = cache.get(key);
      if (v === undefined) {
        v = pos.length / 3;
        for (let c = 0; c < 3; c++) {
          pos.push((pos[a * 3 + c] + pos[b * 3 + c]) / 2);
          nor.push((nor[a * 3 + c] + nor[b * 3 + c]) / 2);
        }
        weights.push(weights[a]);
        cache.set(key, v);
      }
      return v;
    };
    const index: number[] = [];
    for (let t = 0; t < gi.count; t += 3) {
      const [a, b, c] = [gi.getX(t), gi.getX(t + 1), gi.getX(t + 2)];
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      index.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geometry.setIndex(index);
    g.dispose();
    return { geometry, weights };
  }

  /* -------------------------------------------------------------- loincloth */
  private hangWeights = (p: THREE.Vector3): Influence[] => {
    const t = clamp((1.12 - p.y) / 0.5, 0, 0.75);
    const l = clamp(0.5 + p.x * 3.5, 0, 1);
    return [["pelvis", 1 - t], ["thigh_L", t * l], ["thigh_R", t * (1 - l)]];
  };

  private flap(x0: number, x1: number, yTop: number, yBot: number, zTop: number, zBot: number, color: string, jag: number, shells: number) {
    const g = gridSurface(18, 22, (u, v) => {
      const x = THREE.MathUtils.lerp(x0, x1, u) * (1 - v * 0.28);
      const y = THREE.MathUtils.lerp(yTop, yBot, v);
      const z = THREE.MathUtils.lerp(zTop, zBot, v) + Math.sin(u * Math.PI * 5 + jag) * 0.018 * v + Math.sin(v * Math.PI) * 0.03 * Math.sign(zTop + 0.18);
      return V(x, y, z);
    }, { flip: zTop > -0.18 });
    const uv = g.getAttribute("uv");
    this.acc.add(g, MAT.fur, this.hangWeights, {
      color,
      data: (_p, i) => {
        const u = uv.getX(i);
        const v = uv.getY(i);
        const tear = 0.13 * Math.abs(Math.sin(u * 13 + jag)) + 0.08 * Math.abs(Math.sin(u * 31 + jag * 2));
        return [0, Math.min(0.5 + (1 - v - tear) * 2.4, 0.5 + Math.min(u, 1 - u) * 6 + 0.1), 0];
      },
      shells,
      shellMax: 0.55,
    });
  }

  private buildLoincloth() {
    this.flap(-0.19, 0.19, 1.17, 0.46, 0.17, 0.2, "#43281a", 1.3, 7);
    this.flap(-0.09, 0.12, 1.17, 0.66, 0.205, 0.245, "#5a3a24", 4.1, 5);
    this.flap(-0.36, 0.36, 1.17, 0.55, -0.55, -0.56, "#3d2416", 2.2, 6);
    for (const k of [-1, 1]) {
      // side tassets resting on the outer thighs
      const g = gridSurface(10, 14, (u, v) => {
        const z = -0.34 + u * 0.36;
        const y = 1.16 - v * 0.34;
        return this.trunk.raycast(V(k * 1.1, y, z), V(0, y, z), 0.035 + v * 0.02);
      }, { flip: k < 0 });
      const uv = g.getAttribute("uv");
      this.acc.add(g, MAT.fur, this.hangWeights, {
        color: "#4a2c1a",
        data: (_p, i) => [0, 0.5 + (1 - uv.getY(i) - 0.2 * Math.abs(Math.sin(uv.getX(i) * 11))) * 2, 0],
        shells: 6,
        shellMax: 0.6,
      });
    }
  }

  /* ------------------------------------------------------------ belt, skulls */
  private makeSkull() {
    const s = new Sculpt([
      ball("a", [0, 0.012, -0.004], 0.052, 0.02),
      cone("a", [-0.022, -0.02, 0.022], [0.022, -0.02, 0.022], 0.024, 0.024, 0.02),
      cone("a", [0, -0.03, 0.022], [0, -0.058, 0.026], 0.027, 0.022, 0.012),
      ball("a", [-0.02, 0.003, 0.05], 0.0165, 0.006, true),
      ball("a", [0.02, 0.003, 0.05], 0.0165, 0.006, true),
      ball("a", [0, -0.022, 0.05], 0.008, 0.004, true),
    ]);
    return s.mesh(0.0055).geometry;
  }

  private addSkull(at: THREE.Vector3, facing: THREE.Vector3, scale: number, w: Influence[], color = "#c9b485") {
    const m = new THREE.Matrix4().lookAt(facing, V(0, 0, 0), V(0, 1, 0));
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const g = this.skull.clone();
    g.scale(scale, scale, scale);
    g.applyQuaternion(q);
    g.translate(at.x, at.y, at.z);
    this.acc.add(g, MAT.bone, () => w, { color });
    for (const x of [-0.02, 0.02]) {
      const p = V(x, 0.003, 0.034).multiplyScalar(scale).applyQuaternion(q).add(at);
      this.sphere(p, 0.012 * scale, MAT.smooth, "#120a05", w);
    }
    for (let i = -2; i <= 2; i++) {
      const p = V(i * 0.008, -0.045, 0.045).multiplyScalar(scale).applyQuaternion(q).add(at);
      this.sphere(p, 0.0038 * scale, MAT.bone, "#efe2b8", w);
    }
  }

  private buildBelt() {
    const ringAt = (y: number, offset: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const yy = y + Math.cos(a) * -0.025;
        pts.push(this.trunk.raycast(V(Math.sin(a) * 1.2, yy, -0.18 + Math.cos(a) * 1.2), V(0, yy, -0.18), offset));
      }
      return pts;
    };
    this.tubeOnBody(ringAt(1.17, 0.028), 0.036, MAT.leather, "#4a2a17", 90);
    this.tubeOnBody(ringAt(1.215, 0.022), 0.011, MAT.leather, "#7a5232", 90);
    const ring = ringAt(1.17, 0.068);
    for (let i = 1; i < 36; i += 2) this.sphere(ring[i], 0.013, MAT.iron, "#8d877a", this.wAt(ring[i]));

    const buckle = this.trunk.raycast(V(0, 1.14, 1.2), V(0, 1.14, -0.2), 0.09);
    this.addSkull(buckle, V(0, 0, 1), 1.45, [["pelvis", 1]]);

    // shrunken head trophies hanging from the belt
    const trophies: [number, number, number, number][] = [
      // x, y, z, scale
      [-0.31, 0.94, 0.2, 1.05],
      [-0.14, 0.91, 0.285, 1.2],
      [0.075, 0.9, 0.29, 1.25],
      [0.22, 0.93, 0.25, 1.1],
      [0.42, 0.98, -0.08, 0.95],
      [-0.44, 0.97, -0.12, 0.95],
    ];
    trophies.forEach(([x, y, z, s], i) => {
      const at = V(x, y, z);
      const top = this.trunk.raycast(V(x * 3, 1.16, z * 3 + 0.2), V(0, 1.16, -0.18), 0.04);
      const w = this.hangWeights(V(x, y + 0.05, z));
      this.acc.add(tube([top, top.clone().lerp(at, 0.5).add(V(0, 0, 0.025)), at.clone().add(V(0, 0.05 * s, 0))], 0.0065, 12, 5), MAT.leather, () => w, { color: "#2d1b10" });
      const face = Math.abs(x) > 0.38 ? V(Math.sign(x), 0, 0.35) : V(x * 0.8, 0, 1);
      this.addSkull(at, face, s, w, i % 2 ? "#b59b6b" : "#c9b485");
    });
    // strings of beads and teeth on the right hip
    for (let c = 0; c < 3; c++) {
      const a = V(-0.47 + c * 0.04, 1.1, 0.04 + c * 0.075);
      const b = V(-0.27 + c * 0.03, 1.07, 0.2 + c * 0.02);
      for (let i = 0; i <= 9; i++) {
        const t = i / 9;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * (0.09 + c * 0.035);
        const q = this.body.project(p, 0.0);
        if (this.body.eval(p.x, p.y, p.z) < 0.03) p.copy(q).addScaledVector(this.body.normal(q), 0.035);
        this.sphere(p, 0.014, i % 3 ? MAT.iron : MAT.bone, i % 3 ? "#a5967a" : "#e0cf9f", this.hangWeights(p));
        if (i % 3 === 1) this.spike(p, V(0, -1, 0.1), 0.012, 0.065, MAT.bone, "#d5c394", this.hangWeights(p), 5);
      }
    }
  }

  /* ---------------------------------------------------------------- harness */
  private buildHarness() {
    const front = (x: number, y: number, off = 0.022) => this.trunk.raycast(V(x, y, 1.4), V(x, y, -0.2), off);
    const path = (nodes: [number, number][], steps = 9) => {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s < nodes.length - 1; s++)
        for (let i = 0; i < steps; i++) {
          const t = i / steps;
          pts.push(front(THREE.MathUtils.lerp(nodes[s][0], nodes[s + 1][0], t), THREE.MathUtils.lerp(nodes[s][1], nodes[s + 1][1], t)));
        }
      pts.push(front(...nodes[nodes.length - 1]));
      return pts;
    };
    const straps: [number, number][][] = [
      [[-0.37, 2.02], [-0.27, 1.73], [0, 1.47], [0.23, 1.22]],
      [[0.37, 1.98], [0.27, 1.73], [0, 1.47], [-0.23, 1.22]],
      [[-0.44, 1.58], [-0.2, 1.5], [0, 1.47], [0.2, 1.5], [0.44, 1.58]],
      [[-0.27, 1.73], [-0.2, 1.5], [0, 1.3], [0.2, 1.5], [0.27, 1.73]],
    ];
    for (const nodes of straps) {
      const pts = path(nodes);
      this.tubeOnBody(pts, 0.0155, MAT.leather, "#43261a", pts.length * 2);
      for (let i = 4; i < pts.length; i += 7) {
        const q = pts[i].clone().add(V(0, 0, 0.018));
        this.sphere(q, 0.012, MAT.iron, "#b8b2a4", this.wAt(pts[i]));
      }
    }
    // shoulder straps continue over the back
    for (const k of [-1, 1]) {
      const pts = [V(k * 0.37, 2.0, 0.2), V(k * 0.38, 2.2, -0.05), V(k * 0.3, 2.15, -0.45), V(k * 0.18, 1.75, -0.6), V(k * 0.1, 1.45, -0.5), V(k * 0.12, 1.2, -0.55)];
      const c = new THREE.CatmullRomCurve3(pts);
      const proj = c.getPoints(28).map((p) => this.body.project(p, 0.024, 12));
      this.tubeOnBody(proj, 0.016, MAT.leather, "#43261a", 60);
    }
    // bone and skull medallions at the crossings
    const medal = (x: number, y: number, r: number, skull: boolean) => {
      const q = front(x, y, 0.035);
      const n = this.body.normal(q);
      const disc = new THREE.CylinderGeometry(r, r * 1.08, 0.02, 16);
      this.acc.add(this.orient(disc, q, n), MAT.bone, () => this.wAt(q), { color: "#b9a273" });
      const rim = new THREE.TorusGeometry(r, 0.008, 6, 22);
      rim.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n));
      rim.translate(q.x + n.x * 0.01, q.y + n.y * 0.01, q.z + n.z * 0.01);
      this.acc.add(rim, MAT.iron, () => this.wAt(q), { color: "#8f8676" });
      if (skull) this.addSkull(q.clone().addScaledVector(n, 0.03), n, r * 15, this.wAt(q), "#d9c896");
    };
    medal(0, 1.47, 0.072, true);
    medal(-0.27, 1.73, 0.05, true);
    medal(0.27, 1.73, 0.038, false);
    medal(0, 1.3, 0.035, false);
    // crossed bones under the centre medallion
    for (const k of [-1, 1]) {
      const a = front(-0.1, 1.38 + k * 0.05, 0.045);
      const b = front(0.1, 1.38 - k * 0.05, 0.045);
      this.tubeOnBody([a, a.clone().lerp(b, 0.5).add(V(0, 0, 0.015)), b], (t) => 0.011 + 0.01 * Math.pow(Math.abs(t * 2 - 1), 4), MAT.bone, "#d8c693", 18);
    }
  }

  /* --------------------------------------------------- bracers & jewellery */
  /** Point on a sleeve around the limb axis a->b. */
  private limb(a: V3, b: V3) {
    const A = va(a);
    const axis = va(b).sub(A);
    const d = axis.clone().normalize();
    const u = V(0, 0, 1).addScaledVector(d, -d.z).normalize();
    const w = d.clone().cross(u);
    return {
      d,
      center: (p: THREE.Vector3) => A.clone().addScaledVector(d, p.clone().sub(A).dot(d)),
      radial: (ang: number) => u.clone().multiplyScalar(Math.cos(ang)).addScaledVector(w, Math.sin(ang)),
      point: (t: number, ang: number, off: number) => {
        const c = A.clone().addScaledVector(axis, t);
        const out = c.clone().addScaledVector(u.clone().multiplyScalar(Math.cos(ang)).addScaledVector(w, Math.sin(ang)), 0.34);
        return this.arms.raycast(out, c, off);
      },
    };
  }

  private sleeve(l: ReturnType<TrollGeometryBuilder["limb"]>, t0: number, t1: number, off: number, mat: number, color: string, bone: string, extra: { shells?: number; shellMax?: number; ragged?: boolean } = {}) {
    const g = gridSurface(32, 12, (u, v) => l.point(THREE.MathUtils.lerp(t0, t1, v), u * Math.PI * 2, off), { closed: true });
    this.faceOutward(g, (p) => p.clone().sub(l.center(p)));
    const uv = g.getAttribute("uv");
    this.acc.add(g, mat, bone, {
      color,
      data: extra.ragged ? (_p, i) => [0, 0.5 + (Math.min(uv.getY(i), 1 - uv.getY(i)) * 3 - 0.1), 0] : undefined,
      shells: extra.shells,
      shellMax: extra.shellMax,
    });
  }

  private coil(l: ReturnType<TrollGeometryBuilder["limb"]>, t0: number, t1: number, turns: number, off: number, r: number, mat: number, color: string, bone: string) {
    const pts: THREE.Vector3[] = [];
    const n = Math.round(turns * 14);
    for (let i = 0; i <= n; i++) pts.push(l.point(THREE.MathUtils.lerp(t0, t1, i / n), (i / n) * turns * Math.PI * 2, off));
    this.acc.add(tube(pts, r, n * 3, 6), mat, bone, { color });
  }

  private studs(l: ReturnType<TrollGeometryBuilder["limb"]>, t: number, count: number, off: number, bone: string, pointed = false) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const p = l.point(t, a, off);
      if (pointed) this.spike(p, l.radial(a), 0.017, 0.042, MAT.iron, "#a9a396", bone, 6);
      else this.sphere(p, 0.014, MAT.iron, "#b9b09a", bone);
    }
  }

  private buildArmGear() {
    // right forearm: studded leather strapping with fur cuffs
    const r = this.limb(mirror(J.elbow, "R"), mirror(J.wrist, "R"));
    this.sleeve(r, 0.3, 0.93, 0.014, MAT.leather, "#5b341c", "forearm_R");
    this.sleeve(r, 0.67, 0.93, 0.024, MAT.leather, "#33200f", "forearm_R");
    this.coil(r, 0.33, 0.62, 5, 0.03, 0.012, MAT.leather, "#8a5a30", "forearm_R");
    this.sleeve(r, 0.2, 0.34, 0.022, MAT.fur, "#4b2c18", "forearm_R", { shells: 9, ragged: true });
    this.sleeve(r, 0.86, 1.0, 0.022, MAT.fur, "#3c2313", "forearm_R", { shells: 9, ragged: true });
    for (const t of [0.66, 0.82]) {
      this.coil(r, t, t + 0.004, 1, 0.036, 0.011, MAT.leather, "#2a170b", "forearm_R");
      this.studs(r, t, 11, 0.05, "forearm_R");
    }
    this.studs(r, 0.45, 8, 0.042, "forearm_R", true);

    // left wrist: iron bracer with a pointed guard plate
    const l = this.limb(mirror(J.elbow, "L"), mirror(J.wrist, "L"));
    this.sleeve(l, 0.7, 0.93, 0.013, MAT.iron, "#5e6066", "forearm_L");
    for (const t of [0.71, 0.92]) this.coil(l, t, t + 0.004, 1, 0.022, 0.011, MAT.iron, "#8b877c", "forearm_L");
    this.studs(l, 0.815, 9, 0.022, "forearm_L");
    const shape = new THREE.Shape();
    shape.moveTo(-0.085, 0.12);
    shape.quadraticCurveTo(0, 0.15, 0.085, 0.12);
    shape.quadraticCurveTo(0.09, -0.04, 0, -0.14);
    shape.quadraticCurveTo(-0.09, -0.04, -0.085, 0.12);
    const plate = new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: true, bevelSize: 0.009, bevelThickness: 0.008, bevelSegments: 2 });
    plate.computeVertexNormals();
    const E = va(mirror(J.elbow, "L"));
    const W = va(mirror(J.wrist, "L"));
    const down = W.clone().sub(E).normalize();
    const out = V(1, 0, 0.25).addScaledVector(down, -V(1, 0, 0.25).dot(down)).normalize();
    const up = down.clone().negate();
    const basis = new THREE.Matrix4().makeBasis(up.clone().cross(out), up, out);
    plate.applyMatrix4(basis);
    const pc = E.clone().lerp(W, 0.76).addScaledVector(out, 0.112);
    plate.translate(pc.x, pc.y, pc.z);
    this.acc.add(plate, MAT.iron, "forearm_L", { color: "#777a80" });
    for (const [dx, dy] of [[-0.05, 0.08], [0.05, 0.08], [0, -0.07], [0, 0.02]]) {
      const p = V(dx, dy, 0.025).applyMatrix4(basis).add(pc);
      this.sphere(p, 0.012, MAT.iron, "#c5bda8", "forearm_L");
    }

    // bead bracelets on the left wrist
    for (const [t, off] of [[0.955, 0.016], [1.0, 0.018]])
      for (let i = 0; i < 26; i++) this.sphere(l.point(t, (i / 26) * Math.PI * 2, off), 0.012, MAT.iron, i % 4 ? "#c9c2b0" : "#8c4a32", "forearm_L");

    // left upper-arm band
    const up2 = this.limb(mirror(J.shoulder, "L"), mirror(J.elbow, "L"));
    this.sleeve(up2, 0.68, 0.75, 0.014, MAT.leather, "#4c2b18", "upperarm_L");
    this.studs(up2, 0.715, 10, 0.026, "upperarm_L");

    // finger rings
    const ring = (s: Side, z: number, drop: number, bone: string, color: string, r = 0.036) => {
      const w = mirror(J.wrist, s);
      for (const d of [0, 0.02]) {
        const g = new THREE.TorusGeometry(r, 0.0085, 8, 20);
        g.rotateX(Math.PI / 2);
        g.translate(w[0], w[1] + FINGER.base - drop - d, w[2] + z);
        this.acc.add(g, MAT.iron, bone, { color });
      }
    };
    ring("L", 0.104, 0.04, "finger_L1", "#dad5c6");
    ring("L", 0.036, 0.035, "finger_L1", "#cfa95a");
    ring("L", -0.036, 0.11, "finger_L2", "#d6d0c0", 0.032);
    ring("R", 0.104, 0.045, "finger_R1", "#d0cbbd");
  }

  /* ------------------------------------------------------------------ nails */
  private buildNails() {
    for (const s of ["L", "R"] as Side[]) {
      const k = sign(s);
      const W = mirror(J.wrist, s);
      const zs = [0.102, 0.035, -0.033, -0.1];
      const len = [0.98, 1.08, 1.02, 0.84];
      zs.forEach((z, i) => {
        const y = W[1] + FINGER.base - FINGER.l1 - FINGER.l2 - 0.06 * len[i];
        const p = V(W[0] - k * 0.016 + k * 0.012, y + 0.008, W[2] + z * 1.1);
        this.sphere(p, 0.017, MAT.smooth, "#5c3a2a", `finger_${s}3`, [0.55, 1.6, 0.9]);
        this.spike(p.clone().add(V(-k * 0.002, -0.015, 0)), V(-k * 0.45, -1, 0), 0.01, 0.035, MAT.smooth, "#33241a", `finger_${s}3`, 6);
      });
      this.sphere(V(W[0] - k * 0.063, W[1] - 0.238, W[2] + 0.204), 0.017, MAT.smooth, "#5c3a2a", `thumb_${s}2`, [0.8, 1.45, 0.6]);

      const A = mirror(J.ankle, s);
      const toes: [number, number, number][] = [[-0.12, 0.43, 0.064], [-0.028, 0.445, 0.049], [0.052, 0.43, 0.045], [0.12, 0.4, 0.042], [0.178, 0.36, 0.039]];
      for (const [x, z, r] of toes) {
        const p = V(A[0] + k * x * 1.1, 0.048 + r * 0.66, A[2] + z + r * 0.45);
        this.sphere(p, r * 0.68, MAT.smooth, "#8a6648", `toe_${s}`, [0.95, 0.55, 1.15]);
      }
    }
  }
}
