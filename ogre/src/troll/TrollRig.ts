/** Bone hierarchy, Skeleton and SkinnedMesh assembly. */
import * as THREE from "three";
import { BONES } from "./anatomy";

export class TrollRig {
  readonly bones: THREE.Bone[] = [];
  readonly byName: Record<string, THREE.Bone> = {};
  readonly mesh: THREE.SkinnedMesh;
  readonly skeleton: THREE.Skeleton;

  constructor(geometry: THREE.BufferGeometry, materials: THREE.Material[]) {
    for (const def of BONES) {
      const bone = new THREE.Bone();
      bone.name = def.name;
      const parent = BONES.find((b) => b.name === def.parent);
      bone.position.set(def.pos[0], def.pos[1], def.pos[2]);
      if (parent) {
        bone.position.sub(new THREE.Vector3(...parent.pos));
        this.byName[parent.name].add(bone);
      }
      this.bones.push(bone);
      this.byName[def.name] = bone;
    }
    this.mesh = new THREE.SkinnedMesh(geometry, materials);
    this.mesh.name = "troll";
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.add(this.byName.root);
    this.mesh.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    this.mesh.bind(this.skeleton);
  }
}
