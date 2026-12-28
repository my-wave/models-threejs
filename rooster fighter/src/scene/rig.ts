/**
 * Master Brasstalon: an original rooster martial artist, built procedurally.
 * A THREE.Bone skeleton with feathered geometry rigidly bound to each bone.
 */
import * as THREE from "three";

export type Bones = Record<string, THREE.Bone>;
export interface Rig {
  root: THREE.Group;
  bones: Bones;
}

const C = {
  copper: "#a9461d",
  rust: "#7c2b17",
  cream: "#efdcae",
  gold: "#e09a2b",
  teal: "#0d6e69",
  ink: "#123c4a",
  crest: "#c4245e",
  slate: "#5d7187",
  horn: "#d98b3a",
  sash: "#2b2766",
  brass: "#d9ab45",
};

/* ---------------------------- Procedural textures --------------------------- */

function canvas(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  return c;
}

/** Converts a greyscale height canvas to a tiling tangent-space normal map. */
function normalFromHeight(src: HTMLCanvasElement, strength: number) {
  const s = src.width;
  const h = src.getContext("2d")!.getImageData(0, 0, s, s).data;
  const at = (x: number, y: number) => h[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255;
  const out = canvas(s, (g) => {
    const img = g.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const n = new THREE.Vector3(
          (at(x - 1, y) - at(x + 1, y)) * strength,
          (at(x, y + 1) - at(x, y - 1)) * strength,
          1,
        ).normalize();
        img.data.set([n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128, 255], (y * s + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
  });
  return new THREE.CanvasTexture(out);
}

/** Overlapping rounded scales: used for skin under the plumage and for the legs. */
function scaleNormal(rows: number, repeatX: number, repeatY: number, strength: number) {
  const height = canvas(256, (g, s) => {
    g.fillStyle = "#222";
    g.fillRect(0, 0, s, s);
    const step = s / rows;
    for (let r = rows + 1; r >= -1; r--) {
      for (let c = -1; c <= rows; c++) {
        const x = c * step + (r % 2 ? step / 2 : 0);
        const y = r * step;
        const grad = g.createRadialGradient(x, y, 1, x, y, step * 0.75);
        grad.addColorStop(0, "#eee");
        grad.addColorStop(1, "#555");
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x, y, step * 0.68, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
  const t = normalFromHeight(height, strength);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  return t;
}

/** Central quill plus angled barbs, used as albedo and as the source of the normal map. */
function featherTextures() {
  const art = canvas(128, (g, s) => {
    g.fillStyle = "#d6d6d6";
    g.fillRect(0, 0, s, s);
    g.lineWidth = 2;
    for (let y = -40; y < s + 40; y += 6) {
      g.strokeStyle = y % 12 === 0 ? "#f8f8f8" : "#a8a8a8";
      g.beginPath();
      g.moveTo(0, y - 36);
      g.lineTo(s / 2, y);
      g.lineTo(s, y - 36);
      g.stroke();
    }
    g.strokeStyle = "#ffffff";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(s / 2, 0);
    g.lineTo(s / 2, s);
    g.stroke();
  });
  const map = new THREE.CanvasTexture(art);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normal: normalFromHeight(art, 2) };
}

/* -------------------------------- Geometries -------------------------------- */

/** A curved leaf-shaped feather: base at the origin, tip at +Y, unit length. */
function featherGeometry(segments = 8, bend = 0.12) {
  const geo = new THREE.PlaneGeometry(1, 1, 4, segments);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2; // -1..1
    const v = p.getY(i) + 0.5; // 0..1
    const width = Math.pow(Math.max(0, Math.sin(Math.PI * (v * 0.86 + 0.1))), 0.7) * 0.5;
    p.setXYZ(i, u * width * (v > 0.99 ? 0.15 : 1), v, bend * v * v - 0.07 * u * u);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createBrasstalon(): Rig {
  const feather = featherTextures();
  const skinNormal = scaleNormal(10, 4, 3, 2.5);
  const legNormal = scaleNormal(6, 2, 3, 4);
  const featherGeo = featherGeometry();
  const featherMat = new THREE.MeshPhysicalMaterial({
    map: feather.map,
    normalMap: feather.normal,
    roughness: 0.62,
    sheen: 0.5,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color("#ffd9a8"),
    side: THREE.DoubleSide,
  });

  const std = (color: string, roughness = 0.6, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
    new THREE.MeshPhysicalMaterial({ color, roughness, ...extra });
  const down = (color: string) =>
    std(color, 0.82, { normalMap: skinNormal, sheen: 0.4, sheenColor: new THREE.Color("#ffcf99") });

  const legMat = std(C.slate, 0.42, { normalMap: legNormal, clearcoat: 0.3 });
  const beakMat = std(C.horn, 0.3, { clearcoat: 0.6 });
  const clawMat = std("#e8d9b8", 0.3, { clearcoat: 0.5 });
  const crestMat = std(C.crest, 0.45, { sheen: 0.6, sheenColor: new THREE.Color("#ff8fb4") });
  const tealMat = std(C.teal, 0.35, {
    map: feather.map,
    normalMap: feather.normal,
    metalness: 0.35,
    iridescence: 0.8,
    iridescenceIOR: 1.6,
    side: THREE.DoubleSide,
  });
  const inkMat = tealMat.clone();
  inkMat.color.set(C.ink);
  const sashMat = std(C.sash, 0.7, { sheen: 1, sheenColor: new THREE.Color("#7d78d8") });
  const brassMat = std(C.brass, 0.28, { metalness: 0.9 });

  const root = new THREE.Group();
  root.name = "brasstalon";
  const bones: Bones = {};
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    bones[name] = b;
    return b;
  };

  const add = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1],
    rot: [number, number, number] = [0, 0, 0],
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.scale.set(...scale);
    m.rotation.set(...rot);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const sphere = new THREE.SphereGeometry(1, 32, 24);

  /** Deterministic random so the plumage is identical on every load. */
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /**
   * Covers an ellipsoid with instanced feathers that lie along `flow`.
   * `color` may return null to leave a bare patch.
   */
  function plumage(
    parent: THREE.Object3D,
    center: [number, number, number],
    radii: [number, number, number],
    count: number,
    length: number,
    color: (dir: THREE.Vector3) => string | null,
    flowDir: [number, number, number] = [0, -1, -0.35],
  ) {
    const mesh = new THREE.InstancedMesh(featherGeo, featherMat, count);
    const flow = new THREE.Vector3(...flowDir).normalize();
    const r = new THREE.Vector3(...radii);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    let n = 0;
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.399963 + rand() * 0.25;
      const s = Math.sqrt(1 - y * y);
      const dir = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s);
      const c = color(dir);
      if (!c) continue;
      const pos = dir.clone().multiply(r).multiplyScalar(0.97);
      const normal = dir.clone().divide(r).normalize();
      const tangent = flow.clone().addScaledVector(normal, -flow.dot(normal));
      if (tangent.lengthSq() < 0.01) tangent.set(0, 0, -1).addScaledVector(normal, normal.z);
      tangent.normalize().addScaledVector(normal, 0.12 + rand() * 0.1).normalize();
      const face = normal.clone().addScaledVector(tangent, -normal.dot(tangent)).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, face);
      const len = length * (0.8 + rand() * 0.45);
      m.makeBasis(
        side.multiplyScalar(len * 0.58),
        tangent.multiplyScalar(len),
        face.multiplyScalar(len),
      ).setPosition(pos.add(new THREE.Vector3(...center)));
      mesh.setMatrixAt(n, m);
      mesh.setColorAt(n, col.set(c).offsetHSL((rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.08));
      n++;
    }
    mesh.count = n;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
  }

  /** Solid core plus plumage. */
  function tuft(
    parent: THREE.Object3D,
    center: [number, number, number],
    radii: [number, number, number],
    base: string,
    count: number,
    length: number,
    color: (dir: THREE.Vector3) => string | null = () => base,
  ) {
    add(parent, sphere, down(base), center, radii);
    plumage(parent, center, radii, count, length, color);
  }

  /** A single large feather pointing from `pos` with the given rotation. */
  const quill = (
    parent: THREE.Object3D,
    mat: THREE.Material,
    pos: [number, number, number],
    width: number,
    length: number,
    rot: [number, number, number],
    geo = featherGeo,
  ) => add(parent, geo, mat, pos, [width, length, length], rot);

  /* ---------------------------------- Torso --------------------------------- */
  const body = bone("body", root, 0, 0, 0);
  const hips = bone("hips", body, 0, 1.05, 0);
  const spine = bone("spine", hips, 0, 0.2, 0);
  const chest = bone("chest", spine, 0, 0.26, 0.04);

  tuft(hips, [0, 0.03, -0.05], [0.38, 0.32, 0.4], C.rust, 420, 0.2);
  tuft(spine, [0, 0.04, 0.01], [0.39, 0.34, 0.39], C.copper, 420, 0.19, (d) =>
    d.z > 0.62 ? C.cream : C.copper,
  );
  add(chest, sphere, down(C.copper), [0, 0.05, 0.01], [0.48, 0.38, 0.4]);
  add(chest, sphere, down(C.cream), [0, 0.02, 0.17], [0.34, 0.33, 0.29]);
  plumage(chest, [0, 0.05, 0.01], [0.48, 0.38, 0.4], 620, 0.18, (d) =>
    d.z > 0.55 && Math.abs(d.x) < 0.66 ? null : d.y > 0.45 ? C.gold : C.copper,
  );
  plumage(chest, [0, 0.02, 0.17], [0.34, 0.33, 0.29], 300, 0.15, (d) => (d.z > 0.1 ? C.cream : null));

  // Martial-arts sash with brass clasp and hanging tails
  add(spine, new THREE.TorusGeometry(0.42, 0.062, 12, 64), sashMat, [0, -0.07, 0.01], [1, 1.02, 1.5], [Math.PI / 2, 0, 0]);
  add(spine, sphere, brassMat, [0.12, -0.07, 0.45], [0.09, 0.09, 0.045]);
  const ribbon = new THREE.BoxGeometry(0.11, 0.46, 0.025);
  add(spine, ribbon, sashMat, [0.08, -0.31, 0.49], [1, 1, 1], [-0.12, 0, -0.14]);
  add(spine, ribbon, sashMat, [0.19, -0.29, 0.47], [1, 0.85, 1], [-0.1, 0.1, 0.2]);

  /* ------------------------------- Neck & head ------------------------------ */
  const neck = bone("neck", chest, 0, 0.34, 0.11);
  const head = bone("head", neck, 0, 0.3, 0.05);
  tuft(neck, [0, 0.06, 0], [0.23, 0.29, 0.22], C.gold, 190, 0.21);
  plumage(neck, [0, -0.05, -0.01], [0.29, 0.14, 0.27], 90, 0.28, () => C.gold);
  tuft(head, [0, 0.07, 0.02], [0.24, 0.235, 0.245], C.gold, 210, 0.11, (d) =>
    d.z > 0.45 ? null : C.gold,
  );

  // Hooked upper beak and hinged lower beak
  const beakGeo = (radius: number, length: number, hook: number) => {
    const g = new THREE.ConeGeometry(radius, length, 24, 10);
    g.rotateX(Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getZ(i) / length + 0.5;
      p.setY(i, p.getY(i) - hook * t * t);
    }
    g.computeVertexNormals();
    return g;
  };
  add(head, beakGeo(0.125, 0.34, 0.11), beakMat, [0, 0.04, 0.38], [1, 0.82, 1]);
  const jaw = bone("jaw", head, 0, -0.04, 0.2);
  add(jaw, beakGeo(0.085, 0.22, 0.02), beakMat, [0, -0.025, 0.1], [1, 0.6, 1]);

  for (const s of [1, -1]) {
    add(head, sphere, std("#fff8ea", 0.25), [s * 0.125, 0.11, 0.212], [0.077, 0.085, 0.05], [0, s * 0.42, 0]);
    add(head, sphere, std("#c98a12", 0.15, { clearcoat: 1 }), [s * 0.142, 0.105, 0.257], [0.044, 0.047, 0.018], [0, s * 0.42, 0]);
    add(head, sphere, std("#140c08", 0.05, { clearcoat: 1 }), [s * 0.149, 0.105, 0.273], [0.022, 0.027, 0.01], [0, s * 0.42, 0]);
    add(head, sphere, std("#ffffff", 0.1, { emissive: "#ffffff" }), [s * 0.139, 0.125, 0.284], [0.008, 0.008, 0.004]);
    // Determined brow plume
    quill(head, inkMat, [s * 0.03, 0.17, 0.262], 0.09, 0.27, [-0.55, s * 0.5, -s * 1.28]);
    // Wattle
    add(jaw, sphere, crestMat, [s * 0.047, -0.14, 0.025], [0.045, 0.095, 0.042], [0, 0, s * 0.18]);
  }

  // Headband with two streaming ties
  add(head, new THREE.TorusGeometry(0.245, 0.028, 10, 48), sashMat, [0, 0.19, 0.01], [1, 1.04, 1], [Math.PI / 2 - 0.12, 0, 0]);
  add(head, sphere, brassMat, [0, 0.215, 0.258], [0.045, 0.045, 0.022]);
  for (const s of [1, -1]) {
    add(head, ribbon, sashMat, [s * 0.09, 0.08, -0.34], [0.65, 0.9, 1], [1.15, 0, s * 0.35]);
  }

  // Crest: swept-back blade plumes (a mohawk rather than a serrated comb)
  const comb = bone("comb", head, 0, 0.29, 0.06);
  for (let i = 0; i < 5; i++) {
    const len = [0.24, 0.36, 0.43, 0.4, 0.3][i];
    const blade = featherGeometry(10, -0.28);
    const g = add(comb, blade, crestMat, [0, -0.02 - i * i * 0.008, 0.1 - i * 0.075], [0.14, len, len], [-0.2 - i * 0.24, Math.PI / 2, 0]);
    g.rotation.order = "XYZ";
    g.rotation.set(-0.2 - i * 0.24, 0, 0);
    // A second blade at 90° gives the plume volume from every angle.
    const cross = add(comb, blade, crestMat, g.position.toArray() as [number, number, number], [0.14, len, len]);
    cross.quaternion.copy(g.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));
  }
  crestMat.side = THREE.DoubleSide;

  /* ---------------------------------- Wings --------------------------------- */
  for (const [S, s] of [["L", 1], ["R", -1]] as const) {
    const arm = bone("arm" + S, chest, s * 0.46, 0.13, 0.02);
    const fore = bone("fore" + S, arm, 0, -0.45, 0);
    const hand = bone("hand" + S, fore, 0, -0.45, 0);
    tuft(arm, [s * 0.01, -0.17, 0], [0.155, 0.3, 0.19], C.copper, 170, 0.18);
    tuft(fore, [0, -0.2, 0], [0.11, 0.27, 0.13], C.rust, 120, 0.17);
    // Wrapped wrist and a smooth fist, so strikes read clearly against the plumage
    add(fore, new THREE.CylinderGeometry(0.095, 0.085, 0.15, 24), sashMat, [0, -0.4, 0]);
    add(fore, new THREE.TorusGeometry(0.096, 0.016, 8, 24), brassMat, [0, -0.335, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    add(hand, sphere, down(C.gold), [0, -0.09, 0.01], [0.13, 0.15, 0.15]);
    for (let i = 0; i < 3; i++) add(hand, sphere, down(C.gold), [0, -0.19, 0.085 - i * 0.075], [0.075, 0.06, 0.045]);
    for (let i = 0; i < 4; i++) {
      quill(hand, i % 2 ? inkMat : tealMat, [s * 0.1, -0.02, 0.06 - i * 0.055], 0.075, 0.27 - i * 0.025, [
        Math.PI + i * 0.17,
        s * Math.PI * 0.5,
        0,
      ]);
    }
    for (let i = 0; i < 6; i++) {
      quill(fore, i % 2 ? tealMat : inkMat, [s * 0.075, -0.02 - i * 0.055, -0.08], 0.11, 0.32, [Math.PI + 0.55, s * 1.2, 0]);
    }
  }

  /* ----------------------------------- Legs --------------------------------- */
  for (const [S, s] of [["L", 1], ["R", -1]] as const) {
    const thigh = bone("thigh" + S, hips, s * 0.23, -0.08, 0);
    const shin = bone("shin" + S, thigh, 0, -0.42, 0.02);
    const foot = bone("foot" + S, shin, 0, -0.45, -0.02);
    tuft(thigh, [0, -0.15, 0], [0.175, 0.29, 0.2], C.rust, 170, 0.17);
    add(thigh, new THREE.CapsuleGeometry(0.082, 0.2, 6, 16), legMat, [0, -0.32, 0.01]);
    add(shin, sphere, legMat, [0, 0, 0], [0.085, 0.085, 0.085]);
    add(shin, new THREE.CylinderGeometry(0.075, 0.063, 0.45, 20), legMat, [0, -0.22, -0.01], [1, 1, 1], [0.045, 0, 0]);
    plumage(shin, [0, -0.02, 0], [0.11, 0.1, 0.11], 45, 0.14, () => C.rust);
    add(shin, new THREE.TorusGeometry(0.075, 0.022, 8, 24), sashMat, [0, -0.36, -0.015], [1, 1, 2.2], [Math.PI / 2, 0, 0]);
    add(shin, new THREE.ConeGeometry(0.028, 0.13, 12), clawMat, [0, -0.29, -0.1], [1, 1, 1], [-1.9, 0, 0]); // spur
    add(foot, sphere, legMat, [0, -0.02, 0], [0.09, 0.075, 0.1]);
    // Toes: three forward, one back. Sole sits 0.1 below the ankle.
    for (const [yaw, len] of [[-0.55, 0.22], [0, 0.27], [0.55, 0.22], [Math.PI, 0.13]]) {
      const toe = new THREE.Group();
      toe.position.set(0, -0.055, 0);
      toe.rotation.y = yaw;
      foot.add(toe);
      add(toe, new THREE.CapsuleGeometry(0.043, len - 0.05, 4, 12), legMat, [0, -0.002, len / 2], [1, 1, 1], [Math.PI / 2, 0, 0]);
      add(toe, new THREE.ConeGeometry(0.027, 0.085, 10), clawMat, [0, -0.008, len + 0.045], [1, 1, 1], [Math.PI / 2 + 0.15, 0, 0]);
    }
  }

  /* ----------------------------------- Tail --------------------------------- */
  const tail = bone("tail", hips, 0, 0.14, -0.36);
  const sickle = featherGeometry(18, 0.55);
  for (let i = 0; i < 17; i++) {
    const spread = (i % 6) - 2.5;
    const tier = Math.floor(i / 6);
    const len = 1.05 - tier * 0.2 - Math.abs(spread) * 0.05;
    // Rise up and back, then arc downwards.
    quill(tail, [tealMat, inkMat, tealMat][tier], [spread * 0.045, -tier * 0.07, 0], 0.19, len, [
      -0.45 - tier * 0.42 - (i % 2) * 0.08,
      spread * 0.07,
      -spread * 0.18,
    ], sickle);
  }
  for (const s of [-1, 1]) {
    quill(tail, crestMat, [s * 0.08, 0.02, 0], 0.085, 1.22, [-0.3, s * 0.12, -s * 0.16], sickle);
  }

  return { root, bones };
}
