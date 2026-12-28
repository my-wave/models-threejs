import * as THREE from "three";
import type { CarBuilder } from "../CarBuilder";
import { box, drapedShape, loft, mesh, shapeFrom, tube, type V2 } from "../geometry";
import { clamp, lerp, monotoneCurve, stations } from "../math";

/** Glasshouse: windscreen, roof, backlight, side glass with pillars, and interior. */
export function buildGreenhouse(b: CarBuilder) {
  const { surface: s, config, materials: m } = b;
  const gh = config.greenhouse;
  const xCowl = s.x(gh.cowl);
  const xBase = s.x(gh.rearBase);
  const xRoofF = s.x(gh.roofFront[0]);
  const xRoofR = s.x(gh.roofRear[0]);
  const R = 0.06; // roof edge radius

  const belt = (x: number) => s.topAt(x) - 0.012;
  const line = monotoneCurve([
    [gh.cowl, belt(xCowl) + 0.012],
    [lerp(gh.cowl, gh.roofFront[0], 0.55), lerp(belt(xCowl), gh.roofFront[1], 0.66)],
    gh.roofFront,
    gh.roofPeak,
    gh.roofRear,
    [lerp(gh.roofRear[0], gh.rearBase, 0.6), lerp(gh.roofRear[1], belt(xBase), 0.46)],
    [gh.rearBase, belt(xBase) + 0.012],
  ]);
  // configs give the outer roof height, so the surface sits one crown below it
  const roof = (x: number) => line(s.halfLength - x) - 0.026 * clamp((line(s.halfLength - x) - belt(x)) * 3);
  const baseZ = (x: number) => s.widthAt(x) * 0.885;
  const radiusAt = (x: number) => Math.min(R, Math.max(0.002, (roof(x) - belt(x)) * 0.4));
  const sideZ = (x: number, y: number) => baseZ(x) - gh.lean * Math.max(0, y - belt(x));
  const sideTop = (x: number) => roof(x) - radiusAt(x);

  // --- top surface: windscreen, roof panel, backlight ---
  const xs = stations(xBase, xCowl, 90, [xRoofF, xRoofR, xRoofF + 0.03, xRoofR - 0.03]);
  const TOP = 12;
  const rows = xs.map((x) => {
    const r = radiusAt(x);
    const yEdge = sideTop(x);
    const zEdge = sideZ(x, yEdge);
    const half: V2[] = [
      [zEdge, yEdge],
      [zEdge - r * 0.22, yEdge + r * 0.62],
      [zEdge - r * 0.9, roof(x) - 0.004],
    ];
    const inner = zEdge - r * 0.9;
    for (let i = 1; i <= TOP / 2; i++) {
      const t = 1 - i / (TOP / 2);
      half.push([inner * t, roof(x) - 0.004 + 0.03 * (1 - t * t) * clamp((roof(x) - belt(x)) * 4)]);
    }
    const ring = [...half, ...half.slice(0, -1).reverse().map(([z, y]): V2 => [-z, y])];
    return ring.map(([z, y]) => new THREE.Vector3(x, y, z));
  });
  const cols = rows[0].length;
  const roofSlot = gh.roof === "paint" ? 0 : gh.roof === "black" ? 2 : 3;
  const top = loft(
    rows,
    (row, c) => {
      const x = (xs[row] + xs[row + 1]) / 2;
      const edge = c < 2 || c >= cols - 3;
      const glazed = x > xRoofF + 0.03 || x < xRoofR - 0.03;
      if (edge) return config.id === "wrangler" ? 2 : glazed && gh.roof !== "paint" ? 2 : roofSlot;
      return glazed ? 1 : roofSlot;
    },
    4,
    true,
  );
  b.group.add(mesh(top, [m.paint, m.glass, m.gloss, m.white]));

  // --- side walls: body-colour frame with real openings ---
  const sill = 0.035;
  const header = 0.028;
  const lo = (x: number) => belt(x) + sill;
  const hi = (x: number) => sideTop(x) - header;

  const xEndBelt = s.x(gh.glassEnd.belt);
  const xEndTop = s.x(gh.glassEnd.top);
  const pillarW = config.id === "wrangler" ? 0.055 : 0.04;
  const cuts = gh.pillars.map((d) => s.x(d)).sort((a, c) => c - a);

  const windows: V2[][] = [];
  // walk from the A-pillar rearwards, splitting at each upright pillar
  let front = xCowl - 0.1;
  const rears = [...cuts.map((c) => c + pillarW), Math.min(xEndBelt, xEndTop)];
  rears.forEach((rear, i) => {
    const last = i === rears.length - 1;
    const bottomRear = last ? xEndBelt : rear;
    const topRear = last ? xEndTop : rear;
    const N = 18;
    const bottom: V2[] = [];
    const upper: V2[] = [];
    for (let k = 0; k <= N; k++) {
      const xb = lerp(bottomRear, front, k / N);
      if (hi(xb) - lo(xb) > 0.015) bottom.push([xb, lo(xb)]);
      const xt = lerp(topRear, front, k / N);
      if (hi(xt) - lo(xt) > 0.015) upper.push([xt, hi(xt)]);
    }
    if (bottom.length > 1 && upper.length > 1) {
      const poly: V2[] = [...bottom, ...upper.reverse()];
      if (last && gh.glassEnd.kink) poly.push([s.x(gh.glassEnd.kink[0]), gh.glassEnd.kink[1]]);
      windows.push(poly);
    }
    if (!last) front = cuts[i] - pillarW;
  });

  const outline: V2[] = [];
  for (const x of xs) outline.push([x, belt(x) - 0.01]);
  for (const x of [...xs].reverse()) outline.push([x, Math.max(sideTop(x), belt(x) - 0.008)]);

  for (const side of [1, -1]) {
    const facing = new THREE.Vector3(0, 0, side);
    const map = (offset: number) => (x: number, y: number) => new THREE.Vector3(x, y, side * (sideZ(x, y) + offset));
    const frame = shapeFrom(outline);
    for (const w of windows) frame.holes.push(shapeFrom(w));
    const frameMat = config.id === "wrangler" || gh.roof === "white" ? m.gloss : m.paint;
    const wall = mesh(drapedShape(frame, map(0), facing, 0.09), frameMat);
    // thin shell is seen from inside through the glass
    wall.material = frameMat;
    b.group.add(wall);

    for (const w of windows) {
      b.group.add(mesh(drapedShape(shapeFrom(w), map(-0.006), facing, 0.12), m.glass, false));
      const pts: THREE.Vector3[] = [];
      w.forEach((p, i) => {
        const q = w[(i + 1) % w.length];
        const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.08));
        for (let k = 0; k < steps; k++) pts.push(map(0.002)(lerp(p[0], q[0], k / steps), lerp(p[1], q[1], k / steps)));
      });
      const path = new THREE.CurvePath<THREE.Vector3>();
      pts.forEach((p, i) => path.add(new THREE.LineCurve3(p, pts[(i + 1) % pts.length])));
      b.add(new THREE.TubeGeometry(path, pts.length * 2, 0.011, 6, true), gh.surround === "chrome" ? "chrome" : "gloss");
    }

    // blacked-out upright pillars
    for (const x of cuts) {
      const pillar = shapeFrom([[x - pillarW + 0.008, lo(x)], [x + pillarW - 0.008, lo(x)], [x + pillarW - 0.008, hi(x)], [x - pillarW + 0.008, hi(x)]]);
      b.group.add(mesh(drapedShape(pillar, map(0.003), facing), config.id === "wrangler" ? m.plastic : m.gloss));
    }
  }

  // --- screen seals and wipers ---
  const screenPoint = (x: number, z: number) => new THREE.Vector3(x, roof(x) + 0.03 * Math.max(0, 1 - (z / sideZ(x, sideTop(x))) ** 2) + 0.004, z);
  for (const x of [xCowl - 0.015, xRoofF + 0.02, xRoofR - 0.02, xBase + 0.015]) {
    const zMax = sideZ(x, sideTop(x)) - radiusAt(x);
    b.add(tube(Array.from({ length: 11 }, (_, i) => screenPoint(x, lerp(-zMax, zMax, i / 10))), 0.009), "gloss");
  }
  const zw = baseZ(xCowl);
  for (const [a, c] of [[-0.75, -0.08], [-0.02, 0.62]]) {
    b.add(tube([screenPoint(xCowl - 0.03, a * zw), screenPoint(xCowl - 0.07, ((a + c) / 2) * zw), screenPoint(xCowl - 0.12, c * zw)], 0.008), "plastic");
  }

  buildInterior(b, belt, baseZ, roof);
}

