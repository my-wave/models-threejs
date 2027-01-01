/**
 * Procedural clutter: barrels, loose tyres, concrete barriers, rubble, planks,
 * scrap sheets, dead grass, utility poles and ruined building frames. Each
 * material group is merged into a single draw call.
 */
import * as THREE from 'three';
import { box, mergeAll, prep, rod, v3 } from '../cars/geometry';
import { createRng } from '../damage/DeformationManager';
import { createSurfaceMaterial } from '../shaders/SnowOverlay';
import { terrainHeight } from './Terrain';

type Key = 'barrelRed' | 'barrelBlue' | 'rubber' | 'concrete' | 'wood' | 'scrap' | 'rock' | 'grass' | 'ruin' | 'metal';

const MATERIALS: Record<Key, () => THREE.MeshStandardMaterial> = {
  barrelRed: () => createSurfaceMaterial({ color: 0x7a2416, roughness: 0.6, metalness: 0.4, rust: 0.6 }),
  barrelBlue: () => createSurfaceMaterial({ color: 0x1f3d52, roughness: 0.6, metalness: 0.4, rust: 0.55 }),
  rubber: () => createSurfaceMaterial({ color: 0x131313, roughness: 0.9, rust: 0 }),
  concrete: () => createSurfaceMaterial({ color: 0x77736b, roughness: 0.95, rust: 0.18, flatShading: true }),
  wood: () => createSurfaceMaterial({ color: 0x4a3623, roughness: 0.9, rust: 0, flatShading: true }),
  scrap: () => createSurfaceMaterial({ color: 0x5b6165, roughness: 0.55, metalness: 0.7, rust: 0.75, side: THREE.DoubleSide, flatShading: true }),
  rock: () => createSurfaceMaterial({ color: 0x5f564a, roughness: 1, rust: 0, flatShading: true }),
  grass: () => createSurfaceMaterial({ color: 0x7c6a3a, roughness: 1, rust: 0, side: THREE.DoubleSide }),
  ruin: () => createSurfaceMaterial({ color: 0x57524c, roughness: 0.95, rust: 0.25, flatShading: true }),
  metal: () => createSurfaceMaterial({ color: 0x33302c, roughness: 0.6, metalness: 0.6, rust: 0.6 }),
};

