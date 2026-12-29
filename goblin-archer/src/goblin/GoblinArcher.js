/**
 * GoblinArcher — a fully procedural, rigged and animated goblin for Three.js.
 * Only dependency: 'three'. No loaders, models or external textures.
 *
 *   const goblin = new GoblinArcher();
 *   scene.add(goblin.root);
 *   goblin.onArrowRelease = (pos, dir) => {...};
 *   // every frame:
 *   goblin.update(delta);
 *
 * Conventions: +Y up, the goblin faces +Z, its LEFT side is +X. Ground is y = 0.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;
const UP = V(0, 1, 0);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* Deterministic RNG so every goblin is sculpted identically. */
let _seed = 1337;
const rnd = () => ((_seed = (_seed * 16807) % 2147483647) - 1) / 2147483646;
const rr = (a, b) => a + rnd() * (b - a);

/* Cheap smooth 3D noise used for clay lumps and skin mottling. */
const noise3 = (x, y, z) =>
  (Math.sin(x * 1.7 + Math.sin(z * 2.3)) + Math.sin(y * 2.1 + Math.sin(x * 1.3)) + Math.sin(z * 1.9 + Math.sin(y * 2.7))) / 3;

/* ------------------------------------------------------------------ */
/* Procedural canvas textures & materials                              */
/* ------------------------------------------------------------------ */
function canvasTexture(size, base, paint, repeat = 1, srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  paint(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function blotches(g, s, colors, count, rMin, rMax, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * s, y = rnd() * s, r = rr(rMin, rMax);
    const col = colors[(rnd() * colors.length) | 0];
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, col);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = alpha;
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
}

function cracks(g, s, color, count, len, width, alpha) {
  g.strokeStyle = color;
  g.globalAlpha = alpha;
  g.lineWidth = width;
  for (let i = 0; i < count; i++) {
    let x = rnd() * s, y = rnd() * s, a = rnd() * 6.28;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      a += rr(-0.9, 0.9);
      x += Math.cos(a) * len * 0.25;
      y += Math.sin(a) * len * 0.25;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
}

/** MeshStandardMaterial patched with a warm wrap/rim term to fake subsurface scattering. */
function addSubsurface(mat, color, strength) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSSS = { value: new THREE.Color(color).multiplyScalar(strength) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSSS;')
      .replace(
        '#include <opaque_fragment>',
        `float sssRim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.2);
         outgoingLight += uSSS * diffuseColor.rgb * (sssRim * 1.6 + 0.12);
         #include <opaque_fragment>`
      );
  };
  mat.customProgramCacheKey = () => 'goblin-sss-' + color + strength;
  return mat;
}

function createMaterials() {
  const skinMap = canvasTexture(512, '#e8e7e0', (g, s) => {
    blotches(g, s, ['#a6ac8e', '#b5ac90', '#989c82', '#ffffff', '#c0b298'], 380, 8, 46, 0.3);
    blotches(g, s, ['#6d7358', '#7a6c54'], 200, 1, 4, 0.45);
    cracks(g, s, '#5a5c48', 220, 26, 1.1, 0.28);
  });
  const clayBump = canvasTexture(256, '#808080', (g, s) => {
    blotches(g, s, ['#ffffff', '#000000'], 500, 3, 18, 0.3);
    cracks(g, s, '#000000', 110, 22, 1.6, 0.75);
  }, 1, false);
  const leatherMap = canvasTexture(256, '#7a4428', (g, s) => {
    blotches(g, s, ['#a5653a', '#4a2414', '#8d5a34', '#5b2f1a'], 240, 6, 34, 0.55);
    cracks(g, s, '#2a140a', 150, 30, 1.3, 0.55);
    cracks(g, s, '#c98e60', 70, 16, 0.8, 0.35);
  });
  const darkLeatherMap = canvasTexture(256, '#4a2b1c', (g, s) => {
    blotches(g, s, ['#6b3f27', '#271309', '#553422'], 200, 6, 30, 0.6);
    cracks(g, s, '#150a05', 140, 26, 1.2, 0.6);
  });
  const woodMap = canvasTexture(256, '#6e4225', (g, s) => {
    for (let i = 0; i < 90; i++) {
      const x = rnd() * s;
      g.strokeStyle = rnd() > 0.5 ? '#3c2010' : '#9a6a40';
      g.globalAlpha = rr(0.25, 0.7);
      g.lineWidth = rr(0.6, 3.5);
      g.beginPath();
      g.moveTo(x, 0);
      for (let y = 0; y <= s; y += 24) g.lineTo(x + Math.sin(y * 0.05 + i) * 4, y);
      g.stroke();
    }
    g.globalAlpha = 1;
    blotches(g, s, ['#2a1408', '#a0734a'], 60, 4, 20, 0.45);
  });
  const rustMap = canvasTexture(256, '#77716a', (g, s) => {
    blotches(g, s, ['#8a4a22', '#6b3416', '#a8662f'], 130, 4, 30, 0.75);
    blotches(g, s, ['#c4bfb6', '#46413c'], 160, 2, 14, 0.5);
    cracks(g, s, '#2c2620', 60, 20, 1, 0.5);
  });
  const stoneMap = canvasTexture(256, '#96918a', (g, s) => {
    blotches(g, s, ['#b8b3aa', '#6d675f', '#8a7a68'], 220, 4, 26, 0.55);
    cracks(g, s, '#3e3a34', 70, 34, 1.4, 0.55);
  });

  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, bumpMap: clayBump, bumpScale: 1.2, ...o });

  return {
    skin: addSubsurface(std({ map: skinMap, vertexColors: true, roughness: 0.78, bumpScale: 2.2 }), '#c2572a', 0.22),
    earInner: addSubsurface(std({ color: '#c4ad78', map: skinMap }), '#d8532a', 0.45),
    leather: std({ map: leatherMap }),
    darkLeather: std({ map: darkLeatherMap }),
    patch: std({ map: leatherMap, color: '#c9a878' }),
    wood: std({ map: woodMap, roughness: 0.72 }),
    woodPale: std({ map: woodMap, color: '#e6c39a' }),
    iron: std({ map: rustMap, roughness: 0.52, metalness: 0.5 }),
    stone: std({ map: stoneMap, roughness: 0.7, metalness: 0.12, bumpScale: 2 }),
    fur: std({ color: '#ffffff', roughness: 1, bumpMap: null }),
    scale: std({ color: '#ffffff', roughness: 0.9 }),
    bone: std({ color: '#d9cba6', roughness: 0.6 }),
    nail: std({ color: '#dccb98', roughness: 0.45 }),
    feather: std({ color: '#9b3d28', roughness: 0.9, side: THREE.DoubleSide }),
    string: std({ color: '#d8ccac', roughness: 0.6, bumpMap: null }),
    cord: std({ color: '#2b2320' }),
    mouth: std({ color: '#3a120e', roughness: 0.6 }),
    eye: new THREE.MeshStandardMaterial({ color: '#ff2a10', emissive: '#ff1d00', emissiveIntensity: 0.75, roughness: 0.22 }),
    glint: new THREE.MeshBasicMaterial({ color: '#fff1d8' }),
    thread: std({ color: '#cdb583' }),
  };
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */
const SKIN_BASE = new THREE.Color('#8d9078');
const SKIN_BELLY = new THREE.Color('#bfb184');
const SKIN_DARK = new THREE.Color('#6a6e58');
const SKIN_WARM = new THREE.Color('#9a8562');

/** Bake mottled tint + soft ambient occlusion into vertex colours. */
function paintSkin(geo, { belly = 0, ao = 0.35, warm = 0, offset = 0 } = {}) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const p = geo.attributes.position, n = geo.attributes.normal;
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const h = Math.max(1e-4, bb.max.y - bb.min.y);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + offset, y = p.getY(i), z = p.getZ(i);
    c.copy(SKIN_BASE);
    const m = noise3(x * 9, y * 9, z * 9);
    if (m > 0.1) c.lerp(SKIN_DARK, clamp01((m - 0.1) * 1.3));
    else c.lerp(SKIN_WARM, clamp01(-m * 0.7));
    if (belly) c.lerp(SKIN_BELLY, belly * smooth(0.15, 0.85, n.getZ(i)));
    if (warm) c.lerp(SKIN_WARM, warm);
    const k = (p.getY(i) - bb.min.y) / h;
    const shade = 1 - ao * (1 - smooth(0, 0.6, k)) * (0.6 + 0.4 * (1 - n.getY(i)) * 0.5) - (n.getY(i) < -0.5 ? 0.12 : 0);
    c.multiplyScalar(shade);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function lumpy(geo, amount, freq = 11) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const d = noise3(p.getX(i) * freq, p.getY(i) * freq, p.getZ(i) * freq) * amount;
    p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
  }
  geo.computeVertexNormals();
  return geo;
}

const blob = (rx, ry, rz, detail = 20, lump = 0.008) =>
  lumpy(new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.75)).scale(rx, ry, rz), lump);

/** Muscle segment: lathe profile running from y = 0 down to y = -len. */
function limb(len, radii, seg = 12, lump = 0.006) {
  const pts = [V(0.001, -len - radii[radii.length - 1] * 0.5, 0)];
  for (let i = radii.length - 1; i >= 0; i--) pts.push(V(radii[i], -len * (i / (radii.length - 1)), 0));
  pts.push(V(0.001, radii[0] * 0.5, 0));
  return lumpy(new THREE.LatheGeometry(pts.map((v) => new THREE.Vector2(v.x, v.y)), seg), lump);
}

/** Tube with varying radius along a Catmull-Rom path. */
function taperTube(points, radii, tubular = 32, radial = 7, gnarl = 0) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const c = curve.getPointAt(t);
    const f = t * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(f));
    let r = THREE.MathUtils.lerp(radii[k], radii[k + 1], f - k);
    r *= 1 + gnarl * noise3(t * 40, t * 23, 1);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r);
      uv.push(j / radial, t * 2);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < tubular; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * row + j, b = a + row;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Flat leather strap wrapped over a surface; `center` defines the outward side. */
