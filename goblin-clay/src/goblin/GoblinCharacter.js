/**
 * GoblinCharacter — procedural "claymation" goblin with short sword.
 * Self-contained ES6 module: only depends on three. No external assets.
 *
 *   const goblin = new GoblinCharacter();
 *   scene.add(goblin.mesh);
 *   goblin.play('walk');
 *   goblin.playHitReaction('head');
 *   // per frame:
 *   goblin.update(clock.getDelta());
 *
 * Conventions: +Y up, +Z forward, goblin's LEFT = +X, RIGHT = -X. ~2 units tall.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const A = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const DEG = Math.PI / 180;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const lerp = THREE.MathUtils.lerp;

const L_UPPER_ARM = 0.31;
const L_FOREARM = 0.29;
const L_THIGH = 0.34;
const L_SHIN = 0.32;
const BLADE_TIP = 0.56;
const FPS = 30;

export const CLIP_NAMES = [
  'walk', 'attack_slash', 'parry', 'knockback', 'get_up',
  'hit_head', 'hit_chest', 'hit_abdomen', 'hit_arm_left', 'hit_arm_right',
  'hit_leg_left', 'hit_leg_right', 'death',
];
export const HIT_PARTS = ['head', 'chest', 'abdomen', 'arm_left', 'arm_right', 'leg_left', 'leg_right'];
const LOOPING = new Set(['idle', 'walk']);

/* ------------------------------------------------------------------ */
/*  Noise + geometry helpers                                           */
/* ------------------------------------------------------------------ */
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const h = (a, b, c) => hash(xi + a, yi + b, zi + c);
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v),
    w,
  ) * 2 - 1;
}

/** Recompute normals and weld them across duplicated seam vertices. */
function smoothNormals(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal;
  const map = new Map();
  const keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
    keys.push(k);
    if (!map.has(k)) map.set(k, V());
    map.get(k).add(V(n.getX(i), n.getY(i), n.getZ(i)));
  }
  map.forEach((v) => v.normalize());
  keys.forEach((k, i) => { const v = map.get(k); n.setXYZ(i, v.x, v.y, v.z); });
  return geo;
}

/** Hand-sculpted clay irregularity. */
function lumpy(geo, amp = 0.004, freq = 18) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(
      i,
      x + noise3(x * freq, y * freq, z * freq) * amp,
      y + noise3(x * freq + 31, y * freq, z * freq) * amp,
      z + noise3(x * freq, y * freq + 17, z * freq) * amp,
    );
  }
  return smoothNormals(geo);
}

const ball = (r, sx = 1, sy = 1, sz = 1, seg = 14) => {
  const g = new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7)));
  g.scale(sx, sy, sz);
  return g;
};

/** Muscular limb segment hanging down -Y from the origin. profile: [[t, radius], ...] */
function limb(length, profile, seg = 14) {
  const pts = [new THREE.Vector2(0.001, -length - profile[profile.length - 1][1] * 0.4)];
  for (let i = profile.length - 1; i >= 0; i--) {
    pts.push(new THREE.Vector2(profile[i][1], -profile[i][0] * length));
  }
  pts.push(new THREE.Vector2(0.001, profile[0][1] * 0.4));
  return lumpy(new THREE.LatheGeometry(pts, seg), 0.0045, 24);
}

/** Elliptical loft. rings (bottom -> top): [y, rx, rz, zOffset]. Angle 0 = front (+Z). */
function loft(rings, seg = 24, a0 = 0, a1 = Math.PI * 2, jag = 0) {
  const pos = [], uv = [], idx = [];
  rings.forEach(([y, rx, rz, z = 0], i) => {
    for (let j = 0; j <= seg; j++) {
      const a = a0 + (a1 - a0) * (j / seg);
      const dy = i === 0 && jag ? noise3(j * 0.9, y * 9, a0 * 3) * jag : 0;
      pos.push(Math.sin(a) * rx, y + dy, Math.cos(a) * rz + z);
      uv.push((j / seg) * 2, i / (rings.length - 1));
    }
  });
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + 1, c = b + seg + 1, d = a + seg + 1;
      idx.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return smoothNormals(g);
}

/**
 * Swept tube with variable radius. flat < 1 makes a ribbon (strap); normalFn(p)
 * supplies the surface normal the ribbon should lie against.
 */
