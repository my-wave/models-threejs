import * as THREE from "three";
import { Builder, type PartKey, type Weights } from "./geo";
import { BIND, type V3 } from "./rig";

/**
 * Prop geometry is authored around its own bone.
 * Hand props: +Z runs along the grip (blade direction), -Y points away from the forearm.
 */
function local(bone: string) {
  const o = BIND[bone];
  return (x: number, y: number, z: number): V3 => [o.x + x, o.y + y, o.z + z];
}
const w = (bone: string): Weights => [[bone, 1]];

/** Flat diamond-section blade built in skewed strips for hard diagonal banding. */
function blade(
  b: Builder,
  bone: string,
  z0: number,
  z1: number,
  zTip: number,
  half: number,
  colour: (band: number, u: number) => PartKey,
  bands: number,
) {
  const at = local(bone);
  const th = half * 0.26;
  const skew = half * 1.1;
  const zs: number[] = [];
  for (let i = 0; i <= bands; i++) zs.push(z0 + ((z1 - z0) * i) / bands);
  zs.push(zTip);
  const section = (z: number, i: number): V3[] => {
    const taper = i === zs.length - 1 ? 0.02 : 1 - ((z - z0) / (zTip - z0)) * 0.3;
    const k = i === 0 || i === zs.length - 1 ? 0 : skew;
    return [
      at(0, half * taper, z + k),
      at(th * taper, 0, z),
      at(0, -half * taper, z - k),
      at(-th * taper, 0, z),
    ];
  };
  for (let i = 0; i < zs.length - 1; i++) {
    const a = section(zs[i], i);
    const c = section(zs[i + 1], i + 1);
    const u = (zs[i] - z0) / (zTip - z0);
    for (let e = 0; e < 4; e++) {
      const f = (e + 1) % 4;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute([...a[e], ...a[f], ...c[f], ...c[e]], 3));
      g.setIndex([0, 2, 1, 0, 3, 2]);
      b.add(g, colour(i, u), w(bone), 0.9);
    }
  }
}

function sword(b: Builder, bone: string) {
  const at = local(bone);
  const along: V3 = [Math.PI / 2, 0, 0];
  // wrapped grip
  b.prim(new THREE.CylinderGeometry(0.0155, 0.0155, 0.2, 8), "boot", w(bone), at(0, 0, -0.035), along);
  for (let i = 0; i < 6; i++) b.prim(new THREE.TorusGeometry(0.0162, 0.0028, 4, 10), "strap", w(bone), at(0, 0, -0.11 + i * 0.03), [0.25, 0, 0], [1, 1, 1], 0.3);
  // octagonal pommel
  b.prim(new THREE.CylinderGeometry(0.03, 0.022, 0.042, 8), "steel", w(bone), at(0, 0, -0.152), along);
  b.prim(new THREE.CylinderGeometry(0.02, 0.03, 0.012, 8), "steel", w(bone), at(0, 0, -0.18), along);
  // crossguard
  b.box([0.024, 0.23, 0.022], "steel", w(bone), at(0, 0, 0.074));
  for (const s of [1, -1]) b.box([0.032, 0.02, 0.03], "steel", w(bone), at(0, s * 0.12, 0.074));
  // white steel → diagonal hazard striping → solid crimson point
  blade(b, bone, 0.086, 0.9, 0.99, 0.027, (i, u) => (u < 0.3 ? "bladeWhite" : u > 0.69 ? "bladeRed" : i % 2 ? "bladeRed" : "bladeWhite"), 34);
  b.box([0.0155, 0.004, 0.56], "ink", w(bone), at(0, 0, 0.36), [0, 0, 0], 0);
}

