/** Procedural gloved hands and sleeves. PLACEHOLDER art: the supplied model has none. */
import * as THREE from "three";

const glove = new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.82, metalness: 0.05 });
const sleeve = new THREE.MeshStandardMaterial({ color: 0x45463a, roughness: 0.96 });
const UP = new THREE.Vector3(0, 1, 0);

function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, mat = glove) {
  const d = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, d.length(), 4, 12), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const chain = (g: THREE.Group, pts: THREE.Vector3[], r: number) =>
  pts.slice(1).forEach((p, i) => g.add(limb(pts[i], p, r * (1 - i * 0.08))));

export type Hand = { group: THREE.Group; wrist: THREE.Object3D };

function makeHand(): Hand {
  const group = new THREE.Group();
  const wrist = new THREE.Object3D();
  group.add(wrist);
  return { group, wrist };
}

/**
 * A hand wrapped around a bar lying along X. Angles are in degrees round that
 * bar: 0 = top, 90 = right side (+Z), 180 = underneath.
 */
export function wrapHand(radius: number, o: { palm: number; from: number; to: number; thumb: [number, number]; thumbDir: number; wrist: [number, number, number] }): Hand {
  const h = makeHand();
  const at = (x: number, deg: number, r: number) => {
    const a = THREE.MathUtils.degToRad(deg);
    return new THREE.Vector3(x, Math.cos(a) * r, Math.sin(a) * r);
  };
  const R = radius + 0.009;
  const xs = [0.031, 0.01, -0.011, -0.031];
  xs.forEach((x, i) => {
    const end = o.to + (i === 3 ? (o.from - o.to) * 0.12 : 0);
    const pts = [0, 0.34, 0.68, 1].map((k) => at(x, o.from + (end - o.from) * k, R));
    chain(h.group, pts, 0.0102);
    h.group.add(limb(at(x * 0.8, o.palm, R + 0.006), pts[0], 0.0115));
  });
  // palm
  const palm = at(0, o.palm, R + 0.008);
  for (const x of xs) h.group.add(limb(at(x * 0.9 - 0.004, o.palm, R + 0.006), at(x * 0.6 - 0.03, o.palm + (o.palm > o.from ? 10 : -10), R + 0.014), 0.014));
  // thumb
  const t0 = at(-0.034, o.thumb[0], R + 0.008);
  const t1 = at(-0.034 + 0.028 * o.thumbDir, (o.thumb[0] + o.thumb[1]) / 2, R + 0.004);
  const t2 = at(-0.034 + 0.056 * o.thumbDir, o.thumb[1], R);
  chain(h.group, [t0, t1, t2], 0.0128);
  h.group.add(limb(palm.clone().add(new THREE.Vector3(-0.02, 0, 0)), t0, 0.017));
  h.wrist.position.set(...o.wrist);
  h.group.add(limb(palm.clone().add(new THREE.Vector3(-0.025, 0, 0)), h.wrist.position, 0.025));
  return h;
}

/** Thumb and forefinger pinching at the group origin, palm to the right (+Z). */
export function pinchHand(): Hand {
  const h = makeHand();
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  chain(h.group, [v(-0.012, 0.03, 0.062), v(0.008, 0.028, 0.034), v(0.006, 0.012, 0.012)], 0.0105); // index
  chain(h.group, [v(-0.045, -0.012, 0.055), v(-0.022, -0.018, 0.028), v(-0.003, -0.012, 0.009)], 0.0128); // thumb
  chain(h.group, [v(-0.018, 0.012, 0.07), v(-0.002, 0.0, 0.05), v(-0.016, -0.012, 0.042)], 0.01);
  chain(h.group, [v(-0.032, 0.006, 0.076), v(-0.018, -0.008, 0.058), v(-0.032, -0.02, 0.052)], 0.0098);
  chain(h.group, [v(-0.046, -0.002, 0.078), v(-0.034, -0.017, 0.064), v(-0.048, -0.027, 0.06)], 0.009);
  for (const [a, b] of [
    [v(-0.012, 0.03, 0.062), v(-0.058, 0.006, 0.082)],
    [v(-0.018, 0.012, 0.07), v(-0.062, -0.006, 0.084)],
    [v(-0.045, -0.012, 0.055), v(-0.064, -0.012, 0.08)],
    [v(-0.04, 0.005, 0.08), v(-0.066, -0.002, 0.085)],
  ]) h.group.add(limb(a, b, 0.018));
  h.wrist.position.set(-0.085, -0.008, 0.092);
  h.group.add(limb(v(-0.058, -0.002, 0.082), h.wrist.position, 0.027));
  return h;
}

/** Forearm that always runs from a wrist to a fixed elbow off screen. */
export class Arm {
  group = new THREE.Group();
  private tube: THREE.Mesh;
  private cuff: THREE.Mesh;
  elbow: THREE.Vector3;

  constructor(elbow: THREE.Vector3) {
    this.elbow = elbow;
    const g = new THREE.CylinderGeometry(0.031, 0.056, 1, 20, 1, false);
    g.translate(0, 0.5, 0);
    this.tube = new THREE.Mesh(g, sleeve);
    this.cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.035, 20), sleeve);
    this.tube.castShadow = this.cuff.castShadow = true;
    this.group.add(this.tube, this.cuff);
  }

  /** wrist and elbow in the arm parent's space */
  set(wrist: THREE.Vector3, elbow: THREE.Vector3) {
    const d = wrist.clone().sub(elbow);
    const len = d.length();
    d.normalize();
    this.tube.position.copy(elbow);
    this.tube.scale.set(1, Math.max(0.01, len - 0.008), 1);
    this.tube.quaternion.setFromUnitVectors(UP, d);
    this.cuff.position.copy(wrist).addScaledVector(d, -0.015);
    this.cuff.quaternion.copy(this.tube.quaternion);
  }
}