function sweep(points, radius, { seg = 14, radial = 8, flat = 1, normalFn = null } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (Array.isArray(p) ? A(p) : p)));
  const frames = curve.computeFrenetFrames(seg, false);
  const rad = typeof radius === 'function'
    ? radius
    : Array.isArray(radius)
      ? (t) => {
        const f = t * (radius.length - 1), i = Math.min(radius.length - 2, Math.floor(f));
        return lerp(radius[i], radius[i + 1], f - i);
      }
      : () => radius;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const p = curve.getPointAt(t);
    const T = curve.getTangentAt(t);
    let N = frames.normals[i], B = frames.binormals[i];
    if (normalFn) {
      N = normalFn(p).clone();
      N.addScaledVector(T, -N.dot(T)).normalize();
      B = T.clone().cross(N);
    }
    const r = rad(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const q = p.clone()
        .addScaledVector(N, Math.cos(a) * r * flat)
        .addScaledVector(B, Math.sin(a) * r);
      pos.push(q.x, q.y, q.z);
      uv.push(j / radial, t * 3);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * row + j, b = a + 1, c = b + row, d = a + row;
      idx.push(a, b, c, a, c, d);
    }
  }
  // end caps
  [[0, 0], [seg, 1]].forEach(([i, t]) => {
    const c = curve.getPointAt(t);
    const ci = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    uv.push(0.5, 0.5);
    for (let j = 0; j < radial; j++) {
      const a = i * row + j;
      if (t === 0) idx.push(ci, a + 1, a); else idx.push(ci, a, a + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return smoothNormals(g);
}

/** Mirror across X and keep faces outward. */
function mirrorX(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.scale(-1, 1, 1);
  Object.values(g.attributes).forEach((attr) => {
    const { array, itemSize } = attr;
    for (let v = 0; v < attr.count; v += 3) {
      for (let k = 0; k < itemSize; k++) {
        const a = (v + 1) * itemSize + k, b = (v + 2) * itemSize + k;
        const tmp = array[a]; array[a] = array[b]; array[b] = tmp;
      }
    }
  });
  return smoothNormals(g);
}

function extrude(pts, depth, bevel = 0.008) {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

/* ------------------------------------------------------------------ */
/*  Procedural textures + materials                                    */
/* ------------------------------------------------------------------ */
function canvasTexture(size, paint, srgb = false) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Deterministic PRNG so every goblin instance looks the same. */
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function createTextures() {
  const fingerprint = canvasTexture(256, (ctx, s) => {
    const r = rng(7);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);
    for (let k = 0; k < 26; k++) {
      const x = r() * s, y = r() * s, rot = r() * Math.PI;
      for (let i = 1; i < 9; i++) {
        ctx.strokeStyle = i % 2 ? 'rgba(160,160,160,0.28)' : 'rgba(96,96,96,0.28)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(x, y, i * 3.2, i * 2.2, rot, 0, Math.PI * (0.8 + r()));
        ctx.stroke();
      }
    }
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = r() > 0.5 ? 'rgba(175,175,175,0.35)' : 'rgba(80,80,80,0.35)';
      ctx.beginPath();
      ctx.arc(r() * s, r() * s, r() * 1.8, 0, 7);
      ctx.fill();
    }
  });
  const rust = canvasTexture(256, (ctx, s) => {
    const r = rng(91);
    ctx.fillStyle = '#b9bab8';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      const x = r() * s, y = r() * s, rad = 3 + r() * r() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const col = r() > 0.45 ? '138,72,36' : r() > 0.5 ? '90,70,55' : '225,225,220';
      g.addColorStop(0, `rgba(${col},0.55)`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }, true);
  return { fingerprint, rust };
}

const SHADER_NOISE = /* glsl */`
  float gbHash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
  float gbNoise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(gbHash(i), gbHash(i+vec3(1,0,0)), f.x), mix(gbHash(i+vec3(0,1,0)), gbHash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(gbHash(i+vec3(0,0,1)), gbHash(i+vec3(1,0,1)), f.x), mix(gbHash(i+vec3(0,1,1)), gbHash(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
`;

/**
 * Clay material: MeshStandardMaterial patched with object-space mottling,
 * cavity/underside occlusion and a cheap wrap-style subsurface term.
 */
function clayMaterial(tex, color, { mottle = 0.14, tint = color, sss = null, rough = 0.82, metal = 0, bump = 0.9, map = null, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: metal, bumpMap: tex.fingerprint, bumpScale: bump, map, side,
  });
  const uniforms = {
    uTint: { value: new THREE.Color(tint) },
    uMottle: { value: mottle },
    uSSS: { value: new THREE.Color(sss ?? 0x000000) },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGbPos; varying vec3 vGbNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGbPos = position; vGbNrm = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGbPos; varying vec3 vGbNrm;
        uniform vec3 uTint; uniform vec3 uSSS; uniform float uMottle;
        ${SHADER_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gbA = gbNoise(vGbPos * 13.0);
        float gbB = gbNoise(vGbPos * 47.0 + 9.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint, smoothstep(0.42, 0.78, gbA));
        diffuseColor.rgb *= 1.0 + (gbB - 0.5) * uMottle * 2.0;
        diffuseColor.rgb *= mix(0.74, 1.0, smoothstep(-0.95, 0.35, vGbNrm.y));`)
      .replace('#include <opaque_fragment>', `
        float gbFres = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
        outgoingLight += uSSS * (0.18 + gbFres * 0.9) * diffuseColor.rgb;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'goblin-clay';
  return m;
}

function createMaterials() {
  const tex = createTextures();
  const c = (color, o) => clayMaterial(tex, color, o);
  return {
    textures: tex,
    skin: c(0x5a8a59, { tint: 0x577c4a, sss: 0x4a4a28, rough: 0.74, mottle: 0.09 }),
    skinDark: c(0x436a45, { tint: 0x4a6038, sss: 0x403820 }),
    earInner: c(0x687c4e, { tint: 0x7a7250, sss: 0x6a4428 }),
    lip: c(0x3d5c32, { tint: 0x55482c }),
    leather: c(0x674538, { tint: 0x573a30, rough: 0.78, side: THREE.DoubleSide }),
    strap: c(0x8a5841, { tint: 0x784a36, rough: 0.68 }),
    tan: c(0xa9763f, { tint: 0x8f5f32, side: THREE.DoubleSide }),
    weave: c(0xc29a62, { tint: 0xa57c48 }),
    wrap: c(0xcdb298, { tint: 0xaf927a, mottle: 0.1 }),
    hair: c(0xbdb6ab, { tint: 0xa39a8e }),
    armor: c(0x928a7f, { tint: 0x80786d, rough: 0.6, metal: 0.18, side: THREE.DoubleSide }),
    iron: c(0x9a9994, { tint: 0x77706a, map: tex.rust, rough: 0.45, metal: 0.5, bump: 1.4 }),
    bone: c(0xd8cbb0, { tint: 0xb9a888 }),
    claw: c(0x6d6a48, { tint: 0x4c4630, rough: 0.55 }),
    eye: c(0xddd3b4, { rough: 0.25, mottle: 0.02, bump: 0 }),
    iris: c(0x8a5a16, { rough: 0.2, bump: 0 }),
    dark: c(0x17100c, { rough: 0.4, bump: 0 }),
  };
}

/* ------------------------------------------------------------------ */
/*  Animation data                                                     */
/* ------------------------------------------------------------------ */
// Euler triples are degrees (order YXZ). hR/hL: wrist targets in CHEST space.
// eR/eL: elbow pole. bR: blade direction (chest space). fL/fR: ankle targets in ROOT space.
const IDLE = {
  p: [0, 0.715, 0], pr: [5, 0, 0], sp: [9, 0, 0], ch: [10, 0, 0], nk: [-4, 0, 0], hd: [-14, 0, 0],
  jaw: [0], ears: [0, 0], shL: [0, 0, 0], shR: [0, 0, 0],
  hR: [-0.45, -0.25, 0.17], eR: [-0.6, 0, -1], bR: [-0.32, -0.66, 0.68], bU: [0, 0, 0],
  hL: [0.45, -0.26, 0.16], eL: [0.6, 0, -1], wL: [-8, 0, 0],
  fL: [0.19, 0.095, 0.05], fLr: [0, 15], fR: [-0.19, 0.095, -0.02], fRr: [0, -15],
  kL: [0.18], kR: [-0.18],
};

const EASE = {
  linear: (t) => t,
  in: (t) => t * t * (0.4 + 0.6 * t),
  out: (t) => 1 - Math.pow(1 - t, 3),
  io: (t) => t * t * t * (t * (t * 6 - 15) + 10),
};

const K = (t, pose = {}, ease = 'io') => ({ t, pose: { ...IDLE, ...pose }, ease });

function samplePose(keys, time) {
  let i = 0;
  while (i < keys.length - 2 && time > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1];
  const u = EASE[b.ease](clamp01((time - a.t) / (b.t - a.t)));
  const out = {};
  for (const k in IDLE) out[k] = a.pose[k].map((v, n) => lerp(v, b.pose[k][n], u));
  return out;
}

function walkPose(phase) {
  const w = phase * Math.PI * 2;
  const c = Math.cos(w), s = Math.sin(w);
  const foot = (q, side) => {
    const STANCE = 0.62;
    if (q < STANCE) {
      return { pos: [side * 0.17, 0.095, lerp(0.27, -0.25, q / STANCE)], rot: [0, side * 10] };
    }
    const u = (q - STANCE) / (1 - STANCE);
    const lift = Math.sin(u * Math.PI);
    return {
      pos: [side * (0.17 + 0.03 * lift), 0.095 + 0.14 * lift, lerp(-0.25, 0.27, EASE.io(u))],
      rot: [Math.sin(u * Math.PI * 2) * 28, side * 10],
    };
  };
  const l = foot(phase, 1), r = foot((phase + 0.5) % 1, -1);
  return {
    ...IDLE,
    p: [0.035 * s, 0.655 - 0.028 * Math.cos(w * 2), 0],
    pr: [10, -8 * c, 3 * s], sp: [17, 4 * c, 0], ch: [14, 9 * c, -3 * s],
    nk: [-8, -2 * c, 0], hd: [-25 + 3 * Math.cos(w * 2), -3 * c + 7 * s, 0],
    ears: [5 * Math.cos(w * 2 - 0.9), 5 * Math.cos(w * 2 - 0.9)],
    hR: [-0.45, -0.17 + 0.03 * c, 0.24 + 0.17 * c], bR: [-0.3, -0.45 + 0.15 * c, 0.85],
    hL: [0.45, -0.17 - 0.03 * c, 0.26 - 0.22 * c],
    fL: l.pos, fLr: l.rot, fR: r.pos, fRr: r.rot,
  };
}

function idlePose(phase) {
  const w = phase * Math.PI * 2;
  const b = Math.sin(w), twitch = Math.pow(Math.max(0, Math.sin(w * 2)), 12);
  return {
    ...IDLE,
    p: [0.012 * Math.sin(w), 0.715 - 0.006 * (1 - Math.cos(w * 2)), 0],
    ch: [10 + 2.2 * Math.sin(w * 2), 0, 0],
    hd: [-14 - 1.5 * Math.sin(w * 2), 9 * b, 0],
    ears: [twitch * 10, twitch * 4],
    hR: [-0.45, -0.25 + 0.008 * Math.sin(w * 2), 0.17],
    hL: [0.45, -0.26 + 0.008 * Math.sin(w * 2), 0.16],
  };
}

/* Shared poses */
const DOWN_BACK = {
  p: [0, 0.17, -1.45], pr: [-83, 0, 0], sp: [-2, 0, 0], ch: [0, 0, 0], nk: [8, 0, 0], hd: [24, 28, 0],
  jaw: [16], ears: [-14, -6], hR: [-0.56, 0.08, -0.1], eR: [-1, -0.2, 0], bR: [-0.7, 0.65, 0.05],
  hL: [0.54, 0.02, -0.1], eL: [1, -0.2, 0], wL: [0, 0, 30],
  fL: [0.25, 0.095, -0.9], fLr: [-12, 25], fR: [-0.27, 0.11, -1.02], fRr: [-30, -30], kL: [0.7], kR: [-0.5],
};

function clipDefinitions() {
  return {
    idle: { duration: 3.2, fn: idlePose },
    walk: { duration: 1.15, fn: walkPose },

    attack_slash: {
      keys: [
        K(0),
        K(0.34, { p: [-0.03, 0.67, -0.1], pr: [4, -24, 0], sp: [8, -12, 0], ch: [2, -28, 0], hd: [-10, 44, 0], jaw: [10], ears: [-10, -10], hR: [-0.5, 0.45, -0.1], eR: [-1, -0.4, -0.3], bR: [-0.25, 0.7, -0.68], hL: [0.25, 0.02, 0.44], eL: [1, -0.3, -0.3], fR: [-0.21, 0.095, -0.2], fL: [0.19, 0.095, 0.1] }),
        K(0.47, { p: [-0.04, 0.66, -0.12], pr: [4, -28, 0], sp: [8, -14, 0], ch: [0, -32, 0], hd: [-10, 50, 0], jaw: [16], ears: [-14, -14], hR: [-0.49, 0.52, -0.14], eR: [-1, -0.4, -0.3], bR: [-0.15, 0.6, -0.8], hL: [0.24, 0.04, 0.46], eL: [1, -0.3, -0.3], fR: [-0.21, 0.095, -0.2], fL: [0.2, 0.19, 0.24] }),
        K(0.57, { p: [-0.01, 0.62, 0.18], pr: [10, -4, 0], sp: [14, 0, 0], ch: [16, 2, 0], hd: [-24, 0, 0], jaw: [28], ears: [-18, -18], hR: [-0.38, 0.22, 0.52], eR: [-1, -0.4, 0], bR: [-0.45, 0.12, 0.88], hL: [0.46, 0.08, 0.05], fR: [-0.21, 0.1, -0.22], fL: [0.21, 0.095, 0.45] }, 'in'),
        K(0.68, { p: [0.03, 0.59, 0.25], pr: [12, 22, 0], sp: [16, 12, 0], ch: [20, 30, -6], hd: [-22, -52, 0], jaw: [20], ears: [8, 8], hR: [0.12, -0.08, 0.44], eR: [-0.6, -0.8, 0], bR: [0.95, -0.25, 0.15], hL: [0.5, 0.05, -0.22], fR: [-0.21, 0.11, -0.2], fRr: [22, -15], fL: [0.21, 0.095, 0.45] }, 'linear'),
        K(0.88, { p: [0.03, 0.6, 0.22], pr: [12, 26, 0], sp: [16, 14, 0], ch: [22, 34, -6], hd: [-22, -58, 0], jaw: [8], hR: [0.18, -0.18, 0.34], eR: [-0.6, -0.8, 0], bR: [0.8, -0.35, -0.45], hL: [0.5, 0.02, -0.2], fR: [-0.21, 0.11, -0.2], fRr: [18, -15], fL: [0.21, 0.095, 0.45] }, 'out'),
        K(1.1, { p: [0, 0.69, 0.1], ch: [12, 8, 0], hR: [-0.3, -0.12, 0.42], bR: [0.1, -0.4, 0.9], fL: [0.2, 0.17, 0.24] }),
        K(1.35),
      ],
    },

    parry: {
      keys: [
        K(0),
        K(0.16, { p: [-0.02, 0.66, -0.13], pr: [-4, 10, 0], sp: [2, 6, 0], ch: [-2, 10, 0], nk: [4, 0, 0], hd: [-6, -18, 0], ears: [-18, -18], hR: [-0.3, 0.29, 0.45], eR: [-1, -0.6, 0], bR: [0.88, 0.46, 0.08], bU: [-0.45, 0.9, 0], hL: [0.24, 0.1, 0.4], eL: [1, -0.6, 0], fR: [-0.22, 0.095, -0.32], fRr: [0, -35], fL: [0.18, 0.095, 0.1], kR: [-0.45] }, 'out'),
        K(0.27, { p: [-0.03, 0.62, -0.2], pr: [-10, 12, 0], sp: [-2, 6, 0], ch: [-8, 12, 0], nk: [6, 0, 0], hd: [-2, -18, 4], jaw: [14], ears: [-24, -24], hR: [-0.3, 0.32, 0.39], eR: [-1, -0.6, 0], bR: [0.86, 0.5, -0.05], bU: [-0.45, 0.9, 0], hL: [0.24, 0.13, 0.32], eL: [1, -0.6, 0], fR: [-0.22, 0.095, -0.32], fRr: [0, -35], fL: [0.18, 0.095, 0.1], kR: [-0.5] }, 'out'),
        K(0.62, { p: [-0.02, 0.65, -0.14], pr: [-4, 10, 0], sp: [2, 6, 0], ch: [-2, 10, 0], hd: [-6, -18, 0], ears: [-12, -12], hR: [-0.3, 0.29, 0.44], eR: [-1, -0.6, 0], bR: [0.88, 0.46, 0.08], bU: [-0.45, 0.9, 0], hL: [0.24, 0.1, 0.39], eL: [1, -0.6, 0], fR: [-0.22, 0.095, -0.32], fRr: [0, -35], fL: [0.18, 0.095, 0.1], kR: [-0.45] }),
        K(1.0),
      ],
    },

    knockback: {
      keys: [
        K(0),
        K(0.11, { p: [0, 0.73, -0.22], pr: [-14, 0, 0], sp: [-14, 0, 0], ch: [-20, 0, 0], hd: [14, 0, 0], nk: [10, 0, 0], jaw: [30], ears: [22, 22], hR: [-0.52, 0.2, 0.42], hL: [0.52, 0.24, 0.4], bR: [-0.5, 0.3, 0.8], fL: [0.2, 0.15, 0.12], fLr: [-20, 15] }, 'out'),
        K(0.34, { p: [0, 0.62, -0.72], pr: [-38, 0, 0], sp: [-8, 0, 0], ch: [-10, 0, 0], hd: [2, -10, 0], jaw: [32], ears: [28, 28], hR: [-0.68, 0.56, 0.1], eR: [-1, -0.5, 0], hL: [0.66, 0.2, 0.3], eL: [1, -0.5, 0], bR: [-0.7, 0.7, 0], fL: [0.23, 0.32, -0.25], fLr: [-40, 20], fR: [-0.2, 0.2, -0.45], fRr: [-25, -15] }, 'linear'),
        K(0.58, { ...DOWN_BACK, p: [0, 0.17, -1.14], pr: [-78, 0, 0], hd: [30, 0, 0], jaw: [24], ears: [-28, -28], hR: [-0.62, 0.42, 0.05], hL: [0.6, 0.36, 0.1], fL: [0.24, 0.34, -0.62], fLr: [-55, 20], fR: [-0.22, 0.24, -0.72], fRr: [-45, -20] }, 'in'),
        K(0.74, { ...DOWN_BACK, p: [0, 0.25, -1.3], pr: [-77, 0, 0], hd: [6, 10, 0], fL: [0.25, 0.22, -0.74], fR: [-0.25, 0.2, -0.86] }, 'out'),
        K(1.02, { ...DOWN_BACK, p: [0, 0.17, -1.44], hd: [32, 20, 0] }, 'in'),
        K(1.5, DOWN_BACK, 'out'),
      ],
    },

    get_up: {
      keys: [
        K(0, DOWN_BACK),
        K(0.45, { p: [0, 0.21, -1.36], pr: [-40, 0, 0], sp: [14, 0, 0], ch: [22, 8, 0], hd: [0, 30, 10], jaw: [10], ears: [-10, -4], hR: [-0.46, -0.16, -0.16], bR: [-0.6, -0.1, 0.8], hL: [0.36, -0.22, -0.28], fL: [0.24, 0.095, -0.88], fLr: [0, 20], fR: [-0.27, 0.095, -0.98], fRr: [0, -25], kL: [0.5], kR: [-0.5] }),
        K(0.6, { p: [0, 0.21, -1.35], pr: [-36, 0, 0], sp: [16, 0, 0], ch: [22, 0, 0], hd: [-6, -28, -8], hR: [-0.46, -0.16, -0.16], bR: [-0.6, -0.1, 0.8], hL: [0.36, -0.22, -0.28], fL: [0.24, 0.095, -0.88], fR: [-0.27, 0.095, -0.98], kL: [0.5], kR: [-0.5] }),
        K(1.05, { p: [0.02, 0.36, -0.98], pr: [24, 0, 0], sp: [22, 0, 0], ch: [18, 0, 0], hd: [-42, 0, 0], hR: [-0.4, -0.22, 0.34], bR: [-0.5, -0.1, 0.85], hL: [0.3, -0.34, 0.32], fL: [0.22, 0.095, -0.72], fR: [-0.24, 0.11, -1.18], fRr: [40, -20] }),
        K(1.35, { p: [0.11, 0.57, -0.72], pr: [14, 12, 9], sp: [16, 0, 4], ch: [14, -12, 8], hd: [-20, 16, -12], hR: [-0.58, 0.0, 0.25], hL: [0.56, 0.06, 0.2], fL: [0.3, 0.2, -0.5], fR: [-0.22, 0.095, -0.95] }),
        K(1.62, { p: [-0.1, 0.63, -0.45], pr: [8, -10, -8], sp: [14, 0, -4], ch: [14, 10, -6], hd: [-18, -12, 10], hR: [-0.52, -0.12, 0.28], hL: [0.55, -0.05, 0.1], fL: [0.22, 0.095, -0.3], fR: [-0.26, 0.21, -0.6], fRr: [20, -20] }),
        K(1.9, { p: [0.03, 0.68, -0.2], sp: [12, 0, 0], fL: [0.2, 0.095, -0.22], fR: [-0.2, 0.095, -0.2] }),
        K(2.15, { p: [-0.02, 0.705, -0.06], fL: [0.2, 0.18, -0.08], fR: [-0.19, 0.095, -0.08] }),
        K(2.4),
      ],
    },

    hit_head: {
      keys: [
        K(0),
        K(0.08, { p: [0, 0.71, -0.06], ch: [0, 10, 4], nk: [-22, 8, 8], hd: [-40, 30, 20], jaw: [24], ears: [26, -16] }, 'out'),
        K(0.24, { p: [0, 0.7, -0.07], ch: [4, 7, 2], nk: [-10, 4, 4], hd: [-26, 20, 14], jaw: [12], ears: [-14, 14], hL: [0.48, -0.16, 0.2] }, 'out'),
        K(0.42, { nk: [2, -2, 0], hd: [-4, -8, -5], ears: [8, -5] }),
        K(0.68),
      ],
    },

    hit_chest: {
      keys: [
        K(0),
        K(0.09, { p: [0, 0.69, -0.13], pr: [-2, 0, 0], sp: [-4, 0, 0], ch: [-24, 0, 0], nk: [12, 0, 0], hd: [2, 0, 0], jaw: [22], ears: [20, 20], shL: [0, -30, 10], shR: [0, 30, -10], hR: [-0.36, -0.06, 0.45], hL: [0.36, -0.06, 0.45], fR: [-0.2, 0.095, -0.1] }, 'out'),
        K(0.26, { p: [0, 0.68, -0.14], sp: [3, 0, 0], ch: [-14, 0, 0], nk: [8, 0, 0], hd: [-4, 0, 0], jaw: [10], shL: [0, -18, 6], shR: [0, 18, -6], hR: [-0.4, -0.14, 0.36], hL: [0.4, -0.14, 0.36], fR: [-0.2, 0.095, -0.16] }),
        K(0.72),
      ],
    },

    hit_abdomen: {
      keys: [
        K(0),
        K(0.11, { p: [0, 0.62, -0.13], pr: [14, 0, 0], sp: [38, 0, 0], ch: [28, 0, 0], nk: [6, 0, 0], hd: [-22, 0, 0], jaw: [28], ears: [-22, -22], hR: [-0.3, -0.18, 0.36], eR: [-1, 0, -0.5], bR: [-0.4, -0.5, 0.75], hL: [0.14, -0.14, 0.3], eL: [1, 0, -0.5], kL: [-0.35], kR: [0.35] }, 'out'),
        K(0.36, { p: [0, 0.57, -0.11], pr: [16, 0, 0], sp: [34, 4, 0], ch: [26, 4, 0], hd: [-14, 8, 6], jaw: [16], ears: [-16, -16], hR: [-0.3, -0.2, 0.34], eR: [-1, 0, -0.5], bR: [-0.4, -0.55, 0.72], hL: [0.14, -0.16, 0.29], eL: [1, 0, -0.5], kL: [-0.5], kR: [0.5] }),
        K(0.95),
      ],
    },

    hit_arm_left: {
      keys: [
        K(0),
        K(0.08, { p: [-0.03, 0.705, -0.04], pr: [4, 10, 0], ch: [6, 28, -4], hd: [-12, -8, -6], jaw: [18], ears: [-14, 8], shL: [0, 26, 30], hL: [0.5, -0.02, -0.34], eL: [0.6, 0.5, -1], wL: [-40, 0, 20] }, 'out'),
        K(0.24, { pr: [5, 7, 0], ch: [9, 20, -3], hd: [-12, 12, 6], jaw: [8], shL: [0, 18, 22], hL: [0.5, -0.08, -0.22], wL: [-25, 0, 10] }),
        K(0.68),
      ],
    },

    hit_arm_right: {
      keys: [
        K(0),
        K(0.08, { p: [0.03, 0.695, -0.03], pr: [6, -12, 0], sp: [11, -6, -3], ch: [15, -28, -10], hd: [-12, 24, 6], jaw: [16], ears: [8, -14], shR: [0, -14, 22], hR: [-0.38, -0.34, -0.06], bR: [0.05, -0.96, 0.25] }, 'out'),
        K(0.28, { pr: [5, -8, 0], ch: [17, -20, -8], hd: [-6, 4, 4], shR: [0, -8, 16], hR: [-0.38, -0.36, 0.04], bR: [0.05, -0.98, 0.18] }),
        K(0.75),
      ],
    },

    hit_leg_left: {
      keys: [
        K(0),
        K(0.1, { p: [-0.09, 0.61, 0], pr: [9, 0, -11], sp: [12, 0, 4], ch: [13, 0, 11], hd: [-14, 0, -6], jaw: [20], ears: [-16, -16], hL: [0.57, -0.06, 0.18], hR: [-0.55, -0.12, 0.22], fL: [0.15, 0.095, 0.03], fLr: [0, -14], kL: [-1.6] }, 'out'),
        K(0.32, { p: [-0.12, 0.6, 0], pr: [8, 0, -9], sp: [12, 0, 3], ch: [13, 0, 8], hd: [-14, 0, -4], jaw: [10], hL: [0.53, -0.14, 0.18], hR: [-0.52, -0.18, 0.2], fL: [0.16, 0.13, 0.03], fLr: [12, -6], kL: [-1.2] }),
        K(0.85),
      ],
    },

    hit_leg_right: {
      keys: [
        K(0),
        K(0.1, { p: [0.08, 0.61, 0], pr: [9, 0, 10], sp: [12, 0, -4], ch: [13, 0, -10], hd: [-14, 0, 6], jaw: [20], ears: [-16, -16], hL: [0.55, -0.1, 0.2], hR: [-0.55, -0.1, 0.18], fR: [-0.15, 0.095, -0.03], fRr: [0, 14], kR: [1.6] }, 'out'),
        K(0.28, { p: [0.11, 0.76, -0.03], pr: [4, 0, 4], ch: [8, 0, -8], hL: [0.57, 0.0, 0.18], hR: [-0.54, -0.04, 0.18], fL: [0.17, 0.15, 0.03], fR: [-0.2, 0.3, -0.12], fRr: [30, -10], kR: [0.4] }, 'out'),
        K(0.46, { p: [0.08, 0.64, -0.04], fL: [0.17, 0.095, 0], fR: [-0.2, 0.23, -0.12], fRr: [22, -12] }, 'in'),
        K(0.66, { p: [0.01, 0.67, -0.02], fR: [-0.19, 0.095, -0.05] }),
        K(0.95),
      ],
    },

    death: {
      dropAt: 0.82,
      keys: [
        K(0),
        K(0.16, { p: [0, 0.72, -0.12], pr: [-6, 0, 0], sp: [-8, 0, 0], ch: [-22, 8, 0], hd: [-34, 18, 10], jaw: [34], ears: [24, 24], hR: [-0.55, 0.16, 0.25], hL: [0.55, 0.2, 0.2], bR: [-0.6, 0.2, 0.75] }, 'out'),
        K(0.55, { p: [0.11, 0.66, -0.08], pr: [6, 16, 11], sp: [15, 0, 5], ch: [22, -12, 10], hd: [12, -22, 18], jaw: [20], ears: [-8, -8], hR: [-0.4, -0.16, 0.34], hL: [0.14, 0.02, 0.32], eL: [1, -0.2, -0.3], fL: [0.29, 0.095, -0.1] }),
        K(0.82, { p: [-0.09, 0.65, 0.02], pr: [4, -10, -8], sp: [10, 0, -4], ch: [-4, 14, -8], hd: [-18, 14, -14], jaw: [28], hR: [-0.58, -0.02, 0.28], bR: [-0.8, -0.2, 0.55], hL: [0.5, -0.04, 0.24], fL: [0.29, 0.095, -0.1], fR: [-0.22, 0.16, -0.12] }),
        K(1.4, { p: [0, 0.37, -0.02], pr: [4, 0, 0], sp: [18, 0, 0], ch: [16, 0, 0], nk: [8, 0, 0], hd: [20, 0, 6], jaw: [20], ears: [-22, -22], hR: [-0.42, -0.36, 0.12], hL: [0.42, -0.36, 0.12], fL: [0.21, 0.095, -0.36], fLr: [68, 10], fR: [-0.21, 0.095, -0.36], fRr: [68, -10], kL: [0.25], kR: [-0.25] }, 'in'),
        K(1.8, { p: [0, 0.41, 0.0], pr: [1, 0, -3], sp: [3, 0, -2], ch: [-6, 0, -3], nk: [-6, 0, 0], hd: [-14, 8, 8], jaw: [26], ears: [-24, -24], hR: [-0.44, -0.3, 0.02], hL: [0.44, -0.3, 0.02], fL: [0.21, 0.095, -0.36], fLr: [68, 10], fR: [-0.21, 0.095, -0.36], fRr: [68, -10] }),
        K(2.36, { p: [0, 0.17, 0.3], pr: [86, 0, 0], sp: [4, 0, 0], ch: [0, 0, 0], nk: [-12, 0, 0], hd: [-16, 62, 0], jaw: [14], ears: [10, 10], hR: [-0.52, 0.18, -0.02], eR: [-1, -0.4, 0], hL: [0.44, 0.54, 0.02], eL: [1, -0.4, 0], fL: [0.22, 0.09, -0.3], fLr: [82, 18], fR: [-0.23, 0.09, -0.32], fRr: [82, -18], kL: [0.5], kR: [-0.5] }, 'in'),
        K(2.52, { p: [0, 0.21, 0.31], pr: [82, 0, 0], sp: [0, 0, 0], ch: [-3, 0, 0], nk: [-18, 0, 0], hd: [-22, 66, 0], jaw: [20], ears: [-18, -18], hR: [-0.52, 0.18, -0.02], eR: [-1, -0.4, 0], hL: [0.44, 0.54, 0.02], eL: [1, -0.4, 0], fL: [0.22, 0.09, -0.3], fLr: [82, 18], fR: [-0.23, 0.09, -0.32], fRr: [82, -18], kL: [0.5], kR: [-0.5] }, 'out'),
        K(2.75, { p: [0, 0.17, 0.32], pr: [87, 0, 0], sp: [2, 0, 0], ch: [0, 0, 0], nk: [-10, 0, 0], hd: [-14, 70, 0], jaw: [12], ears: [-14, -14], hR: [-0.54, 0.16, -0.02], eR: [-1, -0.4, 0], hL: [0.46, 0.54, 0.02], eL: [1, -0.4, 0], fL: [0.22, 0.09, -0.3], fLr: [82, 18], fR: [-0.23, 0.09, -0.32], fRr: [82, -18], kL: [0.5], kR: [-0.5] }, 'in'),
        K(3.2, { p: [0, 0.165, 0.32], pr: [87, 0, 0], sp: [2, 0, 0], ch: [0, 0, 0], nk: [-10, 0, 0], hd: [-14, 70, 0], jaw: [12], ears: [-18, -18], hR: [-0.54, 0.16, -0.02], eR: [-1, -0.4, 0], hL: [0.46, 0.54, 0.02], eL: [1, -0.4, 0], fL: [0.22, 0.09, -0.3], fLr: [82, 18], fR: [-0.23, 0.09, -0.32], fRr: [82, -18], kL: [0.5], kR: [-0.5] }),
      ],
    },
  };
}

/* ------------------------------------------------------------------ */
/*  Character                                                          */
/* ------------------------------------------------------------------ */
export class GoblinCharacter {
  constructor({ autoRecover = false } = {}) {
    this.root = new THREE.Group();
    this.root.name = 'GoblinRoot';
    this.mesh = this.root;
    this.mixer = null;
    this.actions = {};
    this.currentAction = null;
    this.currentName = null;
    this.bones = {};
    this.clips = {};
    this.autoRecover = autoRecover;
    this.onStateChange = null;
    this._base = 'idle';
    this._recoverTimer = -1;

    this._buildMesh();
    this._buildAnimations();
    this.play('idle', 0);
  }

  /* ---------------- public API ---------------- */

  /**
   * Crossfade to a clip. `loop` defaults to the clip's natural mode (true for idle/walk).
   * Non-looping combat clips return to the last locomotion state; knockback/death hold.
   */
  play(name, crossfadeDuration = 0.2, loop = LOOPING.has(name)) {
    const next = this.actions[name];
    if (!next) {
      console.warn(`GoblinCharacter: unknown clip "${name}"`);
      return null;
    }
    const prev = this.currentAction;
    if (prev === next && loop && next.loop === THREE.LoopRepeat) return next;

    if (LOOPING.has(name)) this._base = name;
    this._recoverTimer = -1;

    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = true;
    next.setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (prev && prev !== next && crossfadeDuration > 0) prev.crossFadeTo(next, crossfadeDuration, false);
    else if (prev && prev !== next) prev.stop();

    this.currentAction = next;
    this.currentName = name;
    this.onStateChange?.(name);
    return next;
  }

  /** One-shot directional hit reaction, then blends back. Ignored while down or dead. */
  playHitReaction(bodyPart) {
    const part = String(bodyPart).replace(/^hit_/, '');
    if (!HIT_PARTS.includes(part)) {
      console.warn(`GoblinCharacter: unknown body part "${bodyPart}"`);
      return false;
    }
    if (this.isDown) return false;
    this.play(`hit_${part}`, 0.07, false);
    return true;
  }

  get isDown() {
    return this.currentName === 'death' || this.currentName === 'knockback';
  }

  update(delta) {
    this.mixer.update(delta);
    if (this._recoverTimer > 0) {
      this._recoverTimer -= delta;
      if (this._recoverTimer <= 0) this.play('get_up', 0.15, false);
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    const mats = new Set();
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) mats.add(o.material);
    });
    mats.forEach((m) => m.dispose());
    Object.values(this.materials.textures).forEach((t) => t.dispose());
  }

  /* ---------------- rig + mesh ---------------- */

  _bone(name, parent, x = 0, y = 0, z = 0) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    this.bones[name] = b;
    return b;
  }

  _add(parent, geo, mat, pos, rot, scale) {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    parent.add(m);
    return m;
  }

  _buildMesh() {
    this.materials = createMaterials();

    const pelvis = this._bone('pelvis', this.root, 0, 0.715, 0);
    const spine = this._bone('spine', pelvis, 0, 0.09, 0);
    const chest = this._bone('chest', spine, 0, 0.21, 0);
    const neck = this._bone('neck', chest, 0, 0.33, 0.035);
    const head = this._bone('head', neck, 0, 0.11, 0.015);
    this._bone('jaw', head, 0, 0.1, 0.02);
    this._bone('earL', head, 0.155, 0.15, -0.02);
    this._bone('earR', head, -0.155, 0.15, -0.02);

    for (const [S, x] of [['L', 1], ['R', -1]]) {
      const sh = this._bone(`shoulder${S}`, chest, 0.17 * x, 0.25, 0);
      const ua = this._bone(`upperArm${S}`, sh, 0.135 * x, 0, 0);
      const fa = this._bone(`forearm${S}`, ua, 0, -L_UPPER_ARM, 0);
      this._bone(`hand${S}`, fa, 0, -L_FOREARM, 0);
      const th = this._bone(`thigh${S}`, pelvis, 0.115 * x, -0.035, 0);
      const sn = this._bone(`shin${S}`, th, 0, -L_THIGH, 0);
      this._bone(`foot${S}`, sn, 0, -L_SHIN, 0);
    }
    this._bone('weapon', this.bones.handR, 0.04, -0.078, 0);

    this._buildTorso();
    this._buildHead();
    this._buildArms();
    this._buildLegs();
    this._buildSword();
    this._mergeAndTag();
  }

  _buildTorso() {
    const { materials: M, bones: B } = this;
    const add = this._add.bind(this);

    // --- chest (hunched back bulges rearward)
    const chestRings = [
      [-0.07, 0.158, 0.125, 0], [0.04, 0.18, 0.142, -0.004], [0.14, 0.222, 0.168, -0.022],
      [0.23, 0.236, 0.172, -0.035], [0.3, 0.2, 0.14, -0.028], [0.345, 0.125, 0.1, 0.004], [0.37, 0.055, 0.05, 0.025],
    ];
    add(B.chest, lumpy(loft(chestRings, 28), 0.006, 14), M.leather);
    add(B.chest, ball(0.12, 1.25, 0.8, 0.85), M.leather, [0, 0.21, -0.11]); // hump

    const ringAt = (y) => {
      let i = 0;
      while (i < chestRings.length - 2 && y > chestRings[i + 1][0]) i++;
      const a = chestRings[i], b = chestRings[i + 1];
      const u = clamp01((y - a[0]) / (b[0] - a[0]));
      return [lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)];
    };
    const surf = (y, a, off = 0.012) => {
      const [rx, rz, z] = ringAt(y);
      return V(Math.sin(a) * (rx + off), y, Math.cos(a) * (rz + off) + z);
    };
    const outward = (p) => V(p.x, 0, p.z).normalize();

    // neckline undershirt
    add(B.chest, sweep([surf(0.325, -0.55), surf(0.27, -0.12), surf(0.23, 0.02, 0.014), surf(0.27, 0.16), surf(0.325, 0.55)], 0.02, { flat: 0.35, normalFn: outward }), M.tan);
    add(B.chest, extrude([[-0.055, 0.31], [0.06, 0.31], [0.005, 0.235]], 0.008, 0.004), M.tan, [0, 0.005, 0.143], [-0.2, 0, 0]);

    // diagonal baldric: left shoulder -> right hip, front and back
    for (const back of [false, true]) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        const a = back ? lerp(Math.PI - 0.8, Math.PI + 1.35, u) : lerp(0.82, -1.35, u);
        pts.push(surf(lerp(0.305, -0.055, u), a, 0.022));
      }
      add(B.chest, sweep(pts, 0.036, { seg: 28, flat: 0.34, normalFn: outward }), M.strap);
    }
    // strap buckle
    const bp = surf(0.262, 0.48, 0.035);
    add(B.chest, new THREE.TorusGeometry(0.04, 0.011, 6, 4), M.weave, bp.toArray(), [0, 0.45, Math.PI / 4 - 0.5], [0.95, 1.2, 1]);

    // laces down the front
    for (let i = 0; i < 4; i++) {
      const y = 0.17 - i * 0.05;
      add(B.chest, sweep([surf(y + 0.012, -0.14, 0.01), surf(y, 0, 0.022), surf(y - 0.008, 0.14, 0.01)], 0.006, { seg: 6, radial: 5 }), M.hair);
    }
    // stitched patch
    const pp = surf(0.08, 0.62, 0.004);
    add(B.chest, lumpy(new THREE.BoxGeometry(0.085, 0.075, 0.016, 4, 4, 1), 0.004, 30), M.strap, pp.toArray(), [0, 0.6, 0.15]);
    for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) {
        const q = surf(0.052 + i * 0.019, 0.62 + side * 0.24, 0.015);
        add(B.chest, new THREE.BoxGeometry(0.026, 0.006, 0.006), M.wrap, q.toArray(), [0, 0.62 + side * 0.24, 0.3 * side]);
      }
    }

    // --- abdomen
    add(B.spine, lumpy(loft([
      [-0.08, 0.152, 0.122], [0.02, 0.146, 0.114], [0.12, 0.152, 0.122, 0.002], [0.22, 0.17, 0.134, -0.004], [0.27, 0.15, 0.12],
    ], 26), 0.005, 16), M.leather);
    for (let i = 0; i < 2; i++) {
      add(B.spine, sweep([[-0.03, 0.18 - i * 0.055, 0.14], [0, 0.17 - i * 0.055, 0.15], [0.03, 0.18 - i * 0.055, 0.14]], 0.006, { seg: 6, radial: 5 }), M.hair);
    }
    const spineStrap = [];
    for (let i = 0; i <= 8; i++) {
      const a = lerp(0.9, -1.5, i / 8);
      spineStrap.push(V(Math.sin(a) * 0.172, lerp(0.22, 0.07, i / 8), Math.cos(a) * 0.14));
    }
    add(B.spine, sweep(spineStrap, 0.027, { seg: 24, flat: 0.4, normalFn: outward }), M.weave);

    // --- pelvis: trunks, woven sash, belt
    add(B.pelvis, lumpy(loft([
      [-0.14, 0.06, 0.06], [-0.095, 0.17, 0.11], [0.02, 0.172, 0.13], [0.13, 0.152, 0.122],
    ], 24), 0.005, 16), M.leather);

    // woven sash (instanced clay weave)
    const block = new THREE.BoxGeometry(0.03, 0.017, 0.016, 2, 1, 1);
    lumpy(block, 0.003, 50);
    const rows = 4, cols = 44;
    const sash = new THREE.InstancedMesh(block, M.weave, rows * cols);
    const o = new THREE.Object3D();
    let n = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = ((c + (r % 2) * 0.5) / cols) * Math.PI * 2;
        const tilt = Math.sin(a) * 0.026;
        o.position.set(Math.sin(a) * 0.172, 0.082 + r * 0.019 + tilt, Math.cos(a) * 0.14);
        o.rotation.set(0, Math.atan2(Math.sin(a) / 0.172, Math.cos(a) / 0.14), 0.12 * Math.cos(a) + ((r + c) % 2 ? 0.18 : -0.18));
        o.updateMatrix();
        sash.setMatrixAt(n++, o.matrix);
      }
    }
    B.pelvis.add(sash);

    const beltPts = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      beltPts.push(V(Math.sin(a) * 0.182, 0.052 + Math.sin(a) * 0.022, Math.cos(a) * 0.147));
    }
    add(B.pelvis, sweep(beltPts, 0.034, { seg: 48, flat: 0.36, normalFn: outward }), M.strap);
    add(B.pelvis, new THREE.TorusGeometry(0.043, 0.01, 6, 4), M.weave, [0.015, 0.056, 0.162], [0, 0.05, Math.PI / 4], [1, 1, 1]);
    add(B.pelvis, new THREE.BoxGeometry(0.06, 0.009, 0.01), M.weave, [0.035, 0.056, 0.168]);
    add(B.pelvis, sweep([[0.03, 0.058, 0.164], [0.1, 0.062, 0.144], [0.135, 0.045, 0.128]], 0.022, { flat: 0.3, normalFn: outward }), M.strap);

    // skull charm on the left hip
    const sk = [0.155, 0.045, 0.125];
    add(B.pelvis, lumpy(ball(0.038, 1, 0.95, 0.9, 12), 0.003, 40), M.bone, sk);
    add(B.pelvis, lumpy(new THREE.BoxGeometry(0.035, 0.026, 0.03, 3, 2, 2), 0.003, 40), M.bone, [sk[0] + 0.012, sk[1] - 0.038, sk[2] + 0.008], [0, 0.6, 0]);
    for (const dx of [-0.011, 0.021]) add(B.pelvis, ball(0.0095, 1, 1.1, 0.6, 8), M.dark, [sk[0] + dx + 0.006, sk[1] + 0.001, sk[2] + 0.033 - Math.max(0, dx) * 0.5], [0, 0.5, 0]);

    // --- skirt flaps: separate bones so they swing with the thighs
    const flapRings = (len) => [[-len, 0.212, 0.17], [-len * 0.55, 0.196, 0.157], [-0.03, 0.176, 0.14], [0.02, 0.17, 0.134]];
    const flaps = [
      ['flapFL', 0.3, 1.75, 0.24], ['flapFR', -1.75, -0.3, 0.24],
      ['flapBL', 1.68, Math.PI + 0.04, 0.22], ['flapBR', Math.PI - 0.04, Math.PI * 2 - 1.68, 0.22],
    ];
    for (const [name, a0, a1, len] of flaps) {
      const bone = this._bone(name, B.pelvis, 0, 0.02, 0);
      add(bone, loft(flapRings(len), 14, a0, a1, 0.04), M.leather);
    }

    // --- front apron: woven panel + leather tongue
    const apron = this._bone('apron', B.pelvis, 0, 0.035, 0.15);
    add(apron, extrude([[-0.088, 0], [0.088, 0], [0.08, -0.17], [-0.08, -0.17]], 0.012, 0.004), M.tan, [0, 0, 0.002]);
    const weave = new THREE.InstancedMesh(block, M.weave, 36);
    n = 0;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        o.position.set(-0.07 + c * 0.028 + (r % 2) * 0.004, -0.014 - r * 0.028, 0.018);
        o.rotation.set(0, 0, (r + c) % 2 ? Math.PI / 2 : 0);
        o.scale.set(0.92, 1.4, 1);
        o.updateMatrix();
        weave.setMatrixAt(n++, o.matrix);
      }
    }
    apron.add(weave);
    add(apron, extrude([[-0.064, 0], [0.064, 0], [0.052, -0.09], [0.018, -0.135], [0.004, -0.11], [-0.05, -0.1]], 0.01, 0.005), M.tan, [0, -0.168, 0.008]);
  }

  _buildHead() {
    const { materials: M, bones: B } = this;
    const add = this._add.bind(this);
    const H = B.head;

    add(B.neck, limb(0.14, [[0, 0.062], [0.5, 0.072], [1, 0.092]], 16), M.skin, [0, 0.11, 0.008]);

    // sculpted skull: brow ridge, eye sockets, cheekbones, muzzle, narrow chin
    const skull = new THREE.SphereGeometry(0.165, 40, 30);
    const p = skull.attributes.position;
    const bumps = [
      [[0.4, 0.1, 0.92], 0.2, -0.13], [[-0.4, 0.1, 0.92], 0.2, -0.13],
      [[0.34, 0.33, 0.9], 0.22, 0.09], [[-0.34, 0.33, 0.9], 0.22, 0.09],
      [[0.66, -0.18, 0.72], 0.26, 0.09], [[-0.66, -0.18, 0.72], 0.26, 0.09],
      [[0, -0.38, 0.93], 0.34, 0.08], [[0, -0.85, 0.55], 0.28, 0.1],
      [[0.45, -0.3, 0.85], 0.12, -0.045], [[-0.45, -0.3, 0.85], 0.12, -0.045],
    ];
    for (let i = 0; i < p.count; i++) {
      const d = V(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      let r = 0.165;
      for (const [c, s, amp] of bumps) r += 0.165 * amp * Math.exp(-d.distanceToSquared(A(c).normalize()) / (s * s));
      const narrow = d.y < 0 ? 1 - 0.28 * Math.pow(-d.y, 1.6) : 1;
      p.setXYZ(i, d.x * r * narrow, d.y * r * 1.04, d.z * r * 0.98);
    }
    add(H, lumpy(skull, 0.0028, 30), M.skin, [0, 0.14, 0.02]);

    for (const s of [1, -1]) {
      // eyes
      add(H, ball(0.029, 1.15, 0.85, 0.8), M.eye, [0.062 * s, 0.16, 0.15]);
      add(H, ball(0.0135, 1, 1, 0.55, 10), M.iris, [0.056 * s, 0.157, 0.172]);
      add(H, ball(0.0065, 1, 1, 0.6, 8), M.dark, [0.055 * s, 0.157, 0.179]);
      // heavy lids + scowling brows
      add(H, sweep([[0.024 * s, 0.163, 0.172], [0.062 * s, 0.181, 0.181], [0.102 * s, 0.182, 0.151]], [0.008, 0.012, 0.007]), M.skin);
      add(H, sweep([[0.026 * s, 0.14, 0.171], [0.062 * s, 0.132, 0.176], [0.096 * s, 0.147, 0.156]], [0.005, 0.007, 0.004]), M.skin);
      add(H, sweep([[0.014 * s, 0.181, 0.184], [0.06 * s, 0.207, 0.192], [0.118 * s, 0.213, 0.14]], [0.012, 0.019, 0.008]), M.skin);
      // cheek creases
      add(H, sweep([[0.038 * s, 0.09, 0.19], [0.07 * s, 0.07, 0.176], [0.082 * s, 0.03, 0.155]], [0.003, 0.009, 0.003]), M.skin);
      add(H, sweep([[0.075 * s, 0.13, 0.166], [0.1 * s, 0.105, 0.147], [0.108 * s, 0.075, 0.13]], [0.002, 0.006, 0.002], { radial: 6 }), M.skinDark);
      // nostrils
      add(H, lumpy(ball(0.024, 1, 0.85, 0.95, 10), 0.002, 50), M.skin, [0.027 * s, 0.093, 0.205]);
      add(H, ball(0.0085, 1, 0.6, 1, 8), M.dark, [0.022 * s, 0.077, 0.218]);
    }
    // long crooked nose
    add(H, lumpy(sweep([[0, 0.17, 0.165], [0.006, 0.146, 0.21], [-0.009, 0.118, 0.232], [0.002, 0.092, 0.253], [0.004, 0.066, 0.238]], [0.02, 0.025, 0.031, 0.033, 0.01], { seg: 20, radial: 12 }), 0.0025, 50), M.skin);
    add(H, ball(0.008, 1, 1, 1, 8), M.skinDark, [-0.026, 0.125, 0.238]);
    add(H, ball(0.008, 1, 1, 1, 8), M.skinDark, [-0.1, 0.07, 0.148]);

    // upper lip / mouth shadow
    add(H, sweep([[-0.078, 0.028, 0.14], [-0.035, 0.052, 0.182], [0, 0.056, 0.19], [0.035, 0.052, 0.182], [0.078, 0.028, 0.14]], [0.004, 0.011, 0.011, 0.011, 0.004]), M.lip);
    add(H, sweep([[-0.07, 0.025, 0.142], [0, 0.045, 0.184], [0.07, 0.025, 0.142]], [0.003, 0.0065, 0.003]), M.dark);

    // jaw: lower lip, chin, tusks
    const J = B.jaw; // origin is (0, 0.1, 0.02) in head space
    add(J, lumpy(ball(0.072, 1.15, 0.58, 1, 18), 0.003, 30), M.skin, [0, -0.09, 0.09]);
    add(J, sweep([[-0.066, -0.076, 0.128], [-0.03, -0.064, 0.164], [0, -0.064, 0.17], [0.03, -0.064, 0.164], [0.066, -0.076, 0.128]], [0.004, 0.011, 0.012, 0.011, 0.004]), M.lip);
    add(J, sweep([[0.043, -0.068, 0.155], [0.047, -0.046, 0.175], [0.044, -0.024, 0.18]], [0.0105, 0.007, 0.001], { radial: 7 }), M.bone);
    add(J, sweep([[-0.045, -0.068, 0.152], [-0.048, -0.052, 0.168]], [0.007, 0.001], { radial: 6, seg: 5 }), M.bone);

    // --- ears
    const outline = [[0, -0.05], [0.09, -0.062], [0.18, -0.02], [0.25, 0.05], [0.33, 0.128], [0.22, 0.108], [0.11, 0.095], [0, 0.058]];
    const bend = (g, lift = 0) => {
      const q = g.attributes.position;
      for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) - 0.55 * q.getX(i) ** 2 + lift);
      return smoothNormals(g);
    };
    const earBlade = bend(extrude(outline, 0.016, 0.01));
    const earIn = bend(extrude([[0.028, -0.02], [0.11, -0.034], [0.2, 0.025], [0.28, 0.099], [0.17, 0.072], [0.04, 0.045]], 0.004, 0.004), 0.019);
    const rimTop = [[0, 0.06, 0.008], [0.11, 0.1, 0.002], [0.22, 0.113, -0.012], [0.333, 0.132, -0.052]];
    const rimLow = [[0.01, -0.052, 0.008], [0.095, -0.066, 0.004], [0.18, -0.024, -0.01], [0.26, 0.056, -0.028], [0.333, 0.132, -0.052]];
    const parts = [
      [earBlade, M.skin], [earIn, M.earInner],
      [sweep(rimTop, [0.022, 0.019, 0.015, 0.004]), M.skin],
      [sweep(rimLow, [0.019, 0.017, 0.014, 0.01, 0.004]), M.skin],
      [sweep([[0.02, 0.01, 0.022], [0.08, 0.02, 0.022], [0.16, 0.052, 0.008]], [0.012, 0.01, 0.002]), M.skin],
    ];
    for (const [bone, s] of [[B.earL, 1], [B.earR, -1]]) {
      for (const [geo, mat] of parts) add(bone, s > 0 ? geo.clone() : mirrorX(geo), mat);
      add(bone, ball(0.035, 1, 1.4, 1, 10), M.skin, [0.008 * s, 0, 0]);
      const rings = s > 0 ? [[0.085, -0.075]] : [[0.075, -0.074], [0.118, -0.062]];
      for (const [x, y] of rings) add(bone, new THREE.TorusGeometry(0.022, 0.0055, 6, 14), M.hair, [x * s, y, 0], [0, 0.3, 0]);
    }

    // --- helmet
    const dome = new THREE.SphereGeometry(0.188, 30, 12, 0, Math.PI * 2, 0, Math.PI * 0.43);
    dome.scale(1, 1.12, 1.05);
    add(H, lumpy(dome, 0.0035, 22), M.armor, [0, 0.19, 0.008]);
    const rimR = 0.188 * Math.sin(Math.PI * 0.43);
    const rimY = 0.19 + 0.188 * Math.cos(Math.PI * 0.43) * 1.12;
    add(H, lumpy(new THREE.TorusGeometry(rimR, 0.015, 8, 40), 0.002, 40), M.armor, [0, rimY, 0.008], [Math.PI / 2, 0, 0], [1, 1.05, 1]);
    add(H, lumpy(new THREE.CylinderGeometry(0.064, 0.078, 0.026, 20, 1), 0.003, 40), M.armor, [0, 0.397, 0.008]);
    add(H, sweep([[0, 0.262, 0.2], [0, 0.22, 0.217], [0.001, 0.17, 0.206]], [0.027, 0.02, 0.014], { flat: 0.38, normalFn: () => V(0, 0, 1) }), M.armor);
    for (const s of [1, -1]) {
      const a0 = s > 0 ? 0.73 : -1.2, a1 = s > 0 ? 1.2 : -0.73;
      add(H, loft([[0.075, 0.17, 0.174, 0.02], [0.14, 0.183, 0.184, 0.018], [rimY, 0.188, 0.196, 0.008]], 6, a0, a1), M.armor);
      add(H, ball(0.011, 1, 1, 1, 8), M.armor, [0.172 * s, 0.13, 0.1]);
    }
    add(H, loft([[0.12, 0.178, 0.19, -0.004], [rimY, 0.186, 0.197, 0.008]], 16, Math.PI - 0.95, Math.PI + 0.95, 0.015), M.armor);
    for (const [x, y, z] of [[0.09, 0.32, 0.165], [-0.11, 0.3, 0.155], [0.13, 0.34, 0.09], [-0.05, 0.37, 0.13]]) {
      add(H, ball(0.008, 1, 1, 1, 8), M.dark, [x * 0.97, y - 0.005, z * 0.97]);
    }

    // --- hair: loose strands + braid on the right
    const strand = (pts, r = 0.017) => add(H, sweep(pts, [r, r, r * 0.85, r * 0.25], { seg: 18, radial: 7 }), M.hair);
    for (const s of [1, -1]) {
      strand([[0.14 * s, 0.17, 0.07], [0.165 * s, 0.06, 0.08], [0.15 * s, -0.04, 0.14], [0.175 * s, -0.15, 0.17]]);
      strand([[0.14 * s, 0.14, 0.02], [0.17 * s, 0.02, 0.02], [0.15 * s, -0.08, 0.07], [0.17 * s, -0.12, 0.1]], 0.015);
      strand([[0.11 * s, 0.17, -0.11], [0.14 * s, 0.02, -0.14], [0.11 * s, -0.09, -0.15]], 0.02);
    }
    strand([[0, 0.16, -0.15], [0.01, 0.03, -0.17], [-0.02, -0.08, -0.17]], 0.024);
    const braid = new THREE.CatmullRomCurve3([V(-0.13, 0.15, 0.1), V(-0.138, 0.04, 0.15), V(-0.112, -0.07, 0.19), V(-0.12, -0.18, 0.205)]);
    for (let i = 0; i < 18; i++) {
      const t = i / 17, q = braid.getPointAt(t), s = i % 2 ? 1 : -1;
      add(H, ball(0.019 - t * 0.004, 0.85, 1.35, 0.85, 8), M.hair, [q.x + s * 0.0085, q.y, q.z], [0, 0, s * 0.65]);
    }
    add(H, new THREE.CylinderGeometry(0.017, 0.017, 0.028, 10), M.strap, [-0.12, -0.197, 0.206]);
    add(H, sweep([[-0.12, -0.21, 0.206], [-0.124, -0.255, 0.21], [-0.108, -0.28, 0.214], [-0.09, -0.262, 0.216]], [0.014, 0.014, 0.01, 0.003]), M.hair);
  }

  _buildArms() {
    const { materials: M, bones: B } = this;
    const add = this._add.bind(this);
    const claw = (bone, pos, dir, len = 0.028) => {
      const d = A(dir).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d);
      const m = add(bone, new THREE.ConeGeometry(0.0095, len, 6), M.claw, pos);
      m.quaternion.copy(q);
    };
    const wraps = (bone, y0, y1, r0, r1, count) => {
      for (let i = 0; i < count; i++) {
        const u = i / Math.max(1, count - 1);
        add(bone, lumpy(new THREE.TorusGeometry(lerp(r0, r1, u), 0.0135, 6, 20), 0.0025, 45), M.wrap,
          [0, lerp(y0, y1, u), 0], [Math.PI / 2 + noise3(i * 3.1, y0 * 20, 1) * 0.3, noise3(i * 1.7, 4, 2) * 0.25, 0], [1, 1, 1.35]);
      }
    };

    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const ua = B[`upperArm${S}`], fa = B[`forearm${S}`], hand = B[`hand${S}`];
      add(ua, limb(L_UPPER_ARM, [[0, 0.072], [0.25, 0.058], [0.52, 0.064], [0.85, 0.042], [1, 0.04]]), M.skin);
      add(fa, lumpy(ball(0.046, 1, 1, 1, 12), 0.003, 40), M.skin);
      add(fa, lumpy(ball(0.02, 1, 1, 1, 8), 0.002, 40), M.skin, [0, -0.005, -0.038]);
      add(fa, limb(L_FOREARM, [[0, 0.043], [0.25, 0.058], [0.55, 0.048], [1, 0.03]]), M.skin);

      // pauldron on the clavicle bone
      const sh = B[`shoulder${S}`];
      const pad = new THREE.SphereGeometry(0.155, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.54);
      pad.scale(1, 1.02, 1.08);
      const tilt = -0.5 * s;
      const c = V(0.15 * s, 0.01, -0.005);
      add(sh, lumpy(pad, 0.005, 18), M.armor, c.toArray(), [0, 0, tilt]);
      const up = V(0, 1, 0).applyAxisAngle(V(0, 0, 1), tilt);
      const rim = c.clone().addScaledVector(up, -0.02);
      const lip = add(sh, lumpy(new THREE.TorusGeometry(0.155, 0.017, 8, 36), 0.003, 30), M.armor, rim.toArray(), null, [1, 1.08, 1]);
      lip.rotation.set(Math.PI / 2, -tilt, 0);
      for (const [a, b] of [[0.5, 0.5], [-0.4, 0.9]]) {
        const n = V(Math.sin(a) * 0.7 * s, Math.cos(b), 0.75).normalize().applyAxisAngle(V(0, 0, 1), tilt * 0.4);
        add(sh, ball(0.011, 1, 1, 1, 8), M.dark, c.clone().addScaledVector(n, 0.156).toArray());
      }
      add(sh, lumpy(ball(0.072, 1, 1, 1, 12), 0.004, 30), M.skin, [0.135 * s, 0, 0]);

      // hand
      add(hand, lumpy(ball(0.046, 0.72, 1.22, 1.08, 14), 0.003, 45), M.skin, [0, -0.055, 0]);
      if (S === 'R') {
        // fingers curled around the hilt (grip axis = local Z)
        for (const z of [-0.031, 0.001, 0.033]) {
          add(hand, sweep([[-0.008, -0.07, z], [0.012, -0.112, z], [0.048, -0.115, z], [0.069, -0.088, z], [0.062, -0.06, z]], [0.02, 0.018, 0.017, 0.016, 0.01], { seg: 16 }), M.skin);
          claw(hand, [0.059, -0.052, z], [-0.35, 1, 0], 0.024);
        }
        add(hand, sweep([[0.006, -0.028, 0.035], [0.042, -0.046, 0.055], [0.07, -0.072, 0.045]], [0.022, 0.018, 0.012]), M.skin);
        claw(hand, [0.077, -0.081, 0.04], [0.6, -0.8, -0.2], 0.022);
      } else {
        for (const [i, z] of [-0.032, 0.002, 0.036].entries()) {
          const l = i === 1 ? 0.014 : 0;
          const tip = [-0.038, -0.172 - l, z * 1.45];
          add(hand, sweep([[0, -0.075, z], [-0.006, -0.128 - l, z * 1.3], tip], [0.019, 0.017, 0.012], { seg: 12 }), M.skin);
          claw(hand, [tip[0] - 0.008, tip[1] - 0.012, tip[2]], [-0.6, -0.8, 0]);
        }
        add(hand, sweep([[0, -0.03, 0.03], [-0.012, -0.07, 0.072], [-0.03, -0.11, 0.078]], [0.022, 0.018, 0.012]), M.skin);
        claw(hand, [-0.038, -0.124, 0.078], [-0.55, -0.82, 0]);
      }
    }

    // wrist wraps, bicep bands, elbow guard
    wraps(B.forearmR, -0.165, -0.28, 0.053, 0.037, 6);
    add(B.handR, new THREE.TorusGeometry(0.039, 0.012, 6, 18), M.wrap, [0, -0.02, 0], [Math.PI / 2, 0, 0], [0.9, 1.25, 1]);
    wraps(B.upperArmR, -0.17, -0.2, 0.06, 0.056, 2);
    add(B.upperArmR, sweep([[-0.05, -0.19, 0.02], [-0.075, -0.24, 0.02], [-0.06, -0.3, 0.035], [-0.07, -0.33, 0.04]], [0.012, 0.011, 0.009, 0.002], { flat: 0.4 }), M.wrap);
    wraps(B.upperArmL, -0.155, -0.215, 0.066, 0.059, 3);
    wraps(B.forearmL, -0.235, -0.275, 0.043, 0.036, 2);
    add(B.forearmL, loft([[-0.095, 0.064, 0.064], [-0.03, 0.058, 0.058]], 20), M.strap);
    add(B.forearmL, new THREE.TorusGeometry(0.06, 0.011, 6, 22), M.leather, [0, -0.062, 0], [Math.PI / 2, 0, 0]);
    add(B.forearmL, lumpy(ball(0.082, 0.55, 1.05, 1, 16), 0.004, 30), M.armor, [0.045, -0.02, -0.02]);
    add(B.forearmL, new THREE.ConeGeometry(0.03, 0.09, 8), M.armor, [0.11, -0.012, -0.03], [0, 0, -Math.PI / 2 + 0.2]);
  }

  _buildLegs() {
    const { materials: M, bones: B } = this;
    const add = this._add.bind(this);
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const th = B[`thigh${S}`], sn = B[`shin${S}`], ft = B[`foot${S}`];
      add(th, limb(L_THIGH, [[0, 0.085], [0.25, 0.087], [0.6, 0.066], [0.9, 0.05], [1, 0.05]], 16), M.skin);
      add(sn, lumpy(ball(0.055, 1, 1.05, 1, 12), 0.003, 40), M.skin);
      add(sn, lumpy(ball(0.028, 1, 1.2, 0.8, 8), 0.002, 40), M.skin, [0, 0, 0.042]);
      add(sn, limb(L_SHIN, [[0, 0.05], [0.28, 0.064], [0.65, 0.044], [1, 0.038]]), M.skin);

      // leather ankle cuff
      add(sn, lumpy(loft([[-0.325, 0.054, 0.059], [-0.27, 0.049, 0.052], [-0.17, 0.058, 0.059]], 20), 0.003, 30), M.strap);
      for (const [y, r] of [[-0.175, 0.057], [-0.31, 0.053]]) {
        add(sn, new THREE.TorusGeometry(r, 0.0095, 6, 24), M.strap, [0, y, 0], [Math.PI / 2 + 0.06 * s, 0, 0]);
      }

      // bare foot with toes
      add(ft, lumpy(ball(0.072, 1.02, 0.66, 1.62, 20), 0.004, 30), M.skin, [0, -0.046, 0.048]);
      add(ft, lumpy(ball(0.05, 1, 1, 1, 12), 0.003, 40), M.skin, [0, -0.018, -0.005]);
      [-0.052, -0.017, 0.018, 0.05].forEach((x, i) => {
        const big = (s > 0 ? i === 0 : i === 3) ? 1.3 : 1;
        const z = 0.158 - Math.abs(x) * 0.2 + (big - 1) * 0.03;
        add(ft, lumpy(ball(0.022 * big, 0.92, 0.9, 1.35, 10), 0.002, 60), M.skin, [x * 1.08, -0.066, z]);
        add(ft, ball(0.01 * big, 1, 0.45, 1.2, 8), M.claw, [x * 1.08, -0.051, z + 0.02]);
      });
      const band = add(ft, new THREE.TorusGeometry(0.072, 0.017, 6, 24), M.strap, [0, -0.045, 0.045], null, [1.04, 0.68, 1]);
      band.rotation.y = 0.12 * s;
    }
  }

  _buildSword() {
    const { materials: M, bones: B } = this;
    const add = this._add.bind(this);
    const W = B.weapon; // blade along +Z, grip centred on origin
    const blade = extrude([[0.08, -0.034], [0.3, -0.031], [0.44, -0.046], [0.56, 0.004], [0.45, 0.042], [0.34, 0.032], [0.31, 0.019], [0.29, 0.034], [0.08, 0.036]], 0.006, 0.008);
    blade.rotateY(-Math.PI / 2);
    add(W, blade, M.iron);
    add(W, new THREE.BoxGeometry(0.02, 0.008, 0.3), M.armor, [0, 0, 0.24]); // fuller ridge
    add(W, lumpy(new THREE.BoxGeometry(0.038, 0.18, 0.034, 2, 8, 2), 0.004, 40), M.armor, [0, 0, 0.076]);
    for (const y of [-0.094, 0.094]) add(W, ball(0.022, 1, 1, 1, 10), M.armor, [0, y, 0.076]);
    add(W, new THREE.CylinderGeometry(0.02, 0.022, 0.15, 10), M.leather, [0, 0, -0.005], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 7; i++) {
      add(W, new THREE.TorusGeometry(0.022, 0.0065, 5, 14), M.strap, [0, 0, -0.066 + i * 0.021], [0.22, 0, 0]);
    }
    add(W, lumpy(new THREE.DodecahedronGeometry(0.036, 1), 0.003, 40), M.armor, [0, 0, -0.098], null, [1, 1, 0.75]);
  }

  /** Merge static meshes per bone + material to cut draw calls, and tag hit zones. */
  _mergeAndTag() {
    const partOf = (name) => {
      if (/^(head|jaw|ear|neck)/.test(name)) return 'head';
      if (/^chest|^shoulder/.test(name)) return 'chest';
      if (/^(spine|pelvis|flap|apron)/.test(name)) return 'abdomen';
      if (/^(upperArm|forearm|hand|weapon)/.test(name)) return name.endsWith('L') ? 'arm_left' : 'arm_right';
      return name.endsWith('L') ? 'leg_left' : 'leg_right';
    };
    for (const bone of Object.values(this.bones)) {
      const groups = new Map();
      for (const child of [...bone.children]) {
        if (!child.isMesh || child.isInstancedMesh) continue;
        child.updateMatrix();
        const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        g.applyMatrix4(child.matrix);
        g.clearGroups();
        if (!groups.has(child.material)) groups.set(child.material, []);
        groups.get(child.material).push(g);
        bone.remove(child);
        child.geometry.dispose();
      }
      groups.forEach((geos, material) => {
        const merged = mergeGeometries(geos, false);
        geos.forEach((g) => g.dispose());
        bone.add(new THREE.Mesh(merged, material));
      });
      for (const child of bone.children) {
        if (!child.isMesh) continue;
        child.castShadow = true;
        child.receiveShadow = true;
        child.userData.part = partOf(bone.name);
      }
    }
  }

  /* ---------------- posing + baking ---------------- */

  /** Apply a high-level pose to the skeleton (FK torso, analytic 2-bone IK limbs). */
  _solve(P) {
    const B = this.bones;
    const euler = (q, a) => q.setFromEuler(new THREE.Euler(a[0] * DEG, a[1] * DEG, a[2] * DEG, 'YXZ'));
    const inv = (q) => q.clone().invert();

    B.pelvis.position.fromArray(P.p);
    euler(B.pelvis.quaternion, P.pr);
    euler(B.spine.quaternion, P.sp);
    euler(B.chest.quaternion, P.ch);
    euler(B.neck.quaternion, P.nk);
    euler(B.head.quaternion, P.hd);
    euler(B.jaw.quaternion, [P.jaw[0], 0, 0]);
    euler(B.earL.quaternion, [0, 14, P.ears[0]]);
    euler(B.earR.quaternion, [0, -14, -P.ears[1]]);
    euler(B.shoulderL.quaternion, P.shL);
    euler(B.shoulderR.quaternion, P.shR);

    // keep bulky parts above the floor
    const fk = () => {
      const q = B.pelvis.quaternion.clone();
      const pos = B.pelvis.position.clone();
      const chain = {};
      let cq = q, cp = pos;
      for (const n of ['spine', 'chest', 'neck', 'head']) {
        cp = cp.clone().add(B[n].position.clone().applyQuaternion(cq));
        cq = cq.clone().multiply(B[n].quaternion);
        chain[n] = { p: cp, q: cq };
      }
      return chain;
    };
    let chain = fk();
    const headC = V(0, 0.17, 0.03).applyQuaternion(chain.head.q).add(chain.head.p);
    const chestC = V(0, 0.18, -0.03).applyQuaternion(chain.chest.q).add(chain.chest.p);
    const lift = Math.max(0, 0.19 - headC.y, 0.16 - chestC.y, 0.15 - B.pelvis.position.y);
    if (lift > 0) {
      B.pelvis.position.y += lift;
      chain = fk();
    }

    const twoBone = (start, target, pole, l1, l2) => {
      const dir = target.clone().sub(start);
      const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.002);
      dir.normalize();
      const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
      const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
      const mid = start.clone().addScaledVector(dir, l1 * cosA).addScaledVector(perp, l1 * Math.sqrt(1 - cosA * cosA));
      const end = start.clone().addScaledVector(dir, d);
      return { mid, end };
    };
    const basis = (y, zHint) => {
      const yy = y.clone().normalize();
      const z = zHint.clone().addScaledVector(yy, -zHint.dot(yy)).normalize();
      const x = yy.clone().cross(z);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, yy, z));
    };

    const chestP = chain.chest.p, chestQ = chain.chest.q, chestInv = inv(chestQ);
    for (const S of ['L', 'R']) {
      const sh = B[`shoulder${S}`], ua = B[`upperArm${S}`];
      const start = ua.position.clone().applyQuaternion(sh.quaternion).add(sh.position);
      // never push wrists through the floor
      const world = A(P[`h${S}`]).applyQuaternion(chestQ).add(chestP);
      world.y = Math.max(world.y, 0.07);
      const target = world.sub(chestP).applyQuaternion(chestInv);
      const pole = A(P[`e${S}`]);
      const { mid, end } = twoBone(start, target, pole, L_UPPER_ARM, L_FOREARM);
      const hint = pole.clone().negate();
      const qu = basis(start.clone().sub(mid), hint);
      const qf = basis(mid.clone().sub(end), hint);
      ua.quaternion.copy(inv(sh.quaternion).multiply(qu));
      B[`forearm${S}`].quaternion.copy(inv(qu).multiply(qf));

      if (S === 'L') {
        euler(B.handL.quaternion, P.wL);
        continue;
      }
      // right hand: orient so the blade follows bR
      const bladeW = A(P.bR).normalize().applyQuaternion(chestQ);
      const gripW = end.clone().applyQuaternion(chestQ).add(chestP);
      gripW.y -= 0.06;
      const minY = THREE.MathUtils.clamp((0.035 - gripW.y) / BLADE_TIP, -0.999, 0.999);
      if (bladeW.y < minY) {
        const h = Math.hypot(bladeW.x, bladeW.z) || 1;
        const k = Math.sqrt(1 - minY * minY) / h;
        bladeW.set(bladeW.x * k, minY, bladeW.z * k);
      }
      const blade = bladeW.applyQuaternion(chestInv).normalize();
      const up = mid.clone().sub(end).normalize();
      const along = Math.abs(up.dot(blade));
      if (along > 0.8) up.addScaledVector(V(0, 0.4, -1).normalize(), (along - 0.8) * 4).normalize();
      const flat = A(P.bU);
      const weight = Math.min(1, flat.length());
      if (weight > 0) up.lerp(flat.normalize(), weight);
      const y = up.addScaledVector(blade, -up.dot(blade)).normalize();
      const x = y.clone().cross(blade);
      const qh = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, blade));
      B.handR.quaternion.copy(inv(qf).multiply(qh));
    }

    const pq = B.pelvis.quaternion, pp = B.pelvis.position;
    const thighPitch = {};
    for (const S of ['L', 'R']) {
      const th = B[`thigh${S}`];
      const start = th.position.clone().applyQuaternion(pq).add(pp);
      const pole = V(P[`k${S}`][0], 0, 1).applyQuaternion(pq);
      const { mid, end } = twoBone(start, A(P[`f${S}`]), pole, L_THIGH, L_SHIN);
      const qt = basis(start.clone().sub(mid), pole);
      const qs = basis(mid.clone().sub(end), pole);
      th.quaternion.copy(inv(pq).multiply(qt));
      B[`shin${S}`].quaternion.copy(inv(qt).multiply(qs));
      const fr = P[`f${S}r`];
      const qfoot = euler(new THREE.Quaternion(), [fr[0], fr[1], 0]);
      B[`foot${S}`].quaternion.copy(inv(qs).multiply(qfoot));
      const d = mid.clone().sub(start).applyQuaternion(inv(pq));
      thighPitch[S] = Math.atan2(d.z, -d.y); // + = forward
    }

    // cloth follows the legs
    const swing = (name, a) => B[name].quaternion.setFromAxisAngle(V(1, 0, 0), a);
    swing('flapFL', -Math.max(0, thighPitch.L) * 0.75);
    swing('flapFR', -Math.max(0, thighPitch.R) * 0.75);
    swing('flapBL', -Math.min(0, thighPitch.L) * 0.7);
    swing('flapBR', -Math.min(0, thighPitch.R) * 0.7);
    swing('apron', -Math.max(0, thighPitch.L, thighPitch.R) * 0.7 - 0.02);

    B.weapon.position.set(0.04, -0.078, 0);
    B.weapon.quaternion.identity();
  }

  /** Detach the sword from the hand and let it fall to the floor. */
  _dropSword(state, t) {
    const B = this.bones;
    this.root.updateMatrixWorld(true);
    if (!state.start) {
      state.start = new THREE.Vector3();
      state.startQ = new THREE.Quaternion();
      B.weapon.getWorldPosition(state.start);
      B.weapon.getWorldQuaternion(state.startQ);
      state.t0 = t;
    }
    const tau = t - state.t0;
    const restP = V(state.start.x - 0.22, 0.03, state.start.z + 0.34);
    // lying flat (local X = thickness points up)
    const restQ = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -0.75)
      .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2));
    const fallTime = Math.sqrt((2 * Math.max(0.05, state.start.y - restP.y)) / 7);
    const u = clamp01(tau / fallTime);
    const pos = state.start.clone().lerp(restP, u);
    pos.y = lerp(state.start.y, restP.y, u * u);
    const after = tau - fallTime;
    if (after > 0 && after < 0.28) pos.y += Math.sin((after / 0.28) * Math.PI) * 0.06;
    const q = state.startQ.clone().slerp(restQ, EASE.in(u));

    const handInv = B.handR.matrixWorld.clone().invert();
    const local = handInv.multiply(new THREE.Matrix4().compose(pos, q, V(1, 1, 1)));
    local.decompose(B.weapon.position, B.weapon.quaternion, V());
  }

  _bakeClip(name, def) {
    const duration = def.duration ?? def.keys[def.keys.length - 1].t;
    const frames = Math.max(2, Math.round(duration * FPS));
    const bones = Object.values(this.bones);
    const times = new Float32Array(frames + 1);
    const quats = bones.map(() => new Float32Array((frames + 1) * 4));
    const moving = ['pelvis', 'weapon'];
    const vecs = moving.map(() => new Float32Array((frames + 1) * 3));
    const drop = {};

    for (let f = 0; f <= frames; f++) {
      const u = f / frames, t = u * duration;
      times[f] = t;
      this._solve(def.fn ? def.fn(f === frames ? 0 : u) : samplePose(def.keys, t));
      if (def.dropAt !== undefined && t >= def.dropAt) this._dropSword(drop, t);
      bones.forEach((b, i) => {
        const q = b.quaternion, arr = quats[i], o = f * 4;
        // keep neighbouring quaternions in the same hemisphere
        const sign = f > 0 && arr[o - 4] * q.x + arr[o - 3] * q.y + arr[o - 2] * q.z + arr[o - 1] * q.w < 0 ? -1 : 1;
        arr[o] = q.x * sign; arr[o + 1] = q.y * sign; arr[o + 2] = q.z * sign; arr[o + 3] = q.w * sign;
      });
      moving.forEach((n, i) => this.bones[n].position.toArray(vecs[i], f * 3));
    }

    const tracks = [
      ...bones.map((b, i) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, quats[i])),
      ...moving.map((n, i) => new THREE.VectorKeyframeTrack(`${n}.position`, times, vecs[i])),
    ];
    return new THREE.AnimationClip(name, duration, tracks);
  }

  _buildAnimations() {
    const defs = clipDefinitions();
    for (const [name, def] of Object.entries(defs)) this.clips[name] = this._bakeClip(name, def);
    this._solve(IDLE); // leave the skeleton in the combat-ready bind pose

    this.mixer = new THREE.AnimationMixer(this.root);
    for (const [name, clip] of Object.entries(this.clips)) this.actions[name] = this.mixer.clipAction(clip);

    this.mixer.addEventListener('finished', (e) => {
      if (e.action !== this.currentAction) return;
      if (this.currentName === 'death') return;
      if (this.currentName === 'knockback') {
        if (this.autoRecover) this._recoverTimer = 0.9;
        return;
      }
      this.play(this._base, this.currentName === 'get_up' ? 0.2 : 0.25, true);
    });
  }
}

export default GoblinCharacter;
