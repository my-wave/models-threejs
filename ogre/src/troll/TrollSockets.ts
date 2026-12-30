/**
 * Attachment hooks. Every socket follows the weapon convention of the source repo:
 *   +Y = business end of the weapon, +Z = cutting edge / knuckles (shields: +Z = outward face).
 */
import * as THREE from "three";
import { J, mirror, sign, type Side } from "./anatomy";

export type SocketName = "socket_hand_L" | "socket_hand_R" | "socket_back" | "socket_shield_L";

const basis = (y: THREE.Vector3, z: THREE.Vector3) => {
  y.normalize();
  z.addScaledVector(y, -z.dot(y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
};

/** Grip position relative to the hand bone. */
export const gripOffset = (s: Side) => new THREE.Vector3(-sign(s) * 0.072, -0.152, 0);
export const GRIP_QUAT = basis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));

export const SHIELD_NORMAL = (() => {
  const axis = new THREE.Vector3(...J.wrist).sub(new THREE.Vector3(...J.elbow)).normalize();
  return new THREE.Vector3(1, 0, 0).addScaledVector(axis, -axis.x).normalize();
})();

export class TrollSockets {
  readonly sockets: Record<SocketName, THREE.Object3D>;

  constructor(bones: Record<string, THREE.Bone>) {
    const make = (name: SocketName, bone: string, pos: THREE.Vector3, quat: THREE.Quaternion) => {
      const o = new THREE.Object3D();
      o.name = name;
      o.position.copy(pos);
      o.quaternion.copy(quat);
      bones[bone].add(o);
      return o;
    };
    const elbow = new THREE.Vector3(...mirror(J.elbow, "L"));
    const wrist = new THREE.Vector3(...mirror(J.wrist, "L"));
    const down = wrist.clone().sub(elbow);
    const shieldPos = down.clone().multiplyScalar(0.72).addScaledVector(SHIELD_NORMAL, 0.07);
    this.sockets = {
      socket_hand_L: make("socket_hand_L", "hand_L", gripOffset("L"), GRIP_QUAT),
      socket_hand_R: make("socket_hand_R", "hand_R", gripOffset("R"), GRIP_QUAT),
      socket_back: make(
        "socket_back",
        "spine_02",
        new THREE.Vector3(-0.05, 1.75, -0.7).sub(new THREE.Vector3(...J.spine_02)),
        basis(new THREE.Vector3(0.65, 0.75, 0), new THREE.Vector3(0, 0, -1)),
      ),
      socket_shield_L: make("socket_shield_L", "forearm_L", shieldPos, basis(down.clone().normalize().cross(SHIELD_NORMAL), SHIELD_NORMAL.clone())),
    };
  }

  get(name: SocketName) {
    return this.sockets[name];
  }

  attach(name: SocketName, object: THREE.Object3D) {
    this.sockets[name].add(object);
  }

  detach(name: SocketName): THREE.Object3D[] {
    const items = [...this.sockets[name].children].filter((c) => !c.userData.debug);
    for (const c of items) this.sockets[name].remove(c);
    return items;
  }
}
