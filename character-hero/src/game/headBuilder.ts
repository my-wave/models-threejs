import * as THREE from "three";
import { gridSurface, lerp, smooth, tube, type SkinnedAccumulator, type WeightFn } from "./geometry";
import { mulberry32 } from "./textures";

export const HEAD_C = new THREE.Vector3(0, 1.666, 0.004);
const RX = 0.077;
const RY = 0.112;
const RZ = 0.091;

const g = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) =>
  Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);

const smile = (x: number, y: number) => 0.0024 * Math.min(1.3, (x / 0.018) ** 2) * Math.exp(-(((y + 0.055) / 0.012) ** 2));

/** Sculpted head surface for a unit direction, returned relative to the head centre. */
function headPoint(d: THREE.Vector3) {
  const p = new THREE.Vector3(d.x * RX, d.y * RY, d.z * RZ);
  const low = Math.max(0, -d.y);
  p.x *= 1 - 0.21 * low ** 2.4; // jaw taper
  if (d.z > 0) {
    p.z *= 1 - 0.07 * Math.max(0, d.y) + 0.1 * low ** 1.5 * d.z;
  } else {
    p.z *= 1 - 0.42 * low ** 1.3; // nape
    p.z *= 1 + 0.06 * Math.max(0, d.y);
  }
  if (d.z > 0.25) {
    const x = p.x;
    const y = p.y - smile(p.x, p.y);
    let dz = 0;
    dz -= 0.0085 * (g(x, y, 0.029, 0.006, 0.014, 0.01) + g(x, y, -0.029, 0.006, 0.014, 0.01));
    dz += 0.0045 * (g(x, y, 0.028, 0.025, 0.022, 0.007) + g(x, y, -0.028, 0.025, 0.022, 0.007));
    // nose: bridge ramp, tip and wings
    const ramp = smooth(0.022, -0.028, y) * smooth(-0.04, -0.03, y);
    dz += 0.015 * Math.exp(-((x / 0.0065) ** 2)) * ramp;
    dz += 0.0065 * g(x, y, 0, -0.028, 0.0085, 0.007);
    dz += 0.0035 * (g(x, y, 0.009, -0.031, 0.005, 0.005) + g(x, y, -0.009, -0.031, 0.005, 0.005));
    // lips, mouth line, chin, cheekbones
    dz += 0.0042 * g(x, y, 0, -0.0495, 0.017, 0.0042);
    dz += 0.0042 * g(x, y, 0, -0.061, 0.015, 0.0045);
    dz -= 0.0035 * g(x, y, 0, -0.0555, 0.02, 0.0016);
    dz += 0.006 * g(x, y, 0, -0.091, 0.02, 0.013);
    dz += 0.003 * (g(x, y, 0.045, -0.018, 0.018, 0.016) + g(x, y, -0.045, -0.018, 0.018, 0.016));
    p.z += dz * smooth(0.25, 0.6, d.z);
  }
  return p;
}

const SKIN = new THREE.Color("#dca184");
const LIP = new THREE.Color("#b4665a");
const BLUSH = new THREE.Color("#d78570");
const BROW = new THREE.Color("#76300f");
const MOUTH = new THREE.Color("#73332b");

function faceColor(p: THREE.Vector3) {
  const x = p.x - HEAD_C.x;
  const rawY = p.y - HEAD_C.y;
  const y = rawY - smile(x, rawY);
  const c = SKIN.clone();
  if (p.z - HEAD_C.z < 0.03) return c;
  const ax = Math.abs(x);
  c.lerp(BLUSH, 0.6 * g(ax, y, 0.043, -0.022, 0.016, 0.014));
  c.lerp(BLUSH, 0.4 * g(x, y, 0, -0.03, 0.008, 0.007));
  const lips = Math.max(g(x, y, 0, -0.0502, 0.016, 0.0043), g(x, y, 0, -0.0605, 0.014, 0.0045));
  c.lerp(LIP, smooth(0.25, 0.75, lips));
  c.lerp(MOUTH, smooth(0.35, 0.8, g(x, y, 0, -0.0555, 0.018, 0.0013)));
  const browY = 0.0235 + 0.004 * Math.sin(Math.min(1, Math.max(0, (ax - 0.012) / 0.034)) * Math.PI * 0.8);
  const brow = smooth(0.009, 0.015, ax) * smooth(0.05, 0.04, ax) * Math.exp(-(((y - browY) / 0.0034) ** 2));
  c.lerp(BROW, Math.min(1, brow * 1.25));
  c.lerp(new THREE.Color("#b97a66"), 0.35 * g(ax, y, 0.029, 0.014, 0.014, 0.005));
  return c;
}