export function createDebris(avoid: THREE.Vector3[]): THREE.Group {
  const rng = createRng(1337);
  const range = (a: number, b: number) => a + (b - a) * rng();
  const buckets = new Map<Key, THREE.BufferGeometry[]>();
  const add = (key: Key, ...g: THREE.BufferGeometry[]) => {
    const list = buckets.get(key) ?? [];
    list.push(...g);
    buckets.set(key, list);
  };

  /** Random spot in an annulus that keeps clear of the parked cars. */
  const spot = (rMin: number, rMax: number): THREE.Vector3 => {
    for (let i = 0; i < 40; i++) {
      const a = rng() * Math.PI * 2;
      const r = range(rMin, rMax);
      const p = v3(Math.cos(a) * r * 1.25, 0, Math.sin(a) * r);
      if (avoid.every((c) => Math.hypot(c.x - p.x, c.z - p.z) > 3.1)) {
        p.y = terrainHeight(p.x, p.z);
        return p;
      }
    }
    return v3(rMax, terrainHeight(rMax, rMax), rMax);
  };

  const place = (g: THREE.BufferGeometry, p: THREE.Vector3, ry = rng() * Math.PI * 2) => g.rotateY(ry).translate(p.x, p.y, p.z);

  // Oil drums
  const barrel = () => {
    const pts = [[0.001, 0], [0.28, 0], [0.3, 0.02], [0.285, 0.05], [0.285, 0.28], [0.305, 0.3], [0.285, 0.32], [0.285, 0.56], [0.305, 0.58], [0.285, 0.6], [0.285, 0.83], [0.3, 0.86], [0.27, 0.88], [0.001, 0.86]];
    return prep(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 18));
  };
  for (let i = 0; i < 26; i++) {
    const g = barrel();
    const p = spot(3, 20);
    if (rng() < 0.35) {
      g.rotateZ(Math.PI / 2).translate(0.44, 0.29, 0);
    }
    add(rng() < 0.6 ? 'barrelRed' : 'barrelBlue', place(g, p));
  }

  // Loose and stacked tyres
  const tyre = () => prep(new THREE.TorusGeometry(0.24, 0.095, 10, 28)).rotateX(Math.PI / 2);
  for (let i = 0; i < 18; i++) {
    const p = spot(3, 18);
    const stack = rng() < 0.25 ? 3 : 1;
    for (let k = 0; k < stack; k++) {
      add('rubber', tyre().translate(p.x + range(-0.06, 0.06), p.y + 0.095 + k * 0.18, p.z + range(-0.06, 0.06)));
    }
  }

  // Jersey barriers along the lot edge
  const profile = new THREE.Shape();
  [[-0.3, 0], [0.3, 0], [0.3, 0.08], [0.13, 0.3], [0.08, 0.82], [-0.08, 0.82], [-0.13, 0.3], [-0.3, 0.08]]
    .forEach(([x, y], i) => (i ? profile.lineTo(x, y) : profile.moveTo(x, y)));
  for (let i = 0; i < 16; i++) {
    const g = prep(new THREE.ExtrudeGeometry(profile, { depth: 1.9, bevelEnabled: false })).translate(0, 0, -0.95);
    g.rotateY(Math.PI / 2 + range(-0.22, 0.22));
    const x = -17 + i * 2.3 + range(-0.3, 0.3);
    if (rng() > 0.2) add('concrete', g.translate(x, 0, -11 + range(-0.5, 0.5)));
    else g.dispose();
  }

  // Rubble, rocks and broken masonry
  for (let i = 0; i < 340; i++) {
    const p = spot(2, 34);
    const s = rng() ** 3 * 0.34 + 0.035;
    const g = prep(new THREE.IcosahedronGeometry(s, 0));
    g.scale(range(0.7, 1.5), range(0.4, 0.9), range(0.7, 1.3));
    g.rotateX(rng() * 3).rotateY(rng() * 3);
    add(rng() < 0.3 ? 'concrete' : 'rock', g.translate(p.x, p.y + s * 0.2, p.z));
  }

  // Planks, cardboard-sized junk and bent sheet metal
  for (let i = 0; i < 60; i++) {
    const p = spot(2.5, 20);
    add('wood', place(box(range(0.6, 1.8), 0.035, range(0.08, 0.16), 0, 0.03, 0, range(-0.05, 0.05), 0, range(-0.05, 0.05)), p));
  }
  for (let i = 0; i < 28; i++) {
    const p = spot(3, 20);
    const sheet = new THREE.PlaneGeometry(range(0.5, 1.4), range(0.4, 1.0), 4, 3);
    const pos = sheet.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 9) * 0.03 + rng() * 0.05);
    sheet.rotateX(-Math.PI / 2 + range(-0.12, 0.12));
    add('scrap', place(prep(sheet).translate(0, 0.07, 0), p));
  }

  // Dead grass tufts
  for (let i = 0; i < 420; i++) {
    const p = spot(9, 38);
    if (Math.abs(p.x) < 14 && Math.abs(p.z) < 9 && rng() < 0.85) continue;
    for (let k = 0; k < 6; k++) {
      const blade = prep(new THREE.ConeGeometry(0.012, range(0.15, 0.45), 3)).translate(0, 0.14, 0);
      blade.rotateZ(range(-0.6, 0.6)).rotateY(rng() * 6);
      add('grass', blade.translate(p.x + range(-0.1, 0.1), p.y, p.z + range(-0.1, 0.1)));
    }
  }

  // Leaning utility poles with sagging wires
  const tips: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const base = v3(-32 + i * 13, 0, -14.5 + range(-1, 1));
    base.y = terrainHeight(base.x, base.z);
    const tip = base.clone().add(v3(range(-0.8, 0.8), 7.2, range(-0.5, 0.5)));
    add('wood', rod(base, tip, 0.13, 7));
    add('wood', box(0.12, 0.12, 1.7, tip.x, tip.y - 0.3, tip.z, range(-0.15, 0.15)));
    tips.push(tip.clone().add(v3(0, -0.22, 0.7)));
  }
  for (let i = 0; i < tips.length - 1; i++) {
    const mid = tips[i].clone().lerp(tips[i + 1], 0.5).add(v3(0, -range(0.8, 2.4), 0));
    const wire = new THREE.QuadraticBezierCurve3(tips[i], mid, tips[i + 1]);
    add('metal', prep(new THREE.TubeGeometry(wire, 20, 0.014, 4)));
  }

  // Ruined building skeletons on the horizon
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + range(-0.08, 0.08);
    const r = range(48, 75);
    const c = v3(Math.cos(a) * r, 0, Math.sin(a) * r);
    c.y = terrainHeight(c.x, c.z) - 0.4;
    const bays = Math.floor(range(2, 5));
    const floors = Math.floor(range(2, 6));
    const ry = -a + Math.PI / 2 + range(-0.3, 0.3);
    for (let x = 0; x <= bays; x++) {
      for (const z of [-2, 2]) {
        const h = floors * 3 * range(0.5, 1.1);
        add('ruin', box(0.45, h, 0.45, (x - bays / 2) * 3.4, h / 2, z).rotateY(ry).translate(c.x, c.y, c.z));
      }
    }
    for (let f = 1; f <= floors; f++) {
      for (let x = 0; x < bays; x++) {
        if (rng() < 0.28 + f * 0.07) continue;
        const slabG = box(3.45, 0.28, 4.5, (x - bays / 2 + 0.5) * 3.4, f * 3, 0, 0, 0, rng() < 0.12 ? range(-0.35, 0.35) : 0);
        add('ruin', slabG.rotateY(ry).translate(c.x, c.y, c.z));
        if (rng() < 0.55) {
          add('ruin', box(3.4, range(0.8, 2.6), 0.2, (x - bays / 2 + 0.5) * 3.4, f * 3 - 1.8, -2).rotateY(ry).translate(c.x, c.y, c.z));
        }
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'debris';
  for (const [key, list] of buckets) {
    const mesh = new THREE.Mesh(mergeAll(list), MATERIALS[key]());
    mesh.name = key;
    mesh.castShadow = key !== 'grass' && key !== 'ruin';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
