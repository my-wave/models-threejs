import * as THREE from "three";
import {
  applyCharacterShader,
  createCharacterDepthMaterial,
  createCharacterUniforms,
  type CharacterUniforms,
} from "./CharacterShaders";
import {
  SkinnedAccumulator,
  clamp01,
  gridSurface,
  lerp,
  loft,
  ringPoint,
  sampleRings,
  smooth,
  tube,
  type Ring,
  type WeightFn,
} from "./geometry";
import { buildHead } from "./headBuilder";
import { BONE_DEFS, PARENT, REST, SOCKET_QUAT, gripOffset, offsetOf } from "./skeleton";
import { brocadeTexture, leatherTexture, patchTexture, trimTexture, woolTexture } from "./textures";

const M = {
  skin: 0,
  tunic: 1,
  trim: 2,
  leather: 3,
  trousers: 4,
  hair: 5,
  metal: 6,
  eye: 7,
} as const;
const C = { wool: 0, patch: 1, metal: 2 } as const;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const col = (hex: string) => {
  const c = new THREE.Color(hex);
  return () => c;
};

/* ------------------------------ torso profile ------------------------------ */
const TORSO: Ring[] = [
  { y: 0.815, rx: 0.192, rz: 0.142, cz: 0.0, n: 2.4 },
  { y: 0.9, rx: 0.179, rz: 0.134, n: 2.4 },
  { y: 0.99, rx: 0.152, rz: 0.11, n: 2.3 },
  { y: 1.075, rx: 0.134, rz: 0.097, n: 2.3 },
  { y: 1.17, rx: 0.147, rz: 0.104, n: 2.4 },
  { y: 1.29, rx: 0.17, rz: 0.12, cz: 0.004, n: 2.5 },
  { y: 1.38, rx: 0.183, rz: 0.11, cz: -0.002, n: 2.6 },
  { y: 1.44, rx: 0.17, rz: 0.088, cz: -0.008, n: 2.5 },
  { y: 1.48, rx: 0.112, rz: 0.07, cz: -0.01, n: 2.2 },
  { y: 1.505, rx: 0.056, rz: 0.056, cz: -0.006 },
];

/** Front depth of the tunic at (x, y), used to lay cloth and trim on top of it. */
const torsoFront = (x: number, y: number) => {
  const r = sampleRings(TORSO, y);
  const q = Math.min(0.97, Math.abs(x) / r.rx);
  return r.cz + r.rz * Math.pow(1 - Math.pow(q, r.n), 1 / r.n);
};

const torsoWeights: WeightFn = (p) => {
  if (p.y >= 1.0) {
    const toSpine = smooth(1.02, 1.12, p.y);
    const toChest = smooth(1.17, 1.33, p.y);
    const arm = smooth(0.11, 0.19, Math.abs(p.x)) * smooth(1.32, 1.43, p.y);
    const s = p.x > 0 ? "Left" : "Right";
    return [
      ["Hips", 1 - toSpine],
      ["Spine", toSpine * (1 - toChest)],
      ["Chest", toChest * (1 - arm * 0.75)],
      [`${s}Shoulder`, toChest * arm * 0.45],
      [`${s}UpperArm`, toChest * arm * 0.3],
    ];
  }
  // tunic skirt follows the thighs
  const leg = smooth(1.005, 0.875, p.y) * 0.94;
  const l = smooth(-0.07, 0.07, p.x);
  return [
    ["Hips", 1 - leg],
    ["LeftUpperLeg", leg * l],
    ["RightUpperLeg", leg * (1 - l)],
  ];
};

/* ------------------------------- cloak shape ------------------------------- */
interface CloakRow {
  v: number;
  y: number;
  w: number;
  zb: number;
  zs: number;
}
const CLOAK_ROWS: CloakRow[] = [
  { v: 0, y: 1.512, w: 0.088, zb: -0.082, zs: 0.045 },
  { v: 0.07, y: 1.49, w: 0.195, zb: -0.11, zs: 0.075 },
  { v: 0.14, y: 1.44, w: 0.272, zb: -0.138, zs: 0.082 },
  { v: 0.24, y: 1.33, w: 0.305, zb: -0.165, zs: 0.035 },
  { v: 0.45, y: 1.06, w: 0.345, zb: -0.19, zs: -0.04 },
  { v: 0.7, y: 0.73, w: 0.4, zb: -0.23, zs: -0.065 },
  { v: 1, y: 0.3, w: 0.46, zb: -0.285, zs: -0.08 },
];

