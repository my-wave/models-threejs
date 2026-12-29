import * as THREE from "three";
import { WeaponFactory, type ItemId } from "./vendor/WeaponFactory";
import { gridSurface, tube } from "./vendor/geometry";
import type { DwarfMaterials, MaterialKey } from "./DwarfMaterials";
import type { WeaponId } from "./DwarfAnimationEngine";

export type ItemKind = "weapon" | "shield" | "bow";

export interface ItemData {
  id?: string;
  kind: ItemKind;
  twoHanded: boolean;
  tip: number;
  butt: number;
}

export const WEAPON_LABELS: Record<WeaponId, string> = {
  halberd: "Vanguard halberd",
  sword_long: "Longsword",
  sword_short: "Short sword",
  axe_battle: "Battle axe",
  mace: "Flanged mace",
  hammer_great: "Great hammer",
  axe_great: "Great axe",
  glaive: "Glaive",
  shortspear: "Short spear",
  javelin: "Javelin",
  axe_hand: "Throwing axe",
  hatchet: "Hatchet",
  dagger: "Dagger",
  shield_heater: "Heater shield",
  bow_short: "Short bow",
  crossbow: "Crossbow",
};

const TWO_HANDED = new Set<WeaponId>(["halberd", "hammer_great", "axe_great", "glaive", "shortspear", "crossbow"]);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Procedural arsenal: the signature halberd plus the models-threejs "character-hero" weapons. */
export class DwarfArmory {
  private factory = new WeaponFactory();
  private mats: DwarfMaterials;

  constructor(mats: DwarfMaterials) {
    this.mats = mats;
  }

