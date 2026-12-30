// Vendored from github.com/my-wave/models-threejs (character-hero/src/game/WeaponFactory.ts)
import * as THREE from "three";
import { gridSurface, lerp, tube } from "./geometry";
import { heraldryTexture, leatherTexture, woodTexture } from "./textures";

/*
 * Convention for every weapon:
 *   origin = centre of the main-hand grip
 *   +Y     = toward the business end
 *   +Z     = cutting edge / knuckle direction
 *   shields: +Y up, +Z outward face
 */

export type ItemId =
  | "sword_short"
  | "sword_long"
  | "mace"
  | "axe_battle"
  | "sling"
  | "bow_short"
  | "arrow"
  | "shield_heater"
  | "eating_knife"
  | "glaive"
  | "axe_great"
  | "hammer_great"
  | "dagger"
  | "dart"
  | "hatchet"
  | "axe_hand"
  | "shortspear"
  | "javelin"
  | "crossbow";

export type WeaponClass = "onehand" | "twohand" | "polearm" | "shield" | "bow" | "crossbow" | "javelin" | "sling";

export interface ItemInfo {
  id: ItemId;
  label: string;
  cls: WeaponClass;
  hand: "right" | "left" | "either";
  /** off-hand grip position along +Y for two-handed items */
  off?: number;
}

export const ITEMS: ItemInfo[] = [
  { id: "sword_short", label: "Short sword", cls: "onehand", hand: "either" },
  { id: "sword_long", label: "Longsword", cls: "onehand", hand: "either" },
  { id: "mace", label: "Flanged mace", cls: "onehand", hand: "either" },
  { id: "axe_battle", label: "Battle axe", cls: "onehand", hand: "either" },
  { id: "axe_great", label: "Great axe", cls: "twohand", hand: "right", off: -0.3 },
  { id: "hammer_great", label: "Great hammer", cls: "twohand", hand: "right", off: -0.3 },
  { id: "glaive", label: "Glaive", cls: "polearm", hand: "right", off: 0.45 },
  { id: "shortspear", label: "Short spear", cls: "polearm", hand: "right", off: 0.45 },
  { id: "javelin", label: "Javelin", cls: "javelin", hand: "right" },
  { id: "dagger", label: "Dagger", cls: "onehand", hand: "either" },
  { id: "eating_knife", label: "Eating knife", cls: "onehand", hand: "either" },
  { id: "hatchet", label: "Hatchet", cls: "onehand", hand: "either" },
  { id: "axe_hand", label: "Throwing axe", cls: "onehand", hand: "either" },
  { id: "dart", label: "War dart", cls: "onehand", hand: "either" },
  { id: "sling", label: "Sling", cls: "sling", hand: "either" },
  { id: "bow_short", label: "Short bow", cls: "bow", hand: "left" },
  { id: "arrow", label: "Arrow", cls: "onehand", hand: "either" },
  { id: "crossbow", label: "Crossbow", cls: "crossbow", hand: "right", off: 0.22 },
  { id: "shield_heater", label: "Heater shield", cls: "shield", hand: "left" },
];

export const itemInfo = (id: ItemId) => ITEMS.find((i) => i.id === id)!;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Stretch a unit cylinder between two points (used for animated strings). */
function span(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const d = b.clone().sub(a);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.scale.set(1, d.length(), 1);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
}

export class WeaponFactory {
  private mats: Record<string, THREE.MeshStandardMaterial>;
  private cache = new Map<ItemId, THREE.Group>();

  constructor() {
    const wood = woodTexture();
    const leather = leatherTexture();
    const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
    this.mats = {
      steel: std({ color: "#d3d8de", metalness: 1, roughness: 0.24 }),
      edge: std({ color: "#eef1f5", metalness: 1, roughness: 0.14 }),
      iron: std({ color: "#72767d", metalness: 0.95, roughness: 0.42 }),
      brass: std({ color: "#c3a25a", metalness: 1, roughness: 0.34 }),
      lead: std({ color: "#575b63", metalness: 0.7, roughness: 0.6 }),
      wood: std({ map: wood, bumpMap: wood, bumpScale: 0.6, roughness: 0.62 }),
      leather: std({ map: leather, bumpMap: leather, bumpScale: 1, roughness: 0.6 }),
      darkLeather: std({ color: "#5a3a2c", map: leather, roughness: 0.66 }),
      rope: std({ color: "#c5b38c", roughness: 0.95 }),
      feather: std({ color: "#e4ddcd", roughness: 0.8, side: THREE.DoubleSide }),
      redFeather: std({ color: "#9e2f22", roughness: 0.8, side: THREE.DoubleSide }),
      stone: std({ color: "#8b857a", roughness: 0.9 }),
      heraldry: std({ map: heraldryTexture(), roughness: 0.5, metalness: 0.1 }),
    };
  }