function cloakRow(v: number): CloakRow {
  let i = 0;
  while (i < CLOAK_ROWS.length - 2 && v > CLOAK_ROWS[i + 1].v) i++;
  const p0 = CLOAK_ROWS[Math.max(0, i - 1)];
  const p1 = CLOAK_ROWS[i];
  const p2 = CLOAK_ROWS[i + 1];
  const p3 = CLOAK_ROWS[Math.min(CLOAK_ROWS.length - 1, i + 2)];
  const t = clamp01((v - p1.v) / (p2.v - p1.v));
  const cr = (k: "y" | "w" | "zb" | "zs") => {
    const m1 = ((p2[k] - p0[k]) / (p2.v - p0.v || 1)) * (p2.v - p1.v);
    const m2 = ((p3[k] - p1[k]) / (p3.v - p1.v || 1)) * (p2.v - p1.v);
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m2;
  };
  return { v, y: cr("y"), w: cr("w"), zb: cr("zb"), zs: cr("zs") };
}

/** Back drape surface, u in [-1,1] (side to side), v in [0,1] (neck to hem). */
function cloakBack(u: number, v: number) {
  const r = cloakRow(v);
  const x = r.w * Math.sin((u * Math.PI) / 2) * (0.82 + 0.18 * Math.abs(u));
  const wrap = Math.pow(Math.abs(u), 2.6);
  let z = lerp(r.zb, r.zs, wrap);
  const folds = smooth(0.18, 0.75, v);
  z += (Math.sin(u * 17 + 0.6) * 0.02 + Math.sin(u * 7 - 1) * 0.012) * folds * (1 - wrap * 0.6);
  const y = r.y - 0.012 * Math.abs(u) * smooth(0.6, 1, v) + Math.sin(u * 9) * 0.008 * smooth(0.8, 1, v);
  return V(x, y, z);
}

/** Front drape crossing the chest, deeper on the character's left. */
function cloakFront(u: number, v: number) {
  const topY = 1.512 - 0.062 * u * u;
  const botY = u < 0.1 ? lerp(1.33, 1.375, smooth(-1, 0.1, u)) : lerp(1.375, 1.235, smooth(0.1, 0.8, u));
  const y = lerp(topY, botY, v);
  const x = u * lerp(0.2, 0.268, smooth(0, 0.6, v));
  const side = smooth(0.62, 1, Math.abs(u));
  let z = torsoFront(x, Math.min(y, 1.49)) + 0.018;
  z = lerp(z, 0.079, side);
  z += Math.sin(v * 13 + u * 3.5) * 0.005 * smooth(0.05, 0.4, v) * (1 - side);
  z += 0.006 * v;
  return V(x, y, z);
}

const cloakWeights: WeightFn = (p) => {
  const y = p.y;
  const ax = Math.abs(p.x);
  const s = p.x > 0 ? "Left" : "Right";
  if (y > 1.27) {
    const arm = smooth(0.14, 0.27, ax) * 0.55;
    const low = smooth(1.4, 1.27, y) * smooth(-0.02, -0.12, p.z);
    return [
      ["Chest", (1 - arm) * (1 - low)],
      [`${s}UpperArm`, arm * 0.7],
      [`${s}Shoulder`, arm * 0.3],
      ["CloakRoot", low * (1 - arm)],
    ];
  }
  if (p.z > 0.0) return [["Chest", 0.7], ["Spine", 0.3]];
  const side = smooth(0.02, 0.22, ax);
  const column = [
    ["Mid", 1 - side],
    [p.x > 0 ? "Left" : "Right", side],
  ] as const;
  const t1 = smooth(1.27, 1.02, y);
  const t2 = smooth(0.92, 0.6, y);
  const out: [string, number][] = [["CloakRoot", 1 - t1]];
  for (const [c, w] of column) {
    out.push([`Cloak_${c}_01`, w * t1 * (1 - t2)]);
    out.push([`Cloak_${c}_02`, w * t1 * t2]);
  }
  return out;
};