  create(id: WeaponId): THREE.Group {
    const item = id === "halberd" ? this.halberd() : this.factory.create(id as ItemId);
    if (id !== "halberd") this.reforge(item);
    item.name = id;
    item.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
    });
    const box = new THREE.Box3().setFromObject(item);
    const data: ItemData = {
      id,
      kind: id === "shield_heater" ? "shield" : id === "bow_short" ? "bow" : "weapon",
      twoHanded: TWO_HANDED.has(id),
      tip: box.max.y,
      butt: -box.min.y,
    };
    Object.assign(item.userData, data);
    return item;
  }

  arrow(length = 0.72) {
    const a = this.factory.createArrow(length);
    this.reforge(a);
    return a;
  }

  /** Swap the source repo's flat metals for the dwarf's weathered PBR steel. */
  private reforge(item: THREE.Object3D) {
    item.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (!m.color || m.map) return;
      const hex = m.color.getHexString();
      if (hex === "d3d8de" || hex === "eef1f5") mesh.material = this.mats.all.steel;
      else if (hex === "72767d" || hex === "575b63") mesh.material = this.mats.all.darkSteel;
      else if (hex === "c3a25a") mesh.material = this.mats.all.brass;
    });
  }

  private mesh(g: THREE.Object3D, geo: THREE.BufferGeometry, mat: MaterialKey | "wood", y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat === "wood" ? this.mats.wood : this.mats.all[mat]);
    m.position.set(0, y, z);
    g.add(m);
    return m;
  }

  /**
   * Signature polearm. Origin = main grip, +Y = axe head, +Z = bearded blade.
   * Ash haft ~1.6 m, armour-piercing beak, diamond thrusting point and butt spike.
   */
  private halberd(): THREE.Group {
    const g = new THREE.Group();
    const rod = (mat: MaterialKey | "wood", y0: number, y1: number, r0: number, r1 = r0, seg = 16) =>
      this.mesh(g, new THREE.CylinderGeometry(r1, r0, y1 - y0, seg), mat, (y0 + y1) / 2);
    const band = (y: number, r: number, t = 0.006, mat: MaterialKey = "steel") => {
      const m = this.mesh(g, new THREE.TorusGeometry(r, t, 8, 24), mat, y);
      m.rotation.x = Math.PI / 2;
    };
    rod("wood", -0.6, 0.86, 0.0185, 0.02);

    /* leather grip wraps */
    for (const [a, b] of [
      [-0.055, 0.07],
      [0.27, 0.39],
    ]) {
      rod("darkLeather", a, b, 0.0215);
      for (let y = a; y <= b + 0.001; y += 0.0156) band(y, 0.0213, 0.0027, "darkLeather");
    }

    /* socket, langets and rivets */
    rod("steel", 0.74, 0.99, 0.031, 0.027);
    for (const y of [0.745, 0.79, 0.985]) band(y, 0.0315, 0.0065);
    for (const x of [-0.021, 0.021]) {
      const l = this.mesh(g, new THREE.BoxGeometry(0.006, 0.28, 0.017), "darkSteel", 0.62);
      l.position.x = x;
      for (const y of [0.52, 0.6, 0.68]) {
        const rv = this.mesh(g, new THREE.SphereGeometry(0.0065, 8, 6), "steel", y);
        rv.position.x = x * 1.14;
      }
    }

    /* broad bearded axe blade: shape drawn as (forward, up) */
    const blade = new THREE.Shape();
    blade.moveTo(0.02, 0.955);
    blade.quadraticCurveTo(0.1, 0.95, 0.215, 1.045);
    blade.quadraticCurveTo(0.295, 0.9, 0.225, 0.69);
    blade.quadraticCurveTo(0.17, 0.775, 0.095, 0.77);
    blade.quadraticCurveTo(0.055, 0.8, 0.052, 0.845);
    blade.lineTo(0.02, 0.835);
    blade.closePath();
    /* keep the head in proportion to the dwarf */
    const shrink = (geo: THREE.BufferGeometry) => geo.translate(0, -0.87, 0).scale(1, 0.74, 0.74).translate(0, 0.87, 0);
    const plate = (shape: THREE.Shape, depth: number, bevel: number, mat: MaterialKey) => {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 2,
        curveSegments: 24,
      });
      geo.translate(0, 0, -depth / 2);
      geo.rotateY(-Math.PI / 2);
      shrink(geo);
      return this.mesh(g, geo, mat);
    };
    plate(blade, 0.007, 0.004, "darkSteel");
    // honed cutting edge
    const edge = tube(
      new THREE.QuadraticBezierCurve3(V(0, 1.045, 0.215), V(0, 0.9, 0.3), V(0, 0.69, 0.225)).getPoints(16),
      (t) => 0.0012 + 0.0035 * Math.sin(t * Math.PI),
      32,
      6,
    );
    shrink(edge);
    this.mesh(g, edge, "steel");

    /* curved armour-piercing beak */
    const beak = new THREE.Shape();
    beak.moveTo(-0.02, 0.945);
    beak.quadraticCurveTo(-0.14, 0.96, -0.245, 0.78);
    beak.quadraticCurveTo(-0.13, 0.875, -0.02, 0.84);
    beak.closePath();
    plate(beak, 0.012, 0.006, "darkSteel");

    /* diamond cross-section points */
    const spear = (y0: number, len: number, width: number, dir: 1 | -1) => {
      const geo = gridSurface(
        4,
        16,
        (u, v) => {
          const w = v < 0.28 ? 0.014 + (width - 0.014) * Math.sin((v / 0.28) * Math.PI * 0.5) : width * (1 - (v - 0.28) / 0.72) + 0.0003;
          const a = u * Math.PI * 2;
          return V(Math.sin(a) * w * 0.45, y0 + dir * v * len, Math.cos(a) * w);
        },
        { flip: dir < 0 },
      ).toNonIndexed();
      geo.computeVertexNormals();
      this.mesh(g, geo, "steel");
    };
    spear(0.99, 0.19, 0.038, 1);

    /* counterweight and butt spike */
    rod("steel", -0.68, -0.57, 0.022, 0.028);
    for (const y of [-0.575, -0.615, -0.675]) band(y, 0.027, 0.0065);
    spear(-0.68, 0.14, 0.045, -1);
    return g;
  }

  /** Back quiver shown while a bow is carried. */
  quiver(): THREE.Group {
    const g = new THREE.Group();
    this.mesh(g, new THREE.CylinderGeometry(0.062, 0.046, 0.42, 20, 1, true), "leather", 0);
    this.mesh(g, new THREE.CircleGeometry(0.046, 20), "darkLeather", -0.21).rotation.x = Math.PI / 2;
    for (const y of [0.21, 0.05, -0.2]) {
      const t = this.mesh(g, new THREE.TorusGeometry(y > 0.1 ? 0.063 : 0.053, 0.008, 8, 24), "darkLeather", y);
      t.rotation.x = Math.PI / 2;
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const arrow = this.arrow(0.5);
      // nock and fletching up
      arrow.rotation.set(Math.PI + Math.sin(a) * 0.06, i, Math.cos(a) * 0.06);
      arrow.position.set(Math.cos(a) * 0.03, 0.34 + (i % 3) * 0.012, Math.sin(a) * 0.03);
      g.add(arrow);
    }
    return g;
  }
}
