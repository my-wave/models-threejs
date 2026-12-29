import * as THREE from "three";

export type Vec3 = [number, number, number];
export type SideKey = "L" | "R";

/** [name, parent, rest position in character space]. Parents precede children. */
type BoneDef = [string, string | null, Vec3];

const sideArm = (s: SideKey): BoneDef[] => {
  const k = s === "L" ? 1 : -1; // character faces +Z, so its left is +X
  return [
    [`Clavicle_${s}_Jnt`, "Chest_Jnt", [0.06 * k, 1.06, 0]],
    [`Shoulder_${s}_Jnt`, `Clavicle_${s}_Jnt`, [0.235 * k, 1.065, -0.01]],
    [`Elbow_${s}_Jnt`, `Shoulder_${s}_Jnt`, [0.315 * k, 0.83, -0.02]],
    [`Wrist_${s}_Jnt`, `Elbow_${s}_Jnt`, [0.36 * k, 0.698, -0.008]],
    [`Hand_${s}_Jnt`, `Wrist_${s}_Jnt`, [0.385 * k, 0.612, 0]],
    [`Fingers_${s}_Jnt`, `Hand_${s}_Jnt`, [0.385 * k, 0.552, 0.005]],
  ];
};

const sideLeg = (s: SideKey): BoneDef[] => {
  const k = s === "L" ? 1 : -1;
  return [
    [`Hip_${s}_Jnt`, "Pelvis_Jnt", [0.115 * k, 0.64, 0]],
    [`Knee_${s}_Jnt`, `Hip_${s}_Jnt`, [0.132 * k, 0.365, 0.012]],
    [`Ankle_${s}_Jnt`, `Knee_${s}_Jnt`, [0.145 * k, 0.095, -0.012]],
    [`Foot_${s}_Jnt`, `Ankle_${s}_Jnt`, [0.145 * k, 0.055, 0.03]],
    [`Toe_${s}_Jnt`, `Foot_${s}_Jnt`, [0.145 * k, 0.032, 0.115]],
  ];
};

export const BONE_DEFS: BoneDef[] = [
  ["Root_Jnt", null, [0, 0, 0]],
  ["Pelvis_Jnt", "Root_Jnt", [0, 0.67, 0]],
  ["Spine01_Jnt", "Pelvis_Jnt", [0, 0.75, 0]],
  ["Spine02_Jnt", "Spine01_Jnt", [0, 0.84, 0]],
  ["Chest_Jnt", "Spine02_Jnt", [0, 0.93, 0]],
  ["Neck_Jnt", "Chest_Jnt", [0, 1.12, 0]],
  ["Head_Jnt", "Neck_Jnt", [0, 1.17, 0.01]],
  ["Beard_Jnt01", "Head_Jnt", [0, 1.17, 0.11]],
  ["Beard_Jnt02", "Beard_Jnt01", [0, 1.06, 0.19]],
  ["Beard_Jnt03", "Beard_Jnt02", [0, 0.95, 0.215]],
  ["Cloak_Jnt01", "Chest_Jnt", [0, 1.1, -0.19]],
  ["Cloak_Jnt02", "Cloak_Jnt01", [0, 0.86, -0.28]],
  ["Cloak_Jnt03", "Cloak_Jnt02", [0, 0.6, -0.31]],
  ["Cloak_Jnt04", "Cloak_Jnt03", [0, 0.34, -0.34]],
  ...sideArm("L"),
  ...sideArm("R"),
  ...sideLeg("L"),
  ...sideLeg("R"),
];

export const REST: Record<string, THREE.Vector3> = Object.fromEntries(
  BONE_DEFS.map(([n, , p]) => [n, new THREE.Vector3(...p)]),
);
export const PARENT: Record<string, string | null> = Object.fromEntries(BONE_DEFS.map(([n, p]) => [n, p]));

/** Rest offset of a bone relative to its parent. */
export const offsetOf = (name: string): THREE.Vector3 => {
  const p = PARENT[name];
  return p ? REST[name].clone().sub(REST[p]) : REST[name].clone();
};

/** Grip centre relative to the hand joint (hand local space). */
export const gripOffset = (side: SideKey) => new THREE.Vector3(side === "L" ? -0.006 : 0.006, -0.068, 0.008);

/** Socket frame: weapon +Y (tip) -> hand +Z, weapon +Z (edge) -> hand -Y. */
export const SOCKET_QUAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

export type SlotName = "rightHand" | "leftHand" | "back" | "hip" | "head";

/** Builds the THREE.Bone hierarchy, the Skeleton and the equipment sockets. */
export class DwarfSkeleton {
  readonly bones: THREE.Bone[] = [];
  readonly byName = new Map<string, THREE.Bone>();
  readonly index = new Map<string, number>();
  readonly skeleton: THREE.Skeleton;
  readonly root: THREE.Bone;
  readonly sockets: Record<SlotName, THREE.Object3D>;

  constructor() {
    for (const [name, parent] of BONE_DEFS) {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.copy(offsetOf(name));
      if (parent) this.byName.get(parent)!.add(bone);
      this.index.set(name, this.bones.length);
      this.bones.push(bone);
      this.byName.set(name, bone);
    }
    this.root = this.bones[0];
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);

    const socket = (name: string, bone: string, pos: THREE.Vector3, quat?: THREE.Quaternion) => {
      const o = new THREE.Object3D();
      o.name = name;
      o.position.copy(pos);
      if (quat) o.quaternion.copy(quat);
      this.get(bone).add(o);
      return o;
    };
    this.sockets = {
      rightHand: socket("Socket_RightHand", "Hand_R_Jnt", gripOffset("R"), SOCKET_QUAT),
      leftHand: socket("Socket_LeftHand", "Hand_L_Jnt", gripOffset("L"), SOCKET_QUAT),
      back: socket(
        "Socket_Back",
        "Chest_Jnt",
        new THREE.Vector3(0, 0.02, -0.34),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0.5)),
      ),
      hip: socket(
        "Socket_Hip",
        "Pelvis_Jnt",
        new THREE.Vector3(0.29, 0.04, 0.02),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI - 0.35, 0, 0.1)),
      ),
      head: socket("Socket_Head", "Head_Jnt", new THREE.Vector3(0, 0.26, 0)),
    };
  }

  get(name: string): THREE.Bone {
    const b = this.byName.get(name);
    if (!b) throw new Error(`Unknown bone ${name}`);
    return b;
  }
}
