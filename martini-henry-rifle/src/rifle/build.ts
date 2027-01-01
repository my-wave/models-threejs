import * as THREE from "three";
import { box, boxUV, cyl, extrude, interp, latheX, loft, P2, sweep, wire } from "./geo";
import * as T from "./textures";

/*
 * Coordinates (centimetres while authoring):
 *   +X muzzle, +Y up, +Z right-hand side of the rifle. Origin = root; breech face at x = 0.
 *   Muzzle x = 84.3 (barrel length), toe of butt x = -41.2  →  125.5 cm overall.
 */

type V3 = [number, number, number];

export const PIVOTS = {
  lever: [-5.5, -2.6, 0] as V3,
  block: [-8.5, 0.6, 0] as V3,
  indicator: [-5.7, -1.0, 0] as V3,
  trigger: [-3.4, -3.3, 0] as V3,
  extractor: [0.5, -1.9, 0] as V3,
  ladder: [23.3, 1.98, 0] as V3,
};

const BARREL_R = [
  [0, 1.5],
  [7, 1.48],
  [8, 1.36],
  [14, 1.27],
  [84.3, 0.93],
];
const barrelR = (x: number) => interp(BARREL_R, x)[1];

// x, bottom y, half width
const FOREND = [
  [1.8, -3.5, 2.05],
  [8, -3.25, 1.92],
  [30, -2.75, 1.74],
  [59, -2.2, 1.5],
  [70, -2.02, 1.4],
];

// x, top y, bottom y, half width
const STOCK = [
  [-40.15, -3.0, -14.8, 2.05],
  [-36, -2.75, -13.4, 2.28],
  [-30, -2.5, -10.9, 2.35],
  [-24, -2.35, -8.2, 2.12],
  [-19.5, -1.95, -6.2, 1.75],
  [-17, -1.3, -5.3, 1.7],
  [-14, -0.15, -4.4, 1.85],
  [-12, 0.65, -3.9, 2.0],
  [-10.45, 1.12, -3.35, 2.03],
];
const STOCK_N = 2.7;

function stockSurfaceZ(x: number, y: number) {
  const [, t, b, w] = interp(STOCK, x);
  const v = Math.min(0.995, Math.abs((y - (t + b) / 2) / ((t - b) / 2)));
  return w * Math.pow(1 - Math.pow(v, STOCK_N), 1 / STOCK_N);
}

function stockRing(x: number, grow = 0, N = 56, xOverride?: number) {
  const [, t, b, w] = interp(STOCK, x);
  const yc = (t + b) / 2;
  const hh = (t - b) / 2 + grow;
  const slant = Math.max(0, Math.min(1, (-36 - x) / 4.6));
  return Array.from({ length: N }, (_, j) => {
    const a = (j / N) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const z = Math.sign(c) * Math.pow(Math.abs(c), 2 / STOCK_N) * (w + grow);
    const y = yc + Math.sign(s) * Math.pow(Math.abs(s), 2 / STOCK_N) * hh;
    // raked butt face: toe sits further back than the heel
    const rake = slant * ((y - t) / (t - b)) * 0.7;
    return new THREE.Vector3((xOverride ?? x) + rake, y, z);
  });
}

/** Closed outline (z,y) around forend + barrel, used for bands and cloth. */
function outline(x: number, grow: number, N = 48): P2[] {
  const [, yb, hw] = interp(FOREND, x);
  const r = barrelR(x);
  return Array.from({ length: N }, (_, j) => {
    const a = (j / N) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (s >= 0) {
      const top = r + grow;
      return [
        Math.sign(c) * Math.pow(Math.abs(c), 0.85) * (hw + grow),
        0.35 * (1 - s) + top * s,
      ] as P2;
    }
    return [
      Math.sign(c) * Math.pow(Math.abs(c), 0.6) * (hw + grow),
      0.35 + (yb - grow - 0.35) * Math.pow(-s, 0.6),
    ] as P2;
  });
}