  /** Returns a fresh instance that may be parented anywhere. */
  create(id: ItemId): THREE.Group {
    let proto = this.cache.get(id);
    if (!proto) {
      proto = this.build(id);
      proto.name = id;
      proto.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
      });
      this.cache.set(id, proto);
    }
    // bows and crossbows own mutable strings: rebuild so hooks bind to the instance
    if (id === "bow_short" || id === "crossbow") {
      const g = this.build(id);
      g.name = id;
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = true;
      });
      return g;
    }
    return proto.clone(true);
  }

  private build(id: ItemId): THREE.Group {
    switch (id) {
      case "sword_short":
        return this.sword({ length: 0.5, width: 0.028, grip: 0.1, guard: 0.15, fuller: 0.75 });
      case "sword_long":
        return this.sword({ length: 0.66, width: 0.022, grip: 0.14, guard: 0.21, fuller: 0.3, curved: true });
      case "dagger":
        return this.sword({ length: 0.27, width: 0.018, grip: 0.095, guard: 0.11, fuller: 1, curved: true });
      case "eating_knife":
        return this.knife();
      case "mace":
        return this.mace();
      case "axe_battle":
        return this.axeBattle();
      case "axe_great":
        return this.axeGreat();
      case "hammer_great":
        return this.hammer();
      case "glaive":
        return this.glaive();
      case "shortspear":
        return this.spear();
      case "javelin":
        return this.javelin();
      case "hatchet":
        return this.hatchet();
      case "axe_hand":
        return this.throwingAxe();
      case "dart":
        return this.dart();
      case "sling":
        return this.sling();
      case "bow_short":
        return this.bow();
      case "arrow": {
        const g = new THREE.Group();
        const a = this.createArrow();
        a.position.y = -0.3;
        g.add(a);
        return g;
      }
      case "shield_heater":
        return this.shield();
      case "crossbow":
        return this.crossbow();
    }
  }

  /* ------------------------------- primitives ------------------------------ */
  private mesh(geo: THREE.BufferGeometry, mat: string, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, this.mats[mat]);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  private rod(g: THREE.Object3D, mat: string, y0: number, y1: number, r0: number, r1 = r0, seg = 14) {
    return this.mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, seg), mat, g, 0, (y0 + y1) / 2, 0);
  }

  private band(g: THREE.Object3D, mat: string, y: number, r: number, t = 0.003) {
    const m = this.mesh(new THREE.TorusGeometry(r, t, 6, 20), mat, g, 0, y, 0);
    m.rotation.x = Math.PI / 2;
    return m;
  }

  private wrap(g: THREE.Object3D, y0: number, y1: number, r: number) {
    this.rod(g, "darkLeather", y0, y1, r);
    const n = Math.round((y1 - y0) / 0.012);
    for (let i = 0; i <= n; i++) {
      const b = this.band(g, "leather", lerp(y0, y1, i / n), r, 0.0022);
      b.rotation.y = 0.18;
    }
  }

  /** Faceted blade with central fuller; `profile(t)` gives [back edge z, front edge z, half thickness]. */
  private blade(
    g: THREE.Object3D,
    y0: number,
    y1: number,
    profile: (t: number) => [number, number, number],
    fuller = 0.5,
    mat = "steel",
  ) {
    const geo = gridSurface(
      8,
      30,
      (u, v) => {
        const [b, f, t] = profile(v);
        const mid = (b + f) / 2;
        const i = Math.round(u * 8) % 8;
        const groove = v < 0.72 ? t * fuller : t;
        const ring: [number, number][] = [
          [b, 0],
          [lerp(mid, b, 0.4), t],
          [mid, groove],
          [lerp(mid, f, 0.4), t],
          [f, 0],
          [lerp(mid, f, 0.4), -t],
          [mid, -groove],
          [lerp(mid, b, 0.4), -t],
        ];
        return V(ring[i][1], lerp(y0, y1, v), ring[i][0]);
      },
      { flip: true },
    ).toNonIndexed();
    geo.computeVertexNormals();
    return this.mesh(geo, mat, g);
  }

  /** Extruded plate drawn in the (edge, up) plane. */
  private plate(g: THREE.Object3D, shape: THREE.Shape, depth: number, mat: string, bevel = 0.004) {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
      curveSegments: 18,
    });
    geo.translate(0, 0, -depth / 2);
    geo.rotateY(-Math.PI / 2);
    return this.mesh(geo, mat, g);
  }

  /* --------------------------------- blades -------------------------------- */
  private sword(o: { length: number; width: number; grip: number; guard: number; fuller: number; curved?: boolean }) {
    const g = new THREE.Group();
    const h = o.grip / 2;
    this.wrap(g, -h, h, 0.0135);
    const pommel = this.mesh(new THREE.SphereGeometry(0.023, 20, 14), "steel", g, 0, -h - 0.02, 0);
    pommel.scale.set(0.75, 1, 1);
    this.mesh(new THREE.SphereGeometry(0.007, 10, 8), "brass", g, 0, -h - 0.045, 0);
    this.band(g, "brass", -h, 0.015);
    // crossguard
    const gy = h + 0.008;
    const w = o.guard / 2;
    const quillon = o.curved
      ? [V(0, gy + 0.022, -w), V(0, gy + 0.004, -w * 0.6), V(0, gy, 0), V(0, gy + 0.004, w * 0.6), V(0, gy + 0.022, w)]
      : [V(0, gy, -w), V(0, gy, 0), V(0, gy, w)];
    this.mesh(tube(quillon, (t) => 0.0055 + 0.0035 * Math.sin(t * Math.PI), 24, 8), "steel", g);
    for (const p of [quillon[0], quillon[quillon.length - 1]])
      this.mesh(new THREE.SphereGeometry(0.0085, 12, 10), "steel", g, p.x, p.y, p.z);
    this.mesh(new THREE.BoxGeometry(0.02, 0.024, 0.042), "steel", g, 0, gy, 0);
    const y0 = gy + 0.008;
    this.blade(
      g,
      y0,
      y0 + o.length,
      (t) => {
        const tip = t > 0.82 ? 1 - Math.pow((t - 0.82) / 0.18, 1.6) : 1;
        const wd = o.width * (1 - 0.3 * t) * Math.max(0.01, tip);
        return [-wd, wd, 0.0048 * (1 - 0.5 * t)];
      },
      o.fuller,
    );
    return g;
  }

  private knife() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.048, 0.045, 0.012, 0.0135);
    this.band(g, "brass", 0.046, 0.0135);
    this.band(g, "brass", -0.048, 0.012);
    this.blade(
      g,
      0.048,
      0.16,
      (t) => [-0.008 + Math.max(0, t - 0.7) * 0.026, 0.01 * (1 - Math.pow(t, 3)), 0.0022 * (1 - t * 0.6)],
      1,
    );
    return g;
  }

  /* ------------------------------ blunt & axes ----------------------------- */
  private mace() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.07, 0.4, 0.015);
    this.wrap(g, -0.075, 0.06, 0.017);
    this.mesh(new THREE.SphereGeometry(0.024, 16, 12), "iron", g, 0, -0.085, 0);
    this.rod(g, "iron", 0.36, 0.5, 0.024);
    this.band(g, "brass", 0.36, 0.025, 0.004);
    const s = new THREE.Shape();
    s.moveTo(0.018, 0.37);
    s.lineTo(0.045, 0.4);
    s.lineTo(0.072, 0.445);
    s.lineTo(0.048, 0.465);
    s.lineTo(0.042, 0.495);
    s.lineTo(0.018, 0.5);
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / 6) * Math.PI * 2;
      this.plate(pivot, s, 0.006, "steel", 0.0022);
      g.add(pivot);
    }
    this.mesh(new THREE.ConeGeometry(0.016, 0.05, 8), "iron", g, 0, 0.525, 0);
    return g;
  }

  private axeHead(y: number, reach: number, up: number, beard: number, mirror = 1) {
    const s = new THREE.Shape();
    const m = mirror;
    s.moveTo(0.012 * m, y + 0.045);
    s.quadraticCurveTo(reach * 0.55 * m, y + 0.035, reach * 0.88 * m, y + up);
    s.quadraticCurveTo(reach * 1.18 * m, y - 0.005, reach * 0.82 * m, y - beard);
    s.quadraticCurveTo(reach * 0.62 * m, y - 0.04, 0.012 * m, y - 0.04);
    s.closePath();
    return s;
  }

  private axeBattle() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.12, 0.56, 0.0165);
    this.wrap(g, -0.11, 0.07, 0.018);
    this.plate(g, this.axeHead(0.48, 0.14, 0.09, 0.15), 0.012, "steel");
    this.rod(g, "iron", 0.4, 0.55, 0.021);
    for (const x of [-0.017, 0.017]) this.mesh(new THREE.BoxGeometry(0.005, 0.16, 0.012), "iron", g, x, 0.34, 0);
    this.mesh(new THREE.ConeGeometry(0.014, 0.07, 6), "iron", g, 0, 0.585, 0);
    this.band(g, "brass", -0.12, 0.018, 0.005);
    return g;
  }

  private axeGreat() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.5, 0.74, 0.019);
    this.wrap(g, -0.42, -0.18, 0.021);
    this.wrap(g, -0.08, 0.1, 0.021);
    this.plate(g, this.axeHead(0.6, 0.22, 0.15, 0.17, 1), 0.015, "steel", 0.005);
    this.plate(g, this.axeHead(0.6, 0.22, 0.15, 0.17, -1), 0.015, "steel", 0.005);
    this.rod(g, "iron", 0.5, 0.69, 0.027);
    this.band(g, "brass", 0.5, 0.028, 0.005);
    this.band(g, "brass", 0.69, 0.028, 0.005);
    this.mesh(new THREE.ConeGeometry(0.018, 0.12, 6), "steel", g, 0, 0.8, 0);
    this.mesh(new THREE.ConeGeometry(0.022, 0.06, 8), "iron", g, 0, -0.53, 0).rotation.x = Math.PI;
    return g;
  }

  private hammer() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.5, 0.66, 0.0195);
    this.wrap(g, -0.42, -0.18, 0.0215);
    this.wrap(g, -0.08, 0.1, 0.0215);
    this.mesh(new THREE.BoxGeometry(0.1, 0.12, 0.13), "iron", g, 0, 0.66, 0.02);
    this.mesh(new THREE.BoxGeometry(0.115, 0.135, 0.04), "steel", g, 0, 0.66, 0.1);
    for (const x of [-0.035, 0.035])
      for (const y of [-0.04, 0.04]) {
        const stud = this.mesh(new THREE.ConeGeometry(0.018, 0.022, 4), "iron", g, x, 0.66 + y, 0.13);
        stud.rotation.x = Math.PI / 2;
      }
    const spike = this.mesh(new THREE.ConeGeometry(0.03, 0.15, 4), "steel", g, 0, 0.66, -0.12);
    spike.rotation.x = -Math.PI / 2;
    this.mesh(new THREE.ConeGeometry(0.02, 0.09, 4), "steel", g, 0, 0.765, 0);
    for (const x of [-0.021, 0.021]) this.mesh(new THREE.BoxGeometry(0.006, 0.22, 0.016), "iron", g, x, 0.5, 0);
    this.mesh(new THREE.SphereGeometry(0.028, 14, 10), "iron", g, 0, -0.51, 0);
    return g;
  }

  private hatchet() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.09, 0.27, 0.0135, 0.0125);
    this.plate(g, this.axeHead(0.23, 0.085, 0.05, 0.065), 0.01, "iron", 0.003);
    this.mesh(new THREE.BoxGeometry(0.03, 0.065, 0.045), "iron", g, 0, 0.232, -0.012);
    this.wrap(g, -0.085, 0.035, 0.0145);
    return g;
  }

  private throwingAxe() {
    const g = new THREE.Group();
    const pts = [V(0, -0.09, 0), V(0, 0.12, -0.012), V(0, 0.34, 0.006)];
    this.mesh(tube(pts, 0.0135, 20, 10), "wood", g);
    this.plate(g, this.axeHead(0.3, 0.12, 0.075, 0.07), 0.013, "steel");
    this.mesh(new THREE.BoxGeometry(0.032, 0.07, 0.07), "iron", g, 0, 0.302, -0.025); // weighted poll
    this.wrap(g, -0.085, 0.04, 0.0148);
    return g;
  }

  /* -------------------------------- polearms ------------------------------- */
  private spearHead(g: THREE.Object3D, y: number, len: number, width: number) {
    this.rod(g, "iron", y - 0.1, y + 0.02, 0.019, 0.012);
    this.band(g, "brass", y - 0.095, 0.019, 0.004);
    this.blade(
      g,
      y,
      y + len,
      (t) => {
        const w = t < 0.3 ? lerp(0.012, width, Math.sin((t / 0.3) * Math.PI * 0.5)) : width * (1 - (t - 0.3) / 0.7) + 0.0004;
        return [-w, w, 0.008 * (1 - t * 0.85)];
      },
      1.15,
    );
  }

  private spear() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.65, 0.97, 0.0155, 0.0145);
    this.spearHead(g, 0.97, 0.22, 0.038);
    this.wrap(g, -0.07, 0.08, 0.017);
    this.rod(g, "lead", -0.73, -0.64, 0.022, 0.018);
    this.mesh(new THREE.SphereGeometry(0.022, 12, 10), "lead", g, 0, -0.73, 0);
    return g;
  }

  private javelin() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.55, 0.66, 0.0095, 0.0115);
    this.rod(g, "iron", 0.64, 0.8, 0.008, 0.0045);
    this.blade(g, 0.78, 0.9, (t) => [-0.022 * (1 - t) - 0.0003, 0.022 * (1 - t) + 0.0003, 0.005 * (1 - t)], 1);
    for (const k of [-1, 1]) {
      const barb = this.mesh(new THREE.ConeGeometry(0.005, 0.05, 4), "steel", g, 0, 0.77, k * 0.021);
      barb.rotation.x = Math.PI - k * 0.28;
    }
    this.wrap(g, -0.06, 0.07, 0.0125);
    this.mesh(new THREE.ConeGeometry(0.0095, 0.05, 8), "iron", g, 0, -0.575, 0).rotation.x = Math.PI;
    return g;
  }

  private glaive() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.7, 0.8, 0.0175, 0.0165);
    this.wrap(g, -0.07, 0.09, 0.019);
    this.rod(g, "iron", 0.73, 0.86, 0.022, 0.019);
    this.band(g, "brass", 0.73, 0.022, 0.004);
    const s = new THREE.Shape();
    s.moveTo(-0.014, 0.85);
    s.lineTo(0.024, 0.86);
    s.quadraticCurveTo(0.075, 1.02, 0.052, 1.18);
    s.quadraticCurveTo(0.03, 1.29, -0.022, 1.34);
    s.quadraticCurveTo(-0.005, 1.22, -0.012, 1.1);
    s.lineTo(-0.022, 1.06); // back hook
    s.quadraticCurveTo(-0.07, 1.07, -0.082, 1.125);
    s.quadraticCurveTo(-0.09, 1.02, -0.022, 1.005);
    s.closePath();
    this.plate(g, s, 0.008, "steel", 0.003);
    for (let i = 0; i < 7; i++) {
      const tassel = this.mesh(new THREE.ConeGeometry(0.006, 0.09, 5), "redFeather", g);
      const a = (i / 7) * Math.PI * 2;
      tassel.position.set(Math.cos(a) * 0.022, 0.69, Math.sin(a) * 0.022);
    }
    this.mesh(new THREE.ConeGeometry(0.02, 0.09, 8), "iron", g, 0, -0.74, 0).rotation.x = Math.PI;
    return g;
  }

  /* ------------------------------- projectiles ------------------------------ */
  private fletch(g: THREE.Object3D, y: number, len: number, h: number, mat: string) {
    const s = new THREE.Shape();
    s.moveTo(0.003, y);
    s.lineTo(h, y - 0.015);
    s.quadraticCurveTo(h * 0.9, y + len * 0.6, 0.003, y + len);
    s.closePath();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s), this.mats[i === 0 ? "redFeather" : mat]);
      m.rotation.y = (i / 3) * Math.PI * 2;
      g.add(m);
    }
  }

  /** Arrow with its nock at the origin, pointing +Y. */
  createArrow(length = 0.72): THREE.Group {
    const g = new THREE.Group();
    this.rod(g, "wood", 0, length - 0.05, 0.0042, 0.0042, 8);
    this.rod(g, "steel", length - 0.06, length - 0.035, 0.0055, 0.005, 8);
    this.mesh(new THREE.ConeGeometry(0.0095, 0.05, 4), "steel", g, 0, length - 0.012, 0);
    this.fletch(g, 0.035, 0.085, 0.022, "feather");
    this.rod(g, "brass", -0.006, 0.014, 0.0058, 0.0058, 8);
    return g;
  }

  private dart() {
    const g = new THREE.Group();
    this.rod(g, "wood", -0.15, 0.09, 0.007, 0.0085);
    this.mesh(new THREE.SphereGeometry(0.02, 16, 12), "lead", g, 0, 0.11, 0).scale.set(1, 1.5, 1);
    this.rod(g, "iron", 0.13, 0.23, 0.0048, 0.003, 8);
    this.mesh(new THREE.ConeGeometry(0.01, 0.042, 4), "steel", g, 0, 0.25, 0);
    this.fletch(g, -0.145, 0.085, 0.034, "feather");
    return g;
  }

  private sling() {
    const g = new THREE.Group();
    // hangs along +Z, which is "down" for a relaxed hand
    for (const k of [-1, 1]) {
      const pts = [V(k * 0.004, 0, 0), V(k * 0.012, k * 0.006, 0.2), V(k * 0.034, k * 0.004, 0.42)];
      this.mesh(tube(pts, 0.0032, 24, 6), "rope", g);
    }
    const loop = this.mesh(new THREE.TorusGeometry(0.014, 0.0035, 6, 16), "rope", g);
    loop.rotation.y = Math.PI / 2;
    const cup = this.mesh(new THREE.SphereGeometry(0.042, 20, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), "leather", g, 0, 0, 0.415);
    cup.rotation.x = Math.PI / 2;
    cup.scale.set(1, 1, 0.7);
    (cup.material as THREE.Material).side = THREE.DoubleSide;
    this.mesh(new THREE.DodecahedronGeometry(0.021), "stone", g, 0, 0, 0.432);
    return g;
  }

  /* -------------------------------- ranged --------------------------------- */
  private bow() {
    const g = new THREE.Group();
    const tipY = 0.56;
    const tipZ = -0.15;
    const pts = [
      V(0, -tipY - 0.035, tipZ - 0.012),
      V(0, -tipY, tipZ),
      V(0, -0.38, -0.05),
      V(0, -0.16, -0.004),
      V(0, 0, 0),
      V(0, 0.16, -0.004),
      V(0, 0.38, -0.05),
      V(0, tipY, tipZ),
      V(0, tipY + 0.035, tipZ - 0.012),
    ];
    this.mesh(tube(pts, (t) => 0.006 + 0.01 * Math.sin(t * Math.PI), 60, 10), "wood", g);
    this.wrap(g, -0.06, 0.06, 0.018);
    for (const k of [-1, 1]) this.mesh(new THREE.SphereGeometry(0.009, 10, 8), "brass", g, 0, k * tipY, tipZ);
    const cyl = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 5);
    const s1 = this.mesh(cyl, "rope", g);
    const s2 = this.mesh(cyl, "rope", g);
    const top = V(0, tipY, tipZ);
    const bottom = V(0, -tipY, tipZ);
    const nocked = this.createArrow();
    nocked.visible = false;
    g.add(nocked);
    g.userData.setNock = (p: THREE.Vector3 | null) => {
      const n = p ?? V(0, 0, tipZ);
      span(s1, bottom, n);
      span(s2, n, top);
      nocked.visible = !!p;
      if (p) {
        const rest = V(0.014, 0.02, 0.0); // arrow rest beside the grip
        nocked.position.copy(p);
        nocked.quaternion.setFromUnitVectors(V(0, 1, 0), rest.sub(p).normalize());
      }
    };
    g.userData.setNock(null);
    return g;
  }

  private crossbow() {
    // stock along +Y (bolt direction); top of the weapon faces -Z, trigger +Z
    const g = new THREE.Group();
    this.mesh(new THREE.BoxGeometry(0.036, 0.56, 0.045), "wood", g, 0, 0.11, -0.035);
    this.mesh(new THREE.BoxGeometry(0.04, 0.15, 0.075), "wood", g, 0, -0.2, -0.012);
    this.mesh(tube([V(0, -0.02, -0.012), V(0, -0.015, 0.022), V(0, 0.03, 0.026), V(0, 0.085, -0.012)], 0.004, 16, 6), "iron", g);
    this.wrap(g, -0.05, 0.05, 0.02);
    const prod = [V(-0.3, 0.27, -0.03), V(-0.18, 0.345, -0.035), V(0, 0.38, -0.035), V(0.18, 0.345, -0.035), V(0.3, 0.27, -0.03)];
    this.mesh(tube(prod, (t) => 0.007 + 0.01 * Math.sin(t * Math.PI), 40, 8), "iron", g);
    const stirrup = this.mesh(new THREE.TorusGeometry(0.052, 0.007, 8, 20, Math.PI), "iron", g, 0, 0.392, -0.03);
    stirrup.rotation.x = 0;
    this.mesh(new THREE.BoxGeometry(0.046, 0.04, 0.052), "brass", g, 0, 0.37, -0.035);
    this.mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.042, 12), "brass", g, 0, 0.13, -0.058).rotation.z = Math.PI / 2;
    const cyl = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 5);
    const s1 = this.mesh(cyl, "rope", g);
    const s2 = this.mesh(cyl, "rope", g);
    const bolt = this.createArrow(0.33);
    bolt.position.set(0, 0.13, -0.064);
    g.add(bolt);
    g.userData.setCocked = (cocked: boolean) => {
      const n = V(0, cocked ? 0.13 : 0.268, -0.058);
      span(s1, V(-0.3, 0.27, -0.035), n);
      span(s2, n, V(0.3, 0.27, -0.035));
      bolt.visible = cocked;
    };
    g.userData.setCocked(true);
    return g;
  }

  /* --------------------------------- shield -------------------------------- */
  private shield() {
    const g = new THREE.Group();
    const top = 0.25;
    const bottom = -0.37;
    const half = 0.255;
    const width = (v: number) => (v < 0.32 ? half : half * Math.pow(Math.max(0, Math.cos(((v - 0.32) / 0.68) * Math.PI * 0.5)), 0.7));
    const face = (u: number, v: number, depth: number) => {
      const x = (u * 2 - 1) * width(v);
      return V(x, lerp(top, bottom, v), 0.07 + depth - Math.pow(x / half, 2) * 0.075);
    };
    this.mesh(
      gridSurface(30, 36, (u, v) => face(u, 1 - v, 0.008)),
      "heraldry",
      g,
    );
    this.mesh(
      gridSurface(30, 36, (u, v) => face(u, 1 - v, -0.008), { flip: true }),
      "wood",
      g,
    );
    const rim: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) rim.push(face(0, i / 20, 0));
    for (let i = 19; i >= 0; i--) rim.push(face(1, i / 20, 0));
    for (let i = 9; i >= 0; i--) rim.push(face(i / 10, 0, 0));
    this.mesh(tube(rim, 0.011, 160, 8), "steel", g);
    for (let i = 1; i < rim.length - 1; i += 4) {
      const p = rim[i];
      this.mesh(new THREE.SphereGeometry(0.0055, 8, 6), "brass", g, p.x, p.y, p.z + 0.012);
    }
    // hand grip (vertical, at the origin) and forearm strap behind the board
    this.mesh(tube([V(0, -0.075, 0.062), V(0, -0.055, 0.004), V(0, 0.055, 0.004), V(0, 0.075, 0.062)], 0.0125, 24, 8), "leather", g);
    for (const x of [-0.11, -0.17]) {
      this.mesh(tube([V(x, -0.085, 0.05), V(x - 0.008, -0.04, 0.006), V(x - 0.008, 0.04, 0.006), V(x, 0.085, 0.05)], 0.0085, 20, 8), "darkLeather", g);
    }
    this.mesh(tube([V(-0.18, 0.19, 0.03), V(0, 0.12, -0.005), V(0.17, 0.19, 0.03)], 0.006, 20, 6), "darkLeather", g);
    return g;
  }
}
