import * as THREE from "three";
import type { ClipDef, Equip } from "./clips";
import { restOnFloor, solve, type Solved } from "./pose";
import { BONE_NAMES } from "./rig";

export const FPS = 30;

export function equipScales(e: Equip): Record<string, number> {
  return {
    prop_sword: e.sword === "hand" ? 1 : 0,
    prop_sword_back: e.sword === "back" ? 1 : 0,
    prop_dagger: e.dagger ? 1 : 0,
    prop_bow: e.bow ? 1 : 0,
    prop_nock: e.bow ? 1 : 0,
    prop_crossbow: e.crossbow ? 1 : 0,
    prop_shield: e.shield ? 1 : 0,
    prop_axe: e.axe ? 1 : 0,
    prop_javelin: e.javelin ? 1 : 0,
    prop_arrow: 0,
    prop_bolt: 0,
    prop_sand: 0,
  };
}

/** Spring bones: gravity + head inertia, evaluated at bake time so it exports. */
const HAIR: [string, number, number, number][] = [
  // bone, gain, stiffness, damping
  ["hair_back_01", 0.3, 90, 11],
  ["hair_back_02", 0.3, 65, 8],
  ["hair_back_03", 0.4, 48, 6.5],
  ["hair_side_L", 0.35, 80, 9],
  ["hair_side_R", 0.35, 80, 9],
  ["hair_bangs_L", 0.12, 140, 14],
  ["hair_bangs_R", 0.12, 140, 14],
];

export function createHairSim() {
  const state = HAIR.map(() => ({ x: 0, z: 0, vx: 0, vz: 0 }));
  let prev: THREE.Vector3 | null = null;
  const clamp = THREE.MathUtils.clamp;
  return (s: Solved, dt: number) => {
    const head = s.head;
    const world = head.wp.clone().applyQuaternion(s.root.q).add(s.root.p);
    const q = s.root.q.clone().multiply(head.wq);
    const inv = q.clone().invert();
    const g = new THREE.Vector3(0, -1, 0).applyQuaternion(inv);
    const vel = prev && prev.distanceTo(world) < 0.3 ? world.clone().sub(prev).divideScalar(dt).clampLength(0, 4).applyQuaternion(inv) : new THREE.Vector3();
    prev = world;
    const gx = clamp(Math.atan2(-g.z, -g.y), -0.55, 0.6);
    const gz = clamp(Math.atan2(g.x, -g.y), -0.6, 0.6);
    HAIR.forEach(([bone, gain, k, c], i) => {
      const st = state[i];
      const tx = clamp(gx * gain + vel.z * 0.11 * gain * 2, -0.3, 0.45);
      const tz = clamp(gz * gain - vel.x * 0.09 * gain * 2, -0.35, 0.35);
      for (let n = 0; n < 2; n++) {
        const h = dt / 2;
        st.vx += ((tx - st.x) * k - st.vx * c) * h;
        st.vz += ((tz - st.z) * k - st.vz * c) * h;
        st.x += st.vx * h;
        st.z += st.vz * h;
      }
      s[bone].q.setFromEuler(new THREE.Euler(st.x, 0, st.z));
    });
  };
}

export function bake(def: ClipDef, rootMotion: boolean): THREE.AnimationClip {
  const frames = Math.round(def.dur * FPS);
  const sim = createHairSim();
  const evalFrame = (f: number) => {
    const t = Math.min(def.dur, f / FPS);
    const { pose, extras } = def.fn(t);
    const s = solve(pose, { ...extras, scale: { ...equipScales(def.equip), ...extras.scale } });
    if (!rootMotion) s.root.p.set(0, 0, 0);
    // gait root translation keeps accumulating; in-place zeroes it above
    sim(s, 1 / FPS);
    restOnFloor(s, "hair_back_01", new THREE.Vector3(0, -0.45, -0.12), 0.07);
    return s;
  };
  if (def.loop) for (let f = 0; f < frames; f++) evalFrame(f);

  const times: number[] = [];
  const quat: Record<string, number[]> = {};
  const pos: Record<string, number[]> = {};
  const scl: Record<string, number[]> = {};
  const animatedPos = BONE_NAMES.filter((n) => n === "root" || n === "hips" || n.startsWith("prop_") || n.startsWith("ik_") || n.startsWith("pole_"));
  for (const n of BONE_NAMES) quat[n] = [];
  for (const n of animatedPos) pos[n] = [];
  for (const n of BONE_NAMES) if (n.startsWith("prop_")) scl[n] = [];

  for (let f = 0; f <= frames; f++) {
    // seamless loops: final key repeats the first phase (root keeps travelling)
    const s = evalFrame(f);
    times.push(f / FPS);
    for (const n of BONE_NAMES) {
      const q = s[n].q.normalize();
      const a = quat[n];
      const k = a.length;
      const sign = k && a[k - 4] * q.x + a[k - 3] * q.y + a[k - 2] * q.z + a[k - 1] * q.w < 0 ? -1 : 1;
      a.push(q.x * sign, q.y * sign, q.z * sign, q.w * sign);
    }
    for (const n of animatedPos) pos[n].push(s[n].p.x, s[n].p.y, s[n].p.z);
    for (const n in scl) {
      const v = Math.max(0.0001, s[n].s);
      scl[n].push(v, v, v);
    }
  }
  const tracks: THREE.KeyframeTrack[] = [
    ...BONE_NAMES.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, quat[n])),
    ...animatedPos.map((n) => new THREE.VectorKeyframeTrack(`${n}.position`, times, pos[n])),
    ...Object.keys(scl).map((n) => new THREE.VectorKeyframeTrack(`${n}.scale`, times, scl[n])),
  ];
  // collapse channels that never move to two keys (much smaller export)
  for (const tr of tracks) {
    const n = tr.getValueSize();
    const a = tr.values;
    if (a.every((x, i) => Math.abs(x - a[i % n]) < 1e-5)) {
      tr.times = new Float32Array([0, frames / FPS]);
      tr.values = new Float32Array([...a.slice(0, n), ...a.slice(0, n)]);
    }
  }
  return new THREE.AnimationClip(def.name, frames / FPS, tracks);
}

/** write a solved pose straight onto the bones (manual rig mode) */
export function applySolved(bones: Record<string, THREE.Bone>, s: Solved) {
  for (const n of BONE_NAMES) {
    bones[n].position.copy(s[n].p);
    bones[n].quaternion.copy(s[n].q);
    bones[n].scale.setScalar(Math.max(0.0001, s[n].s));
  }
}