export function createMaterials() {
  const steelT = T.makeSteel();
  const wood = T.makeWalnut();
  const cloth = T.makeCloth();

  const metal = (r: number, g: number, b: number, rough = 1, extra = {}) =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(r, g, b),
      map: steelT.map,
      roughnessMap: steelT.rough,
      bumpMap: steelT.bump,
      bumpScale: 0.6,
      roughness: rough,
      metalness: 0.88,
      ...extra,
    });
  const dec = (map: THREE.Texture, o: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      roughness: 0.5,
      ...o,
    });

  return {
    steel: metal(0.85, 0.85, 0.86),
    edge: metal(2.2, 2.14, 2.02, 0.75),
    dark: metal(0.42, 0.42, 0.44, 1.1),
    bright: metal(2.0, 1.94, 1.84, 0.72),
    inner: metal(1.6, 1.5, 1.35, 0.8),
    slot: new THREE.MeshStandardMaterial({ color: 0x0b0a09, roughness: 0.9, metalness: 0.3 }),
    walnut: new THREE.MeshPhysicalMaterial({
      map: wood.map,
      roughnessMap: wood.rough,
      bumpMap: wood.bump,
      bumpScale: 0.7,
      roughness: 1,
      clearcoat: 0.22,
      clearcoatRoughness: 0.35,
    }),
    cloth: new THREE.MeshStandardMaterial({
      map: cloth.map,
      bumpMap: cloth.bump,
      bumpScale: 2.2,
      roughness: 0.95,
      side: THREE.DoubleSide,
    }),
    brass: new THREE.MeshStandardMaterial({
      map: T.makeSoft([196, 154, 78], [226, 190, 108], [112, 78, 38]),
      metalness: 0.92,
      roughness: 0.34,
    }),
    lead: new THREE.MeshStandardMaterial({
      map: T.makeSoft([112, 114, 118], [160, 162, 166], [72, 72, 76]),
      metalness: 0.65,
      roughness: 0.55,
    }),
    paper: new THREE.MeshStandardMaterial({
      map: T.makeSoft([212, 198, 160], [236, 225, 192], [150, 120, 78]),
      roughness: 0.85,
    }),
    stamp: dec(T.makeReceiverStamp(), { metalness: 0.5, roughness: 0.4 }),
    stockStamp: dec(T.makeStockStamp(), { roughness: 0.55 }),
    grads: dec(T.makeGraduations(), { metalness: 0.4 }),
    guardStamp: dec(T.makeGuardStamp()),
    disc: new THREE.MeshStandardMaterial({ map: T.makeDisc(), metalness: 0.8, roughness: 0.38 }),
  };
}
export type Mats = ReturnType<typeof createMaterials>;