/* ----------------------------------- rig ----------------------------------- */
export class CharacterRig {
  readonly group = new THREE.Group();
  readonly bones: Record<string, THREE.Bone> = {};
  readonly skeleton: THREE.Skeleton;
  readonly body: THREE.SkinnedMesh;
  readonly cloak: THREE.SkinnedMesh;
  readonly sockets: {
    leftWeapon: THREE.Group;
    leftShield: THREE.Group;
    rightWeapon: THREE.Group;
  };
  readonly uniforms: CharacterUniforms = createCharacterUniforms();
  readonly materials: THREE.MeshStandardMaterial[] = [];

  constructor() {
    this.group.name = "Character";
    const boneIndex = new Map<string, number>();
    const list: THREE.Bone[] = [];
    for (const [name] of BONE_DEFS) {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.copy(offsetOf(name));
      this.bones[name] = bone;
      boneIndex.set(name, list.length);
      list.push(bone);
      const parent = PARENT[name];
      if (parent) this.bones[parent].add(bone);
    }
    this.group.add(this.bones.Root);
    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(list);

    this.body = this.createSkinned(this.buildBody(boneIndex), this.bodyMaterials(), "Body");
    this.cloak = this.createSkinned(this.buildCloak(boneIndex), this.cloakMaterials(), "Cloak");

    const socket = (bone: string, name: string, s: 1 | -1) => {
      const g = new THREE.Group();
      g.name = name;
      g.position.copy(gripOffset(s));
      g.quaternion.copy(SOCKET_QUAT);
      this.bones[bone].add(g);
      return g;
    };
    this.sockets = {
      leftWeapon: socket("LeftHand", "LeftWeaponSocket", 1),
      leftShield: socket("LeftHand", "LeftShieldSocket", 1),
      rightWeapon: socket("RightHand", "RightWeaponSocket", -1),
    };
  }

  private createSkinned(geo: THREE.BufferGeometry, mats: THREE.MeshStandardMaterial[], name: string) {
    const mesh = new THREE.SkinnedMesh(geo, mats);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.customDepthMaterial = createCharacterDepthMaterial(this.uniforms);
    this.group.add(mesh);
    mesh.bind(this.skeleton, new THREE.Matrix4());
    return mesh;
  }

  private material(params: THREE.MeshStandardMaterialParameters, opts: { skin?: boolean; cloth?: boolean; wool?: boolean } = {}) {
    const m = applyCharacterShader(
      new THREE.MeshStandardMaterial({ vertexColors: true, ...params }),
      this.uniforms,
      opts,
    );
    this.materials.push(m);
    return m;
  }

