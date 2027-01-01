/**
 * Simplified compound collider of the rifle, in rifle-local metres.
 * Station tables mirror those in the (unchanged) vendor build.ts.
 */
import * as THREE from "three";

export type Box = { c: [number, number, number]; h: [number, number, number]; rz?: number };
export type Group = "body" | "block" | "lever";

const cm = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box => ({
  c: [(x0 + x1) / 200, (y0 + y1) / 200, (z0 + z1) / 200],
  h: [(x1 - x0) / 200, (y1 - y0) / 200, (z1 - z0) / 200],
});
/** bar between two points of a side profile (cm) */
const bar = (a: [number, number], b: [number, number], half: number, halfZ: number): Box => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return {
    c: [(a[0] + b[0]) / 200, (a[1] + b[1]) / 200, 0],
    h: [Math.hypot(dx, dy) / 200, half / 100, halfZ / 100],
    rz: Math.atan2(dy, dx),
  };
};

// x, top, bottom, half width
const STOCK = [
  [-40.15, -3.0, -14.8, 2.05], [-30, -2.5, -10.9, 2.35], [-24, -2.35, -8.2, 2.12],
  [-19.5, -1.95, -6.2, 1.75], [-14, -0.15, -4.4, 1.85], [-10.45, 1.12, -3.35, 2.03],
];

function buildBody(): Box[] {
  const b: Box[] = [];
  for (const s of [-1, 1]) {
    const z0 = s > 0 ? 1.3 : -2.06;
    const z1 = s > 0 ? 2.06 : -1.3;
    b.push(cm(-10.6, 1.8, -3.15, 1.68, z0, z1));
    b.push(cm(-9.8, -7.4, 1.68, 2.3, z0, z1));
    b.push(cm(-0.8, 0.8, 1.68, 2.15, z0, z1));
  }
  b.push(cm(-9.3, -6.5, -3.15, -2.65, -1.3, 1.3)); // floor
  b.push(cm(-5.2, 1.8, -3.75, -3.15, -1.05, 1.05)); // trigger plate
  b.push(cm(0.02, 84.3, -1.1, 1.15, -1.15, 1.15)); // barrel
  b.push(cm(1.8, 70, -3.2, -0.2, -1.8, 1.8)); // fore-end
  b.push(cm(16.6, 24.6, 1.1, 2.3, -1.0, 1.0)); // rear sight
  b.push(cm(79.2, 83, 0.9, 2.6, -0.4, 0.4)); // front sight
  for (let i = 0; i < STOCK.length - 1; i++) {
    const [x0, t0, b0, w0] = STOCK[i];
    const [x1, t1, b1, w1] = STOCK[i + 1];
    const mid0 = (t0 + b0) / 2;
    const mid1 = (t1 + b1) / 2;
    const half = (t0 - b0 + t1 - b1) / 4;
    b.push(bar([x0, mid0], [x1, mid1], half * 0.92, (w0 + w1) / 2));
  }
  // trigger guard bow
  b.push(bar([-5.3, -4.7], [-3.0, -7.0], 0.2, 0.7), bar([-3.0, -7.0], [-0.2, -5.6], 0.2, 0.7));
  return b;
}

/** breech block, closed position. Top surface = floor of the loading trough. */
function buildBlock(): Box[] {
  // x, trough floor, bottom
  const S: [number, number, number][] = [
    [-9.2, 1.4, -0.4], [-8.2, 1.65, -1.15], [-6.5, 0.95, -1.75],
    [-4, 0.64, -2.3], [-1.5, 0.64, -2.25], [-0.1, 0.68, -1.9],
  ];
  const out: Box[] = [];
  for (let i = 0; i < S.length - 1; i++) {
    const [x0, t0, b0] = S[i];
    const [x1, t1, b1] = S[i + 1];
    const half = (t0 - b0 + t1 - b1) / 4;
    const a = Math.atan2((t1 + b1 - t0 - b0) / 2, x1 - x0);
    // centre line sits half a thickness below the top surface
    out.push(bar([x0, (t0 + b0) / 2], [x1, (t1 + b1) / 2], half * Math.cos(a), 1.25));
  }
  return out;
}

function buildLever(): Box[] {
  const p: [number, number][] = [[-5.5, -2.65], [-8.6, -4.6], [-13.6, -5.4], [-17.1, -8.1], [-21.1, -7.5]];
  return p.slice(1).map((q, i) => bar(p[i], q, 0.45, 0.55));
}

/** hands, as rough boxes, so that a case bounces off them too */
const HANDS: Box[] = [
  cm(9, 18, -6.2, -3.3, -3, 3),
  cm(-18.5, -11.5, -8.5, -4.6, -2.8, 3.2),
];

export const RIFLE_BOXES: Record<Group, Box[]> = {
  body: [...buildBody(), ...HANDS],
  block: buildBlock(),
  lever: buildLever(),
};

export const PIVOT = {
  block: new THREE.Vector3(-0.085, 0.006, 0),
  lever: new THREE.Vector3(-0.055, -0.026, 0),
};
export const BLOCK_OPEN = THREE.MathUtils.degToRad(-15);
export const LEVER_OPEN = THREE.MathUtils.degToRad(35);

/** Transform of a collider in rifle space for the given lever amount (0..1). */
export function boxTransform(group: Group, b: Box, lever: number) {
  const pos = new THREE.Vector3(...b.c);
  const quat = new THREE.Quaternion().setFromAxisAngle(Z, b.rz ?? 0);
  if (group !== "body") {
    const ang = (group === "block" ? BLOCK_OPEN : LEVER_OPEN) * lever;
    const q = new THREE.Quaternion().setFromAxisAngle(Z, ang);
    pos.sub(PIVOT[group]).applyQuaternion(q).add(PIVOT[group]);
    quat.premultiply(q);
  }
  return { pos, quat };
}
const Z = new THREE.Vector3(0, 0, 1);