export function buildRifle() {
  const M = createMaterials();
  const root = new THREE.Group();
  root.name = "Root_Martini_Henry";
  const parts: Record<string, THREE.Group> = { [root.name]: root };
  const worldPivot = new Map<THREE.Object3D, THREE.Vector3>([[root, new THREE.Vector3()]]);

  /** Named sub-object whose origin sits at `pivot` (authored in root space). */
  const part = (name: string, parent: THREE.Group, pivot?: V3, explode: V3 = [0, 0, 0]) => {
    const g = new THREE.Group();
    g.name = name;
    const pw = worldPivot.get(parent)!;
    const w = pivot ? new THREE.Vector3(...pivot) : pw.clone();
    g.position.copy(w).sub(pw);
    g.userData.explode = explode;
    worldPivot.set(g, w);
    parent.add(g);
    parts[name] = g;
    return g;
  };
  /** Add geometry authored in root space to a part. */
  const add = (p: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]) => {
    const w = worldPivot.get(p)!;
    geo.translate(-w.x, -w.y, -w.z);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    p.add(m);
    return m;
  };
  /** Slotted screw / pin head. axis = outward direction. */
  const screw = (p: THREE.Group, at: V3, r: number, axis: "x" | "y" | "z", sign = 1, angle = 0.6) => {
    add(p, cyl(r, 0.22, axis, at, 28), M.bright);
    const s = new THREE.BoxGeometry(r * 1.75, r * 0.2, 0.06);
    s.rotateZ(angle);
    if (axis === "y") s.rotateX(Math.PI / 2);
    if (axis === "x") s.rotateY(Math.PI / 2);
    const o: V3 = [...at];
    o[axis === "x" ? 0 : axis === "y" ? 1 : 2] += 0.105 * sign;
    s.translate(...o);
    add(p, s, M.slot);
  };

  /* ================= RECEIVER ================= */
  const receiver = part("GEO_Receiver_Frame", root);
  const wallPts: P2[] = [
    [-10.6, -2.2], [-10.6, 1.15], [-10.2, 1.5], [-9.5, 2.15], [-8.7, 2.38], [-7.9, 2.28],
    [-6.6, 1.85], [-5, 1.68], [-3, 1.68], [-1.6, 1.9], [-0.4, 2.18], [0.5, 2.18],
    [1.8, 1.65], [1.8, -3.15], [-7.9, -3.15],
  ];
  const right = part("GEO_Receiver_Right_Wall", receiver, undefined, [0, 0, 7]);
  add(right, extrude(wallPts, 1.3, 2.06, 0.14), [M.steel, M.edge]);
  const left = part("GEO_Receiver_Left_Wall", receiver, undefined, [0, 0, -7]);
  add(left, extrude(wallPts, -2.06, -1.3, 0.14), [M.steel, M.edge]);
  // rear tang socket, floor and front ring
  add(receiver, extrude([[-10.6, -2.2], [-10.6, 0.15], [-9.55, 0.15], [-9.2, -2.5]], -1.35, 1.35, 0.1), [M.steel, M.edge]);
  add(receiver, extrude([[-9.3, -3.15], [-9.3, -2.65], [-6.5, -2.65], [-6.5, -3.15]], -1.35, 1.35, 0.08), M.dark);
  add(receiver, extrude([[0.02, -3.15], [1.8, -3.15], [1.8, -1.45], [0.75, -1.45], [0.75, -2.5], [0.02, -2.5]], -1.35, 1.35, 0.08), M.steel);
  add(receiver, latheX([[0.03, 1.52], [0.03, 1.66], [1.75, 1.66], [1.8, 1.52]]), M.steel);

  for (const [p, s] of [[right, 1], [left, -1]] as const) {
    screw(p, [-8.5, 0.6, 2.03 * s], 0.44, "z", s, 0.9);
    screw(p, [-0.35, -0.95, 2.03 * s], 0.4, "z", s, 0.5);
  }
  // Royal cypher / Enfield stamps on the right face
  add(right, new THREE.PlaneGeometry(3.3, 4.1).translate(-2.7, -0.4, 2.075), M.stamp);

  const thumb = part("GEO_Thumb_Rest", receiver, [-7.4, 1.38, 2.06], [0, 4, 9]);
  const dish = new THREE.TorusGeometry(0.42, 0.08, 10, 40);
  dish.scale(1.35, 0.6, 0.7);
  dish.rotateZ(-0.28);
  dish.translate(-7.4, 1.38, 2.05);
  add(thumb, boxUV(dish), M.edge);

  const chamber = part("GEO_Internal_Chamber", receiver, [0, 0, 0], [0, 9, 0]);
  add(chamber, latheX([[0.02, 0.985], [4.5, 0.86], [5.6, 0.62], [6.15, 0.575], [6.15, 0.585], [5.6, 0.64], [4.5, 0.88], [0.02, 1.01]]), M.inner);

  /* cocking indicator + internal tumbler */
  const cock = part("GEO_Cocking_Indicator", receiver, PIVOTS.indicator, [0, -1, 11]);
  const [cx, cy] = PIVOTS.indicator;
  const tear: P2[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI * 0.93 + (i / 16) * Math.PI * 1.25;
    tear.push([cx + Math.cos(a) * 0.68, cy + Math.sin(a) * 0.68]);
  }
  tear.push([cx - 0.22, cy + 1.3], [cx - 0.4, cy + 1.5], [cx - 0.6, cy + 1.33]);
  add(cock, extrude(tear, 2.05, 2.55, 0.2), [M.edge, M.bright]);
  add(cock, cyl(0.24, 0.12, "z", [cx, cy, 2.57]), M.dark);
  add(cock, cyl(0.28, 3.6, "z", [cx, cy, 0.25]), M.inner);
  add(cock, extrude([[cx - 0.7, cy - 0.5], [cx + 0.2, cy - 0.65], [cx + 0.9, cy + 0.1], [cx + 0.4, cy + 0.55], [cx - 0.35, cy + 0.4]], -0.35, 0.35, 0.08), M.inner);

  /* ================= BREECH BLOCK ================= */
  const block = part("GEO_Breech_Block", root, PIVOTS.block, [0, 12, 0]);
  // x, top, bottom, half width, groove depth
  const BLOCK = [
    [-9.45, 0.9, 0.25, 1.05, 0],
    [-9.0, 1.72, -0.55, 1.24, 0.05],
    [-8.2, 1.9, -1.15, 1.27, 0.25],
    [-6.5, 1.5, -1.75, 1.27, 0.55],
    [-4, 1.36, -2.3, 1.27, 0.72],
    [-1.5, 1.4, -2.25, 1.27, 0.76],
    [-0.06, 1.46, -1.9, 1.27, 0.78],
  ];
  const blockRings: THREE.Vector3[][] = [];
  for (let i = 0; i <= 50; i++) {
    const x = -9.45 + (9.39 * i) / 50;
    const [, t, b, w, d] = interp(BLOCK, x);
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j <= 20; j++) {
      const z = w - (2 * w * j) / 20;
      const u = z / 1.04;
      const dip = Math.abs(u) < 1 ? d * Math.sqrt(1 - u * u) : 0;
      ring.push(new THREE.Vector3(x, t - dip - (Math.abs(z) > w - 0.1 ? 0.1 : 0), z));
    }
    for (let j = 0; j <= 10; j++) {
      const z = -w + (2 * w * j) / 10;
      ring.push(new THREE.Vector3(x, b + 0.35 * Math.pow(Math.abs(z) / w, 4), z));
    }
    blockRings.push(ring);
  }
  add(block, boxUV(loft(blockRings, 12)), M.bright);

  const pin = part("GEO_Firing_Pin_Tip", block, [-0.6, 0, 0], [6, 2, 0]);
  add(pin, latheX([[-3.4, 0], [-3.4, 0.3], [-1.1, 0.3], [-1.1, 0.19], [-0.25, 0.17], [-0.07, 0.07], [-0.07, 0]]), M.inner);
  add(pin, latheX([[-3.9, 0], [-3.9, 0.55], [-3.4, 0.55], [-3.4, 0]]), M.inner);
  const coil: V3[] = [];
  for (let i = 0; i <= 140; i++) {
    const a = (i / 140) * Math.PI * 2 * 9;
    coil.push([-6.6 + (2.7 * i) / 140, Math.sin(a) * 0.48, Math.cos(a) * 0.48]);
  }
  add(pin, boxUV(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil.map((c) => new THREE.Vector3(...c))), 400, 0.08, 6)), M.dark);

  /* ================= LEVER ================= */
  const lever = part("GEO_Lever_Action", root, PIVOTS.lever, [0, -13, 0]);
  const lp: P2[] = [
    [-5.5, -2.65], [-6.5, -3.5], [-8.6, -4.6], [-11.2, -5.05], [-13.6, -5.4],
    [-15.4, -6.45], [-17.1, -8.1], [-19, -8.75], [-20.6, -8.2], [-21.1, -7.25],
  ];
  add(lever, sweep(lp, (t) => [t < 0.12 ? 0.62 : 0.6 - t * 0.2, t < 0.2 ? 0.62 - t * 1.2 : 0.36], 0, false, 160), M.bright);
  const bulb = new THREE.SphereGeometry(0.72, 28, 20);
  bulb.scale(1.25, 0.65, 0.95);
  bulb.rotateZ(-1.15);
  bulb.translate(-21.12, -7.1, 0);
  add(lever, boxUV(bulb), M.bright);
  add(lever, cyl(0.72, 1.7, "z", [-5.5, -2.65, 0]), M.steel);
  add(lever, extrude([[-6.1, -2.7], [-5.1, -2.1], [-4.4, -1.35], [-3.8, -1.6], [-4.7, -2.8], [-5.4, -3.2]], -0.45, 0.45, 0.1), M.steel);

  /* ================= TRIGGER GROUP ================= */
  const tga = part("GEO_Trigger_Assembly", root, undefined, [4, -9, 0]);
  const guard = part("GEO_Trigger_Guard", tga);
  add(guard, extrude([[-5.2, -3.55], [-5.2, -3.15], [1.8, -3.15], [1.8, -3.5], [1.2, -3.75], [-4.4, -3.75]], -1.05, 1.05, 0.12), [M.steel, M.edge]);
  const gp: P2[] = [[-4.75, -3.5], [-5.35, -4.7], [-4.7, -6.35], [-3.0, -7.15], [-1.25, -6.85], [-0.2, -5.6], [0.1, -3.5]];
  add(guard, sweep(gp, () => [0.72, 0.17]), M.bright);
  add(guard, new THREE.PlaneGeometry(1.7, 0.85).rotateZ(0.14).translate(-2.25, -7.04, 0.74), M.guardStamp);
  screw(guard, [-2.2, -3.45, 1.05], 0.24, "z");

  const trig = part("GEO_Trigger", tga, PIVOTS.trigger, [0, -5, 6]);
  add(trig, sweep([[-3.4, -3.2], [-2.95, -4.2], [-3.05, -5.15], [-3.75, -5.95]], (t) => [0.34 - t * 0.08, 0.34 - t * 0.2]), M.edge);
  add(trig, cyl(0.38, 1.0, "z", [...PIVOTS.trigger] as V3), M.steel);

  const swivel = part("GEO_Sling_Swivel_Front_Guard", tga, [0.9, -3.9, 0], [7, -3, 0]);
  add(swivel, cyl(0.34, 2.4, "z", [0.9, -3.9, 0]), M.bright);
  add(swivel, extrude([[0.45, -4.0], [0.55, -3.2], [1.3, -3.2], [1.35, -4.0], [0.9, -4.35]], -0.4, 0.4, 0.1), M.steel);
  add(swivel, wire([[0.9, -3.9, 1.35], [1.5, -5.2, 1.5], [2.05, -6.25, 1.25], [2.2, -6.5, 0], [2.05, -6.25, -1.25], [1.5, -5.2, -1.5], [0.9, -3.9, -1.35], [0.9, -3.9, 0]], 0.16), M.steel);

  /* ================= EXTRACTOR ================= */
  const ext = part("GEO_Extractor", root, PIVOTS.extractor, [-3, 7, -8]);
  for (const s of [-1, 1]) {
    add(ext, sweep([[0.5, -1.9], [0.35, -1.1], [0.05, -0.45], [0.02, 0.35]], (t) => [0.14, 0.3 - t * 0.12], 1.04 * s, false, 40), M.inner);
    add(ext, box(0.28, 0.26, 0.36, [-0.06, 0.38, 0.93 * s]), M.inner);
  }
  add(ext, sweep([[0.5, -1.9], [-0.6, -2.35], [-1.7, -2.25]], () => [0.3, 0.16], 0, false, 30), M.inner);
  add(ext, cyl(0.34, 2.5, "z", [...PIVOTS.extractor] as V3), M.inner);

  /* ================= BARREL ================= */
  const barrel = part("GEO_Barrel", root, [0, 0, 0], [16, 2, 0]);
  add(barrel, latheX([
    [0, 1.02], [0, 1.45], [0.1, 1.5], [7, 1.48], [8, 1.36], [14, 1.27], [84.1, 0.935], [84.3, 0.86],
    [84.3, 0.6], [84.15, 0.57], [6.2, 0.57], [5.65, 0.65], [4.55, 0.89], [0, 1.02],
  ], 0, 0, 48), M.steel);
  add(barrel, latheX([[84.31, 0.575], [78, 0.565]]), M.slot);

  /* rear sight */
  const base = part("GEO_Rear_Sight_Base", barrel, [20.5, 1.2, 0], [0, 7, 0]);
  add(base, extrude([[16.6, 1.05], [17.6, 1.72], [23.9, 1.72], [24.6, 1.05]], -0.72, 0.72, 0.12), [M.steel, M.edge]);
  for (const s of [-1, 1]) {
    add(base, extrude([[17.4, 1.35], [17.9, 1.95], [19.4, 2.15], [22.4, 2.2], [22.8, 2.38], [23.9, 2.3], [24.1, 1.35]], s * 0.9 - 0.14, s * 0.9 + 0.14, 0.06), [M.steel, M.edge]);
    screw(base, [23.3, 1.98, 1.08 * s], 0.24, "z", s);
  }
  add(base, cyl(0.18, 2.1, "z", [...PIVOTS.ladder] as V3), M.bright);

  const ladder = part("GEO_Sight_Ladder", base, PIVOTS.ladder, [0, 4, 0]);
  for (const s of [-1, 1]) {
    add(ladder, box(5.3, 0.22, 0.42, [20.75, 1.99, 0.5 * s]), M.steel);
    add(ladder, new THREE.PlaneGeometry(4.6, 0.4).rotateX(-Math.PI / 2).translate(20.75, 2.108, 0.5 * s), M.grads);
    add(ladder, cyl(0.26, 0.42, "z", [23.3, 1.98, 0.5 * s]), M.edge);
  }
  // leaf cap carrying the flat battle-sight V notch
  const notch = (x: number, y: number, thick: number, w: number, h: number) =>
    extrude([[-w, y], [w, y], [w, y + h], [0.3, y + h], [0, y + h * 0.3], [-0.3, y + h], [-w, y + h]], -thick / 2, thick / 2, 0.04)
      .rotateY(Math.PI / 2)
      .translate(x, 0, 0);
  add(ladder, notch(18.05, 1.98, 0.3, 0.74, 0.66), [M.steel, M.edge]);

  const slider = part("GEO_Sight_Slider", ladder, [22.3, 2.1, 0], [0, 3, 0]);
  add(slider, notch(22.3, 2.12, 0.42, 0.72, 0.42), [M.bright, M.edge]);
  for (const s of [-1, 1]) add(slider, box(0.6, 0.44, 0.16, [22.3, 2.0, 0.8 * s]), M.bright);
  add(slider, cyl(0.15, 0.22, "z", [22.3, 2.0, 0.98]), M.dark);

  const front = part("GEO_Front_Sight_Post", barrel, [81.5, 0.95, 0], [5, 6, 0]);
  add(front, extrude([[79.2, 0.75], [80.5, 1.5], [82.6, 1.5], [83, 0.75]], -0.42, 0.42, 0.1), [M.steel, M.edge]);
  add(front, extrude([[80.9, 1.4], [81.25, 2.62], [81.85, 2.62], [81.95, 1.4]], -0.13, 0.13, 0.04), [M.bright, M.edge]);

  const lug = part("GEO_Bayonet_Lug", barrel, [59, 0, 1.6], [0, 0, 9]);
  add(lug, extrude([[57.4, -0.5], [60.4, -0.5], [60.4, 0.35], [57.9, 0.35]], 1.5, 2.15, 0.12), [M.steel, M.edge]);
  add(lug, box(1.1, 0.5, 0.5, [59.6, -0.07, 2.3]), M.bright);

  const rod = part("GEO_Cleaning_Rod", barrel, [78.8, -1.45, 0], [18, -6, 0]);
  add(rod, latheX([[13, 0], [13, 0.27], [77, 0.29], [77.2, 0.48], [78.9, 0.48], [79.1, 0.36], [79.1, 0]], -1.45, 0, 24), M.bright);
  add(rod, box(0.65, 1.0, 0.14, [78.95, -1.45, 0]), M.slot);

  /* ================= BANDS / NOSE CAP ================= */
  const bands = part("GEO_Barrel_Bands", root, undefined, [0, -8, 0]);
  const band = (name: string, x: number, halfLen: number, ex: V3) => {
    const p = part(name, bands, [x, 0, 0], ex);
    const o = outline(x, 0.1, 32);
    const g = sweep(o, () => [halfLen, 0.17], 0, true, 110).rotateY(-Math.PI / 2).translate(x, 0, 0);
    add(p, boxUV(g), M.bright);
    const [, , hw] = interp(FOREND, x);
    screw(p, [x, -1.05, hw + 0.24], 0.34, "z");
    return p;
  };
  band("GEO_Band_Lower", 30, 0.75, [4, 0, 0]);
  const upper = band("GEO_Band_Upper", 59, 0.85, [8, 0, 0]);
  add(upper, box(1.1, 0.7, 0.8, [59, -2.6, 0]), M.steel);
  add(upper, wire([[59, -2.85, 0.9], [59.6, -4.3, 1.15], [60, -4.8, 0], [59.6, -4.3, -1.15], [59, -2.85, -0.9], [59, -2.85, 0]], 0.17), M.steel);
  const nose = part("GEO_Nose_Cap", bands, [69, 0, 0], [12, 0, 0]);
  add(nose, boxUV(sweep(outline(69.4, 0.08, 32), () => [1.25, 0.16], 0, true, 110).rotateY(-Math.PI / 2).translate(69.4, 0, 0)), M.bright);
  add(nose, latheX([[70.4, 0], [70.4, 0.6], [71.5, 0.55], [71.5, 0]], -1.45), M.bright);

  /* ================= FOREND ================= */
  const forend = part("GEO_Forend_Wood", root, [1.8, -1.5, 0], [10, -15, 0]);
  const foreRings: THREE.Vector3[][] = [];
  for (let i = 0; i <= 150; i++) {
    const x = 1.8 + (68.2 * i) / 150;
    const [, yb, hw] = interp(FOREND, x);
    const r = barrelR(x) + 0.015;
    const yt = 0.42;
    const ring: THREE.Vector3[] = [];
    // top rim (right), barrel channel, top rim (left), outer belly
    ring.push(new THREE.Vector3(x, yt - 0.06, hw - 0.14));
    for (let j = 0; j <= 16; j++) {
      const a0 = Math.asin(Math.min(0.9, yt / r));
      const a = a0 - (j / 16) * (Math.PI + 2 * a0);
      ring.push(new THREE.Vector3(x, Math.sin(a) * r, Math.cos(a) * r));
    }
    ring.push(new THREE.Vector3(x, yt - 0.06, -(hw - 0.14)));
    for (let j = 0; j <= 30; j++) {
      const a = Math.PI + (j / 30) * Math.PI;
      const c = Math.cos(a);
      const s = Math.abs(Math.sin(a));
      const y = yt - 0.24 + (yb - yt + 0.24) * Math.pow(s, 0.62);
      // finger groove running just below the top edge
      const depth = yt - y;
      const fade = x > 4 && x < 66 ? 1 : 0;
      const groove = depth > 0.3 && depth < 1.15 ? 0.17 * Math.sin(((depth - 0.3) / 0.85) * Math.PI) * fade : 0;
      ring.push(new THREE.Vector3(x, y, Math.sign(c) * (Math.pow(Math.abs(c), 0.62) * hw - groove)));
    }
    foreRings.push(ring);
  }
  add(forend, loft(foreRings, 24), M.walnut);
  // steel inlay strap under the receiver end, with its two screws
  const strap = extrude([[1.8, -3.62], [10, -3.3], [10, -3.0], [1.8, -3.3]], -0.85, 0.85, 0.1);
  add(forend, strap, M.dark);
  screw(forend, [3.3, -3.56, 0], 0.4, "y", -1);
  screw(forend, [8.8, -3.34, 0], 0.4, "y", -1);

  /* ================= FIELD WRAPS (optional) ================= */
  const clothStrip = (
    p: THREE.Group,
    ringAt: (x: number, grow: number) => THREE.Vector3[],
    x0: number,
    width: number,
    tilt: number,
    grow: number,
  ) => {
    const N = 56;
    const K = 6;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= N; j++) {
      const th = (j / N) * Math.PI * 2;
      const shift = Math.sin(th + tilt * 3) * tilt;
      for (let k = 0; k <= K; k++) {
        const edge = k === 0 || k === K;
        const jitter = edge ? (T.rnd() - 0.5) * 0.2 : 0;
        const x = x0 + shift + (k / K - 0.5) * width + jitter;
        const wrinkle = Math.sin(k * 2.1 + th * 5 + x0) * 0.035 + (edge ? T.rnd() * 0.07 : 0);
        const v = ringAt(x, grow + wrinkle)[j % N];
        pos.push(v.x, v.y, v.z);
        uv.push((x - x0) / 5 + x0 * 0.13, (j / N) * 3);
      }
    }
    for (let j = 0; j < N; j++)
      for (let k = 0; k < K; k++) {
        const a = j * (K + 1) + k;
        const b = a + K + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(p, g, M.cloth);
    // loose threads along both edges
    const thr: number[] = [];
    for (let i = 0; i < 220; i++) {
      const j = Math.floor(T.rnd() * N);
      const side = T.rnd() > 0.5 ? 1 : -1;
      const th = (j / N) * Math.PI * 2;
      const x = x0 + Math.sin(th + tilt * 3) * tilt + (side * width) / 2;
      const a = ringAt(x, grow + 0.03)[j];
      const b = ringAt(x + side * (0.12 + T.rnd() * 0.35), grow + T.rnd() * 0.22)[(j + 1) % N];
      thr.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute("position", new THREE.Float32BufferAttribute(thr, 3));
    const w = worldPivot.get(p)!;
    tg.translate(-w.x, -w.y, -w.z);
    p.add(new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0x5f594d })));
  };
  const wrap = part("GEO_Field_Wrap", forend, [10, 0, 0], [0, -6, 8]);
  const foreAt = (x: number, grow: number) => outline(x, grow, 56).map(([z, y]) => new THREE.Vector3(x, y, z));
  clothStrip(wrap, foreAt, 7.4, 2.4, 0.35, 0.14);
  clothStrip(wrap, foreAt, 9.2, 2.5, -0.5, 0.22);
  clothStrip(wrap, foreAt, 11.1, 2.3, 0.4, 0.17);
  clothStrip(wrap, foreAt, 12.5, 1.9, -0.25, 0.25);
  clothStrip(wrap, foreAt, 9.9, 1.0, 1.3, 0.31);

  /* ================= BUTTSTOCK ================= */
  const butt = part("GEO_Buttstock_Wood", root, [-10.5, -1.2, 0], [-14, -5, 0]);
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= 90; i++) rings.push(stockRing(-40.15 + (29.7 * i) / 90));
  add(butt, loft(rings, 24), M.walnut);
  // wrist socket lip against the receiver
  add(butt, loft([stockRing(-10.9, 0.04), stockRing(-10.5, 0.04)], 12, false, false), M.steel);

  const conform = (g: THREE.BufferGeometry, x: number, y: number, side: 1 | -1, lift: number) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const px = x + p.getX(i) * side;
      const py = y + p.getY(i);
      p.setXYZ(i, px, py, side * (stockSurfaceZ(px, py) + lift));
    }
    g.computeVertexNormals();
    return g;
  };

  const disc = part("GEO_Stock_Disc", butt, [-29, -6.6, 2.3], [0, 0, 9]);
  add(disc, conform(new THREE.RingGeometry(0.001, 1.45, 64, 10), -29, -6.6, 1, 0.05), M.disc);
  add(butt, conform(new THREE.PlaneGeometry(6.4, 5.4, 48, 40), -35, -7.6, 1, 0.025), M.stockStamp);

  const eye = part("GEO_Stock_Sling_Eyelet", butt, [-31, -11.2, 0], [0, -8, 0]);
  add(eye, cyl(0.62, 0.5, "y", [-31, -11.35, 0]), M.bright);
  add(eye, cyl(0.24, 1.0, "y", [-31, -11.9, 0]), M.steel);
  add(eye, wire([[-31, -12.2, 0], [-31.2, -12.5, 1.1], [-31, -13.9, 1.0], [-31, -14.15, 0], [-31, -13.9, -1.0], [-30.8, -12.5, -1.1]], 0.17), M.steel);
  // brass-bushed recess that receives the lever catch
  const bush = new THREE.TorusGeometry(0.88, 0.2, 12, 40);
  bush.rotateX(Math.PI / 2);
  bush.rotateZ(0.42);
  bush.translate(-21.2, -6.85, 0);
  add(eye, boxUV(bush), M.brass);

  const plate = part("GEO_Steel_Buttplate", butt, [-40.15, -9, 0], [-9, 0, 0]);
  add(plate, loft([
    stockRing(-40.15, -0.12, 56, -40.67),
    stockRing(-40.15, 0.07, 56, -40.53),
    stockRing(-40.15, 0.07, 56, -40.07),
  ], 12), M.steel);
  add(plate, extrude([[-40.45, -3.05], [-39.95, -2.75], [-35.6, -2.55], [-35.6, -2.8], [-39.85, -3.25]], -0.9, 0.9, 0.1), [M.steel, M.edge]);
  screw(plate, [-37.2, -2.54, 0], 0.46, "y");
  screw(plate, [-40.93, -6, 0], 0.5, "x", -1);
  screw(plate, [-41.3, -11.8, 0], 0.5, "x", -1, -0.3);

  const wrist = part("GEO_Wrist_Wrap", butt, [-16.5, -3, 0], [0, 8, 0]);
  const wristAt = (x: number, grow: number) => stockRing(x, grow);
  clothStrip(wrist, wristAt, -18.3, 1.7, 0.3, 0.1);
  clothStrip(wrist, wristAt, -16.9, 1.8, -0.4, 0.17);
  clothStrip(wrist, wristAt, -15.5, 1.6, 0.25, 0.12);

  /* ================= AMMUNITION ================= */
  const ammo = part("GEO_Ammo_577_450", root, [-2, -25, 3], [0, -8, 6]);
  const cartridge = (live: boolean) => {
    const g = new THREE.Group();
    const casing = new THREE.Group();
    casing.name = "GEO_Brass_Casing";
    // .760" rim · 2.32" case · .487" neck
    casing.add(new THREE.Mesh(latheX([
      [0, 0], [0, 0.93], [0.04, 0.965], [0.2, 0.965], [0.22, 0.83], [0.3, 0.853], [3.53, 0.82],
      [4.3, 0.625], [5.89, 0.615], [5.89, 0.575], [4.35, 0.575], [3.55, 0.76], [0.6, 0.79], [0.6, 0],
    ], 0, 0, 40), M.brass));
    casing.add(new THREE.Mesh(cyl(0.34, 0.08, "x", [-0.025, 0, 0]), M.bright));
    casing.add(new THREE.Mesh(cyl(0.12, 0.05, "x", [-0.065, 0, 0]), M.brass));
    g.add(casing);
    const bullet = new THREE.Group();
    bullet.name = "GEO_Lead_Bullet";
    // 3.15" overall, paper patch with visible step seam
    bullet.add(new THREE.Mesh(latheX([[5.2, 0.573], [6.72, 0.573], [6.72, 0.53]], 0, 0, 36), M.paper));
    bullet.add(new THREE.Mesh(latheX([[6.72, 0.54], [7.15, 0.535], [7.45, 0.49], [7.72, 0.39], [7.91, 0.23], [8.0, 0]], 0, 0, 36), M.lead));
    bullet.visible = live;
    g.add(bullet);
    return g;
  };
  const display: [V3, number, boolean][] = [
    [[-7, -25, 3], 0.08, true],
    [[-5, -25, 6], -0.06, true],
    [[4, -25, 3.5], 0.25, true],
    [[-6, -25, 9], -0.18, false],
  ];
  const w0 = worldPivot.get(ammo)!;
  display.forEach(([p, yaw, live], i) => {
    const c = cartridge(live);
    c.name = `Cartridge_${i + 1}`;
    c.position.set(p[0] - w0.x, p[1] - w0.y, p[2] - w0.z);
    c.rotation.y = yaw;
    ammo.add(c);
  });
  const chambered = cartridge(true);
  chambered.name = "GEO_Chambered_Round";
  chambered.userData.explode = [-14, 10, 0];
  root.add(chambered);
  parts[chambered.name] = chambered;

  /* ---- convert centimetres → metres ---- */
  root.traverse((o) => {
    o.position.multiplyScalar(0.01);
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.scale(0.01, 0.01, 0.01);
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    o.userData.home = o.position.toArray();
    if (o.userData.explode) o.userData.explode = (o.userData.explode as V3).map((v) => v * 0.01);
  });

  return { root, parts, mats: M };
}
export type Rifle = ReturnType<typeof buildRifle>;