function buildInterior(b: CarBuilder, belt: (x: number) => number, baseZ: (x: number) => number, roof: (x: number) => number) {
  const { surface: s, config } = b;
  const gh = config.greenhouse;
  const xCowl = s.x(gh.cowl);
  const dashX = xCowl - 0.3;
  const zw = baseZ(dashX);
  b.box([0.26, 0.09, zw * 1.8], [dashX + 0.08, belt(dashX) + 0.04, 0], "interior", 0.03);
  b.box([0.03, 0.12, 0.28], [dashX - 0.06, belt(dashX) + 0.09, 0], "gloss", 0.008);

  const wheel = new THREE.TorusGeometry(0.16, 0.022, 10, 28);
  wheel.rotateY(Math.PI / 2);
  wheel.rotateZ(-0.35);
  b.add(wheel, "plastic", [dashX - 0.17, belt(dashX) + 0.04, -zw * 0.45]);

  const rows = [s.x(gh.roofPeak[0]) + 0.02];
  const rearSeat = Math.max(rows[0] - 0.9, s.x(gh.roofRear[0]) - 0.05);
  rows.push(rearSeat);
  rows.forEach((x, i) => {
    const room = Math.max(0.2, roof(x) - belt(x) - 0.08);
    for (const side of [-1, 1]) {
      const z = side * baseZ(x) * 0.47;
      const back = b.add(box(0.13, room * 0.82, baseZ(x) * (i ? 0.74 : 0.62), 0.05), "leather", [x - 0.05, belt(x) + room * 0.22, z]);
      back.rotation.z = 0.2;
      b.box([0.09, 0.14, 0.22], [x - 0.14, belt(x) + room * 0.72, z], "leather", 0.04);
    }
  });

  const mirrorX = s.x(gh.roofFront[0]) + 0.06;
  b.box([0.03, 0.065, 0.2], [mirrorX, roof(mirrorX) - 0.09, 0], "gloss", 0.012);
}