const solid = (c: THREE.Color) => () => c;

export interface HeadMaterials {
  skin: number;
  eye: number;
  hair: number;
}

export function buildHead(acc: SkinnedAccumulator, mats: HeadMaterials) {
  const head = gridSurface(
    128,
    110,
    (u, v) => {
      // concentrate longitudes on the face
      const t = u * 2 - 1;
      const theta = Math.PI * (t * 0.45 + 0.55 * t * t * t);
      const phi = -Math.PI / 2 + v * Math.PI;
      const d = new THREE.Vector3(Math.sin(theta) * Math.cos(phi), Math.sin(phi), Math.cos(theta) * Math.cos(phi));
      return headPoint(d).add(HEAD_C);
    },
    { closed: true },
  );
  acc.add(head, mats.skin, "Head", { color: faceColor });

  // Eyes: eyeball, blue iris, pupil, glint and lids.
  const surfaceZ = (x: number, y: number) => {
    const dx = x / RX;
    const dy = y / RY;
    return headPoint(new THREE.Vector3(dx, dy, Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy)))).z;
  };
  const sphere = (r: number, pos: THREE.Vector3, s: [number, number, number] = [1, 1, 1]) => {
    const geo = new THREE.SphereGeometry(r, 20, 14);
    geo.scale(s[0], s[1], s[2]);
    geo.translate(pos.x, pos.y, pos.z);
    return geo;
  };
  for (const s of [-1, 1]) {
    const ex = 0.0285 * s;
    const ey = 0.0065;
    const front = surfaceZ(ex, ey) + 0.0012;
    const c = HEAD_C.clone().add(new THREE.Vector3(ex, ey, front - 0.0072));
    acc.add(sphere(0.0082, c, [1.42, 0.82, 0.9]), mats.eye, "Head", { color: solid(new THREE.Color("#dedbd6")) });
    const iz = c.z + 0.0068;
    acc.add(sphere(0.0052, new THREE.Vector3(c.x - 0.0006 * s, c.y, iz), [1, 1, 0.34]), mats.eye, "Head", {
      color: solid(new THREE.Color("#2b86cf")),
    });
    acc.add(sphere(0.0022, new THREE.Vector3(c.x - 0.0006 * s, c.y, iz + 0.0014), [1, 1, 0.4]), mats.eye, "Head", {
      color: solid(new THREE.Color("#07101c")),
    });
    acc.add(sphere(0.0009, new THREE.Vector3(c.x + 0.0011, c.y + 0.0017, iz + 0.0022)), mats.eye, "Head", {
      color: solid(new THREE.Color(3, 3, 3)),
    });
    const lid = (dy: number, arch: number, r: number, col: string) => {
      const pts = [-1, -0.5, 0, 0.5, 1].map((k) => {
        const x = ex + k * 0.0125;
        const y = ey + dy + arch * (1 - k * k);
        return new THREE.Vector3(x, y, front - 0.0022 * k * k + 0.0004).add(HEAD_C);
      });
      acc.add(tube(pts, r, 14, 6), mats.skin, "Head", { color: solid(new THREE.Color(col)) });
    };
    lid(0.0004, 0.0056, 0.0017, "#c88a72");
    lid(0.0006, 0.0044, 0.00065, "#4a2416");
    lid(0.0, -0.0052, 0.0012, "#d0947a");
    // ears
    const ear = new THREE.TorusGeometry(0.017, 0.0065, 8, 18);
    ear.scale(1, 1.35, 1);
    ear.rotateY(Math.PI / 2 - 0.25 * s);
    ear.translate(s * 0.077, HEAD_C.y - 0.008, -0.004);
    acc.add(ear, mats.skin, "Head", { color: solid(new THREE.Color("#d8957c")) });
  }

  buildHair(acc, mats.hair);
}

