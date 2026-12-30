/**
 * The troll's gnarled root club, in the source repo's weapon convention
 * (origin = grip, +Y = business end). Built at troll scale.
 */
import * as THREE from "three";
import { gridSurface, lerp } from "./geometry";
import { mulberry32 } from "./textures";
import { ironMaterial, woodMaterial } from "../TrollShaders";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function limbGeo(points: THREE.Vector3[], radius: (t: number) => number, gnarl: number, seg: number, radial = 14) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(seg, false);
  return gridSurface(
    radial,
    seg,
    (u, v) => {
      const i = Math.round(v * seg);
      const a = u * Math.PI * 2;
      const knot = 1 + gnarl * (Math.sin(a * 3 + v * 17) * 0.5 + Math.sin(a * 5 - v * 31) * 0.3 + Math.sin(v * 43) * 0.3);
      const r = radius(v) * knot;
      return curve
        .getPointAt(v)
        .addScaledVector(frames.normals[i], Math.cos(a) * r)
        .addScaledVector(frames.binormals[i], Math.sin(a) * r);
    },
    { closed: true },
  );
}

export function createClub(): THREE.Group {
  const g = new THREE.Group();
  g.name = "club";
  const wood = woodMaterial();
  wood.vertexColors = false;
  wood.color.set("#6f4428");
  const endWood = wood.clone();
  endWood.onBeforeCompile = wood.onBeforeCompile;
  endWood.customProgramCacheKey = wood.customProgramCacheKey;
  endWood.color.set("#a57a4d");
  const iron = ironMaterial();
  iron.vertexColors = false;
  iron.color.set("#6d6a64");

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material = wood) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const knob = (p: THREE.Vector3, r: number, mat: THREE.Material = wood) => {
    const geo = new THREE.IcosahedronGeometry(r, 1);
    add(geo, mat).position.copy(p);
  };

  // shaft
  add(limbGeo([V(0, -0.3, 0), V(0.012, -0.1, 0), V(-0.008, 0.2, 0.012), V(0.015, 0.5, -0.01), V(0, 0.82, 0)], (t) => lerp(0.045, 0.085, t * t), 0.14, 48));
  // swollen root head
  const head = new THREE.IcosahedronGeometry(0.13, 3);
  const p = head.getAttribute("position") as THREE.BufferAttribute;
  const q = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i);
    const k = 1 + 0.18 * Math.sin(q.x * 60) * Math.sin(q.y * 47 + 1) + 0.12 * Math.sin(q.z * 71);
    q.multiplyScalar(k);
    p.setXYZ(i, q.x, q.y * 1.15 + 0.88, q.z);
  }
  head.computeVertexNormals();
  add(head);

  const rnd = mulberry32(77);
  const prong = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number) => {
    dir.normalize();
    const mid = from.clone().addScaledVector(dir, len * 0.55).add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.07));
    const end = from.clone().addScaledVector(dir, len);
    add(limbGeo([from, mid, end], (t) => lerp(r, r * 0.62, t), 0.12, 14, 9));
    knob(end, r * 0.85);
    knob(end.clone().addScaledVector(dir, r * 0.55), r * 0.45, endWood);
  };
  const top = V(0, 0.9, 0);
  prong(top, V(0.1, 1, 0), 0.25, 0.048);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    prong(V(0, 0.82 + (i % 2) * 0.1, 0), V(Math.cos(a), 0.15 + (i % 3) * 0.3, Math.sin(a)), 0.21 + rnd() * 0.06, 0.044);
  }
  // splayed butt root
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    prong(V(0, -0.29, 0), V(Math.cos(a), -0.6, Math.sin(a)), 0.13, 0.03);
  }
  // iron studs driven into the head
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const y = 0.8 + (i / 9) * 0.17;
    const dir = V(Math.cos(a), (y - 0.88) * 3, Math.sin(a)).normalize();
    const geo = new THREE.ConeGeometry(0.022, 0.09, 5);
    const m = add(geo, iron);
    m.position.set(0, y, 0).addScaledVector(dir, 0.155);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
  }
  return g;
}
