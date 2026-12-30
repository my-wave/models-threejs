import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { bake, equipScales } from "./bake";
import { CLIPS } from "./clips";
import { PARTS } from "./geo";
import { createSkeleton } from "./rig";

/** Skinned mesh + hull outline + armature + every clip, as one binary glTF. */
export async function buildGLB(
  source: THREE.BufferGeometry,
  palette: THREE.Color[],
  outlineWidth: number,
  rootMotion: boolean,
): Promise<ArrayBuffer> {
  const scene = new THREE.Scene();
  const { bones, list, root } = createSkeleton();
  for (const [n, s] of Object.entries(equipScales({ sword: "hand" }))) bones[n].scale.setScalar(Math.max(0.0001, s));

  const partId = source.getAttribute("partId");
  const colors = new Float32Array(partId.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < partId.count; i++) {
    // glTF vertex colours are linear
    c.copy(palette[partId.getX(i)]).convertSRGBToLinear();
    c.toArray(colors, i * 3);
  }
  const body = new THREE.BufferGeometry();
  for (const n of ["position", "normal", "skinIndex", "skinWeight"]) body.setAttribute(n, source.getAttribute(n));
  body.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  body.setAttribute("_partid", partId);

  // inverted hull: extruded, winding reversed, single sided black
  const p = source.getAttribute("position");
  const sn = source.getAttribute("smoothNormal");
  const ink = source.getAttribute("ink");
  const si = source.getAttribute("skinIndex");
  const sw = source.getAttribute("skinWeight");
  const hp: number[] = [];
  const hi: number[] = [];
  const hw: number[] = [];
  for (let t = 0; t < p.count; t += 3) {
    if (ink.getX(t) < 0.05) continue;
    for (const i of [t, t + 2, t + 1]) {
      const w = outlineWidth * ink.getX(i);
      hp.push(p.getX(i) + sn.getX(i) * w, p.getY(i) + sn.getY(i) * w, p.getZ(i) + sn.getZ(i) * w);
      hi.push(si.getX(i), si.getY(i), si.getZ(i), si.getW(i));
      hw.push(sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i));
    }
  }
  const hull = new THREE.BufferGeometry();
  hull.setAttribute("position", new THREE.Float32BufferAttribute(hp, 3));
  hull.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(hi, 4));
  hull.setAttribute("skinWeight", new THREE.Float32BufferAttribute(hw, 4));

  const skeleton = () => new THREE.Skeleton(list);
  const make = (g: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
    const m = new THREE.SkinnedMesh(g, mat);
    m.name = name;
    mat.name = `${name}_mat`;
    scene.add(m);
    return m;
  };
  scene.add(root);
  const meshes = [
    make(body, new THREE.MeshBasicMaterial({ vertexColors: true }), "Warrior"),
    make(hull, new THREE.MeshBasicMaterial({ color: 0x050204 }), "Warrior_Outline"),
  ];
  // bind in the rest pose (unit prop scale) so inverse matrices stay invertible
  const rest = createSkeleton();
  rest.root.updateMatrixWorld(true);
  const inverses = rest.list.map((b) => b.matrixWorld.clone().invert());
  for (const m of meshes) {
    const s = skeleton();
    s.boneInverses = inverses.map((i) => i.clone());
    m.bind(s, new THREE.Matrix4());
  }
  scene.userData = { palette: PARTS.map((x, i) => ({ id: i, name: x.label, hex: "#" + palette[i].getHexString(THREE.LinearSRGBColorSpace) })) };

  const animations = CLIPS.map((d) => bake(d, rootMotion));
  const out = await new GLTFExporter().parseAsync(scene, { binary: true, animations, onlyVisible: false });
  return out as ArrayBuffer;
}