/** Curly auburn mop: a scalp cap plus several hundred individual ringlets. */
function buildHair(acc: SkinnedAccumulator, material: number) {
  const rnd = mulberry32(77);
  const hairWeights: WeightFn = (p) => {
    const t = smooth(1.62, 1.55, p.y);
    return [
      ["Head", 1 - t * 0.6],
      ["Neck", t * 0.6],
    ];
  };

  // Is this unit direction part of the scalp (not the face)?
  const hairline = (d: THREE.Vector3) => {
    const az = Math.abs(Math.atan2(d.x, d.z)); // 0 = front
    // lowest latitude (in d.y) covered by hair at this azimuth
    if (az < 0.62) return 0.575 - 0.02 * az;
    if (az < 1.2) return lerp(0.563, 0.12, (az - 0.62) / 0.58);
    if (az < 1.9) return lerp(0.12, -0.45, (az - 1.2) / 0.7);
    return -0.72;
  };

  // Under-cap that hides gaps between curls.
  const cap = gridSurface(
    64,
    30,
    (u, v) => {
      const theta = -Math.PI + u * Math.PI * 2;
      const probe = new THREE.Vector3(Math.sin(theta), 0, Math.cos(theta));
      const low = Math.asin(hairline(probe));
      const phi = lerp(low, Math.PI / 2, v);
      const d = new THREE.Vector3(Math.sin(theta) * Math.cos(phi), Math.sin(phi), Math.cos(theta) * Math.cos(phi));
      const p = headPoint(d);
      return p.addScaledVector(d, 0.006 * smooth(0, 0.2, v) + 0.0008).add(HEAD_C);
    },
    { closed: true },
  );
  acc.add(cap, material, hairWeights, { color: solid(new THREE.Color("#642509")) });

  const shades = ["#8c3912", "#9d4517", "#ab521f", "#7e3310", "#b86028"].map((c) => new THREE.Color(c));
  const curl = (root: THREE.Vector3, normal: THREE.Vector3, hang: THREE.Vector3, len: number, rad: number) => {
    const dir = normal.clone().multiplyScalar(0.25).add(hang).normalize();
    const a = new THREE.Vector3().crossVectors(dir, normal).normalize();
    const b = new THREE.Vector3().crossVectors(dir, a).normalize();
    const turns = 1.5 + rnd();
    const phase = rnd() * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const ang = phase + t * turns * Math.PI * 2;
      const r = rad * 0.92 * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62));
      pts.push(
        root
          .clone()
          .addScaledVector(dir, len * t)
          .addScaledVector(a, Math.cos(ang) * r)
          .addScaledVector(b, Math.sin(ang) * r),
      );
    }
    const color = shades[(rnd() * shades.length) | 0];
    acc.add(tube(pts, (t) => 0.0062 * (1 - t * 0.6), 24, 5), material, hairWeights, { color: solid(color) });
  };

  const N = 640;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 1.75;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = i * golden;
    const d = new THREE.Vector3(Math.sin(th) * r, y, Math.cos(th) * r);
    if (d.y < hairline(d) + 0.03) continue;
    const root = headPoint(d).addScaledVector(d, 0.006).add(HEAD_C);
    const front = d.z > 0.35 && d.y > 0.4;
    // fringe sweeps sideways off the forehead, sides hang down
    const hang = front
      ? new THREE.Vector3(d.x >= 0.1 ? 1 : -1, -0.1 - rnd() * 0.3, -0.2)
      : new THREE.Vector3(d.x * 0.5 + (rnd() - 0.5) * 0.7, -1, d.z * 0.25 + (rnd() - 0.5) * 0.5);
    hang.addScaledVector(d, -hang.dot(d) * 0.8).normalize();
    if (d.y > 0.85) hang.set(Math.sin(th * 3), 0, Math.cos(th * 3));
    const sideLen = d.y < 0.3 ? 0.048 : 0.036;
    curl(root, d, hang, sideLen * (0.75 + rnd() * 0.55), 0.0085 + rnd() * 0.0035);
  }
  // Long locks reaching the shoulders at sides and back.
  for (let i = 0; i < 46; i++) {
    const az = 1.35 + (i / 45) * (Math.PI * 2 - 2.7);
    const d = new THREE.Vector3(Math.sin(az), -0.32 - rnd() * 0.3, Math.cos(az)).normalize();
    const root = headPoint(d).addScaledVector(d, 0.012).add(HEAD_C);
    curl(root, d, new THREE.Vector3(d.x * 0.25, -1, d.z * 0.1), 0.05 + rnd() * 0.03, 0.01);
  }
}