function ribbon(points, width, thick, center, segs = 40) {
  const curve = new THREE.CatmullRomCurve3(points);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const out = p.clone().sub(center).normalize();
    const side = V().crossVectors(tan, out).normalize();
    out.crossVectors(side, tan).normalize();
    const corners = [[-1, 0], [-1, 1], [1, 1], [1, 0], [-1, 0]];
    corners.forEach(([s, o], j) => {
      const q = p.clone().addScaledVector(side, (s * width) / 2).addScaledVector(out, o * thick);
      pos.push(q.x, q.y, q.z);
      uv.push(j / 4, t * 3);
    });
  }
  for (let i = 0; i < segs; i++)
    for (let j = 0; j < 4; j++) {
      const a = i * 5 + j, b = a + 5;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function mesh(parent, geo, mat, pos, rot, scale) {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  if (scale) m.scale.set(...scale);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Orient an object so its +Y axis points along `dir`. */
const aimY = (obj, dir) => obj.quaternion.setFromUnitVectors(UP, dir.clone().normalize());

/** Merge static meshes that share a material inside one group (fewer draw calls). */
function mergeStatic(group) {
  const buckets = new Map();
  for (const c of group.children) {
    if (!c.isMesh || c.isInstancedMesh || c.userData.keep || c.children.length) continue;
    if (!buckets.has(c.material)) buckets.set(c.material, []);
    buckets.get(c.material).push(c);
  }
  for (const [mat, list] of buckets) {
    if (list.length < 2) continue;
    const names = mat.vertexColors ? ['position', 'normal', 'uv', 'color'] : ['position', 'normal', 'uv'];
    const data = names.map(() => []);
    for (const m of list) {
      m.updateMatrix();
      let g = m.geometry.clone().applyMatrix4(m.matrix);
      if (g.index) g = g.toNonIndexed();
      names.forEach((n, i) => data[i].push(g.attributes[n].array));
      group.remove(m);
    }
    const merged = new THREE.BufferGeometry();
    names.forEach((n, i) => {
      const arr = new Float32Array(data[i].reduce((s, a) => s + a.length, 0));
      let o = 0;
      for (const a of data[i]) { arr.set(a, o); o += a.length; }
      merged.setAttribute(n, new THREE.BufferAttribute(arr, n === 'uv' ? 2 : 3));
    });
    mesh(group, merged, mat);
  }
}

/** Instanced fur tufts / scales scattered over an ellipsoidal patch. */
function tufts(parent, mat, geo, { center, radius, count, dir, spread = 0.8, size = [0.8, 1.2], colors, droop = 0.8 }) {
  const im = new THREE.InstancedMesh(geo, mat, count);
  const d = V(...dir).normalize();
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  let n = 0, guard = 0;
  while (n < count && guard++ < count * 40) {
    const u = V(rr(-1, 1), rr(-1, 1), rr(-1, 1));
    if (u.lengthSq() > 1 || u.lengthSq() < 0.05) continue;
    u.normalize();
    if (u.dot(d) < 1 - spread) continue;
    const p = V(u.x * radius[0], u.y * radius[1], u.z * radius[2]);
    const normal = V(u.x / radius[0], u.y / radius[1], u.z / radius[2]).normalize();
    dummy.position.set(center[0] + p.x, center[1] + p.y, center[2] + p.z);
    const hang = V(0, -droop, 0).add(normal.multiplyScalar(0.75)).normalize();
    aimY(dummy, hang);
    dummy.rotateY(rr(0, 6.28));
    dummy.scale.setScalar(rr(...size));
    dummy.updateMatrix();
    im.setMatrixAt(n, dummy.matrix);
    im.setColorAt(n, col.set(colors[(rnd() * colors.length) | 0]));
    n++;
  }
  im.count = n;
  im.castShadow = true;
  im.receiveShadow = true;
  parent.add(im);
  return im;
}

/* ------------------------------------------------------------------ */
/* Animation data                                                      */
/* ------------------------------------------------------------------ */
const ROT_JOINTS = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw', 'earL', 'earR', 'clavL', 'clavR'];
const UPPER_LEN = 0.37, FORE_LEN = 0.35, THIGH_LEN = 0.36, SHIN_LEN = 0.34;
const PELVIS_REST = V(0, 0.78, 0);
const BOW_NOCK_REST = V(0, 0, -0.19);
const BOW_TIP = 0.72;

const hand = (p, f, a, pole, s = 'r') => ({ p, f, a, pole, s });

const BASE_POSE = {
  pos: [0, -0.07, 0],
  pelvis: [0, 0, 0], spine: [9, 0, 0], chest: [13, 0, 0], neck: [-8, 0, 0], head: [-12, 0, 0],
  jaw: [4, 0, 0], earL: [0, 0, 0], earR: [0, 0, 0], clavL: [0, 0, 0], clavR: [0, 0, 0],
  footL: { p: [0.27, 0.1, 0.13], pitch: 0, yaw: 18, pole: [0.45, 0, 1] },
  footR: { p: [-0.27, 0.1, -0.09], pitch: 0, yaw: -20, pole: [-0.45, 0, 1] },
};

const STANCES = {
  bow: {
    handL: hand([0.62, 0.93, 0.3], [0.9, -0.12, 0.45], [0.06, 1, 0.04], [0.7, -0.2, -0.7]),
    handR: hand([-0.5, 0.68, 0.16], [0, -1, 0.15], [0.25, 0.1, 1], [-0.6, 0.1, -1]),
  },
  dagger: {
    pos: [0, -0.13, 0], chest: [17, 10, 0], head: [-16, -6, 0],
    handL: hand([0.3, 1.0, 0.5], [-0.2, 0.3, 1], [0, 1, -0.3], [1, -0.4, -0.2]),
    handR: hand([-0.56, 0.92, 0.46], [0.15, -0.1, 1], [-0.28, 0.85, 0.42], [-1, -0.2, -0.5]),
  },
  unarmed: {
    pos: [0, -0.1, 0], chest: [14, -8, 0], head: [-13, 6, 0],
    handL: hand([0.3, 1.18, 0.64], [-0.1, 0.45, 1], [-0.2, 1, -0.45], [0.8, -0.8, 0]),
    handR: hand([-0.34, 1.12, 0.54], [0.15, 0.45, 1], [0.2, 1, -0.45], [-0.8, -0.8, -0.2]),
  },
};

/** Deep-merge a key pose: `set` replaces values, `add` offsets them. */
function composePose(base, key) {
  const out = JSON.parse(JSON.stringify(base));
  const { set = {}, add = {} } = key;
  for (const k in set) {
    if (Array.isArray(set[k])) out[k] = [...set[k]];
    else out[k] = { ...out[k], ...set[k] };
  }
  for (const k in add) {
    if (Array.isArray(add[k])) out[k] = out[k].map((v, i) => v + add[k][i]);
    else for (const f in add[k]) {
      if (Array.isArray(add[k][f])) out[k][f] = out[k][f].map((v, i) => v + add[k][f][i]);
      else out[k][f] += add[k][f];
    }
  }
  return out;
}

const EASE = {
  linear: (t) => t,
  inout: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  back: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
};

/* Clip definitions. `from` is the stance of the current weapon. */
function clipDefs(from) {
  const S = from;
  const k = (t, o = {}, ease = 'inout', stance = S) => ({ t, ease, stance, ...o });
  const hit = (dur, add, extra = {}) => ({
    keys: [k(0), k(0.09, { add }, 'out'), k(0.2, { add: scaleAdd(add, 0.75) }), k(dur * 0.78, { add: scaleAdd(add, -0.08) }), k(dur)],
    ...extra,
  });

  /* ---------- procedural locomotion ---------- */
  const walkKeys = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24, w = u * Math.PI * 2;
    const foot = (phase, side) => {
      const q = (u + phase) % 1;
      const stance = q < 0.6;
      const s = stance ? q / 0.6 : (q - 0.6) / 0.4;
      const z = stance ? 0.3 - 0.54 * s : -0.24 + 0.54 * EASE.inout(s);
      const lift = stance ? 0 : Math.sin(s * Math.PI) * 0.17;
      return { p: [0.25 * side, 0.1 + lift, z], pitch: stance ? 0 : Math.sin(s * Math.PI * 2) * 30, yaw: 12 * side };
    };
    const sw = Math.sin(w);
    walkKeys.push(k((i / 24) * 1.15, {
      set: { footL: foot(0, 1), footR: foot(0.5, -1) },
      add: {
        pos: [Math.sin(w) * 0.035, -0.07 + Math.abs(Math.sin(w + 0.3)) * 0.055, 0.03],
        pelvis: [2, -sw * 9, sw * 3],
        spine: [7, sw * 5, 0],
        chest: [6 + Math.sin(w * 2) * 2.5, sw * 9, -sw * 3],
        neck: [-6, -sw * 3, 0],
        head: [-7 - Math.sin(w * 2) * 3, -sw * 2, 0],
        earL: [0, 0, Math.sin(w * 2 - 1) * 6], earR: [0, 0, -Math.sin(w * 2 - 1) * 6],
        handL: { p: [0.01, -0.06 + Math.sin(w * 2 - 0.6) * 0.035, -sw * 0.06 + 0.05] },
        handR: { p: [0, Math.abs(sw) * 0.04, sw * 0.18] },
      },
    }, 'linear'));
  }

  const idleKeys = [
    k(0),
    k(0.9, { add: { pos: [0, -0.012, 0], chest: [2.5, 0, 0], head: [-1.5, 6, 0], jaw: [3, 0, 0], handL: { p: [0, -0.012, 0] }, handR: { p: [0, -0.018, 0] }, clavL: [0, 0, 2], clavR: [0, 0, -2] } }),
    k(1.3, { add: { head: [0, 5, 3], earL: [0, 0, 14] } }),
    k(1.45, { add: { head: [0, 4, 2], earL: [0, 0, -4] } }),
    k(1.9, { add: { chest: [1, 0, 0], head: [0, -7, -2] } }),
    k(2.7, { add: { pos: [0, -0.008, 0], chest: [2, 0, 0], head: [0, -5, 0], earR: [0, 0, -10], jaw: [-2, 0, 0] } }),
    k(3.4),
  ];

  /* ---------- archery ---------- */
  const aimBody = { pos: [0.02, -0.09, 0.02], pelvis: [0, -25, 0], spine: [6, -18, 0], chest: [6, -32, 0], neck: [-4, 30, 0], head: [-6, 40, -8], jaw: [1, 0, 0] };
  const aimFeet = { footL: { p: [0.1, 0.1, 0.38], yaw: -15 }, footR: { p: [-0.24, 0.1, -0.3], yaw: -75, pole: [-1, 0, 0.3] } };
  const aimL = hand([-0.19, 1.43, 0.9], [0, 0, 1], [-0.14, 1, 0], [0.8, -0.5, -0.1]);
  const anchorR = hand([-0.25, 1.45, 0.2], [0.25, 0, 1], [0, 1, 0], [-1, 0.25, -0.5]);
  const shoot = {
    keys: [
      k(0, {}, 'inout', 'bow'),
      k(0.34, {
        set: { handR: hand([-0.34, 0.33, -0.3], [0.2, 0, -1], [-0.3, 1, -0.3], [-1, 0.5, 0.3], 'c') },
        add: { chest: [-7, -18, 0], head: [2, 14, 0], handL: { p: [-0.08, 0.14, 0.14] }, clavR: [0, 0, -18] },
      }, 'inout', 'bow'),
      k(0.54, {
        set: { handR: hand([-0.5, 0.55, -0.02], [0.2, 0.4, 0.6], [0, 1, 0.3], [-1, 0, -0.2], 'c') },
        add: { chest: [-5, -30, 0], neck: [0, 14, 0], head: [0, 12, 0], handL: { p: [-0.25, 0.22, 0.2] }, footL: { p: [-0.1, 0.05, 0.14] } },
      }, 'inout', 'bow'),
      k(0.8, {
        set: { ...aimBody, ...aimFeet, chest: [8, -18, 0], head: [-6, 30, -4], handL: { ...aimL, p: [-0.14, 1.3, 0.62] }, handR: { ...anchorR, p: [-0.14, 1.3, 0.43] } },
      }, 'inout', 'bow'),
      k(1.3, { set: { ...aimBody, ...aimFeet, handL: aimL, handR: anchorR } }, 'inout', 'bow'),
      k(1.65, { set: { ...aimBody, ...aimFeet, handL: aimL, handR: anchorR }, add: { handR: { p: [0, 0, -0.025] }, chest: [-1.5, -2, 0], jaw: [6, 0, 0] } }, 'linear', 'bow'),
      k(1.73, {
        set: { ...aimBody, ...aimFeet, handL: { ...aimL, f: [0.1, -0.6, 1], a: [-0.3, 0.8, 0.6] }, handR: { ...anchorR, p: [-0.42, 1.5, 0.02] } },
        add: { chest: [-7, -5, 0], head: [-4, 0, 0], pos: [0, 0, -0.04], jaw: [14, 0, 0], handL: { p: [0.03, 0.02, -0.04] } },
      }, 'out', 'bow'),
      k(2.0, { set: { ...aimBody, ...aimFeet, handL: { ...aimL, p: [-0.12, 1.34, 0.86], a: [-0.2, 0.9, 0.3] }, handR: { ...anchorR, p: [-0.45, 1.43, 0.05] } } }, 'inout', 'bow'),
      k(2.55, {}, 'inout', 'bow'),
    ],
  };

  /* ---------- melee ---------- */
  const lunge = { footL: { p: [0.26, 0.1, 0.48] }, pos: [0, -0.12, 0.2] };
  const dagger = {
    keys: [
      k(0, {}, 'inout', 'dagger'),
      k(0.22, { set: { handR: hand([-0.66, 1.48, 0.1], [0.3, 0.4, 0.8], [-0.4, 1, -0.3], [-1, -0.3, -0.5]) }, add: { chest: [-6, -30, 0], head: [0, 24, 0], pos: [-0.04, 0.02, -0.06], jaw: [16, 0, 0] } }, 'out', 'dagger'),
      k(0.4, { set: { ...lunge, handR: hand([0.18, 0.94, 0.72], [0.9, -0.3, 0.3], [0.1, 0.1, 1], [-0.6, -0.8, 0]) }, add: { chest: [10, 36, 0], head: [2, -26, 0], handL: { p: [0.2, 0, -0.3] } } }, 'in', 'dagger'),
      k(0.62, { set: { ...lunge, handR: hand([-0.36, 1.08, 0.2], [0.8, -0.2, 0.4], [0, 0.15, 1], [-1, 0.2, -0.8]) }, add: { chest: [-2, -26, 0], head: [0, 20, 0] } }, 'inout', 'dagger'),
      k(0.8, { set: { ...lunge, pos: [0, -0.15, 0.3], handR: hand([-0.04, 1.14, 1.02], [0.45, -0.9, 0.1], [0.05, 0.05, 1], [-1, -0.5, 0]) }, add: { chest: [12, 26, 0], head: [-6, -18, 0], jaw: [18, 0, 0], handL: { p: [0.18, 0.05, -0.36] } } }, 'in', 'dagger'),
      k(0.98, { set: { ...lunge, handR: hand([-0.08, 1.12, 0.92], [0.45, -0.9, 0.1], [0.05, 0.1, 1], [-1, -0.5, 0]) }, add: { chest: [9, 20, 0], head: [-4, -14, 0] } }, 'out', 'dagger'),
      k(1.4, {}, 'inout', 'dagger'),
    ],
  };
  const punch = {
    keys: [
      k(0, {}, 'inout', 'unarmed'),
      k(0.14, { add: { chest: [0, 12, 0], head: [0, -10, 0], handL: { p: [0.06, -0.02, -0.14] }, pos: [-0.03, -0.02, -0.04] } }, 'inout', 'unarmed'),
      k(0.27, { set: { handL: hand([0.06, 1.3, 1.02], [-0.1, 0, 1], [-1, 0.2, -0.1], [1, -0.2, -0.3]), footL: { p: [0.25, 0.1, 0.34] } }, add: { chest: [6, -30, 0], head: [0, 24, 0], clavL: [0, -18, 6], pos: [0.02, -0.02, 0.14], jaw: [12, 0, 0] } }, 'in', 'unarmed'),
      k(0.46, { set: { footL: { p: [0.25, 0.1, 0.3] }, handR: hand([-0.72, 1.12, 0.14], [0.2, 0.1, 1], [0, 1, 0], [-1, 0.2, -0.6]) }, add: { chest: [2, -28, 0], head: [0, 24, 0], pos: [-0.09, -0.07, 0.06] } }, 'inout', 'unarmed'),
      k(0.64, { set: { footL: { p: [0.25, 0.1, 0.34] }, footR: { p: [-0.24, 0.13, -0.02], pitch: 25, yaw: 5 }, handR: hand([0.1, 1.34, 0.68], [1, 0, 0.25], [0, 0.2, 1], [-1, 0.45, 0.1]) }, add: { chest: [9, 46, -6], head: [-4, -38, 4], clavR: [0, 24, -8], pos: [0.11, -0.04, 0.14], handL: { p: [0.08, -0.05, -0.22] }, jaw: [20, 0, 0] } }, 'in', 'unarmed'),
      k(0.82, { set: { footL: { p: [0.25, 0.1, 0.32] }, handR: hand([0.25, 1.24, 0.52], [1, -0.1, 0], [0, 0.3, 1], [-1, 0.2, 0.3]) }, add: { chest: [8, 38, -4], head: [-3, -30, 2], pos: [0.08, -0.04, 0.08] } }, 'out', 'unarmed'),
      k(1.25, {}, 'inout', 'unarmed'),
    ],
  };

  /* ---------- weapon handling ---------- */
  const backGrab = hand([0.3, 0.36, -0.3], [-0.3, 0.2, -1], [0.4, 1, 0], [1, 0.4, 0.4], 'c');
  const hipGrab = hand([-0.43, 0.76, 0.12], [0, -0.7, 0.7], [0.1, -0.7, -0.7], [-0.8, 0.2, -1]);
  const equipBow = { keys: [k(0)], events: [] };
  if (S === 'dagger') {
    equipBow.keys.push(k(0.35, { set: { handR: hipGrab }, add: { chest: [0, -16, 0], head: [6, -6, 0] } }));
    equipBow.events.push({ t: 0.35, type: 'sheathe' });
  }
  const o = S === 'dagger' ? 0.25 : 0;
  equipBow.keys.push(
    k(0.3 + o, { set: { handL: hand([0.64, 0.42, 0], [0.2, 0.6, -0.6], [0, 1, 0], [1, 0, 0.1], 'c') }, add: { chest: [-5, 14, 0] } }, 'inout', 'bow'),
    k(0.55 + o, { set: { handL: backGrab }, add: { chest: [-7, 22, 0], head: [6, 10, 0], clavL: [0, 0, 20] } }, 'inout', 'bow'),
    k(0.85 + o, { set: { handL: hand([0.62, 1.68, 0.14], [0.2, 0.7, 0.6], [0, 0.8, -0.5], [1, -0.3, -0.2]) }, add: { chest: [-4, 6, 0], head: [-6, 8, 0], jaw: [10, 0, 0] } }, 'inout', 'bow'),
    k(1.15 + o, { set: { handL: hand([0.56, 1.08, 0.62], [0, 0, 1], [0, 1, 0], [0.8, -0.5, -0.3]) }, add: { chest: [5, -6, 0] } }, 'out', 'bow'),
    k(1.5 + o, {}, 'inout', 'bow'),
  );
  equipBow.events.push({ t: 0.55 + o, type: 'takeBow' });

  const equipDagger = { keys: [k(0)], events: [] };
  let at = 0;
  if (S === 'bow') {
    equipDagger.keys.push(
      k(0.3, { set: { handL: hand([0.62, 1.68, 0.14], [0.2, 0.7, 0.6], [0, 0.8, -0.5], [1, -0.3, -0.2]) }, add: { chest: [-4, 6, 0] } }),
      k(0.6, { set: { handL: backGrab }, add: { chest: [-7, 22, 0], head: [6, 10, 0], clavL: [0, 0, 20] } }),
    );
    equipDagger.events.push({ t: 0.6, type: 'stowBow' });
    at = 0.45;
  }
  equipDagger.keys.push(
    k(at + 0.5, { set: { handR: hipGrab }, add: { chest: [2, -20, 0], head: [8, -10, 0], pos: [0, -0.05, 0] } }, 'inout', 'dagger'),
    k(at + 0.8, { set: { handR: hand([-0.62, 1.3, 0.4], [0, 0.3, 1], [-0.2, 1, 0.1], [-1, -0.4, -0.4]) }, add: { chest: [-6, -8, 0], jaw: [14, 0, 0], head: [-6, 0, 0] } }, 'out', 'dagger'),
    k(at + 1.2, {}, 'inout', 'dagger'),
  );
  equipDagger.events.push({ t: at + 0.5, type: 'takeDagger' });

  /* internal: empty both hands into the fist stance */
  const stow = { keys: [k(0)], events: [] };
  if (S === 'bow') {
    stow.keys.push(k(0.35, { set: { handL: hand([0.62, 1.68, 0.14], [0.2, 0.7, 0.6], [0, 0.8, -0.5], [1, -0.3, -0.2]) } }),
      k(0.65, { set: { handL: backGrab }, add: { chest: [-7, 22, 0], clavL: [0, 0, 20] } }));
    stow.events.push({ t: 0.65, type: 'stowBow' });
  } else if (S === 'dagger') {
    stow.keys.push(k(0.45, { set: { handR: hipGrab }, add: { chest: [2, -18, 0] } }));
    stow.events.push({ t: 0.45, type: 'sheathe' });
  }
  stow.keys.push(k(1.2, {}, 'inout', 'unarmed'));

  /* internal: retrieve a dropped weapon from the ground */
  const crouch = { pos: [0, -0.34, 0.06], pelvis: [22, 0, 0], spine: [24, 0, 0], chest: [26, 0, 0], head: [-34, 0, 0] };
  const pickupL = { keys: [k(0), k(0.55, { set: { ...crouch, handL: hand([0.55, 0.22, 0.6], [0, -1, 0.3], [0, 0.2, 1], [1, 0, -0.5]) } }), k(1.35, {}, 'inout', 'bow')], events: [{ t: 0.55, type: 'takeBow' }] };
  const pickupR = { keys: [k(0), k(0.55, { set: { ...crouch, handR: hand([-0.55, 0.22, 0.6], [0, -1, 0.3], [0, 0.2, 1], [-1, 0, -0.5]) } }), k(1.35, {}, 'inout', 'dagger')], events: [{ t: 0.55, type: 'takeDagger' }] };

  /* ---------- defence & reactions ---------- */
  const guard = {
    bow: { handL: hand([0.02, 1.38, 0.68], [-0.5, 0.1, 1], [-0.45, 1, 0], [1, -0.7, 0]), handR: hand([-0.32, 1.22, 0.45], [0.3, 0.5, 1], [0.2, 1, -0.4], [-1, -0.5, -0.2]) },
    dagger: { handR: hand([0.04, 1.38, 0.62], [0.4, 0.5, 0.6], [1, 0.35, 0], [-1, -0.7, 0]), handL: hand([0.3, 1.32, 0.56], [-0.3, 0.8, 0.5], [-0.2, 0.4, -1], [1, -0.6, 0]) },
    unarmed: { handL: hand([-0.08, 1.45, 0.6], [-0.6, 1, 0.3], [0, 0.3, -1], [0.7, -1, 0.3]), handR: hand([0.06, 1.34, 0.66], [0.6, 1, 0.3], [0, 0.3, -1], [-0.7, -1, 0.3]) },
  }[S];
  const braced = { set: { ...guard, footR: { p: [-0.3, 0.1, -0.42], yaw: -45 } }, add: { pos: [0, -0.08, -0.14], chest: [-12, -6, 0], head: [8, 4, 0], jaw: [10, 0, 0], clavL: [0, -10, 10], clavR: [0, 10, -10] } };
  const parry = {
    keys: [k(0), k(0.14, braced, 'out'), k(0.26, { ...braced, add: { ...braced.add, pos: [0, -0.11, -0.2], chest: [-16, -6, 0] } }), k(0.65, braced), k(1.05)],
  };

  const flail = {
    handL: hand([0.95, 0.5, 0.05], [1, 0.3, 0.2], [0, 0.3, 1], [0.2, -0.3, -1], 'c'),
    handR: hand([-0.9, 0.6, 0.0], [-1, 0.5, 0.2], [0, 0.3, 1], [-0.2, -0.3, -1], 'c'),
  };
  const supineFeet = (z, y = 0.11) => ({
    footL: { p: [0.34, y, z + 0.56], pitch: -35, yaw: 28, pole: [0.4, 1, 0.2] },
    footR: { p: [-0.36, y, z + 0.4], pitch: -20, yaw: -35, pole: [-0.5, 1, 0.2] },
  });
  const supine = {
    set: {
      pos: [0, -0.43, -1.0], pelvis: [-80, 0, 0], spine: [-4, 0, 0], chest: [-2, 6, 0], neck: [10, 0, 0], head: [26, 14, 0], jaw: [22, 0, 0], earL: [0, 0, -20], earR: [0, 0, 20],
      ...supineFeet(-1.0),
      handL: hand([0.82, 0.13, -1.28], [1, 0, -0.3], [0, 0, 1], [0.2, 0.4, 1]),
      handR: hand([-0.78, 0.13, -1.0], [-0.8, 0, 0.5], [0, 0, 1], [-0.4, 0.4, -1]),
    },
  };
  const knockback = {
    hold: true,
    keys: [
      k(0),
      k(0.11, { set: { ...flail }, add: { pos: [0, 0.03, -0.22], chest: [-34, 8, 0], spine: [-14, 0, 0], head: [-26, 0, 8], jaw: [28, 0, 0] } }, 'out'),
      k(0.42, { set: { ...flail, pelvis: [-42, 0, 0], footL: { p: [0.34, 0.42, -0.1], pitch: -40, pole: [0.3, 0.6, 1] }, footR: { p: [-0.34, 0.24, -0.42], pitch: 10 } }, add: { pos: [0, -0.02, -0.68], chest: [-24, -8, 0], head: [6, 0, -10], jaw: [24, 0, 0] } }, 'linear'),
      k(0.68, { set: { ...supine.set, pos: [0, -0.42, -0.88], head: [-14, 8, 0], ...flail, ...supineFeet(-0.88, 0.3) } }, 'in'),
      k(0.84, { set: { ...supine.set, pos: [0, -0.4, -0.96] } }, 'out'),
      k(1.15, supine, 'in'),
      k(1.8, { set: { ...supine.set, head: [20, -18, 4], jaw: [12, 0, 0] } }, 'out'),
    ],
    events: [{ t: 0.14, type: 'drop' }],
  };
  const getUp = {
    keys: [
      k(0, supine),
      k(0.45, { set: { ...supine.set, head: [-4, -12, 6], neck: [22, 0, 0], handL: hand([0.56, 0.12, -1.34], [0.2, -0.2, -1], [1, 0, 0], [0.6, 0.6, -0.8]), handR: hand([-0.56, 0.12, -1.34], [-0.2, -0.2, -1], [-1, 0, 0], [-0.6, 0.6, -0.8]) } }),
      k(0.95, { set: { ...supine.set, pos: [0, -0.42, -0.9], pelvis: [-30, 0, 0], spine: [16, 0, 0], chest: [22, 0, 0], neck: [0, 0, 0], head: [-6, 16, 0], jaw: [8, 0, 0], handL: hand([0.52, 0.12, -1.16], [0.3, -1, 0.1], [0, 0, 1], [0.7, 0.3, -0.8]), handR: hand([-0.46, 0.45, -0.55], [0, -0.5, 1], [0, 1, 0.4], [-1, 0, -0.5]) } }),
      k(1.45, { set: { pos: [0.05, -0.36, -0.62], pelvis: [24, 8, 0], spine: [18, 0, 0], chest: [20, 0, 0], head: [-30, -10, 6], footL: { p: [0.3, 0.1, -0.4] }, footR: { p: [-0.3, 0.1, -0.82], pitch: 30 }, handR: hand([-0.42, 0.16, -0.34], [0, -1, 0.3], [0, 0, 1], [-1, 0, -0.6]) } }),
      k(1.9, { set: { footL: { p: [0.28, 0.2, -0.1] }, footR: { p: [-0.3, 0.1, -0.56] } }, add: { pos: [-0.06, -0.1, -0.32], chest: [14, -10, -8], head: [-4, 8, 14] } }),
      k(2.3, { set: { footL: { p: [0.27, 0.1, 0.13] }, footR: { p: [-0.29, 0.22, -0.3] } }, add: { pos: [0.06, -0.06, -0.08], chest: [-6, 8, 6], head: [4, -8, -8] } }),
      k(2.8),
    ],
    events: [{ t: 1.4, type: 'retrieve' }],
  };

  const hits = {
    hit_head: hit(0.65, { head: [-40, 20, 20], neck: [-22, 8, 8], chest: [-9, 6, 0], jaw: [24, 0, 0], earL: [0, 0, -30], earR: [0, 0, 30], pos: [0, 0, -0.06] }),
    hit_chest: hit(0.7, { chest: [-30, 0, 0], spine: [-10, 0, 0], head: [28, 0, 0], neck: [10, 0, 0], clavL: [0, -32, 12], clavR: [0, 32, -12], jaw: [20, 0, 0], pos: [0, -0.04, -0.14], handL: { p: [0.04, 0, 0.1] }, handR: { p: [-0.04, 0.04, 0.14] } }),
    hit_abdomen: hit(0.85, { pos: [0, -0.18, -0.12], spine: [30, 0, 0], chest: [22, 0, 0], neck: [-6, 0, 0], head: [-10, 0, 8], jaw: [26, 0, 0], handL: { p: [-0.12, 0, -0.04] }, handR: { p: [0.2, 0.08, 0.06] }, footL: { pole: [-0.6, 0, 0] }, footR: { pole: [0.6, 0, 0] } }),
    hit_arm_left: hit(0.65, { chest: [-4, 26, 0], head: [2, -12, 8], clavL: [0, 16, 30], jaw: [16, 0, 0], handL: { p: [0.14, -0.12, -0.46], f: [0.5, -0.4, -0.3] } }),
    hit_arm_right: hit(0.65, { chest: [6, -28, 4], head: [2, 18, -6], clavR: [0, 0, 16], jaw: [16, 0, 0], handR: { p: [-0.12, -0.2, -0.3] } }),
    hit_leg_left: hit(0.75, { pos: [-0.14, -0.14, 0], pelvis: [0, 6, 13], chest: [8, 0, -14], head: [2, 0, -8], jaw: [18, 0, 0], footL: { pole: [-1.3, 0, 0], yaw: -30 }, handR: { p: [-0.16, 0.14, 0] } }),
    hit_leg_right: {
      keys: [
        k(0),
        k(0.1, { add: { pos: [0.09, -0.15, 0], pelvis: [0, -5, -12], chest: [10, 0, 12], head: [0, 0, 8], jaw: [20, 0, 0], footR: { pole: [1.3, 0, 0] }, handL: { p: [0.1, 0.12, 0] } } }, 'out'),
        k(0.32, { add: { pos: [0.1, 0.08, 0], chest: [-2, 0, 8], footR: { p: [-0.03, 0.2, -0.05], pitch: 30 }, footL: { p: [0, 0.07, 0], pitch: 15 }, handL: { p: [0.14, 0.16, 0] }, handR: { p: [-0.1, 0.18, 0] } } }, 'out'),
        k(0.52, { add: { pos: [0.02, -0.08, 0], chest: [8, 0, 2] } }, 'in'),
        k(0.85),
      ],
    },
  };

  /* ---------- death ---------- */
  const kneel = {
    pos: [0, -0.45, 0.02], pelvis: [6, 0, 0], spine: [8, 0, 0], chest: [6, 8, 0], neck: [0, 0, 0], head: [24, -12, 10], jaw: [24, 0, 0], earL: [0, 0, -24], earR: [0, 0, 24],
    footL: { p: [0.26, 0.1, -0.32], pitch: 62, pole: [0.2, -0.3, 1] }, footR: { p: [-0.28, 0.1, -0.36], pitch: 62, pole: [-0.2, -0.3, 1] },
    handL: hand([0.55, 0.3, 0.14], [0, -1, 0.2], [0.2, 0, 1], [0.6, 0, -1]), handR: hand([-0.55, 0.3, 0.1], [0, -1, 0.2], [-0.2, 0, 1], [-0.6, 0, -1]),
  };
  const prone = {
    ...kneel,
    pos: [0, -0.49, 0.3], pelvis: [86, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [-18, 16, 0], head: [-24, 46, 0], jaw: [14, 0, 0], earL: [0, 0, -34], earR: [0, 0, 34],
    footL: { p: [0.3, 0.12, -0.36], pitch: 78, yaw: 20, pole: [0.5, -1, 0] }, footR: { p: [-0.26, 0.12, -0.4], pitch: 78, yaw: -14, pole: [-0.5, -1, 0] },
    handL: hand([0.72, 0.1, 0.72], [0.2, 0, 1], [-1, 0, 0], [1, 0.3, -0.3]), handR: hand([-0.62, 0.1, 0.1], [-0.2, 0, -1], [1, 0, 0], [-1, 0.4, 0.3]),
  };
  const death = {
    hold: true,
    keys: [
      k(0),
      k(0.22, { set: { ...flail }, add: { pos: [0, 0.02, -0.16], chest: [-32, -14, 0], head: [-30, 0, -14], jaw: [30, 0, 0], footR: { p: [-0.04, 0, -0.24] } } }, 'out'),
      k(0.65, { set: { footR: { p: [-0.34, 0.1, -0.36] } }, add: { pos: [-0.12, -0.1, -0.2], chest: [-6, 20, 14], head: [8, -16, 18], jaw: [18, 0, 0], handL: { p: [0.1, 0.25, -0.1] }, handR: { p: [0.34, 0.5, 0.3] } } }),
      k(1.05, { set: { footL: { p: [0.28, 0.2, 0.24] }, footR: { p: [-0.34, 0.1, -0.34] } }, add: { pos: [0.07, -0.14, 0], chest: [18, -12, -8], head: [10, 14, -12], jaw: [18, 0, 0] } }),
      k(1.55, { set: kneel }, 'in'),
      k(1.95, { set: kneel, add: { pos: [0, 0.015, -0.03], chest: [-14, -6, 0], head: [-34, 0, 0] } }),
      k(2.45, { set: { ...prone, head: [-6, 24, 0] } }, 'in'),
      k(2.58, { set: prone, add: { pos: [0, 0.035, 0], chest: [-5, 0, 0], head: [-10, 0, 0] } }, 'out'),
      k(2.8, { set: prone }, 'in'),
      k(3.1, { set: prone }),
    ],
    events: [{ t: 0.3, type: 'drop' }],
  };

  return {
    idle: { keys: idleKeys },
    walk: { keys: walkKeys },
    attack_shoot: { ...shoot, events: [{ t: 0.34, type: 'takeArrow' }, { t: 1.65, type: 'release' }] },
    attack_dagger: dagger,
    attack_punch: punch,
    equip_bow: equipBow,
    equip_dagger: equipDagger,
    parry,
    knockback,
    get_up: getUp,
    ...hits,
    death,
    stow,
    pickup_bow: pickupL,
    pickup_dagger: pickupR,
  };
}

function scaleAdd(add, s) {
  const o = {};
  for (const k in add) {
    if (Array.isArray(add[k])) o[k] = add[k].map((v) => v * s);
    else {
      o[k] = {};
      for (const f in add[k]) o[k][f] = Array.isArray(add[k][f]) ? add[k][f].map((v) => v * s) : add[k][f] * s;
    }
  }
  return o;
}

export const CLIP_NAMES = [
  'walk', 'attack_shoot', 'attack_dagger', 'attack_punch', 'equip_bow', 'equip_dagger', 'parry', 'knockback', 'get_up',
  'hit_head', 'hit_chest', 'hit_abdomen', 'hit_arm_left', 'hit_arm_right', 'hit_leg_left', 'hit_leg_right', 'death',
];

/* ------------------------------------------------------------------ */
/* Goblin                                                              */
/* ------------------------------------------------------------------ */
export class GoblinArcher {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'goblinRoot';
    this.mesh = this.root;
    this.mixer = null;
    this.actions = {}; // Map of clip name -> AnimationAction
    this.currentAction = null;
    this.currentName = '';
    this.currentWeapon = 'bow'; // 'bow' | 'dagger' | 'unarmed'
    this.state = 'alive'; // 'alive' | 'down' | 'dead'
    this.onArrowRelease = null; // callback(worldPosition, direction)
    this.onStateChange = null; // callback() for UI sync

    this.joints = {};
    this.sockets = {};
    this._events = [];
    this._drops = [];
    this._settling = new Map();
    this._grip = { L: 1, R: 0.3 };
    this._twang = 10;
    this._lastDropped = null;
    _seed = 1337;
    this.materials = createMaterials();

    this._buildMesh();
    this._buildWeapons();
    this._buildAnimations();
  }

  /* ---------------------------- rig ---------------------------- */
  _bone(name, parent, x = 0, y = 0, z = 0) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    b.rotation.order = 'YXZ';
    parent.add(b);
    this.joints[name] = b;
    return b;
  }

  _socket(name, parent, pos = [0, 0, 0], rot = [0, 0, 0]) {
    const s = new THREE.Group();
    s.name = 'socket_' + name;
    s.position.set(...pos);
    s.rotation.set(...rot);
    parent.add(s);
    this.sockets[name] = s;
    return s;
  }

  _buildRig() {
    const pelvis = this._bone('pelvis', this.root, PELVIS_REST.x, PELVIS_REST.y, PELVIS_REST.z);
    const spine = this._bone('spine', pelvis, 0, 0.1, 0);
    const chest = this._bone('chest', spine, 0, 0.23, 0);
    const neck = this._bone('neck', chest, 0, 0.3, 0.08);
    const head = this._bone('head', neck, 0, 0.09, 0.05);
    this._bone('jaw', head, 0, 0.0, 0.05);
    this._bone('earL', head, 0.23, 0.16, -0.03);
    this._bone('earR', head, -0.23, 0.16, -0.03);
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const clav = this._bone('clav' + S, chest, 0.16 * s, 0.2, 0.03);
      const upper = this._bone('upperArm' + S, clav, 0.2 * s, 0, 0);
      const fore = this._bone('forearm' + S, upper, 0, -UPPER_LEN, 0);
      const h = this._bone('hand' + S, fore, 0, -FORE_LEN, 0);
      h.rotation.order = 'XYZ';
      const thigh = this._bone('thigh' + S, pelvis, 0.19 * s, -0.04, 0);
      const shin = this._bone('shin' + S, thigh, 0, -THIGH_LEN, 0);
      this._bone('foot' + S, shin, 0, -SHIN_LEN, 0);
      this._socket('hand' + S, h, [-0.045 * s, -0.1, 0.0], [Math.PI / 2, 0, 0]);
    }
    this._socket('backBow', chest, [0.02, 0.08, -0.37], [0.05, 0, -0.62]);
    this._socket('quiver', chest, [-0.27, 0.17, -0.37], [-0.18, 0, 0.9]);
    this._socket('hip', pelvis, [-0.36, 0.05, 0.03], [Math.PI - 0.25, 0, 0.16]);
  }

  /* --------------------------- body ---------------------------- */
  _buildMesh() {
    this._buildRig();
    this._buildTorso();
    this._buildHead();
    for (const s of [1, -1]) {
      this._buildArm(s);
      this._buildLeg(s);
    }
    this._buildGear();
  }

  _skin(parent, geo, pos, opts, rot, scale) {
    return mesh(parent, paintSkin(geo, { offset: rnd() * 3, ...opts }), this.materials.skin, pos, rot, scale);
  }

  _buildTorso() {
    const M = this.materials, J = this.joints;
    this._skin(J.pelvis, blob(0.27, 0.19, 0.22), [0, 0.02, 0], { ao: 0.3 });
    this._skin(J.spine, blob(0.27, 0.25, 0.23, 28), [0, 0.1, 0.035], { belly: 0.9, ao: 0.28 });
    this._skin(J.chest, blob(0.37, 0.28, 0.27, 30), [0, 0.09, 0.0], { belly: 0.7, ao: 0.32 });
    // pectorals, belly, hunched upper back, trapezius
    for (const s of [1, -1]) {
      this._skin(J.chest, blob(0.17, 0.11, 0.09), [0.14 * s, 0.11, 0.19], { belly: 0.75, ao: 0.4 }, [0.1, 0.28 * s, -0.12 * s]);
      this._skin(J.chest, blob(0.19, 0.12, 0.15), [0.17 * s, 0.25, -0.04], {}, [0, 0, -0.45 * s]);
      mesh(J.chest, new THREE.SphereGeometry(0.017, 8, 6), M.earInner, [0.15 * s, 0.085, 0.285]);
      for (let i = 0; i < 2; i++)
        this._skin(J.spine, blob(0.075, 0.05, 0.035, 10), [0.068 * s, 0.17 - i * 0.095, 0.235 - i * 0.004], { belly: 0.8, ao: 0.4 });
    }
    this._skin(J.chest, blob(0.29, 0.22, 0.2), [0, 0.2, -0.11], { ao: 0.2 });
    this._skin(J.neck, limb(0.14, [0.15, 0.16, 0.14], 14), [0, 0.08, 0], { ao: 0.1 }, [-0.45, 0, 0]);
  }

  _buildHead() {
    const M = this.materials, { head, jaw } = this.joints;
    // cranium sculpted from a sphere: wide cheeks, heavy brow, eye hollows
    const g = new THREE.SphereGeometry(1, 40, 30);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const cheek = Math.exp(-((y + 0.3) ** 2) * 7);
      x *= 0.265 * (1 + cheek * 0.14);
      let zz = z * 0.235;
      const front = smooth(0.35, 0.9, z);
      for (const s of [1, -1]) zz -= front * 0.05 * Math.exp(-(((p.getX(i) - 0.38 * s) / 0.2) ** 2 + ((y - 0.08) / 0.16) ** 2));
      zz += front * 0.035 * Math.exp(-(((y - 0.34) / 0.13) ** 2));
      zz += front * 0.04 * Math.exp(-((y + 0.22) ** 2) * 14 - x * x * 40);
      if (y < -0.45 && z > 0) zz *= 0.82; // recess for the mouth
      p.setXYZ(i, x, y * 0.215, zz);
    }
    g.computeVertexNormals();
    this._skin(head, lumpy(g, 0.007, 19), [0, 0.13, 0.04], { ao: 0.18 });

    // glowing eyes, lids and angry brow
    for (const s of [1, -1]) {
      mesh(head, new THREE.SphereGeometry(0.053, 16, 12), M.eye, [0.1 * s, 0.15, 0.222]);
      mesh(head, new THREE.SphereGeometry(0.009, 8, 6), M.glint, [0.085 * s, 0.17, 0.272]);
      this._skin(head, taperTube([V(0.02 * s, 0.165, 0.275), V(0.095 * s, 0.205, 0.285), V(0.2 * s, 0.235, 0.22)], [0.03, 0.04, 0.022], 12, 8), null, { ao: 0.1 });
      this._skin(head, taperTube([V(0.045 * s, 0.11, 0.255), V(0.105 * s, 0.09, 0.262), V(0.17 * s, 0.125, 0.22)], [0.012, 0.02, 0.012], 10, 6), null, { ao: 0 });
      this._skin(head, blob(0.08, 0.06, 0.055, 12), [0.175 * s, 0.055, 0.175], { warm: 0.3 });
      this._skin(head, blob(0.02, 0.018, 0.02, 8, 0), [0.033 * s, 0.045, 0.358], { warm: 0.5 });
      mesh(head, new THREE.SphereGeometry(0.0085, 6, 5), M.mouth, [0.02 * s, 0.033, 0.374]);
    }
    // long crooked nose
    this._skin(head, taperTube(
      [V(0, 0.175, 0.24), V(0.008, 0.135, 0.3), V(-0.006, 0.105, 0.315), V(0.004, 0.064, 0.36), V(0, 0.03, 0.35)],
      [0.028, 0.035, 0.038, 0.043, 0.008], 20, 10, 0.12), null, { warm: 0.35, ao: 0.1 });

    // mouth cavity, lips and teeth
    mesh(head, blob(0.165, 0.052, 0.07, 16, 0), M.mouth, [0, -0.008, 0.196]);
    this._skin(head, taperTube([V(-0.2, 0.0, 0.17), V(-0.11, 0.028, 0.275), V(0, 0.022, 0.3), V(0.11, 0.028, 0.275), V(0.2, 0.0, 0.17)], [0.015, 0.022, 0.018, 0.022, 0.015], 24, 7), null, { ao: 0 });
    const tooth = new THREE.ConeGeometry(0.019, 0.05, 7);
    const incisor = new THREE.CylinderGeometry(0.0175, 0.011, 0.047, 7); // broad, blunt grin
    const fang = new THREE.ConeGeometry(0.022, 0.075, 7);
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.034, z = 0.287 - i * i * 0.0047;
      const big = Math.abs(i) === 3;
      mesh(head, big ? fang : incisor, M.bone, [x, big ? -0.014 : -0.004, z], [big ? Math.PI : 0, 0, i * 0.03]);
      if (i < 4) mesh(jaw, tooth, M.bone, [x + 0.017, -0.033, z - 0.064], [0, 0, rr(-0.12, 0.12)], [0.85, 0.75, 0.85]);
    }
    this._skin(jaw, blob(0.175, 0.07, 0.14, 24), [0, -0.087, 0.11], { belly: 0.35, ao: 0.3 });
    this._skin(jaw, taperTube([V(-0.19, -0.02, 0.1), V(-0.11, -0.05, 0.215), V(0, -0.052, 0.238), V(0.11, -0.05, 0.215), V(0.19, -0.02, 0.1)], [0.018, 0.022, 0.022, 0.022, 0.018], 24, 7), null, { ao: 0 });
    mesh(jaw, blob(0.11, 0.015, 0.08, 10, 0), M.mouth, [0, -0.033, 0.13]);
    for (const s of [1, -1]) mesh(jaw, new THREE.ConeGeometry(0.018, 0.075, 7), M.bone, [0.135 * s, -0.017, 0.205], [0.1, 0, -0.18 * s]);

    // huge pointed ears with torn inner tufts
    for (const s of [1, -1]) {
      const ear = this.joints[s > 0 ? 'earL' : 'earR'];
      const shape = (k) => {
        const sh = new THREE.Shape();
        sh.moveTo(0, -0.085 * k);
        sh.quadraticCurveTo(0.2 * k, -0.11 * k, 0.29 * k, 0.02);
        sh.quadraticCurveTo(0.34 * k, 0.11 * k, 0.45 * k, 0.21 * k);
        sh.quadraticCurveTo(0.2 * k, 0.15 * k, 0, 0.09 * k);
        return sh;
      };
      const holder = new THREE.Group();
      holder.rotation.set(0, s > 0 ? -0.28 : Math.PI + 0.28, 0);
      ear.add(holder);
      const zs = s; // inner face must look forward on both sides
      const outer = new THREE.ExtrudeGeometry(shape(1), { depth: 0.022, bevelThickness: 0.018, bevelSize: 0.016, bevelSegments: 2, curveSegments: 10 });
      outer.translate(0, 0, -0.011);
      this._skin(holder, outer, [0, 0, 0], { ao: 0.2 });
      const inner = new THREE.ExtrudeGeometry(shape(0.66), { depth: 0.008, bevelEnabled: false, curveSegments: 8 });
      mesh(holder, inner, M.earInner, [0.025, 0.004, zs > 0 ? 0.028 : -0.036]);
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        mesh(holder, new THREE.ConeGeometry(0.018, rr(0.05, 0.09), 5), M.earInner, [0.03 + t * 0.19, -0.05 + t * 0.035 + rr(-0.008, 0.008), 0.025 * zs], [0, 0, Math.PI + rr(-0.2, 0.8)]);
      }
      mergeStatic(holder);
    }

    // riveted leather skull cap with cheek guards
    const cap = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.37);
    mesh(head, lumpy(cap.scale(0.285, 0.238, 0.258), 0.004, 25), M.leather, [0, 0.14, 0.036], [-0.2, 0, 0]);
    mesh(head, ribbon([V(0, 0.385, -0.02), V(0, 0.373, 0.12), V(0, 0.31, 0.25), V(0, 0.235, 0.3)], 0.14, 0.018, V(0, 0.12, 0.02), 16), M.leather);
    const rivet = new THREE.SphereGeometry(0.015, 8, 6);
    for (const [x, y, z] of [[0, 0.38, 0.13], [0.045, 0.335, 0.232], [-0.045, 0.335, 0.232], [0, 0.265, 0.303], [0.13, 0.34, 0.15], [-0.13, 0.34, 0.15], [0.2, 0.3, 0.12], [-0.2, 0.3, 0.12]])
      mesh(head, rivet, M.darkLeather, [x, y, z]);
    for (const s of [1, -1]) {
      mesh(head, ribbon([V(0.19 * s, 0.31, 0.17), V(0.255 * s, 0.19, 0.15), V(0.265 * s, 0.07, 0.11), V(0.23 * s, -0.04, 0.09)], 0.075, 0.016, V(0, 0.13, 0.02), 14), M.leather);
      mesh(head, rivet, M.iron, [0.275 * s, 0.17, 0.165]);
    }
  }

  _buildArm(s) {
    const M = this.materials, S = s > 0 ? 'L' : 'R';
    const J = this.joints;
    const upper = J['upperArm' + S], fore = J['forearm' + S], h = J['hand' + S];
    this._skin(J['clav' + S], blob(0.17, 0.14, 0.15), [0.15 * s, -0.01, 0], { ao: 0.2 });
    this._skin(upper, limb(UPPER_LEN, [0.12, 0.13, 0.105, 0.075], 14), null, { ao: 0.15 });
    this._skin(upper, blob(0.085, 0.13, 0.085, 12), [0, -0.17, 0.035], { ao: 0.3 });
    this._skin(fore, limb(FORE_LEN, [0.08, 0.11, 0.095, 0.064], 14), null, { ao: 0.2 });
    this._skin(fore, blob(0.085, 0.075, 0.085, 12), [0, 0, -0.012], { warm: 0.3 });

    // wrist wraps
    for (let i = 0; i < 4; i++)
      mesh(fore, new THREE.TorusGeometry(0.071 + i * 0.002, 0.016, 6, 16), i % 2 ? M.leather : M.patch, [0, -FORE_LEN + 0.035 + i * 0.026, 0], [Math.PI / 2 + rr(-0.12, 0.12), rr(-0.1, 0.1), 0]);
    if (s > 0) {
      // archer's bracer
      mesh(fore, new THREE.CylinderGeometry(0.117, 0.086, 0.2, 16, 1, true), M.darkLeather, [0, -0.155, 0]);
      for (const y of [-0.08, -0.23]) {
        mesh(fore, new THREE.TorusGeometry(y > -0.1 ? 0.115 : 0.091, 0.013, 6, 18), M.leather, [0, y, 0], [Math.PI / 2, 0, 0]);
        mesh(fore, new THREE.BoxGeometry(0.035, 0.035, 0.02), M.iron, [0.02, y, y > -0.1 ? 0.127 : 0.103]);
      }
      for (let i = 0; i < 4; i++) mesh(fore, new THREE.BoxGeometry(0.052, 0.007, 0.007), M.thread, [-0.108 + i * 0.002, -0.11 - i * 0.033, 0.015], [0, Math.PI / 2, i % 2 ? 0.55 : -0.55]);
    }

    // hand: palm + articulated clawed fingers (palm faces the body)
    this._skin(h, blob(0.055, 0.085, 0.082, 16), [0, -0.062, 0], { ao: 0.1 });
    const seg1 = limb(0.062, [0.028, 0.026], 8, 0.002), seg2 = limb(0.048, [0.026, 0.02], 8, 0.002);
    const claw = new THREE.ConeGeometry(0.0155, 0.045, 7);
    this.joints['fingers' + S] = [];
    const digit = (base, rotX, len) => {
      const k1 = new THREE.Group();
      k1.position.set(...base);
      k1.rotation.x = rotX;
      k1.scale.setScalar(len);
      h.add(k1);
      this._skin(k1, seg1.clone(), null, { ao: 0.1 });
      const k2 = new THREE.Group();
      k2.position.y = -0.062;
      k1.add(k2);
      this._skin(k2, seg2.clone(), null, { ao: 0.15, warm: 0.2 });
      mesh(k2, claw, M.nail, [0.006 * s, -0.062, 0], [0, 0, Math.PI - 0.25 * s]);
      return [k1, k2];
    };
    for (let i = 0; i < 3; i++) this.joints['fingers' + S].push(digit([0, -0.125, -0.052 + i * 0.052], (1 - i) * 0.06, i === 1 ? 1.08 : 1));
    this.joints['thumb' + S] = digit([-0.028 * s, -0.045, 0.068], -0.65, 1.05);

    // shaggy fur down the outer arm
    const furColors = ['#3a2c2a', '#4a3833', '#2c2222', '#55423a'];
    const tuft = new THREE.ConeGeometry(0.02, 0.11, 4).translate(0, 0.045, 0);
    tufts(upper, M.fur, tuft, { center: [0.012 * s, -0.17, -0.02], radius: [0.125, 0.22, 0.12], count: 190, dir: [s, 0.05, -0.55], spread: 0.95, colors: furColors });
    tufts(fore, M.fur, tuft, { center: [0, -0.07, -0.015], radius: [0.1, 0.13, 0.1], count: 55, dir: [s * 0.5, 0.2, -1], spread: 0.65, size: [0.6, 0.95], colors: furColors });

    if (s < 0) {
      // stone/iron pauldron with square studs on the right shoulder
      const plate = new THREE.Group();
      plate.position.set(-0.01, -0.03, 0.01);
      plate.rotation.z = -0.22;
      upper.add(plate);
      const shell = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.2, 0.19, 0.19);
      mesh(plate, lumpy(shell, 0.01, 20), M.stone);
      mesh(plate, new THREE.TorusGeometry(0.19, 0.018, 6, 24), M.stone, [0, -0.034, 0], [Math.PI / 2, 0, 0]);
      const stud = new THREE.BoxGeometry(0.05, 0.05, 0.05);
      for (const d of [V(-0.3, 0.4, 0.9), V(-0.82, 0.3, 0.5), V(-0.6, 0.8, 0.1), V(0.15, 0.55, 0.85), V(-0.9, 0.35, -0.25)]) {
        d.normalize();
        const m = mesh(plate, stud, M.stone, [d.x * 0.205, d.y * 0.195, d.z * 0.195]);
        aimY(m, d);
        m.rotateY(rr(0, 1));
      }
      mergeStatic(plate);
    } else {
      tufts(J.clavL, M.fur, tuft, { center: [0.14, 0.01, -0.02], radius: [0.19, 0.16, 0.17], count: 140, dir: [0.4, 0.6, -0.7], spread: 0.8, colors: furColors });
    }
  }

  _buildLeg(s) {
    const M = this.materials, S = s > 0 ? 'L' : 'R';
    const thigh = this.joints['thigh' + S], shin = this.joints['shin' + S], foot = this.joints['foot' + S];
    this._skin(thigh, limb(THIGH_LEN, [0.13, 0.135, 0.105, 0.085], 14), null, { ao: 0.2 });
    this._skin(shin, limb(SHIN_LEN, [0.088, 0.105, 0.085, 0.072], 14), null, { ao: 0.25 });
    this._skin(shin, blob(0.082, 0.08, 0.075, 12), [0, -0.005, 0.03], { warm: 0.35 });
    // ankle wraps and shin plate
    mesh(shin, new THREE.CylinderGeometry(0.098, 0.11, 0.14, 14, 1, true), M.leather, [0, -0.27, 0]);
    for (let i = 0; i < 3; i++)
      mesh(shin, new THREE.TorusGeometry(0.104 + i * 0.004, 0.017, 6, 18), i === 1 ? M.darkLeather : M.leather, [0, -0.22 - i * 0.055, 0], [Math.PI / 2 + rr(-0.15, 0.15), rr(-0.12, 0.12), 0]);
    mesh(shin, new THREE.BoxGeometry(0.075, 0.055, 0.025), M.stone, [0.02 * s, -0.22, 0.118], [0, 0.15 * s, 0.1]);
    // broad three-toed foot; sole sits 0.1 below the ankle
    this._skin(foot, blob(0.11, 0.072, 0.15, 18), [0, -0.028, 0.055], { ao: 0.35 });
    mesh(foot, ribbon([V(-0.115, -0.07, 0.07), V(-0.075, 0.025, 0.08), V(0, 0.048, 0.08), V(0.075, 0.025, 0.08), V(0.115, -0.07, 0.07)], 0.06, 0.012, V(0, -0.05, 0.08), 14), M.leather);
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.072, z = 0.18 - Math.abs(i) * 0.025;
      this._skin(foot, blob(0.043, 0.04, 0.066, 10, 0.003), [x, -0.06, z], { ao: 0.2 }, [0, i * 0.25, 0]);
      mesh(foot, new THREE.SphereGeometry(0.026, 8, 6), M.nail, [x + i * 0.016, -0.055, z + 0.056], null, [1, 0.72, 1.15]);
    }
  }

  _buildGear() {
    const M = this.materials, { chest, spine, pelvis } = this.joints;
    const rivet = new THREE.SphereGeometry(0.02, 8, 6);
    const C = V(0, 0.08, 0);

    // diagonal harness: right shoulder -> left hip, front and back
    const front = [V(-0.22, 0.36, 0.0), V(-0.19, 0.29, 0.17), V(-0.1, 0.19, 0.3), V(0.02, 0.06, 0.3), V(0.13, -0.07, 0.28), V(0.22, -0.18, 0.22)];
    mesh(chest, ribbon(front, 0.085, 0.022, C), M.leather);
    mesh(chest, ribbon([V(-0.22, 0.36, 0), V(-0.17, 0.33, -0.22), V(0, 0.12, -0.33), V(0.18, -0.08, -0.25), V(0.22, -0.18, 0.22 - 0.3)], 0.085, 0.022, C), M.leather);
    mesh(chest, ribbon([V(-0.36, 0.06, 0.04), V(-0.26, 0.05, 0.23), V(-0.08, 0.02, 0.29), V(0.05, 0.04, 0.3)], 0.045, 0.018, C, 20), M.darkLeather);
    const curve = new THREE.CatmullRomCurve3(front);
    for (const t of [0.56, 0.72, 0.88]) {
      const p = curve.getPointAt(t);
      mesh(chest, rivet, M.stone, [p.x, p.y, p.z + 0.027]);
    }
    const bk = curve.getPointAt(0.37);
    mesh(chest, new THREE.TorusGeometry(0.048, 0.013, 6, 4), M.iron, [bk.x, bk.y, bk.z + 0.032], [0, 0, 0.1]);

    // bone & tooth necklace
    const cord = [V(-0.19, 0.34, 0.13), V(-0.14, 0.23, 0.29), V(0, 0.175, 0.345), V(0.14, 0.23, 0.29), V(0.19, 0.34, 0.13)];
    mesh(chest, taperTube(cord, [0.011, 0.011], 24, 5), M.cord);
    const nc = new THREE.CatmullRomCurve3(cord);
    [0.22, 0.36, 0.5, 0.64, 0.78].forEach((t, i) => {
      const p = nc.getPointAt(t);
      const h = [0.07, 0.085, 0.125, 0.085, 0.07][i];
      mesh(chest, new THREE.ConeGeometry(0.027, h, 6), M.bone, [p.x, p.y - h * 0.4, p.z + 0.016], [Math.PI, 0, (t - 0.5) * -0.6], [1, 1, 0.65]);
      mesh(chest, new THREE.SphereGeometry(0.022, 7, 5), M.bone, [p.x, p.y, p.z + 0.008]);
    });

    // wide riveted belt
    const belt = new THREE.CylinderGeometry(1, 1.04, 0.17, 36, 2, true);
    mesh(spine, lumpy(belt.scale(0.295, 1, 0.263), 0.006, 17), M.leather, [0, -0.035, 0.035]);
    for (const y of [0.05, -0.12])
      mesh(spine, new THREE.TorusGeometry(1, 0.05, 6, 36), M.leather, [0, y, 0.035], [Math.PI / 2, 0, 0], [0.3, 0.268, 0.3]);
    for (let i = -4; i <= 4; i += 2) {
      const a = i * 0.21;
      mesh(spine, new THREE.SphereGeometry(0.028, 10, 7), M.stone, [Math.sin(a) * 0.3, -0.02, 0.035 + Math.cos(a) * 0.271], null, [1, 1, 0.6]);
    }
    mesh(spine, new THREE.BoxGeometry(0.15, 0.12, 0.035), M.stone, [0.08, -0.125, 0.3], [0, 0.25, 0.14]);
    mesh(spine, new THREE.BoxGeometry(0.008, 0.07, 0.012), M.iron, [0.08, -0.125, 0.322], [0, 0.25, 0.14]);

    // scale skirt
    const scaleGeo = new THREE.ConeGeometry(0.036, 0.085, 5).translate(0, 0.02, 0).scale(1, 1, 0.55);
    const sc = new THREE.InstancedMesh(scaleGeo, M.scale, 96);
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    const palette = ['#59533f', '#44402f', '#6a624a', '#4d3f30'];
    for (let i = 0; i < 96; i++) {
      const row = Math.floor(i / 32), a = ((i % 32) / 32) * Math.PI * 2 + row * 0.1;
      const rx = 0.285 + row * 0.01, rz = 0.248 + row * 0.01;
      dummy.position.set(Math.sin(a) * rx, 0.01 - row * 0.052, Math.cos(a) * rz + 0.015);
      aimY(dummy, V(Math.sin(a) * 0.25, -1, Math.cos(a) * 0.25));
      dummy.rotateY(a);
      dummy.scale.setScalar(rr(0.9, 1.15));
      dummy.updateMatrix();
      sc.setMatrixAt(i, dummy.matrix);
      sc.setColorAt(i, col.set(palette[(rnd() * 4) | 0]));
    }
    sc.castShadow = true;
    pelvis.add(sc);

    // ragged loincloth flaps with stitched patches
    const flap = (w, len, z, tilt) => {
      const sh = new THREE.Shape();
      sh.moveTo(-w / 2, 0);
      sh.lineTo(w / 2, 0);
      sh.lineTo(w * 0.42, -len * 0.85);
      sh.lineTo(w * 0.2, -len * 0.72);
      sh.lineTo(0.01, -len);
      sh.lineTo(-w * 0.22, -len * 0.78);
      sh.lineTo(-w * 0.4, -len * 0.93);
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false });
      geo.attributes.uv.array.forEach((v, i, a) => (a[i] = v * 3));
      const grp = new THREE.Group();
      grp.position.set(0, -0.01, z);
      grp.rotation.x = tilt;
      pelvis.add(grp);
      mesh(grp, geo, M.darkLeather);
      return grp;
    };
    for (const grp of [flap(0.22, 0.3, 0.262, -0.14), flap(0.3, 0.32, -0.262, 0.2)]) {
      const out = grp.position.z > 0 ? 0.028 : -0.006;
      mesh(grp, new THREE.BoxGeometry(0.085, 0.075, 0.008), M.patch, [0.025, -0.13, out], [0, 0, 0.2]);
      for (let i = 0; i < 4; i++) {
        const x = -0.02 + i * 0.03;
        mesh(grp, new THREE.BoxGeometry(0.006, 0.026, 0.006), M.thread, [x, -0.09 + i * 0.006, out * 1.18], [0, 0, 0.4]);
        mesh(grp, new THREE.BoxGeometry(0.006, 0.026, 0.006), M.thread, [x + 0.008, -0.172 + i * 0.006, out * 1.18], [0, 0, -0.2]);
      }
      mergeStatic(grp);
    }
    // belt pouch on the left hip
    mesh(pelvis, blob(0.065, 0.085, 0.07, 10, 0.004), M.leather, [0.32, -0.02, 0.06]);
    mesh(pelvis, new THREE.BoxGeometry(0.02, 0.05, 0.1), M.darkLeather, [0.385, 0.01, 0.06]);

    // fur mantle across the hunched back
    const furColors = ['#3a2c2a', '#4a3833', '#2c2222', '#55423a'];
    const tuft = new THREE.ConeGeometry(0.024, 0.13, 4).translate(0, 0.05, 0);
    tufts(chest, M.fur, tuft, { center: [0, 0.15, -0.09], radius: [0.39, 0.25, 0.24], count: 420, dir: [0, 0.35, -1], spread: 0.8, size: [0.75, 1.15], colors: furColors });
    for (const s of [1, -1])
      tufts(chest, M.fur, tuft, { center: [0.24 * s, 0.27, -0.02], radius: [0.17, 0.12, 0.18], count: 70, dir: [s, 0.6, -0.2], spread: 0.65, size: [0.7, 1], colors: furColors });

    // sheath on the right hip
    const sheath = new THREE.Group();
    sheath.position.copy(this.sockets.hip.position);
    sheath.quaternion.copy(this.sockets.hip.quaternion);
    pelvis.add(sheath);
    mesh(sheath, new THREE.CylinderGeometry(0.026, 0.05, 0.3, 8), M.darkLeather, [0, 0.26, 0], null, [1.45, 1.3, 0.75]);
    mesh(sheath, new THREE.TorusGeometry(0.052, 0.012, 5, 14), M.leather, [0, 0.08, 0], [Math.PI / 2, 0, 0], [1.15, 0.65, 1]);
    mesh(sheath, new THREE.SphereGeometry(0.024, 8, 6), M.iron, [0, 0.46, 0]);
    mergeStatic(sheath);
  }

  /* -------------------------- weapons -------------------------- */
  createArrow() {
    // origin at the nock, shaft along +Y, total length 0.9
    const M = this.materials, g = new THREE.Group();
    mesh(g, new THREE.CylinderGeometry(0.0095, 0.0095, 0.82, 6), M.woodPale, [0, 0.41, 0]);
    mesh(g, new THREE.ConeGeometry(0.033, 0.095, 4), M.iron, [0, 0.855, 0], null, [1, 1, 0.45]);
    mesh(g, new THREE.CylinderGeometry(0.014, 0.014, 0.035, 6), M.darkLeather, [0, 0.8, 0]);
    const vane = new THREE.BufferGeometry();
    vane.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.02, 0, 0.042, 0.0, 0, 0.042, 0.09, 0, 0, 0.02, 0, 0.042, 0.09, 0, 0, 0.17, 0], 3));
    vane.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 0.5, 0, 0, 1, 0.5, 0, 1], 2));
    vane.computeVertexNormals();
    for (let i = 0; i < 3; i++) mesh(g, vane, M.feather, null, [0, (i / 3) * Math.PI * 2, 0]);
    mergeStatic(g);
    return g;
  }

  _buildWeapons() {
    const M = this.materials;
    /* ---- bow: grip at origin, limbs along Y, target toward +Z ---- */
    const bow = new THREE.Group();
    bow.name = 'bowWeapon';
    for (const d of [1, -1]) {
      const pts = [V(0, 0, 0), V(0, 0.2 * d, 0.01), V(0.012 * d, 0.36 * d, -0.055), V(-0.008, 0.52 * d, -0.165), V(0, 0.66 * d, -0.215), V(0, BOW_TIP * d, -0.19), V(0, 0.79 * d, -0.13)];
      mesh(bow, taperTube(pts, [0.038, 0.035, 0.044, 0.028, 0.034, 0.019, 0.022], 36, 8, 0.16), M.wood);
      mesh(bow, new THREE.DodecahedronGeometry(0.036, 0), M.wood, [0.012 * d, 0.37 * d, -0.052]);
      for (let i = 0; i < 4; i++) mesh(bow, new THREE.TorusGeometry(0.038, 0.009, 5, 12), M.leather, [0, d * (0.11 + i * 0.017), 0.004], [Math.PI / 2, 0, 0]);
      mesh(bow, new THREE.TorusGeometry(0.021, 0.008, 5, 10), M.string, [0, BOW_TIP * d, -0.19], [Math.PI / 2 - 0.5 * d, 0, 0]);
    }
    mesh(bow, new THREE.CylinderGeometry(0.043, 0.043, 0.17, 10), M.darkLeather);
    for (let i = -3; i <= 3; i++) mesh(bow, new THREE.TorusGeometry(0.043, 0.007, 4, 12), M.patch, [0, i * 0.024, 0], [Math.PI / 2 + 0.2, 0, 0]);
    mergeStatic(bow);
    // two-segment bowstring solved every frame
    const strGeo = new THREE.CylinderGeometry(0.0072, 0.0072, 1, 5).translate(0, 0.5, 0);
    this.string = [mesh(bow, strGeo, M.string), mesh(bow, strGeo, M.string)];
    this.nockPoint = BOW_NOCK_REST.clone();

    /* ---- rusty dagger: grip at origin, blade along +Y ---- */
    const dagger = new THREE.Group();
    dagger.name = 'daggerWeapon';
    const sh = new THREE.Shape();
    sh.moveTo(-0.032, 0);
    sh.lineTo(-0.045, 0.19);
    sh.lineTo(-0.028, 0.215);
    sh.lineTo(-0.037, 0.24);
    sh.lineTo(0.012, 0.36);
    sh.quadraticCurveTo(0.052, 0.22, 0.032, 0);
    const blade = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 1 });
    blade.translate(0, 0, -0.003);
    blade.attributes.uv.array.forEach((v, i, a) => (a[i] = v * 4));
    mesh(dagger, blade, M.iron, [0, 0.08, 0]);
    mesh(dagger, new THREE.BoxGeometry(0.14, 0.03, 0.045), M.iron, [0, 0.07, 0], [0, 0, 0.06]);
    mesh(dagger, new THREE.CylinderGeometry(0.026, 0.03, 0.14, 8), M.darkLeather);
    for (let i = -2; i <= 2; i++) mesh(dagger, new THREE.TorusGeometry(0.029, 0.007, 4, 10), M.patch, [0, i * 0.027, 0], [Math.PI / 2 + 0.25, 0, 0]);
    mesh(dagger, new THREE.DodecahedronGeometry(0.035, 0), M.iron, [0, -0.085, 0]);
    mergeStatic(dagger);
    for (const part of dagger.children) {
      part.geometry.scale(1.25, 1.25, 1.25);
    }

    this.bow = bow;
    this.dagger = dagger;
    this.sockets.handL.add(bow);
    this.sockets.hip.add(dagger);
    bow.userData = { samples: [V(0, 0.79, -0.13), V(0, -0.79, -0.13), V(0, 0, 0.04), V(0, 0.6, -0.23), V(0, -0.6, -0.23)], flat: V(1, 0, 0) };
    dagger.userData = { samples: [V(0, -0.13, 0), V(0, 0.55, 0), V(0.09, 0.09, 0), V(-0.09, 0.09, 0)], flat: V(0, 0, 1) };

    /* ---- quiver with stored arrows ---- */
    const q = this.sockets.quiver;
    const body = new THREE.Group();
    q.add(body);
    mesh(body, new THREE.CylinderGeometry(0.135, 0.095, 0.58, 16, 3, true), M.leather).material.side = THREE.DoubleSide;
    mesh(body, new THREE.CircleGeometry(0.095, 16), M.darkLeather, [0, -0.29, 0], [Math.PI / 2, 0, 0]);
    for (const [y, r] of [[0.29, 0.137], [0.17, 0.129], [-0.22, 0.109]]) mesh(body, new THREE.TorusGeometry(r, 0.017, 6, 24), M.darkLeather, [0, y, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 5; i++) mesh(body, new THREE.BoxGeometry(0.035, 0.007, 0.006), M.thread, [0, -0.13 + i * 0.05, -0.118 - i * 0.0035], [0, 0, i % 2 ? 0.5 : -0.5]);
    mergeStatic(body);
    this.quiverArrows = [];
    for (let i = 0; i < 9; i++) {
      const a = this.createArrow();
      const ang = i * 2.4, r = 0.022 + (i % 3) * 0.03;
      // head down in the quiver, fletching visible above the rim
      a.position.set(Math.cos(ang) * r * 1.3, rr(0.51, 0.62), Math.sin(ang) * r);
      aimY(a, V(-Math.cos(ang) * 0.09, -1, -Math.sin(ang) * 0.09));
      q.add(a);
      this.quiverArrows.push(a);
    }
    this.nockedArrow = this.createArrow();
    this.nockedArrow.visible = false;
    this.sockets.handR.add(this.nockedArrow);

    // fuse the static body meshes per bone to reduce draw calls
    for (const key in this.joints) {
      const j = this.joints[key];
      [j].flat(2).forEach(mergeStatic); // bones, plus finger/thumb segment groups
    }
  }

  /* ------------------------- baking ---------------------------- */
  _applyBody(pose) {
    const J = this.joints;
    J.pelvis.position.copy(PELVIS_REST).add(V(...pose.pos));
    for (const n of ROT_JOINTS) J[n].rotation.set(pose[n][0] * DEG, pose[n][1] * DEG, pose[n][2] * DEG);
    this.root.updateMatrixWorld(true);
  }

  /** Convert a key pose to root-space IK targets. */
  _resolveKey(pose) {
    this._applyBody(pose);
    const chest = this.joints.chest;
    const cq = chest.getWorldQuaternion(new THREE.Quaternion());
    for (const k of ['handL', 'handR']) {
      const h = pose[k];
      let p = V(...h.p), f = V(...h.f), a = V(...h.a), pole = V(...h.pole);
      if (h.s === 'c') {
        p = chest.localToWorld(p);
        f.applyQuaternion(cq);
        a.applyQuaternion(cq);
        pole.applyQuaternion(cq);
      }
      pose[k] = { p, f: f.normalize(), a: a.normalize(), pole: pole.normalize() };
    }
    return pose;
  }

  /** Stance hands are authored in root space, then re-expressed relative to the chest
   *  so that additive torso motion carries the arms along. */
  _stance(name) {
    const pose = composePose(BASE_POSE, { set: STANCES[name] });
    this._applyBody(pose);
    const chest = this.joints.chest;
    const inv = chest.getWorldQuaternion(new THREE.Quaternion()).invert();
    for (const k of ['handL', 'handR']) {
      const h = pose[k];
      const dir = (v) => V(...v).applyQuaternion(inv).toArray();
      pose[k] = { p: chest.worldToLocal(V(...h.p)).toArray(), f: dir(h.f), a: dir(h.a), pole: dir(h.pole), s: 'c' };
    }
    return pose;
  }

  /** Analytic two-bone IK. Returns world quaternions for both bones. */
  _solve(origin, target, pole, l1, l2, bendSign) {
    const d = target.clone().sub(origin);
    const len = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.002);
    d.normalize();
    const side = pole.clone().addScaledVector(d, -pole.dot(d));
    if (side.lengthSq() < 1e-5) side.set(d.y, d.z, d.x).addScaledVector(d, -V(d.y, d.z, d.x).dot(d));
    side.normalize();
    const cos = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len);
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    const mid = origin.clone().addScaledVector(d, l1 * cos).addScaledVector(side, l1 * sin);
    const end = origin.clone().addScaledVector(d, len);
    const normal = V().crossVectors(d, side).normalize();
    const quat = (from, to) => {
      const y = from.clone().sub(to).normalize();
      const x = normal.clone().multiplyScalar(bendSign).addScaledVector(y, -normal.dot(y) * bendSign).normalize();
      const z = V().crossVectors(x, y);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    };
    return [quat(origin, mid), quat(mid, end)];
  }

  _applyPose(pose) {
    const J = this.joints;
    this._applyBody(pose);
    const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
    for (const S of ['L', 'R']) {
      const s = S === 'L' ? 1 : -1;
      // arm
      const h = pose['hand' + S];
      const y = h.f.clone().negate().normalize();
      const z = h.a.clone().addScaledVector(y, -h.a.dot(y)).normalize();
      const x = V().crossVectors(y, z);
      const hq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      const wrist = h.p.clone().sub(V(-0.045 * s, -0.1, 0).applyQuaternion(hq));
      const upper = J['upperArm' + S], fore = J['forearm' + S];
      const sh = upper.getWorldPosition(V());
      const [uq, fq] = this._solve(sh, wrist, h.pole, UPPER_LEN, FORE_LEN, 1);
      upper.quaternion.copy(wq(upper.parent).invert().multiply(uq));
      fore.quaternion.copy(uq.clone().invert().multiply(fq));
      J['hand' + S].quaternion.copy(fq.clone().invert().multiply(hq));
      // leg
      const f = pose['foot' + S];
      const thigh = J['thigh' + S], shin = J['shin' + S];
      const hip = thigh.getWorldPosition(V());
      const [tq, sq] = this._solve(hip, V(...f.p), V(...f.pole), THIGH_LEN, SHIN_LEN, -1);
      thigh.quaternion.copy(wq(thigh.parent).invert().multiply(tq));
      shin.quaternion.copy(tq.clone().invert().multiply(sq));
      const footQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(f.pitch * DEG, f.yaw * DEG, 0, 'YXZ'));
      J['foot' + S].quaternion.copy(sq.clone().invert().multiply(footQ));
    }
  }

  _lerpPose(a, b, t) {
    const L = THREE.MathUtils.lerp;
    const arr = (x, y) => x.map((v, i) => L(v, y[i], t));
    const out = { pos: arr(a.pos, b.pos) };
    for (const n of ROT_JOINTS) out[n] = arr(a[n], b[n]);
    for (const k of ['handL', 'handR']) {
      out[k] = {};
      for (const f of ['p', 'f', 'a', 'pole']) out[k][f] = a[k][f].clone().lerp(b[k][f], t);
    }
    for (const k of ['footL', 'footR']) out[k] = { p: arr(a[k].p, b[k].p), pole: arr(a[k].pole, b[k].pole), pitch: L(a[k].pitch, b[k].pitch, t), yaw: L(a[k].yaw, b[k].yaw, t) };
    return out;
  }

  _bake(name, def, stances) {
    const keys = def.keys.map((k) => ({ t: k.t, ease: EASE[k.ease], pose: this._resolveKey(composePose(stances[k.stance], k)) }));
    const duration = keys[keys.length - 1].t;
    const frames = Math.ceil(duration * 30);
    const bones = Object.values(this.joints).filter((j) => j.isBone);
    const times = [], quats = bones.map(() => []), positions = [];
    const prev = bones.map(() => null);
    for (let i = 0; i <= frames; i++) {
      const t = (i / frames) * duration;
      let n = 1;
      while (n < keys.length - 1 && keys[n].t < t) n++;
      const a = keys[n - 1], b = keys[n];
      this._applyPose(this._lerpPose(a.pose, b.pose, b.ease(clamp01((t - a.t) / (b.t - a.t)))));
      times.push(t);
      bones.forEach((bone, j) => {
        const q = bone.quaternion.clone();
        if (prev[j] && prev[j].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        prev[j] = q;
        quats[j].push(q.x, q.y, q.z, q.w);
      });
      positions.push(...this.joints.pelvis.position.toArray());
    }
    const tracks = bones.map((b, j) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, quats[j]));
    tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, positions));
    return new THREE.AnimationClip(name, duration, tracks);
  }

  _buildAnimations() {
    this.mixer = new THREE.AnimationMixer(this.root);
    const stances = { bow: this._stance('bow'), dagger: this._stance('dagger'), unarmed: this._stance('unarmed') };
    this._variants = {};
    this._defs = {};
    for (const weapon of ['bow', 'dagger', 'unarmed']) {
      const defs = clipDefs(weapon);
      const actions = {};
      for (const name in defs) actions[name] = this.mixer.clipAction(this._bake(name, defs[name], stances));
      this._variants[weapon] = actions;
      this._defs[weapon] = defs;
    }
    this.actions = this._variants.bow;
    this.mixer.addEventListener('finished', (e) => this._onFinished(e.action));
    this.play('idle', 0);
    this.mixer.update(0);
  }

  /* ------------------------- public API ------------------------ */
  get busy() {
    return this.state !== 'alive' || !['idle', 'walk'].includes(this.currentName);
  }

  play(name, crossfadeDuration = 0.2, loop = true) {
    const action = this.actions[name];
    if (!action) return null;
    this._flushEvents();
    const def = this._defs[this.currentWeapon][name];
    const prev = this.currentAction;
    if (prev === action && loop && action.isRunning()) return action;

    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.setEffectiveTimeScale(1).setEffectiveWeight(1);
    if (prev && prev !== action && crossfadeDuration > 0) {
      prev.fadeOut(crossfadeDuration);
      action.fadeIn(crossfadeDuration);
    } else if (prev && prev !== action) prev.stop();
    action.play();

    this.currentAction = action;
    this.currentName = name;
    this._events = loop ? [] : (def.events || []).map((e) => ({ ...e }));
    if (name !== 'attack_shoot') this._hideNocked();
    this._notify();
    return action;
  }

  attack() {
    if (this.state !== 'alive') return null;
    const name = { bow: 'attack_shoot', dagger: 'attack_dagger', unarmed: 'attack_punch' }[this.currentWeapon];
    if (this.currentName === name) return this.currentAction;
    return this.play(name, 0.15, false);
  }

  walk() { if (this.state === 'alive') this.play('walk', 0.25); }
  idle() { if (this.state === 'alive') this.play('idle', 0.25); }
  parry() { if (this.state === 'alive') this.play('parry', 0.08, false); }

  equipWeapon(name) {
    if (this.state !== 'alive' || !['bow', 'dagger', 'unarmed'].includes(name)) return;
    this._flushEvents();
    if (name === this.currentWeapon) return;
    const weapon = name === 'bow' ? this.bow : name === 'dagger' ? this.dagger : null;
    let clip = name === 'bow' ? 'equip_bow' : name === 'dagger' ? 'equip_dagger' : 'stow';
    if (weapon && weapon.parent === this.root) clip = `pickup_${name}`;
    // clips are baked "from the current stance", so start before switching variants
    this.play(clip, 0.18, false);
    this._pendingWeapon = name;
  }

  playHitReaction(bodyPart) {
    if (this.state !== 'alive') return null;
    const name = bodyPart.startsWith('hit_') ? bodyPart : `hit_${bodyPart}`;
    if (!this.actions[name]) return null;
    this.currentAction?.stopFading();
    if (this.currentName === name) this.currentName = '';
    return this.play(name, 0.06, false);
  }

  knockback() {
    if (this.state !== 'alive') return;
    this.play('knockback', 0.08, false);
    this.state = 'down';
    this._notify();
  }

  getUp() {
    if (this.state !== 'down') return;
    this.state = 'alive';
    // end in the stance of the weapon that is about to be retrieved
    if (this._lastDropped) this.actions = this._variants[this._lastDropped];
    this.play('get_up', 0.25, false);
    this.actions = this._variants[this.currentWeapon];
  }

  die() {
    if (this.state === 'dead') return;
    const wasDown = this.state === 'down';
    this.play('death', wasDown ? 0.6 : 0.12, false);
    this.state = 'dead';
    this._notify();
  }

  dropWeapon() {
    this._flushEvents();
    const w = this.currentWeapon === 'bow' ? this.bow : this.currentWeapon === 'dagger' ? this.dagger : null;
    if (!w) return;
    this._hideNocked();
    this._settling.delete(w);
    this.root.attach(w);
    this._drops = this._drops.filter((d) => d.obj !== w);
    const s = w === this.bow ? 1 : -1;
    this._drops.push({ obj: w, vel: V(s * rr(0.6, 1.1), rr(1.4, 2.1), rr(0.3, 0.8)), spin: V(rr(-5, 5), rr(-3, 3), s * rr(3, 6)), time: 0 });
    this._lastDropped = this.currentWeapon;
    this._setWeapon('unarmed');
    if (this.state === 'alive' && ['idle', 'walk'].includes(this.currentName)) this.play(this.currentName, 0.3);
  }

  /** Restore a fresh, standing goblin with the bow in hand. */
  reset() {
    this._events = [];
    this._drops = [];
    this._settling.clear();
    this.mixer.stopAllAction();
    this.currentAction = null;
    this.state = 'alive';
    this._lastDropped = null;
    this._pendingWeapon = null;
    this._hideNocked();
    this._socketTo(this.bow, 'handL', 0);
    this._socketTo(this.dagger, 'hip', 0);
    this._setWeapon('bow');
    this.play('idle', 0);
    this.mixer.update(0);
  }

  /* ------------------------- internals ------------------------- */
  _notify() { this.onStateChange?.(); }

  _setWeapon(name) {
    this.currentWeapon = name;
    this.actions = this._variants[name];
    this._notify();
  }

  _socketTo(obj, socket, duration = 0.18) {
    this._drops = this._drops.filter((d) => d.obj !== obj);
    const s = this.sockets[socket];
    s.attach(obj);
    if (duration <= 0) {
      obj.position.set(0, 0, 0);
      obj.quaternion.identity();
      this._settling.delete(obj);
    } else this._settling.set(obj, { t: 0, duration, p: obj.position.clone(), q: obj.quaternion.clone() });
  }

  _fire(e) {
    switch (e.type) {
      case 'takeBow': this._socketTo(this.bow, 'handL'); this._setWeapon('bow'); break;
      case 'stowBow': this._socketTo(this.bow, 'backBow'); this._setWeapon('unarmed'); break;
      case 'takeDagger':
        if (this.bow.parent === this.sockets.handL) this._socketTo(this.bow, 'backBow');
        this._socketTo(this.dagger, 'hand' + 'R'); this._setWeapon('dagger'); break;
      case 'sheathe': this._socketTo(this.dagger, 'hip'); this._setWeapon('unarmed'); break;
      case 'drop': this.dropWeapon(); break;
      case 'retrieve':
        if (this._lastDropped === 'bow' && this.bow.parent === this.root) { this._socketTo(this.bow, 'handL', 0.45); this._setWeapon('bow'); }
        else if (this._lastDropped === 'dagger' && this.dagger.parent === this.root) { this._socketTo(this.dagger, 'handR', 0.45); this._setWeapon('dagger'); }
        this._lastDropped = null;
        break;
      case 'takeArrow':
        this.nockedArrow.visible = true;
        this.quiverArrows[this.quiverArrows.length - 1].visible = false;
        break;
      case 'release': this._release(); break;
    }
  }

  /** Complete weapon bookkeeping if a transition is interrupted. */
  _flushEvents() {
    const pending = this._events;
    this._events = [];
    const target = this._pendingWeapon;
    this._pendingWeapon = null;
    for (const e of pending) if (['takeBow', 'stowBow', 'takeDagger', 'sheathe', 'retrieve'].includes(e.type)) this._fire(e);
    if (target === 'unarmed') this._setWeapon('unarmed');
  }

  _release() {
    this.root.updateMatrixWorld(true);
    this._solveString();
    const nock = this.nockedArrow.getWorldPosition(V());
    const dir = V(0, 1, 0).applyQuaternion(this.nockedArrow.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const tip = nock.addScaledVector(dir, 0.45);
    this.nockedArrow.visible = false;
    this._twang = 0;
    this.onArrowRelease?.(tip, dir);
  }

  _hideNocked() {
    this.nockedArrow.visible = false;
    for (const a of this.quiverArrows) a.visible = true;
  }

  _onFinished(action) {
    if (action !== this.currentAction) return;
    for (const e of this._events) this._fire(e);
    this._events = [];
    this._pendingWeapon = null;
    if (this.currentName === 'knockback' || this.currentName === 'death') return;
    this._hideNocked();
    this.play('idle', 0.25);
  }

  /** Bowstring + nocked arrow: stretch toward the drawing hand. */
  _solveString() {
    const shooting = this.currentName === 'attack_shoot';
    const t = shooting ? this.currentAction.time : 0;
    const drawing = shooting && this.nockedArrow.visible && this.bow.parent === this.sockets.handL;
    this.nockPoint.copy(BOW_NOCK_REST);
    if (drawing) {
      const w = smooth(0.7, 0.82, t);
      const local = this.bow.worldToLocal(this.sockets.handR.getWorldPosition(V()));
      this.nockPoint.lerp(local, w);
    } else if (this._twang < 0.6) {
      this.nockPoint.z += Math.sin(this._twang * 95) * Math.exp(-this._twang * 11) * 0.07;
    }
    [BOW_TIP, -BOW_TIP].forEach((y, i) => {
      const tip = V(0, y, -0.19);
      const d = this.nockPoint.clone().sub(tip);
      const seg = this.string[i];
      seg.position.copy(tip);
      seg.scale.set(1, d.length(), 1);
      aimY(seg, d);
    });
    if (!drawing) {
      this.nockedArrow.position.set(0, 0, 0);
      this.nockedArrow.quaternion.identity();
      return;
    }
    // arrow: nock sits in the draw hand, shaft rests beside the bow grip
    const socket = this.sockets.handR;
    const from = socket.getWorldPosition(V());
    const rest = this.bow.localToWorld(V(-0.05, 0.03, 0.0));
    const aim = new THREE.Quaternion().setFromUnitVectors(UP, rest.sub(from).normalize());
    const sq = socket.getWorldQuaternion(new THREE.Quaternion());
    const world = sq.clone().slerp(aim, smooth(0.5, 0.78, t));
    this.nockedArrow.position.set(0, 0, 0);
    this.nockedArrow.quaternion.copy(sq.invert().multiply(world));
  }

  _updateDrops(dt) {
    for (const d of this._drops) {
      const o = d.obj;
      d.time += dt;
      d.vel.y -= 9.8 * dt;
      o.position.addScaledVector(d.vel, dt);
      const ang = d.spin.length() * dt;
      if (ang > 1e-5) o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(d.spin.clone().normalize(), ang));
      let low = Infinity;
      for (const s of o.userData.samples) low = Math.min(low, s.clone().applyQuaternion(o.quaternion).y + o.position.y);
      if (low < 0.02) {
        o.position.y += 0.02 - low;
        if (d.vel.y < 0) d.vel.y *= -0.3;
        d.vel.x *= 0.82;
        d.vel.z *= 0.82;
        d.spin.multiplyScalar(0.78);
        // topple until lying flat
        const n = o.userData.flat.clone().applyQuaternion(o.quaternion);
        const goal = V(0, n.y >= 0 ? 1 : -1, 0);
        const fix = new THREE.Quaternion().setFromUnitVectors(n, goal);
        o.quaternion.premultiply(new THREE.Quaternion().slerp(fix, Math.min(1, dt * 14)));
      } else if (d.time > 0.7 && o.position.y < 0.3) {
        d.spin.multiplyScalar(0.9);
      }
    }
  }

  update(delta) {
    const dt = Math.min(delta, 0.05);
    this.mixer.update(dt);
    this._twang += dt;

    if (this._events.length && this.currentAction) {
      const t = this.currentAction.time;
      const due = this._events.filter((e) => t >= e.t);
      if (due.length) {
        this._events = this._events.filter((e) => t < e.t);
        due.forEach((e) => this._fire(e));
      }
    }

    // ease freshly re-parented weapons into their sockets
    for (const [obj, s] of this._settling) {
      s.t += dt;
      const k = smooth(0, 1, s.t / s.duration);
      obj.position.copy(s.p).multiplyScalar(1 - k);
      obj.quaternion.copy(s.q).slerp(new THREE.Quaternion(), k);
      if (k >= 1) this._settling.delete(obj);
    }

    // finger grip: clenched around weapons / fists, relaxed otherwise
    const limp = this.state !== 'alive';
    const drawing = this.currentName === 'attack_shoot';
    const target = {
      L: limp ? 0.3 : this.currentWeapon === 'dagger' ? 0.55 : 1,
      R: limp ? 0.3 : this.currentWeapon === 'bow' ? (drawing ? 0.8 : 0.35) : 1,
    };
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      this._grip[S] += (target[S] - this._grip[S]) * Math.min(1, dt * 12);
      const g = this._grip[S];
      for (const [k1, k2] of this.joints['fingers' + S]) {
        k1.rotation.z = -s * (0.15 + g * 1.15);
        k2.rotation.z = -s * (0.25 + g * 1.35);
      }
      const [t1, t2] = this.joints['thumb' + S];
      t1.rotation.z = -s * (0.15 + g * 0.65);
      t2.rotation.z = -s * g * 0.8;
    }

    this.root.updateMatrixWorld(true);
    this._updateDrops(dt);
    this.root.updateMatrixWorld(true);
    this._solveString();
  }

  dispose() {
    this.mixer.stopAllAction();
    const mats = new Set();
    this.root.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) mats.add(o.material);
    });
    Object.values(this.materials).forEach((m) => mats.add(m));
    mats.forEach((m) => {
      m.map?.dispose();
      m.bumpMap?.dispose();
      m.dispose();
    });
  }
}

export default GoblinArcher;
