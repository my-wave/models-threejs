/** Pure pose maths (three math types only), shared by the game and the headless tests. */
import * as THREE from "three";
import { CONFIG, type PoseCfg } from "../config";

export type Pose = { pos: THREE.Vector3; quat: THREE.Quaternion };

export function poseFrom(cfg: PoseCfg): Pose {
  const x = new THREE.Vector3(...cfg.dir).normalize();
  const y = new THREE.Vector3(...cfg.up);
  y.addScaledVector(x, -y.dot(x)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return {
    pos: new THREE.Vector3(...cfg.pos),
    quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)),
  };
}

/**
 * Iron-sight pose: rifle axis parallel to the view axis and the sight line
 * (eyeX, sight.height, 0) passing exactly through the camera.
 */
export function aimPose(): Pose {
  const { height, eyeX } = CONFIG.sight;
  return poseFrom({ pos: [0, -height, eyeX], dir: [0, 0, -1], up: [0, 1, 0] });
}
