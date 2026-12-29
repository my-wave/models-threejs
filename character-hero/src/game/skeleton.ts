import * as THREE from "three";

export type Vec3 = [number, number, number];

/** [name, parent, rest position in character space]. Parents precede children. */
const HUMANOID: [string, string | null, Vec3][] = [
  ["Root", null, [0, 0, 0]],
  ["Hips", "Root", [0, 0.975, 0]],
  ["Spine", "Hips", [0, 1.08, 0]],
  ["Chest", "Spine", [0, 1.25, 0]],
  ["Neck", "Chest", [0, 1.49, -0.008]],
  ["Head", "Neck", [0, 1.575, 0]],
];

const side = (s: "Left" | "Right"): [string, string | null, Vec3][] => {
  const k = s === "Left" ? 1 : -1; // character faces +Z, so its left is +X
  return [
    [`${s}Shoulder`, "Chest", [0.05 * k, 1.44, -0.01]],
    [`${s}UpperArm`, `${s}Shoulder`, [0.19 * k, 1.425, -0.01]],
    [`${s}LowerArm`, `${s}UpperArm`, [0.218 * k, 1.137, -0.018]],
    [`${s}Hand`, `${s}LowerArm`, [0.238 * k, 0.875, 0.002]],
    [`${s}UpperLeg`, "Hips", [0.092 * k, 0.94, 0]],
    [`${s}LowerLeg`, `${s}UpperLeg`, [0.098 * k, 0.515, 0.008]],
    [`${s}Foot`, `${s}LowerLeg`, [0.104 * k, 0.095, -0.012]],
    [`${s}Toes`, `${s}Foot`, [0.104 * k, 0.03, 0.1]],
  ];
};

const CLOAK: [string, string | null, Vec3][] = [
  ["CloakRoot", "Spine", [0, 1.4, -0.13]],
  ["Cloak_Left_01", "CloakRoot", [0.2, 1.1, -0.18]],
  ["Cloak_Left_02", "Cloak_Left_01", [0.27, 0.72, -0.21]],
  ["Cloak_Mid_01", "CloakRoot", [0, 1.1, -0.2]],
  ["Cloak_Mid_02", "Cloak_Mid_01", [0, 0.72, -0.24]],
  ["Cloak_Right_01", "CloakRoot", [-0.2, 1.1, -0.18]],
  ["Cloak_Right_02", "Cloak_Right_01", [-0.27, 0.72, -0.21]],
];

export const BONE_DEFS = [...HUMANOID, ...side("Left"), ...side("Right"), ...CLOAK];

export const REST: Record<string, THREE.Vector3> = Object.fromEntries(
  BONE_DEFS.map(([n, , p]) => [n, new THREE.Vector3(...p)]),
);
export const PARENT: Record<string, string | null> = Object.fromEntries(BONE_DEFS.map(([n, p]) => [n, p]));

/** Rest offset of a bone relative to its parent. */
export const offsetOf = (name: string) => {
  const p = PARENT[name];
  return p ? REST[name].clone().sub(REST[p]) : REST[name].clone();
};

/** Grip centre relative to the wrist (hand local space) for each side. */
export const gripOffset = (side: 1 | -1) => new THREE.Vector3(-0.02 * side, -0.074, 0.004);
/** Socket orientation: weapon +Y (blade) -> hand +Z, weapon +Z (edge) -> hand -Y. */
export const SOCKET_QUAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
