import * as THREE from "three";

export type V3 = [number, number, number];

/** name, parent, bind-pose position in character space (+Z forward, +X = her left) */
const DEFS: [string, string | null, V3][] = [
  ["root", null, [0, 0, 0]],
  ["hips", "root", [0, 0.96, 0]],
  ["spine_01", "hips", [0, 1.04, 0]],
  ["spine_02", "spine_01", [0, 1.14, 0]],
  ["chest", "spine_02", [0, 1.25, 0]],
  ["neck", "chest", [0, 1.47, -0.005]],
  ["head", "neck", [0, 1.56, 0]],
  ["hair_bangs_L", "head", [0.035, 1.755, 0.07]],
  ["hair_bangs_R", "head", [-0.035, 1.755, 0.07]],
  ["hair_side_L", "head", [0.095, 1.69, -0.01]],
  ["hair_side_R", "head", [-0.095, 1.69, -0.01]],
  ["hair_back_01", "head", [0, 1.68, -0.1]],
  ["hair_back_02", "hair_back_01", [0, 1.52, -0.15]],
  ["hair_back_03", "hair_back_02", [0, 1.37, -0.17]],
  ["socket_back", "chest", [0, 1.33, -0.14]],
  ["socket_sheath_hip", "hips", [0.15, 1.02, -0.02]],
];

for (const [s, x] of [["L", 1], ["R", -1]] as const) {
  DEFS.push(
    [`clavicle_${s}`, "chest", [0.04 * x, 1.41, 0]],
    [`upperarm_${s}`, `clavicle_${s}`, [0.175 * x, 1.405, -0.01]],
    [`forearm_${s}`, `upperarm_${s}`, [0.215 * x, 1.135, -0.02]],
    [`hand_${s}`, `forearm_${s}`, [0.24 * x, 0.885, 0.0]],
    [`socket_hand_${s}`, `hand_${s}`, [0.243 * x, 0.825, 0.008]],
    [`thigh_${s}`, "hips", [0.088 * x, 0.95, 0]],
    [`shin_${s}`, `thigh_${s}`, [0.105 * x, 0.51, 0.008]],
    [`foot_${s}`, `shin_${s}`, [0.118 * x, 0.085, -0.012]],
    [`toe_${s}`, `foot_${s}`, [0.12 * x, 0.028, 0.11]],
    [`ik_hand_${s}`, "root", [0.24 * x, 0.885, 0]],
    [`pole_elbow_${s}`, "root", [0.45 * x, 1.14, -0.5]],
    [`ik_foot_${s}`, "root", [0.118 * x, 0.085, -0.012]],
    [`pole_knee_${s}`, "root", [0.1 * x, 0.52, 0.6]],
  );
}
DEFS.push(["socket_projectile", "root", [0, 0, 0]]);

// one bone per prop so visibility / drops / throws are baked into the clips
const HR: V3 = [-0.243, 0.825, 0.008];
const HL: V3 = [0.243, 0.825, 0.008];
DEFS.push(
  ["prop_sword", "socket_hand_R", HR],
  ["prop_axe", "socket_hand_R", HR],
  ["prop_javelin", "socket_hand_R", HR],
  ["prop_crossbow", "socket_hand_R", HR],
  ["prop_dagger", "socket_hand_L", HL],
  ["prop_bow", "socket_hand_L", HL],
  ["prop_nock", "socket_hand_L", HL],
  ["prop_shield", "forearm_L", [0.228, 1.01, -0.01]],
  ["prop_sword_back", "socket_back", [0, 1.33, -0.14]],
  ["prop_arrow", "socket_projectile", [0, 0, 0]],
  ["prop_bolt", "socket_projectile", [0, 0, 0]],
  ["prop_sand", "socket_projectile", [0, 0, 0]],
);

export const BIND: Record<string, THREE.Vector3> = {};
export const PARENT: Record<string, string | null> = {};
export const BONE_NAMES: string[] = [];
for (const [name, parent, p] of DEFS) {
  BIND[name] = new THREE.Vector3(...p);
  PARENT[name] = parent;
  BONE_NAMES.push(name);
}
export const BONE_INDEX: Record<string, number> = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));

/** Build a fresh bone hierarchy. All bind rotations are identity. */
export function createSkeleton() {
  const bones: Record<string, THREE.Bone> = {};
  const list: THREE.Bone[] = [];
  for (const name of BONE_NAMES) {
    const b = new THREE.Bone();
    b.name = name;
    const parent = PARENT[name];
    b.position.copy(BIND[name]);
    if (parent) {
      b.position.sub(BIND[parent]);
      bones[parent].add(b);
    }
    bones[name] = b;
    list.push(b);
  }
  return { bones, list, root: bones.root };
}