export function buildProps(b: Builder) {
  sword(b, "prop_sword");

  // stowed sword, diagonal across the back (grip over right shoulder)
  {
    const tmp = new Builder();
    sword(tmp, "prop_sword_back");
    const g = tmp.build();
    const o = BIND.prop_sword_back;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.45, -0.89, 0).normalize());
    const m = new THREE.Matrix4()
      .makeTranslation(o.x - 0.17, o.y + 0.18, o.z - 0.09)
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
      .multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2))
      .multiply(new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z));
    for (const name of ["position", "normal", "smoothNormal"]) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      if (name === "position") a.applyMatrix4(m);
      else a.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(m));
    }
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      b.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      b.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    b.part.push(...tmp.part);
    b.ink.push(...tmp.ink);
    b.si.push(...tmp.si);
    b.sw.push(...tmp.sw);
    g.dispose();
  }

  const along: V3 = [Math.PI / 2, 0, 0];
  {
    const at = local("prop_dagger");
    b.prim(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 8), "belt", w("prop_dagger"), at(0, 0, -0.005), along);
    b.prim(new THREE.SphereGeometry(0.02, 8, 6), "steel", w("prop_dagger"), at(0, 0, -0.07));
    b.box([0.018, 0.1, 0.016], "steel", w("prop_dagger"), at(0, 0, 0.055));
    blade(b, "prop_dagger", 0.063, 0.28, 0.36, 0.02, () => "steel", 3);
  }
  {
    const at = local("prop_axe");
    b.prim(new THREE.CylinderGeometry(0.016, 0.018, 0.5, 8), "wood", w("prop_axe"), at(0, 0, 0.14), along);
    const sh = new THREE.Shape();
    sh.moveTo(-0.02, -0.035);
    sh.lineTo(0.08, -0.085);
    sh.quadraticCurveTo(0.14, 0, 0.08, 0.085);
    sh.lineTo(-0.02, 0.035);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.016, bevelEnabled: false });
    // shape x -> prop -Y (cutting edge), shape y -> prop Z
    g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)));
    b.prim(g, "steel", w("prop_axe"), at(0.008, 0, 0.32));
  }
  {
    const at = local("prop_javelin");
    b.prim(new THREE.CylinderGeometry(0.012, 0.012, 1.35, 8), "wood", w("prop_javelin"), at(0, 0, 0.1), along);
    b.prim(new THREE.ConeGeometry(0.03, 0.18, 6), "steel", w("prop_javelin"), at(0, 0, 0.86), along, [0.45, 1, 1]);
    b.prim(new THREE.CylinderGeometry(0.018, 0.018, 0.08, 8), "trim", w("prop_javelin"), at(0, 0, 0), along);
  }
  {
    const at = local("prop_crossbow");
    const k = w("prop_crossbow");
    b.box([0.04, 0.36, 0.045], "wood", k, at(0, -0.13, 0.035));
    b.box([0.035, 0.05, 0.09], "wood", k, at(0, 0.0, -0.01));
    b.box([0.02, 0.3, 0.012], "steel", k, at(0, -0.15, 0.062));
    b.tube([at(-0.24, -0.23, 0.045), at(-0.13, -0.29, 0.045), at(0, -0.31, 0.045), at(0.13, -0.29, 0.045), at(0.24, -0.23, 0.045)], (t) => 0.008 + Math.sin(t * Math.PI) * 0.008, "boot", k);
    b.tube([at(-0.24, -0.23, 0.05), at(0, -0.13, 0.062), at(0.24, -0.23, 0.05)], 0.003, "white", k, { steps: 2, ink: 0 });
  }
  {
    const at = local("prop_bow");
    const limb: V3[] = [at(0, 0.07, -0.58), at(0, 0.015, -0.5), at(0, -0.055, -0.3), at(0, -0.018, -0.08), at(0, -0.02, 0), at(0, -0.018, 0.08), at(0, -0.055, 0.3), at(0, 0.015, 0.5), at(0, 0.07, 0.58)];
    b.tube(limb, (t) => 0.007 + Math.sin(t * Math.PI) * 0.01, "wood", w("prop_bow"), { seg: 7, steps: 28 });
    b.prim(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), "belt", w("prop_bow"), at(0, -0.02, 0), along);
    // string: ends ride the bow, the middle rides the nock bone
    for (const s of [1, -1]) {
      const tip = at(0, 0.07, 0.58 * s);
      const mid = at(0, 0.07, 0);
      b.tube([tip, mid], 0.0025, "white", (p) => {
        const t = Math.min(1, Math.abs(p.z - BIND.prop_bow.z) / 0.58);
        return [["prop_bow", t], ["prop_nock", 1 - t]];
      }, { seg: 4, steps: 4, ink: 0 });
    }
  }
  {
    // round shield, face = +Z
    const at = local("prop_shield");
    const k = w("prop_shield");
    b.prim(new THREE.CylinderGeometry(0.25, 0.26, 0.028, 28), "plate", k, at(0, 0, 0), along);
    b.prim(new THREE.TorusGeometry(0.252, 0.018, 6, 36), "trim", k, at(0, 0, 0.012));
    b.prim(new THREE.SphereGeometry(0.066, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), "steel", k, at(0, 0, 0.012), along);
    b.box([0.035, 0.43, 0.012], "trim", k, at(0, 0, 0.018));
    b.box([0.43, 0.035, 0.012], "trim", k, at(0, 0, 0.019));
    for (let i = 0; i < 8; i++) b.prim(new THREE.SphereGeometry(0.012, 6, 4), "steel", k, at(Math.cos(i * 0.785 + 0.39) * 0.2, Math.sin(i * 0.785 + 0.39) * 0.2, 0.018));
  }
  for (const [bone, len] of [["prop_arrow", 0.68], ["prop_bolt", 0.34]] as const) {
    // projectiles: nock at origin, flies along +Z
    const at = local(bone);
    const k = w(bone);
    b.prim(new THREE.CylinderGeometry(0.006, 0.006, len, 6), "wood", k, at(0, 0, len / 2), along);
    b.prim(new THREE.ConeGeometry(0.017, 0.06, 4), "steel", k, at(0, 0, len + 0.025), along);
    for (let i = 0; i < 3; i++) b.box([0.002, 0.034, 0.08], "trim", k, at(Math.sin(i * 2.09) * 0.016, Math.cos(i * 2.09) * 0.016, 0.05), [0, 0, -i * 2.09], 0.4);
  }
  {
    const at = local("prop_sand");
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
    for (let i = 0; i < 46; i++) {
      const z = rnd() + 0.5;
      b.prim(new THREE.OctahedronGeometry(0.008 + (rnd() + 0.5) * 0.018, 0), "sand", w("prop_sand"), at(rnd() * z * 0.5, rnd() * z * 0.36, z * 0.55), [rnd() * 6, rnd() * 6, 0], [1, 1, 1], 0.4);
    }
  }
}