  private bodyMaterials() {
    const brocade = brocadeTexture();
    const trim = trimTexture();
    const leather = leatherTexture();
    const dark = woolTexture("#2a201c", "#40322b", "#18110e", 5);
    const out: THREE.MeshStandardMaterial[] = [];
    out[M.skin] = this.material({ roughness: 0.55, metalness: 0 }, { skin: true });
    out[M.tunic] = this.material(
      { map: brocade, bumpMap: brocade, bumpScale: 1.2, roughness: 0.72, metalness: 0.12, side: THREE.DoubleSide },
      { cloth: true },
    );
    out[M.trim] = this.material({
      map: trim,
      bumpMap: trim,
      bumpScale: 2,
      roughness: 0.48,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    out[M.leather] = this.material({
      map: leather,
      bumpMap: leather,
      bumpScale: 0.8,
      roughness: 0.5,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    out[M.trousers] = this.material({ map: dark, bumpMap: dark, bumpScale: 1, roughness: 0.93 });
    out[M.hair] = this.material({ roughness: 0.5, metalness: 0.08, side: THREE.DoubleSide });
    out[M.metal] = this.material({ roughness: 0.3, metalness: 0.95 });
    out[M.eye] = this.material({ roughness: 0.15, metalness: 0 });
    return out;
  }

  private cloakMaterials() {
    const wool = woolTexture("#0e6a94", "#1d7fa9", "#085276", 5);
    const patch = patchTexture();
    const out: THREE.MeshStandardMaterial[] = [];
    out[C.wool] = this.material(
      { map: wool, bumpMap: wool, bumpScale: 2.2, roughness: 0.96, metalness: 0, side: THREE.DoubleSide },
      { cloth: true, wool: true },
    );
    out[C.patch] = this.material({
      map: patch,
      bumpMap: patch,
      bumpScale: 3,
      roughness: 0.55,
      metalness: 0.35,
      side: THREE.DoubleSide,
    });
    out[C.metal] = this.material({ roughness: 0.28, metalness: 0.85 });
    return out;
  }

  /* --------------------------------- body --------------------------------- */
  private buildBody(boneIndex: Map<string, number>) {
    const acc = new SkinnedAccumulator(boneIndex);
    buildHead(acc, { skin: M.skin, eye: M.eye, hair: M.hair });

    // neck
    acc.add(
      loft(
        [
          { y: 1.46, rx: 0.056, rz: 0.054, cz: -0.008 },
          { y: 1.53, rx: 0.045, rz: 0.045, cz: -0.006 },
          { y: 1.63, rx: 0.046, rz: 0.047, cz: -0.004 },
        ],
        28,
        16,
      ),
      M.skin,
      (p) => {
        const a = smooth(1.475, 1.515, p.y);
        const b = smooth(1.545, 1.6, p.y);
        return [
          ["Chest", 1 - a],
          ["Neck", a * (1 - b)],
          ["Head", a * b],
        ];
      },
      { color: col("#d99a7e") },
    );

    // tunic
    const tunic = loft(TORSO, 64, 60, (a, y) => {
      const waist = Math.exp(-(((y - 1.11) / 0.05) ** 2)) * 0.004 * Math.sin(a * 19);
      const skirt = smooth(1.04, 0.82, y) * 0.007 * Math.sin(a * 11 + 0.5);
      return waist + skirt + 0.0015 * Math.sin(y * 90 + a * 5);
    });
    acc.add(tunic, M.tunic, torsoWeights, { uvScale: [2.1, 1.4] });

    // hem braid
    const hem = gridSurface(
      64,
      4,
      (u, v) => {
        const a = -Math.PI + u * Math.PI * 2;
        const y = 0.813 + v * 0.052;
        return ringPoint(sampleRings(TORSO, y), a, 0.0045 + 0.007 * smooth(1.04, 0.82, y) * Math.sin(a * 11 + 0.5));
      },
      { closed: true },
    );
    acc.add(hem, M.trim, torsoWeights, { uvScale: [16, 1] });

    // front placket (shield-shaped embroidered panel) and centre seam braid
    const strip = (x0: (v: number) => number, x1: (v: number) => number, y0: number, y1: number, off: number) =>
      gridSurface(8, 36, (u, v) => {
        const y = lerp(y0, y1, v);
        const x = lerp(x0(v), x1(v), u);
        return V(x, y, torsoFront(x, y) + off);
      });
    const vx = (v: number) => lerp(0.012, 0.052, smooth(0, 0.35, v));
    acc.add(
      strip(
        (v) => -vx(v),
        (v) => -vx(v) + 0.018,
        1.215,
        1.46,
        0.0065,
      ),
      M.trim,
      torsoWeights,
      { uvScale: [1, 5] },
    );
    acc.add(
      strip(
        (v) => vx(v) - 0.018,
        (v) => vx(v),
        1.215,
        1.46,
        0.0065,
      ),
      M.trim,
      torsoWeights,
      { uvScale: [1, 5] },
    );
    acc.add(
      strip(
        (v) => -vx(v) + 0.016,
        (v) => vx(v) - 0.016,
        1.225,
        1.46,
        0.0045,
      ),
      M.trim,
      torsoWeights,
      { uvScale: [1.5, 4], color: col("#b9a68a") },
    );
    acc.add(
      strip(
        () => -0.009,
        () => 0.009,
        0.86,
        1.22,
        0.0065,
      ),
      M.trim,
      torsoWeights,
      { uvScale: [1, 7], color: col("#c9bfa6") },
    );

    // belt, buckle and hanging tongue
    const belt = gridSurface(
      72,
      6,
      (u, v) => {
        const a = -Math.PI + u * Math.PI * 2;
        const y = 1.058 + v * 0.042 - 0.014 * Math.max(0, Math.cos(a));
        return ringPoint(sampleRings(TORSO, y), a, 0.008 + Math.sin(v * Math.PI) * 0.003);
      },
      { closed: true },
    );
    acc.add(belt, M.leather, torsoWeights, { uvScale: [6, 0.4] });
    const bz = torsoFront(0, 1.065) + 0.015;
    const buckle = new THREE.TorusGeometry(0.024, 0.0045, 8, 24);
    buckle.scale(1.1, 1, 1);
    buckle.translate(0.0, 1.065, bz);
    acc.add(buckle, M.metal, "Spine", { color: col("#c8ccd2") });
    acc.add(tube([V(-0.022, 1.065, bz + 0.002), V(0.018, 1.063, bz + 0.005)], 0.0028, 4, 6), M.metal, "Spine", {
      color: col("#d0d4da"),
    });
    const tongue = gridSurface(4, 16, (u, v) => {
      const y = lerp(1.058, 0.875, v);
      const x = lerp(0.014, 0.05, v) + (u - 0.5) * 0.026;
      return V(x, y, torsoFront(x, y) + 0.016 - (v > 0.92 ? 0.001 : 0));
    });
    acc.add(tongue, M.leather, torsoWeights, { uvScale: [0.4, 2] });

    // trousers: seat
    acc.add(
      loft(
        [
          { y: 0.855, rx: 0.075, rz: 0.06 },
          { y: 0.9, rx: 0.14, rz: 0.092 },
          { y: 0.99, rx: 0.135, rz: 0.095 },
          { y: 1.06, rx: 0.12, rz: 0.085 },
        ],
        32,
        12,
      ),
      M.trousers,
      torsoWeights,
      { uvScale: [3, 1] },
    );

    for (const [s, k] of [
      ["Left", 1],
      ["Right", -1],
    ] as const) {
      this.buildLeg(acc, s, k);
      this.buildArm(acc, s, k);
      this.buildHand(acc, s, k);
    }
    return acc.build();
  }

  private buildLeg(acc: SkinnedAccumulator, s: "Left" | "Right", k: 1 | -1) {
    const legWeights: WeightFn = (p) => {
      const hip = smooth(0.9, 0.99, p.y);
      const knee = smooth(0.56, 0.47, p.y);
      return [
        ["Hips", hip * 0.7],
        [`${s}UpperLeg`, (1 - hip * 0.7) * (1 - knee)],
        [`${s}LowerLeg`, knee],
      ];
    };
    acc.add(
      loft(
        [
          { y: 0.4, rx: 0.049, rz: 0.052, cx: 0.101 * k, cz: -0.004 },
          { y: 0.51, rx: 0.054, rz: 0.058, cx: 0.099 * k, cz: 0.006 },
          { y: 0.7, rx: 0.064, rz: 0.068, cx: 0.096 * k },
          { y: 0.86, rx: 0.076, rz: 0.079, cx: 0.089 * k },
          { y: 0.97, rx: 0.064, rz: 0.07, cx: 0.075 * k },
        ],
        28,
        36,
        (a, y) => Math.exp(-(((y - 0.52) / 0.06) ** 2)) * 0.004 * Math.sin(y * 140 + a * 2),
      ),
      M.trousers,
      legWeights,
      { uvScale: [2, 3] },
    );

    const bootWeights: WeightFn = (p) => {
      const ankle = smooth(0.15, 0.075, p.y);
      const toe = smooth(0.075, 0.125, p.z);
      return [
        [`${s}LowerLeg`, 1 - ankle],
        [`${s}Foot`, ankle * (1 - toe)],
        [`${s}Toes`, ankle * toe],
      ];
    };
    const cx = 0.103 * k;
    acc.add(
      loft(
        [
          { y: 0.055, rx: 0.05, rz: 0.06, cx, cz: -0.008 },
          { y: 0.12, rx: 0.046, rz: 0.05, cx, cz: -0.01 },
          { y: 0.2, rx: 0.048, rz: 0.051, cx, cz: -0.01 },
          { y: 0.37, rx: 0.066, rz: 0.069, cx: 0.101 * k, cz: -0.006 },
          { y: 0.485, rx: 0.062, rz: 0.066, cx: 0.099 * k, cz: 0.004 },
        ],
        28,
        32,
        (a, y) => Math.exp(-(((y - 0.14) / 0.04) ** 2)) * 0.004 * Math.sin(y * 260 + Math.sin(a) * 3),
      ),
      M.leather,
      bootWeights,
      { uvScale: [1.5, 2] },
    );
    // turned-over cuff
    acc.add(
      loft(
        [
          { y: 0.428, rx: 0.076, rz: 0.08, cx: 0.1 * k },
          { y: 0.47, rx: 0.069, rz: 0.073, cx: 0.099 * k },
          { y: 0.515, rx: 0.067, rz: 0.071, cx: 0.099 * k, cz: 0.006 },
        ],
        28,
        6,
      ),
      M.leather,
      legWeights,
      { uvScale: [1.5, 0.5], color: col("#d9b8a4") },
    );
    // foot (swept along Z) with flat sole
    const footZ: [number, number, number, number][] = [
      // z, half width, top, centre-x shift
      [-0.078, 0.012, 0.075, 0],
      [-0.066, 0.042, 0.105, 0],
      [-0.02, 0.05, 0.12, 0],
      [0.045, 0.051, 0.092, 0.001],
      [0.105, 0.052, 0.067, 0.003],
      [0.15, 0.04, 0.055, 0.004],
      [0.17, 0.012, 0.038, 0.004],
    ];
    const foot = gridSurface(
      24,
      30,
      (u, v) => {
        const f = v * (footZ.length - 1);
        const i = Math.min(footZ.length - 2, Math.floor(f));
        const t = f - i;
        const a = footZ[i];
        const b = footZ[i + 1];
        const z = lerp(a[0], b[0], t);
        const w = lerp(a[1], b[1], t);
        const top = lerp(a[2], b[2], t);
        const ang = u * Math.PI * 2;
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        const y = c > 0 ? 0.022 + (top - 0.022) * Math.pow(c, 0.8) : 0.022 + c * 0.019;
        return V(cx + lerp(a[3], b[3], t) * k + w * Math.sign(sn) * Math.pow(Math.abs(sn), 0.75), y, z);
      },
      { closed: true, flip: true },
    );
    acc.add(foot, M.leather, bootWeights, { uvScale: [1, 1] });
    for (const [z0, z1, w] of [
      [-0.076, -0.018, 0.045],
      [0.02, 0.163, 0.048],
    ]) {
      const sole = new THREE.CylinderGeometry(1, 1.02, 0.016, 24);
      sole.scale(w, 1, (z1 - z0) / 2);
      sole.translate(cx + 0.001 * k, 0.008, (z0 + z1) / 2);
      acc.add(sole, M.leather, bootWeights, { color: col("#57423a") });
    }
  }

  private buildArm(acc: SkinnedAccumulator, s: "Left" | "Right", k: 1 | -1) {
    const armWeights: WeightFn = (p) => {
      const top = smooth(1.375, 1.46, p.y);
      const elbow = smooth(1.18, 1.095, p.y);
      const wrist = smooth(0.89, 0.865, p.y);
      return [
        ["Chest", top * 0.35],
        [`${s}Shoulder`, top * 0.35],
        [`${s}UpperArm`, (1 - top * 0.7) * (1 - elbow)],
        [`${s}LowerArm`, elbow * (1 - wrist * 0.6)],
        [`${s}Hand`, elbow * wrist * 0.6],
      ];
    };
    const u = REST[`${s}UpperArm`];
    const e = REST[`${s}LowerArm`];
    const h = REST[`${s}Hand`];
    const ring = (y: number, rx: number, rz: number): Ring => {
      const [a, b] = y > e.y ? [u, e] : [e, h];
      const t = (a.y - y) / (a.y - b.y);
      return { y, rx, rz, cx: lerp(a.x, b.x, t), cz: lerp(a.z, b.z, t) };
    };
    const inward = (r: Ring): Ring => ({ ...r, cx: r.cx! - 0.035 * k });
    const sleeve = [
      ring(0.905, 0.033, 0.033),
      ring(0.96, 0.041, 0.042),
      ring(1.08, 0.046, 0.047),
      ring(1.14, 0.045, 0.047),
      ring(1.22, 0.05, 0.053),
      ring(1.34, 0.056, 0.06),
      ring(1.42, 0.059, 0.064),
      inward(ring(1.468, 0.034, 0.042)),
    ];
    acc.add(
      loft(sleeve, 28, 44, (a, y) => Math.exp(-(((y - 1.14) / 0.055) ** 2)) * 0.005 * Math.sin(y * 150 + a * 3)),
      M.tunic,
      armWeights,
      { uvScale: [1, 2.2] },
    );
    acc.add(loft([ring(0.9, 0.037, 0.037), ring(0.955, 0.045, 0.046)], 28, 4), M.trim, armWeights, {
      uvScale: [4, 1],
    });
    acc.add(loft([ring(0.867, 0.022, 0.027), ring(0.93, 0.029, 0.03)], 20, 6), M.skin, armWeights, {
      color: col("#d99a7e"),
    });
  }

  private buildHand(acc: SkinnedAccumulator, s: "Left" | "Right", k: 1 | -1) {
    const wrist = REST[`${s}Hand`];
    const bone = `${s}Hand`;
    const skin = col("#d9977b");
    const at = (x: number, y: number, z: number) => V(wrist.x + x * k, wrist.y + y, wrist.z + z);
    const palm = new THREE.SphereGeometry(1, 20, 16);
    palm.scale(0.017, 0.042, 0.034);
    palm.translate(wrist.x + 0.001 * k, wrist.y - 0.038, wrist.z + 0.001);
    acc.add(palm, M.skin, bone, { color: skin });
    // Fingers curl from the knuckles around the grip axis (hand local Z).
    const zs = [0.025, 0.0085, -0.008, -0.0235];
    zs.forEach((z, i) => {
      const len = [0.95, 1.05, 1, 0.82][i];
      const pts = [
        at(0.004, -0.052, z),
        at(0.0, -0.078 - 0.012 * len, z * 1.02),
        at(-0.018, -0.096 * (0.9 + 0.1 * len), z * 1.03),
        at(-0.036 * len, -0.083, z * 1.03),
      ];
      acc.add(tube(pts, (t) => 0.0088 - t * 0.0022, 14, 8), M.skin, bone, { color: skin });
      const tip = new THREE.SphereGeometry(0.0067, 8, 8);
      tip.translate(pts[3].x, pts[3].y, pts[3].z);
      acc.add(tip, M.skin, bone, { color: skin });
    });
    const thumb = [at(-0.003, -0.02, 0.024), at(-0.014, -0.045, 0.04), at(-0.027, -0.064, 0.038), at(-0.033, -0.077, 0.029)];
    acc.add(tube(thumb, (t) => 0.012 - t * 0.0045, 14, 8), M.skin, bone, { color: skin });
    const tip = new THREE.SphereGeometry(0.0075, 8, 8);
    tip.translate(thumb[3].x, thumb[3].y, thumb[3].z);
    acc.add(tip, M.skin, bone, { color: skin });
  }

  /* --------------------------------- cloak -------------------------------- */
  private buildCloak(boneIndex: Map<string, number>) {
    const acc = new SkinnedAccumulator(boneIndex);
    const flutter = (p: THREE.Vector3) => smooth(1.33, 0.45, p.y) * (p.z > 0.03 ? 0.15 : 1);

    acc.add(
      gridSurface(72, 64, (u, v) => cloakBack(u * 2 - 1, v)),
      C.wool,
      cloakWeights,
      { flutter, uvScale: [1.4, 2] },
    );
    acc.add(
      gridSurface(48, 20, (u, v) => cloakFront(u * 2 - 1, v), { flip: true }),
      C.wool,
      cloakWeights,
      { flutter: (_p, uv) => uv.y * 0.12, uvScale: [1, 0.5] },
    );
    // rolled hems
    const edge = (f: (t: number) => THREE.Vector3, n: number, r: number) => {
      const pts = Array.from({ length: n + 1 }, (_, i) => f(i / n));
      acc.add(tube(pts, r, n * 2, 6), C.wool, cloakWeights, { flutter, color: col("#9fc4d6") });
    };
    edge((t) => cloakBack(t * 2 - 1, 1), 48, 0.0042);
    edge((t) => cloakBack(-1, t), 30, 0.0045);
    edge((t) => cloakBack(1, t), 30, 0.0045);
    edge((t) => cloakFront(t * 2 - 1, 1), 30, 0.0062);

    // diagonal fold ridge across the chest
    const fold = [-0.9, -0.5, -0.1, 0.3, 0.62, 0.86].map((u, i) =>
      cloakFront(u, 0.22 + i * 0.13).add(V(0, 0, 0.003)),
    );
    acc.add(tube(fold, (t) => 0.001 + Math.sin(t * Math.PI) * 0.008, 30, 8), C.wool, cloakWeights);

    // standing collar with pointed lapels
    const collar = gridSurface(48, 6, (u, v) => {
      const a = -Math.PI + u * Math.PI * 2;
      const front = Math.pow(Math.max(0, Math.cos(a)), 6);
      const h = 0.04 * (1 - front) * v + 0.004;
      const r = 0.061 + 0.022 * v * v;
      return V(Math.sin(a) * r * 1.08, 1.5 + h - front * 0.022, -0.008 + Math.cos(a) * (r + front * 0.012));
    });
    acc.add(collar, C.wool, "Chest");
    for (const k of [-1, 1]) {
      const lapel = gridSurface(
        8,
        8,
        (u, v) => {
          const x = k * lerp(0.008 + 0.012 * v, 0.092 - 0.066 * v, u);
          const y = lerp(1.524 - 0.008 * u, 1.45, v);
          return V(x, y, torsoFront(x, Math.min(y, 1.49)) + 0.033 - 0.006 * u * (1 - v));
        },
        { flip: k < 0 },
      );
      acc.add(lapel, C.wool, "Chest", { color: col("#d5e8f0") });
    }

    // embroidered shoulder patches follow the drape surface
    for (const k of [-1, 1]) {
      const onBack = (u: number, v: number) => {
        const p = cloakBack(u, v);
        const du = cloakBack(u + 0.01, v).sub(p);
        const dv = cloakBack(u, v + 0.01).sub(p);
        return p.addScaledVector(du.cross(dv).normalize(), -0.008);
      };
      const top = gridSurface(10, 10, (a, b) => {
        const u = k * lerp(0.6, 0.93, a);
        const v = lerp(0.045, 0.16, b);
        const p = onBack(u, v);
        const q = cloakBack(u, v);
        const n = p.sub(q);
        if (n.y < 0) n.negate();
        return q.add(n);
      });
      acc.add(top, C.patch, cloakWeights);
      const frontPatch = gridSurface(10, 12, (a, b) => {
        const u = k * lerp(0.6, 0.91, a);
        const v = lerp(0.03, k > 0 ? 0.42 : 0.56, b);
        return cloakFront(u, v).add(V(0, 0.001, 0.008));
      });
      acc.add(frontPatch, C.patch, cloakWeights);
    }

    // jewelled clasp
    const z = torsoFront(0, 1.462) + 0.04;
    const gem = (x: number, y: number, r: number, color: string) => {
      const s = new THREE.SphereGeometry(r, 16, 12);
      s.scale(1, 1, 0.55);
      s.translate(x, y, z);
      acc.add(s, C.metal, "Chest", { color: col(color) });
    };
    gem(0, 1.463, 0.012, "#5b3f9e");
    for (const k of [-1, 1]) {
      gem(k * 0.028, 1.465, 0.0085, "#d8c27a");
      gem(k * 0.042, 1.469, 0.0055, "#3b8fb5");
      acc.add(tube([V(0, 1.461, z), V(k * 0.014, 1.447, z), V(k * 0.02, 1.42, z - 0.006)], 0.0024, 12, 6), C.metal, "Chest", {
        color: col("#6a4ca8"),
      });
    }
    const ring = new THREE.TorusGeometry(0.0135, 0.0025, 8, 20);
    ring.translate(0, 1.463, z);
    acc.add(ring, C.metal, "Chest", { color: col("#d8c27a") });
    return acc.build();
  }

  dispose() {
    this.body.geometry.dispose();
    this.cloak.geometry.dispose();
    this.materials.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
    this.skeleton.dispose();
  }
}
