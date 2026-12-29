/**
 * GoblinCharacter — 100% procedural stylised goblin (clay-figurine look) for Three.js.
 * No external assets: geometry, textures, shaders, rig and animation are all generated here.
 *
 *   const goblin = new GoblinCharacter();
 *   scene.add(goblin.root);
 *   goblin.play('walk');
 *   goblin.playHitReaction('head');
 *   // every frame:
 *   goblin.update(clock.getDelta());
 *
 * Conventions: character faces +Z, its left side is +X, ground is y = 0, height ≈ 1.6.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ helpers */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const VA = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const DOWN = V(0, -1, 0);
const UP = V(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const gauss = (d, s) => Math.exp(-(d * d) / (s * s));
const TAU = Math.PI * 2;

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COL = {
  skin: '#646539', skinDark: '#3b4220', skinWarm: '#7d5c33', skinPink: '#b9826a',
  lip: '#5d4a30', mouth: '#1d0806', tooth: '#d9c9a0', claw: '#8d7a50',
  eye: '#cfc08c', iris: '#c99a1e', pupil: '#0c0803',
  hair: '#2d2824', hair2: '#403830', cord: '#7a4a32', cordTan: '#b58a5c',
  leather: '#4a2c1e', sash: '#8c7134', black: '#19191b',
  bone: '#d8cbae', teal: '#1f7a70', red: '#8c3428', blue: '#33618c', brass: '#a9842f',
  tentacle: '#b07264', trophyA: '#c9a17a', trophyB: '#7b4c36', gripWrap: '#3b231c',
};

/* --------------------------------------------------------- geometry helpers */
function paint(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Tapered tube along a Catmull-Rom curve with pointed/rounded caps. */
function tube(points, radius, seg = 12, radial = 7, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : VA(p))), closed);
  const frames = curve.computeFrenetFrames(seg, closed);
  const rf = typeof radius === 'function' ? radius : () => radius;
  const pos = [], uv = [], idx = [];
  const P = V();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, P);
    const r = rf(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(P.x + n.x * r, P.y + n.y * r, P.z + n.z * r);
      uv.push(j / radial, t * 4);
    }
  }
  const W = radial + 1;
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * W + j, b = a + W;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  if (!closed) {
    for (const [ring, t, dir] of [[0, 0, -1], [seg, 1, 1]]) {
      curve.getPointAt(t, P);
      P.addScaledVector(curve.getTangentAt(t), dir * rf(t) * 0.7);
      const c = pos.length / 3;
      pos.push(P.x, P.y, P.z);
      uv.push(0.5, t);
      for (let j = 0; j < radial; j++) {
        const a = ring * W + j;
        if (dir < 0) idx.push(c, a + 1, a);
        else idx.push(c, a, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Ellipsoid primitive. */
function ball(r, sx = 1, sy = 1, sz = 1, ws = 14, hs = 10) {
  const g = new THREE.SphereGeometry(r, ws, hs);
  g.scale(sx, sy, sz);
  return g;
}

/** Sphere whose vertices are remapped by fn(unitDirection) -> {p, c}. Seam-free normals. */
function sculpt(ws, hs, fn) {
  let g = new THREE.SphereGeometry(1, ws, hs);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const uv = new Float32Array(pos.count * 2);
  const d = V();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const { p, ao = 1, color } = fn(d);
    pos.setXYZ(i, p.x, p.y, p.z);
    const c = color || new THREE.Color(1, 1, 1);
    col.set([c.r * ao, c.g * ao, c.b * ao], i * 3);
    uv.set([d.x, d.y], i * 2);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function alignTo(geo, dir, pos) {
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
  geo.translate(pos.x, pos.y, pos.z);
  return geo;
}

function cone(r, h, pos, dir, seg = 6) {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.translate(0, h / 2, 0);
  return alignTo(g, dir, pos);
}

function ring(r, tubeR, pos, axis = UP, seg = 18, radial = 6) {
  const g = new THREE.TorusGeometry(r, tubeR, radial, seg);
  g.rotateX(Math.PI / 2);
  return alignTo(g, axis, pos);
}

/* ---------------------------------------------------------------- textures */
function canvasTexture(size, draw, repeat = [1, 1], srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size, rng(size + 7));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function blotches(x, s, r, count, colors, min, max, alpha = 0.5) {
  for (let i = 0; i < count; i++) {
    x.globalAlpha = alpha * (0.3 + r() * 0.7);
    x.fillStyle = colors[(r() * colors.length) | 0];
    x.beginPath();
    const px = r() * s, py = r() * s, rad = min + r() * (max - min);
    x.ellipse(px, py, rad, rad * (0.4 + r() * 0.6), r() * 3.14, 0, TAU);
    x.fill();
  }
  x.globalAlpha = 1;
}

/* --------------------------------------------------------------- materials */
function makeSkinMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: COL.skin, roughness: 0.68, metalness: 0, vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDark = { value: new THREE.Color(COL.skinDark) };
    shader.uniforms.uWarm = { value: new THREE.Color(COL.skinWarm) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      // bind-pose position: mottling stays glued to the skin while it deforms
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vObj;
        uniform vec3 uDark;
        uniform vec3 uWarm;
        float gHash(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float gNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(gHash(i),gHash(i+vec3(1,0,0)),f.x), mix(gHash(i+vec3(0,1,0)),gHash(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(gHash(i+vec3(0,0,1)),gHash(i+vec3(1,0,1)),f.x), mix(gHash(i+vec3(0,1,1)),gHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float gFbm(vec3 p){ return gNoise(p)*0.6 + gNoise(p*2.3)*0.28 + gNoise(p*5.1)*0.12; }
      `)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float mott = gFbm(vObj*13.0);
        float warm = gFbm(vObj*7.0 + 11.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDark, smoothstep(0.48, 0.78, mott)*0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, uWarm, smoothstep(0.52, 0.82, warm)*0.5);
        diffuseColor.rgb *= 1.0 - smoothstep(0.72, 0.86, gNoise(vObj*75.0))*0.25;
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          float h = (gNoise(vObj*55.0) + gNoise(vObj*130.0)*0.4) * 0.0016;
          vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);
          vec3 r1 = cross(sY, normal), r2 = cross(normal, sX);
          float det = dot(sX, r1);
          vec3 grad = sign(det) * (dFdx(h)*r1 + dFdy(h)*r2);
          normal = normalize(abs(det)*normal - grad);
        }
      `)
      // cheap subsurface scattering: warm light bleeding at grazing angles
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        float sss = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.55, 0.22) * sss * 0.55;
      `);
  };
  m.customProgramCacheKey = () => 'goblin-skin';
  return m;
}

function makeMaterials() {
  const clothTex = canvasTexture(256, (x, s, r) => {
    x.fillStyle = '#808080';
    x.fillRect(0, 0, s, s);
    for (let i = 0; i < s; i += 3) {
      x.fillStyle = `rgba(255,255,255,${r() * 0.18})`;
      x.fillRect(i, 0, 1, s);
      x.fillStyle = `rgba(0,0,0,${r() * 0.3})`;
      x.fillRect(0, i, s, 1);
    }
    blotches(x, s, r, 250, ['#000', '#fff'], 2, 14, 0.2);
  }, [3, 3], false);

  const leatherTex = canvasTexture(256, (x, s, r) => {
    x.fillStyle = '#5a3724';
    x.fillRect(0, 0, s, s);
    blotches(x, s, r, 900, ['#3a2014', '#77492d', '#2a170e', '#8a5a36'], 1, 12, 0.6);
    x.strokeStyle = '#c5a070';
    x.lineWidth = 4;
    x.setLineDash([10, 9]);
    x.strokeRect(14, 14, s - 28, s - 28);
  });

  const rustTex = canvasTexture(512, (x, s, r) => {
    x.fillStyle = '#8b8c8d';
    x.fillRect(0, 0, s, s);
    blotches(x, s, r, 700, ['#6d7073', '#a5a7a8', '#57585a'], 3, 26, 0.45);
    blotches(x, s, r, 260, ['#8a4a26', '#6e3418', '#a2673a'], 2, 17, 0.45);
    blotches(x, s, r, 1400, ['#7c3c1c', '#3f2216', '#b47a4a'], 0.6, 4, 0.85);
  }, [2.5, 1.2]);

  return {
    skin: makeSkinMaterial(),
    clay: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22 }),
    cloth: new THREE.MeshStandardMaterial({
      color: COL.black, vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, bumpMap: clothTex, bumpScale: 1.2,
    }),
    leather: new THREE.MeshStandardMaterial({ map: leatherTex, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }),
    iron: new THREE.MeshStandardMaterial({ map: rustTex, vertexColors: true, roughness: 0.46, metalness: 0.62 }),
  };
}

/* --------------------------------------------------------------------- rig */
// name: [parent, bind-pose world position]
const RIG = {
  root: [null, [0, 0, 0]],
  hips: ['root', [0, 0.97, 0]],
  spine: ['hips', [0, 1.07, 0]],
  chest: ['spine', [0, 1.23, -0.01]],
  neck: ['chest', [0, 1.48, -0.01]],
  head: ['neck', [0, 1.59, 0.02]],
  jaw: ['head', [0, 1.625, 0.045]],
  earL: ['head', [0.135, 1.685, 0.035]],
  earR: ['head', [-0.135, 1.685, 0.035]],
  hairL: ['head', [0.13, 1.72, 0.04]],
  hairR: ['head', [-0.13, 1.72, 0.04]],
  hairB: ['head', [0, 1.72, -0.11]],
  clavicleL: ['chest', [0.07, 1.42, 0]],
  upperArmL: ['clavicleL', [0.22, 1.42, 0]],
  forearmL: ['upperArmL', [0.22, 1.02, 0]],
  handL: ['forearmL', [0.22, 0.64, 0]],
  clavicleR: ['chest', [-0.07, 1.42, 0]],
  upperArmR: ['clavicleR', [-0.22, 1.42, 0]],
  forearmR: ['upperArmR', [-0.22, 1.02, 0]],
  handR: ['forearmR', [-0.22, 0.64, 0]],
  weaponSocket: ['handR', [-0.192, 0.565, 0]],
  sword: ['weaponSocket', [-0.192, 0.565, 0]],
  thighL: ['hips', [0.11, 0.95, 0]],
  shinL: ['thighL', [0.11, 0.5, 0]],
  footL: ['shinL', [0.11, 0.07, 0]],
  thighR: ['hips', [-0.11, 0.95, 0]],
  shinR: ['thighR', [-0.11, 0.5, 0]],
  footR: ['shinR', [-0.11, 0.07, 0]],
  capeC: ['chest', [0, 1.4, -0.22]],
  capeC2: ['capeC', [0, 1.12, -0.31]],
  capeL: ['chest', [0.27, 1.43, -0.13]],
  capeL2: ['capeL', [0.38, 1.17, -0.21]],
  capeR: ['chest', [-0.27, 1.43, -0.13]],
  capeR2: ['capeR', [-0.38, 1.17, -0.21]],
  loinF: ['hips', [0, 0.99, 0.1]],
  loinB: ['hips', [0, 0.99, -0.1]],
  trophy: ['hips', [-0.25, 1.02, 0.05]],
};

const GRIP = { L: V(-0.028, -0.075, 0), R: V(0.028, -0.075, 0) };
const ARM = [0.4, 0.38];
const LEG = [0.45, 0.43];

/* ------------------------------------------------------- animation authoring */
const BASE = {
  root: [0, 0, 0],
  hip: [0, 0.8, -0.04], hipR: [0.18, 0, 0],
  spine: [0.26, 0, 0], chest: [0.24, -0.08, 0], neck: [-0.16, 0, 0], head: [-0.38, 0.06, 0],
  jaw: 0.08, ear: 0, clL: 0.08, clR: 0.08,
  grip: [-0.13, 0.79, 0.43], sdir: [-0.8, -0.36, 0.46], edge: [0.1, -1, 0],
  lg: -0.34, lw: 1, lh: [0.45, 0.8, 0.2], rw: 1, rh: [-0.45, 0.8, 0.2],
  drop: 0, dpos: [-0.6, 0.03, 0.35], ddir: [-0.45, 0, 0.9],
  eL: [0.8, -0.2, -0.55], eR: [-0.8, -0.2, -0.55],
  fL: [0.2, 0.07, -0.17], fR: [-0.18, 0.07, 0.21], fLr: [0, 0.38], fRr: [0, -0.2],
  kL: [0.3, 0, 1], kR: [-0.3, 0, 1],
};
const DIRECTION_KEYS = new Set(['sdir', 'edge', 'ddir']);
const EASE = {
  io: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  snap: (t) => 1 - Math.pow(1 - t, 3),
  lin: (t) => t,
};

function slerpDir(a, b, t) {
  const va = VA(a).normalize(), vb = VA(b).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(va, vb);
  return va.applyQuaternion(new THREE.Quaternion().slerp(q, t)).toArray();
}

function mixPose(a, b, t) {
  const o = {};
  for (const k in BASE) {
    if (typeof BASE[k] === 'number') o[k] = lerp(a[k], b[k], t);
    else if (DIRECTION_KEYS.has(k)) o[k] = slerpDir(a[k], b[k], t);
    else o[k] = a[k].map((v, i) => lerp(v, b[k][i], t));
  }
  return o;
}

/** keys: [[time, partialPose, easingIntoThisKey]] → sampler(time) */
function keyed(keys) {
  const full = keys.map(([t, p, e]) => [t, { ...BASE, ...p }, EASE[e || 'io']]);
  return (t) => {
    let i = 1;
    while (i < full.length - 1 && t > full[i][0]) i++;
    const [t0, a] = full[i - 1];
    const [t1, b, ease] = full[i];
    return mixPose(a, b, ease(clamp((t - t0) / (t1 - t0), 0, 1)));
  };
}

const add3 = (a, b) => a.map((v, i) => v + b[i]);
const shift = (d) => ({ hip: add3(BASE.hip, d), grip: add3(BASE.grip, d.map((v) => v * 0.8)) });

function idlePose(t) {
  const p = (t / 2.4) * TAU;
  const s = Math.sin(p), c = Math.cos(p);
  return {
    ...BASE,
    hip: [0.012 * c, 0.8 + 0.012 * s, -0.04],
    chest: [0.24 + 0.035 * s, -0.08 + 0.03 * c, 0],
    head: [-0.38 - 0.03 * s, 0.06 + 0.14 * Math.sin(p), 0.04 * c],
    jaw: 0.08 + 0.05 * Math.max(0, Math.sin(p * 2)),
    ear: 0.12 * Math.pow(Math.max(0, Math.sin(p * 3)), 6),
    clL: 0.08 + 0.04 * s, clR: 0.08 + 0.04 * s,
    grip: [-0.13, 0.79 + 0.012 * Math.sin(p - 0.6), 0.43],
    sdir: [-0.8, -0.36 + 0.03 * Math.sin(p - 0.9), 0.46],
  };
}

const WALK_DURATION = 1.2;
const STRIDE = { front: 0.27, back: -0.25, stance: 0.62 };

function walkPose(t) {
  const u = (t / WALK_DURATION) % 1;
  const foot = (offset) => {
    const q = (u + offset) % 1;
    if (q < STRIDE.stance) {
      const k = q / STRIDE.stance;
      return { z: lerp(STRIDE.front, STRIDE.back, k), y: 0.07 + 0.03 * smooth(0.75, 1, k), pitch: 0.45 * smooth(0.7, 1, k) - 0.18 * (1 - smooth(0, 0.18, k)) };
    }
    const k = (q - STRIDE.stance) / (1 - STRIDE.stance);
    return { z: lerp(STRIDE.back, STRIDE.front, EASE.io(k)), y: 0.07 + Math.sin(Math.PI * k) * 0.15 + 0.03 * (1 - k), pitch: lerp(0.45, -0.18, EASE.io(k)) };
  };
  const R = foot(0), L = foot(0.5);
  const s = Math.sin(u * TAU), c = Math.cos(u * TAU), bob = Math.cos(u * TAU * 2 - 0.5);
  return {
    ...BASE,
    hip: [-0.04 * Math.sin(u * TAU + 0.35), 0.765 - 0.025 * bob, 0],
    hipR: [0.24, 0.13 * c, 0.04 * s],
    spine: [0.32 + 0.025 * bob, -0.08 * c, -0.03 * s],
    chest: [0.27, -0.14 * c, 0],
    neck: [-0.22, 0.04 * c, 0],
    head: [-0.5 - 0.03 * bob, 0.08 * c, 0],
    ear: 0.08 * bob, jaw: 0.06,
    grip: [-0.19 + 0.04 * c, 0.75 - 0.025 * Math.cos(u * TAU * 2 - 1.3), 0.4 - 0.09 * c],
    sdir: [-0.78 + 0.08 * c, -0.3, 0.52 - 0.12 * c],
    fR: [-0.14, R.y, R.z], fL: [0.14, L.y, L.z], fRr: [R.pitch, -0.12], fLr: [L.pitch, 0.16],
  };
}

const HIT = (impact, settle, dur = 0.7) => keyed([
  [0, {}],
  [0.08, impact, 'snap'],
  [0.22, settle, 'io'],
  [dur, {}, 'io'],
]);

// Lying on the back after knockback (root already slid to z = -1)
const SUPINE = {
  root: [0, 0, -1], hip: [0, 0.17, 0], hipR: [-1.48, 0, 0], spine: [-0.05, 0, 0], chest: [-0.04, 0, 0],
  neck: [0.28, 0, 0], head: [0.2, 0.3, 0.1], jaw: 0.35, ear: -0.2,
  grip: [-0.55, 0.09, -0.3], sdir: [-0.75, 0.02, 0.66], edge: [0.66, 0, 0.75],
  lw: 0, lh: [0.6, 0.07, -0.3], eL: [1, -0.1, 0.1], eR: [-1, -0.1, 0.1],
  fL: [0.24, 0.07, 0.62], fR: [-0.26, 0.07, 0.8], fLr: [-0.2, 0.4], fRr: [-0.6, -0.4],
  kL: [0.3, 1, 0.1], kR: [-0.3, 1, 0.1],
};

// Flat on the face, weapon lost
const PRONE = {
  root: [0, 0, -0.2], hip: [0, 0.16, 0.12], hipR: [1.53, 0, 0.04], spine: [0.02, 0, 0], chest: [0, 0, 0],
  neck: [-0.35, 0.3, 0], head: [-0.45, 0.95, 0.1], jaw: 0.4, ear: -0.35,
  drop: 1, rw: 0, lw: 0, rh: [-0.48, 0.05, 0.66], lh: [0.42, 0.05, 0.88],
  eL: [1, -0.1, -0.15], eR: [-1, -0.1, -0.15],
  fL: [0.2, 0.08, -0.74], fR: [-0.24, 0.08, -0.7], fLr: [1.35, 0.3], fRr: [1.35, -0.3],
  kL: [0.2, -1, 0.2], kR: [-0.2, -1, 0.2],
};

const KNEEL = {
  root: [0, 0, -0.2], hip: [0, 0.5, -0.05], hipR: [0.2, 0, 0], spine: [0.3, 0, 0.05], chest: [0.25, 0.1, 0],
  neck: [0.2, 0, 0], head: [0.3, -0.15, 0.2], jaw: 0.45, ear: -0.3,
  drop: 1, rw: 0, lw: 0, rh: [-0.34, 0.45, 0.2], lh: [0.34, 0.45, 0.2],
  fL: [0.17, 0.09, -0.42], fR: [-0.18, 0.09, -0.4], fLr: [1.2, 0.2], fRr: [1.2, -0.2],
  kL: [0.2, -0.4, 1], kR: [-0.2, -0.4, 1],
};

const CLIPS = {
  idle: { duration: 2.4, loop: true, sample: idlePose },
  walk: { duration: WALK_DURATION, loop: true, sample: walkPose },

  attack_slash: {
    duration: 1.35,
    sample: (() => {
      const windup = {
        hip: [-0.05, 0.8, -0.13], hipR: [0.08, -0.3, 0], spine: [0.1, -0.35, 0], chest: [0.02, -0.5, -0.08],
        neck: [-0.05, 0.3, 0], head: [-0.2, 0.55, 0], jaw: 0.35, ear: -0.25,
        grip: [-0.43, 1.2, 0.02], sdir: [-0.55, 0.6, -0.58], edge: [0.6, 0, 0.8], fR: [-0.2, 0.1, 0.24],
        eR: [-1, -0.3, -0.3], eL: [0.4, -0.8, 0.2],
      };
      const strike = {
        hip: [-0.02, 0.7, 0.18], hipR: [0.26, 0, 0], spine: [0.3, 0, 0], chest: [0.22, 0.05, 0],
        head: [-0.42, 0, 0], jaw: 0.5, ear: -0.3, grip: [-0.15, 0.96, 0.72], sdir: [-0.35, 0.02, 0.94],
        edge: [0.94, 0, 0.35], fR: [-0.2, 0.07, 0.52], fLr: [0.45, 0.38],
      };
      const through = {
        hip: [0.05, 0.69, 0.2], hipR: [0.28, 0.25, 0], spine: [0.32, 0.3, 0], chest: [0.25, 0.45, 0.06],
        neck: [-0.15, -0.25, 0], head: [-0.4, -0.4, 0], jaw: 0.3,
        grip: [0.26, 0.82, 0.48], sdir: [0.86, -0.2, 0.42], edge: [0.42, 0, -0.9], fR: [-0.2, 0.07, 0.52], fLr: [0.5, 0.38],
        eR: [-0.6, -0.8, -0.2],
      };
      const follow = { ...through, chest: [0.3, 0.55, 0.08], grip: [0.3, 0.72, 0.3], sdir: [0.84, -0.36, -0.4], edge: [-0.4, 0, -0.9] };
      return keyed([
        [0, {}], [0.36, windup, 'io'], [0.5, { ...windup, chest: [0, -0.58, -0.1], grip: [-0.46, 1.23, -0.03] }, 'out'],
        [0.6, strike, 'in'], [0.69, through, 'lin'], [0.86, follow, 'out'], [0.98, follow, 'lin'], [1.35, {}, 'io'],
      ]);
    })(),
  },

  parry: {
    duration: 1.0,
    sample: (() => {
      const block = {
        hip: [0.05, 0.75, -0.2], hipR: [-0.06, -0.12, 0], spine: [0.05, -0.05, 0], chest: [-0.06, -0.1, 0],
        neck: [0.05, 0, 0], head: [-0.05, 0.05, 0], jaw: 0.3, ear: -0.35, clL: 0.2, clR: 0.2,
        grip: [-0.3, 1.1, 0.4], sdir: [0.9, 0.42, 0.04], edge: [0, 0, 1], lg: 0.6,
        eL: [1, -0.6, 0], eR: [-1, -0.6, 0], fL: [0.22, 0.07, -0.34], kL: [0.5, 0, 1],
      };
      const jolt = { ...block, hip: [0.06, 0.72, -0.26], chest: [-0.16, -0.1, 0], grip: [-0.3, 1.09, 0.32], head: [-0.15, 0.1, 0.1] };
      return keyed([[0, {}], [0.14, block, 'snap'], [0.34, block], [0.4, jolt, 'snap'], [0.6, block], [1.0, {}]]);
    })(),
  },

  knockback: {
    duration: 1.5,
    sample: (() => {
      const impact = {
        root: [0, 0, -0.14], hip: [0, 0.84, -0.12], hipR: [-0.2, 0.1, 0], spine: [-0.25, 0, 0], chest: [-0.5, 0.15, 0],
        neck: [-0.3, 0, 0], head: [-0.45, 0.2, 0], jaw: 0.55, ear: 0.4,
        lw: 0, lh: [0.7, 1.45, 0.25], grip: [-0.66, 1.3, 0.15], sdir: [-0.7, 0.7, 0.1],
      };
      const air = {
        ...impact, root: [0, 0.08, -0.62], hip: [0, 0.7, -0.05], hipR: [-0.85, 0.05, 0], spine: [-0.1, 0, 0], chest: [-0.15, 0, 0],
        neck: [0.2, 0, 0], head: [0.1, 0, 0], lh: [0.68, 1.0, -0.25], grip: [-0.66, 0.95, -0.25], sdir: [-0.9, 0.3, 0.3],
        fL: [0.24, 0.35, 0.42], fR: [-0.22, 0.55, 0.6], fLr: [-0.3, 0.3], fRr: [-0.5, -0.3], kL: [0.3, 0.5, 1], kR: [-0.3, 0.5, 1],
      };
      const land = { ...SUPINE, root: [0, 0, -0.86], hip: [0, 0.15, 0], fL: [0.24, 0.28, 0.6], fR: [-0.26, 0.4, 0.66], neck: [-0.1, 0, 0], head: [-0.1, 0.2, 0] };
      const bounce = { ...SUPINE, root: [0, 0, -0.96], hip: [0, 0.23, 0], hipR: [-1.38, 0, 0], neck: [0.45, 0, 0] };
      return keyed([
        [0, {}], [0.12, impact, 'snap'], [0.4, air, 'lin'], [0.66, land, 'in'],
        [0.84, bounce, 'out'], [1.1, SUPINE, 'io'], [1.5, { ...SUPINE, head: [0.05, 0.55, 0.15], jaw: 0.2 }, 'io'],
      ]);
    })(),
  },

  get_up: {
    duration: 2.1,
    sample: (() => {
      const lying = { ...SUPINE, head: [0.05, 0.55, 0.15], jaw: 0.2 };
      const sit = {
        ...SUPINE, root: [0, 0, -0.9], hip: [0, 0.22, 0], hipR: [-0.55, 0.15, 0], spine: [0.35, 0, 0], chest: [0.35, 0.2, 0],
        neck: [0.1, 0, 0], head: [-0.1, -0.2, -0.1], lh: [0.42, 0.08, -0.22], grip: [-0.45, 0.22, 0.2], sdir: [-0.8, -0.1, 0.6],
        eL: [0.6, 0, -1], fL: [0.28, 0.07, 0.45], fR: [-0.22, 0.07, 0.5], fLr: [0, 0.4], fRr: [0, -0.3],
      };
      const crouch = {
        root: [0, 0, -0.62], hip: [-0.03, 0.46, -0.05], hipR: [0.35, -0.1, 0], spine: [0.45, 0, 0], chest: [0.3, 0, 0],
        head: [-0.45, 0, 0], grip: [-0.4, 0.34, 0.4], sdir: [-0.3, -0.3, 0.9], lw: 0, lh: [0.36, 0.1, 0.36],
        fL: [0.24, 0.07, -0.3], fR: [-0.2, 0.07, 0.22], fLr: [0.8, 0.3],
      };
      const stumble = {
        root: [0, 0, -0.3], hip: [0.11, 0.73, 0.06], hipR: [0.2, 0.1, -0.12], spine: [0.2, 0, -0.12], chest: [0.1, 0, -0.14],
        head: [-0.3, -0.2, 0.2], grip: [-0.2, 0.7, 0.46], lw: 0.5, lh: [0.65, 1.05, 0.15], fL: [0.3, 0.12, -0.05], fR: [-0.2, 0.07, 0.16],
      };
      return keyed([
        [0, lying], [0.35, lying, 'lin'], [0.75, sit, 'io'], [1.15, crouch, 'io'],
        [1.55, stumble, 'io'], [1.82, { root: [0, 0, -0.06], hip: [-0.05, 0.76, -0.04] }, 'io'], [2.1, {}, 'io'],
      ]);
    })(),
  },

  hit_head: {
    duration: 0.7,
    sample: HIT(
      { neck: [-0.55, 0.25, 0.15], head: [-0.95, 0.65, 0.35], chest: [0.02, 0.1, 0], spine: [0.16, 0, 0], jaw: 0.55, ear: 0.55, ...shift([0, 0, -0.06]) },
      { neck: [-0.3, 0.15, 0.08], head: [-0.55, 0.35, 0.2], chest: [0.14, 0.05, 0], jaw: 0.3, ear: -0.2, ...shift([0, -0.01, -0.05]) },
    ),
  },
  hit_chest: {
    duration: 0.72,
    sample: HIT(
      { ...shift([0, 0.01, -0.14]), spine: [-0.05, 0, 0], chest: [-0.5, -0.06, 0], neck: [0.3, 0, 0], head: [-0.05, 0, 0], clL: 0.35, clR: 0.35, jaw: 0.5, ear: -0.3, grip: [-0.17, 0.86, 0.34] },
      { ...shift([0, -0.03, -0.12]), chest: [-0.2, -0.06, 0], neck: [0.1, 0, 0], head: [-0.2, 0, 0], clL: 0.25, clR: 0.25, jaw: 0.3 },
    ),
  },
  hit_abdomen: {
    duration: 0.85,
    sample: HIT(
      { hip: [0, 0.69, -0.2], hipR: [0.34, 0, 0], spine: [0.75, 0, 0], chest: [0.48, 0, 0], neck: [-0.1, 0, 0], head: [-0.25, 0, 0.15], jaw: 0.6, ear: -0.45, grip: [-0.1, 0.62, 0.42], sdir: [-0.75, -0.3, 0.6], kL: [-0.1, 0, 1], kR: [0.1, 0, 1] },
      { hip: [0, 0.66, -0.17], hipR: [0.3, 0, 0], spine: [0.65, 0, 0], chest: [0.4, 0, 0], head: [-0.15, 0, 0.1], jaw: 0.45, ear: -0.3, grip: [-0.1, 0.6, 0.42], sdir: [-0.75, -0.3, 0.6], kL: [0, 0, 1], kR: [0, 0, 1] },
      0.85,
    ),
  },
  hit_arm_left: {
    duration: 0.72,
    sample: HIT(
      { lw: 0, lh: [0.55, 1.02, -0.34], clL: 0.55, chest: [0.14, 0.55, -0.08], spine: [0.2, 0.2, 0], head: [-0.35, -0.3, -0.15], jaw: 0.45, ear: 0.3, eL: [1, 0.2, -0.3], grip: [-0.24, 0.78, 0.36] },
      { lw: 0, lh: [0.56, 0.94, -0.18], clL: 0.4, chest: [0.18, 0.35, -0.05], head: [-0.38, -0.1, -0.08], jaw: 0.25, grip: [-0.22, 0.78, 0.38] },
    ),
  },
  hit_arm_right: {
    duration: 0.72,
    sample: HIT(
      { grip: [-0.42, 0.6, 0.2], sdir: [-0.62, -0.7, 0.34], lw: 0.15, lh: [0.3, 0.95, 0.32], clR: -0.2, chest: [0.3, -0.55, 0.1], spine: [0.28, -0.18, 0], head: [-0.4, 0.4, 0.12], jaw: 0.45, ear: 0.3 },
      { grip: [-0.36, 0.6, 0.26], sdir: [-0.64, -0.66, 0.4], lw: 0.5, lh: [0.3, 0.9, 0.32], clR: -0.1, chest: [0.28, -0.35, 0.06], head: [-0.4, 0.22, 0.05], jaw: 0.25 },
    ),
  },
  hit_leg_left: {
    duration: 0.8,
    sample: HIT(
      { hip: [-0.12, 0.66, -0.03], hipR: [0.22, 0.1, -0.24], spine: [0.26, 0, 0.14], chest: [0.24, -0.05, 0.12], kL: [-1, 0, 0.55], fL: [0.22, 0.07, -0.14], fLr: [0.35, -0.15], head: [-0.4, 0.1, 0.2], jaw: 0.5, ear: -0.3, grip: [-0.24, 0.7, 0.4] },
      { hip: [-0.11, 0.69, -0.03], hipR: [0.2, 0.05, -0.16], spine: [0.26, 0, 0.1], chest: [0.24, -0.08, 0.08], kL: [-0.6, 0, 0.8], head: [-0.38, 0.08, 0.12], jaw: 0.3, grip: [-0.22, 0.73, 0.41] },
      0.8,
    ),
  },
  hit_leg_right: {
    duration: 0.85,
    sample: keyed([
      [0, {}],
      [0.1, { hip: [0.11, 0.66, -0.05], hipR: [0.22, -0.1, 0.24], spine: [0.26, 0, -0.14], chest: [0.24, -0.05, -0.12], kR: [1, 0, 0.55], fRr: [0.35, 0.15], head: [-0.4, 0, -0.2], jaw: 0.5, ear: -0.3, grip: [-0.1, 0.68, 0.44] }, 'snap'],
      [0.26, { hip: [0.1, 0.83, -0.08], hipR: [0.18, -0.05, 0.1], fR: [-0.21, 0.27, 0.06], fRr: [0.7, -0.2], kR: [0.1, 0, 1], head: [-0.42, 0, -0.08], grip: [-0.16, 0.88, 0.42], lh: [0.5, 1.0, 0.1], jaw: 0.25 }],
      [0.46, { hip: [0.06, 0.74, -0.08], fR: [-0.2, 0.07, 0.08], fRr: [0, -0.2], grip: [-0.14, 0.75, 0.42] }, 'in'],
      [0.85, {}],
    ]),
  },

  death: {
    duration: 3.2,
    sample: (() => {
      const struck = { hip: [0, 0.83, -0.1], hipR: [-0.1, 0.15, 0], spine: [-0.15, 0, 0], chest: [-0.45, 0.25, 0], neck: [-0.4, 0, 0], head: [-0.6, 0.3, 0.2], jaw: 0.6, ear: 0.45, lw: 0, lh: [0.6, 1.3, 0], grip: [-0.55, 1.1, 0.2], sdir: [-0.8, 0.3, 0.4] };
      const stagger = { root: [0, 0, -0.26], hip: [0.09, 0.76, -0.1], hipR: [0, -0.2, 0.14], spine: [0.1, 0, 0.1], chest: [-0.1, -0.2, 0.12], head: [-0.1, -0.35, -0.3], jaw: 0.4, lw: 0, lh: [0.55, 0.9, 0.1], grip: [-0.52, 0.85, 0.2], sdir: [-0.7, -0.4, 0.55], fL: [0.3, 0.07, -0.38], fR: [-0.18, 0.11, 0.06] };
      const sway = { root: [0, 0, -0.22], hip: [-0.08, 0.72, 0], hipR: [0.2, 0.15, -0.1], spine: [0.35, 0, -0.08], chest: [0.3, 0.2, -0.08], head: [0.15, 0.25, 0.25], jaw: 0.5, ear: -0.2, lw: 0, lh: [0.38, 0.62, 0.3], grip: [-0.45, 0.62, 0.32], sdir: [-0.55, -0.65, 0.52], fL: [0.22, 0.07, -0.34], fR: [-0.2, 0.07, 0.04] };
      const release = { ...sway, hip: [-0.05, 0.66, 0], drop: 0.04, rw: 0.3, rh: [-0.46, 0.66, 0.25] };
      const teeter = { ...KNEEL, hip: [0.02, 0.5, 0], hipR: [0.05, 0, 0.05], spine: [0.05, 0, 0], chest: [-0.1, 0, 0], head: [-0.35, 0.1, -0.2], rh: [-0.32, 0.36, 0.05], lh: [0.32, 0.36, 0.05] };
      const falling = { ...KNEEL, root: [0, 0, -0.2], hip: [0, 0.38, 0.1], hipR: [0.95, 0, 0], spine: [0.1, 0, 0], chest: [0.05, 0, 0], neck: [-0.3, 0, 0], head: [-0.4, 0.3, 0], rh: [-0.42, 0.22, 0.6], lh: [0.42, 0.22, 0.62], eL: [1, 0.3, -0.3], eR: [-1, 0.3, -0.3], fL: [0.19, 0.08, -0.56], fR: [-0.21, 0.08, -0.54], kL: [0.2, -1, 0.5], kR: [-0.2, -1, 0.5] };
      return keyed([
        [0, {}], [0.14, struck, 'snap'], [0.5, stagger, 'io'], [0.95, sway, 'io'], [1.1, release, 'lin'],
        [1.45, { ...KNEEL, drop: 1 }, 'in'], [1.6, { ...KNEEL, hip: [0, 0.53, -0.06] }, 'out'], [2.0, teeter, 'io'],
        [2.3, falling, 'in'], [2.55, PRONE, 'in'], [2.72, { ...PRONE, hip: [0, 0.21, 0.12], neck: [-0.55, 0.3, 0], jaw: 0.55 }, 'out'],
        [2.92, PRONE, 'in'], [3.2, { ...PRONE, jaw: 0.3, ear: -0.5 }, 'io'],
      ]);
    })(),
  },
};

export const GOBLIN_CLIPS = Object.keys(CLIPS);
export const HIT_PARTS = ['head', 'chest', 'abdomen', 'arm_left', 'arm_right', 'leg_left', 'leg_right'];
const DOWNED = new Set(['knockback', 'get_up', 'death']);

/* ================================================================ character */
export class GoblinCharacter {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'GoblinCharacter';
    this.mesh = this.root;
    this.mixer = null;
    this.actions = {};
    this.clips = {};
    this.currentAction = null;
    this.currentName = null;
    this.locomotion = 'idle';
    this.autoRecover = true;
    this.onStateChange = null;
    /** ground speed (units/s) that matches the in-place walk cycle */
    this.walkSpeed = (STRIDE.front - STRIDE.back) / (STRIDE.stance * WALK_DURATION);

    this._weights = new Map();
    this._fade = 0;
    this._bones = {};
    this._parts = new Map();

    this._buildMesh();
    this._buildAnimations();
    this.play('idle', 0);
    this.update(0);
  }

  /* ---------------------------------------------------------------- state API */
  play(name, crossfadeDuration = 0.2, loop = CLIPS[name]?.loop ?? false) {
    const action = this.actions[name];
    if (!action) return false;
    action.enabled = true;
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = true;
    action.play();
    if (!this._weights.has(action)) this._weights.set(action, 0);
    this._fade = crossfadeDuration;
    this.currentAction = action;
    this.currentName = name;
    if (name === 'walk' || name === 'idle') this.locomotion = name;
    this._applyWeights(0);
    this.onStateChange?.(name);
    return true;
  }

  /** bodyPart: head | chest | abdomen | arm_left | arm_right | leg_left | leg_right */
  playHitReaction(bodyPart) {
    if (DOWNED.has(this.currentName) || !HIT_PARTS.includes(bodyPart)) return false;
    return this.play(`hit_${bodyPart}`, 0.06, false);
  }

  update(delta) {
    this._applyWeights(delta);
    this.mixer.update(delta);
    this.root.updateMatrixWorld(true);
    this._simulate(delta);
  }

  dispose() {
    this.mixer.stopAllAction();
    const mats = new Set();
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        mats.add(o.material);
      }
    });
    mats.forEach((m) => {
      m.map?.dispose();
      m.bumpMap?.dispose();
      m.dispose();
    });
    this.skeleton.dispose();
  }

  // Own weight ramp: weights always sum to 1, even when fades are interrupted.
  _applyWeights(delta) {
    const cur = this.currentAction;
    if (!cur) return;
    let w = this._fade <= 0 ? 1 : Math.min(1, this._weights.get(cur) + delta / this._fade);
    let rest = 0;
    for (const [a, v] of this._weights) if (a !== cur) rest += v;
    if (rest <= 1e-5) w = 1;
    for (const [a, v] of this._weights) {
      const nv = a === cur ? w : (v / (rest || 1)) * (1 - w);
      if (a !== cur && nv <= 1e-4) {
        a.stop();
        this._weights.delete(a);
      } else {
        this._weights.set(a, nv);
        a.setEffectiveWeight(nv);
      }
    }
  }

  _onFinished({ action }) {
    if (action !== this.currentAction) return;
    const name = this.currentName;
    if (name === 'death') return;
    if (name === 'knockback') {
      if (this.autoRecover) this.play('get_up', 0.15, false);
      return;
    }
    this.play(this.locomotion, name === 'get_up' ? 0.3 : 0.18);
  }

  /* -------------------------------------------------------------------- build */
  _buildRig() {
    for (const [name, [parent, p]] of Object.entries(RIG)) {
      const b = new THREE.Bone();
      b.name = name;
      b.position.fromArray(p);
      if (parent) {
        b.position.sub(VA(RIG[parent][1]));
        this._bones[parent].add(b);
      } else this.root.add(b);
      this._bones[name] = b;
    }
    this.root.updateMatrixWorld(true);
    const list = Object.values(this._bones);
    this._boneIndex = Object.fromEntries(list.map((b, i) => [b.name, i]));
    this.skeleton = new THREE.Skeleton(list);
  }

  /** Queue rigid geometry (bone-local space). Merged per bone+material at the end. */
  _add(bone, mat, geo, color) {
    if (color || !geo.attributes.color) paint(geo, color || '#ffffff');
    const key = `${bone}|${mat}`;
    if (!this._parts.has(key)) this._parts.set(key, []);
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
    this._parts.get(key).push(g);
  }

  /** Queue geometry authored in bind-pose WORLD space onto a bone. */
  _addW(bone, mat, geo, color) {
    const p = RIG[bone][1];
    geo.translate(-p[0], -p[1], -p[2]);
    this._add(bone, mat, geo, color);
  }

  _finalizeParts() {
    for (const [key, list] of this._parts) {
      const [bone, mat] = key.split('|');
      const mesh = new THREE.Mesh(mergeGeometries(list), this.materials[mat]);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.bone = bone;
      this._bones[bone].add(mesh);
      list.forEach((g) => g.dispose());
    }
    this._parts.clear();
  }

  _skinned(geo, mat) {
    const mesh = new THREE.SkinnedMesh(geo, this.materials[mat]);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    mesh.bind(this.skeleton, new THREE.Matrix4());
    return mesh;
  }

  /** Grid surface (bind-pose space) with per-vertex bone weights. fn(u,v) -> {p, w:{bone:weight}, ao} */
  _sheet(nu, nv, fn, mat, closed = false) {
    const pos = [], uv = [], col = [], si = [], sw = [], idx = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const { p, w, ao = 1 } = fn(i / nu, j / nv);
        pos.push(p.x, p.y, p.z);
        uv.push(i / nu, j / nv);
        col.push(ao, ao, ao);
        const e = Object.entries(w).filter(([, v]) => v > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
        const sum = e.reduce((s, [, v]) => s + v, 0);
        for (let k = 0; k < 4; k++) {
          si.push(e[k] ? this._boneIndex[e[k][0]] : 0);
          sw.push(e[k] ? e[k][1] / sum : 0);
        }
      }
    const W = nu + 1;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * W + i, b = a + W;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (closed) {
      const n = g.attributes.normal;
      for (let j = 0; j <= nv; j++) {
        const a = j * W, b = a + nu;
        const s = V().fromBufferAttribute(n, a).add(V().fromBufferAttribute(n, b)).normalize();
        n.setXYZ(a, s.x, s.y, s.z);
        n.setXYZ(b, s.x, s.y, s.z);
      }
    }
    return this._skinned(g, mat);
  }

  _buildMesh() {
    this.materials = makeMaterials();
    this._buildRig();
    this._buildBody();
    this._buildHead();
    this._buildHandsFeet();
    this._buildClothing();
    this._buildAccessories();
    this._buildSword();
    this._finalizeParts();
    this._initDanglers();
  }

  _buildBody() {
    // Torso loft: [y, centreZ, radiusX, radiusZ]  (listed bottom → top)
    const T = [
      [0.86, 0, 0.02, 0.02], [0.885, 0, 0.11, 0.075], [0.96, -0.005, 0.145, 0.105], [1.04, 0, 0.108, 0.082],
      [1.13, 0.008, 0.106, 0.084], [1.23, -0.008, 0.155, 0.118], [1.34, -0.025, 0.2, 0.145], [1.42, -0.03, 0.185, 0.13],
      [1.48, -0.022, 0.115, 0.09], [1.53, 0, 0.062, 0.062], [1.61, 0.02, 0.055, 0.058], [1.66, 0.025, 0.04, 0.04],
    ];
    const at = (y) => {
      let i = 1;
      while (i < T.length - 1 && y > T[i][0]) i++;
      const t = EASE.io(clamp((y - T[i - 1][0]) / (T[i][0] - T[i - 1][0]), 0, 1)) * 0.5 + clamp((y - T[i - 1][0]) / (T[i][0] - T[i - 1][0]), 0, 1) * 0.5;
      return [1, 2, 3].map((k) => lerp(T[i - 1][k], T[i][k], t));
    };
    this._torsoAt = at;
    this._sheet(36, 56, (u, v) => {
      const y = lerp(0.86, 1.66, v);
      const a = u * TAU;
      const s = Math.sin(a), c = Math.cos(a); // a = 0 is the front
      const [cz, rx, rz] = at(y);
      let k = 1, ao = 1;
      const front = Math.max(0, c), back = Math.max(0, -c);
      // ribs, sternum, spine knobs, pecs, shoulder blades
      const ribZone = smooth(1.14, 1.2, y) * (1 - smooth(1.29, 1.34, y));
      const rib = Math.sin((y + Math.abs(s) * 0.045) * 165) * ribZone * smooth(0.25, 0.7, Math.abs(s));
      k += rib * 0.035;
      ao -= Math.max(0, -rib) * 0.28;
      const sternum = gauss(s, 0.1) * front * smooth(1.08, 1.2, y) * (1 - smooth(1.42, 1.47, y));
      k -= sternum * 0.06;
      ao -= sternum * 0.22;
      k += front * gauss(Math.abs(s) - 0.5, 0.3) * gauss(y - 1.36, 0.045) * 0.11;
      ao -= front * gauss(y - 1.3, 0.018) * gauss(Math.abs(s) - 0.45, 0.35) * 0.25;
      const spineKnob = back * gauss(s, 0.12) * smooth(1.05, 1.15, y) * (1 - smooth(1.46, 1.52, y));
      k += spineKnob * (0.06 + 0.06 * Math.max(0, Math.sin(y * 130)));
      k += back * gauss(Math.abs(s) - 0.55, 0.25) * gauss(y - 1.34, 0.07) * 0.12;
      const hump = back * gauss(y - 1.37, 0.09) * 0.045;
      ao -= gauss(y - 1.06, 0.05) * 0.18 + (1 - smooth(0.9, 0.98, y)) * 0.3;
      ao -= gauss(y - 1.5, 0.025) * 0.2;
      const w = {};
      const sp = smooth(1.02, 1.12, y), ch = smooth(1.17, 1.3, y), nk = smooth(1.47, 1.55, y), hd = smooth(1.59, 1.66, y);
      w.hips = 1 - sp;
      w.spine = sp * (1 - ch);
      w.chest = ch * (1 - nk);
      w.neck = nk * (1 - hd);
      w.head = hd;
      return { p: V(s * rx * k, y, cz + c * rz * k - hump), w, ao };
    }, 'skin', true);

    // collarbones & neck tendons
    for (const s of [1, -1]) {
      this._addW('chest', 'skin', tube([[s * 0.015, 1.425, 0.1], [s * 0.085, 1.45, 0.082], [s * 0.17, 1.45, 0.04]], 0.015, 8, 6));
      this._addW('neck', 'skin', tube([[s * 0.02, 1.47, 0.07], [s * 0.04, 1.55, 0.06], [s * 0.065, 1.61, 0.03]], 0.014, 8, 6));
    }

    // ---- skinned limbs: profile = [y, radius, zOffset]
    const limb = (x, profile, parts, modFn) => {
      const top = profile[0][0], bottom = profile[profile.length - 1][0];
      this._sheet(14, 44, (u, v) => {
        const y = lerp(bottom, top, v);
        let i = 1;
        while (i < profile.length - 1 && y < profile[i][0]) i++;
        const A = profile[i - 1], B = profile[i];
        const t = EASE.io(clamp((A[0] - y) / (A[0] - B[0]), 0, 1));
        const r = lerp(A[1], B[1], t), oz = lerp(A[2], B[2], t);
        const a = u * TAU;
        const s = Math.sin(a), c = Math.cos(a);
        const { k = 1, ao = 1 } = modFn(y, s, c);
        return { p: V(x + s * r * k, y, c * r * k + oz), w: parts(y), ao };
      }, 'skin', true);
    };

    for (const [S, s] of [['L', 1], ['R', -1]]) {
      limb(s * 0.22, [
        [1.485, 0.012, 0], [1.455, 0.062, 0], [1.4, 0.072, 0], [1.33, 0.05, 0.004], [1.23, 0.062, 0.012], [1.12, 0.04, 0],
        [1.02, 0.042, -0.006], [0.94, 0.062, 0.004], [0.84, 0.047, 0], [0.7, 0.028, 0], [0.63, 0.031, 0], [0.6, 0.015, 0],
      ], (y) => {
        const cl = smooth(1.4, 1.5, y) * 0.5;
        const up = smooth(0.965, 1.075, y);
        const hand = 1 - smooth(0.62, 0.69, y);
        return { [`clavicle${S}`]: cl, [`upperArm${S}`]: up * (1 - cl), [`forearm${S}`]: (1 - up) * (1 - hand), [`hand${S}`]: hand * 0.6 };
      }, (y, sn, c) => ({
        k: 1 + gauss(y - 1.02, 0.03) * Math.max(0, -c) * 0.3 + gauss(y - 0.8, 0.1) * Math.sin(Math.atan2(sn, c) * 4) * 0.05,
        ao: 1 - gauss(y - 1.02, 0.03) * Math.max(0, c) * 0.35 - gauss(y - 1.33, 0.025) * 0.15,
      }));

      limb(s * 0.11, [
        [1.0, 0.02, 0], [0.95, 0.082, 0], [0.86, 0.088, 0.006], [0.7, 0.064, 0.008], [0.55, 0.044, 0], [0.5, 0.053, 0.006],
        [0.45, 0.045, -0.004], [0.37, 0.066, -0.016], [0.25, 0.042, -0.006], [0.11, 0.029, 0], [0.06, 0.035, 0], [0.04, 0.012, 0],
      ], (y) => {
        const hip = smooth(0.89, 1.0, y) * 0.8;
        const th = smooth(0.445, 0.555, y);
        const ft = 1 - smooth(0.05, 0.13, y);
        return { hips: hip, [`thigh${S}`]: th * (1 - hip), [`shin${S}`]: (1 - th) * (1 - ft), [`foot${S}`]: ft };
      }, (y, sn, c) => ({
        k: 1 + gauss(y - 0.5, 0.025) * Math.max(0, c) ** 3 * 0.22 + gauss(y - 0.72, 0.12) * gauss(c - 0.8, 0.3) * 0.08,
        ao: 1 - gauss(y - 0.5, 0.03) * Math.max(0, -c) * 0.35 - gauss(y - 0.93, 0.06) * 0.2,
      }));
    }
  }

  _buildHead() {
    const H = VA(RIG.head[1]);
    const J = VA(RIG.jaw[1]).sub(H);
    const C = V(0, 0.095, 0.022);
    const mouthY = (x) => 0.022 + x * x * 3.6;
    const dir = (x, y, z) => V(x, y, z).normalize();
    const spot = (d, x, y, z, s) => gauss(d.distanceTo(dir(x, y, z)), s);

    const head = sculpt(56, 44, (d) => {
      const p = V(d.x * 0.138, d.y * 0.152, d.z * 0.14);
      p.x *= 1 - 0.18 * Math.max(0, -d.y);
      let push = 0, ao = 1;
      for (const s of [1, -1]) {
        const socket = spot(d, s * 0.4, 0.06, 0.9, 0.22);
        push -= socket * 0.028;
        ao -= socket * 0.4;
        push += spot(d, s * 0.34, 0.34, 0.88, 0.2) * 0.022;
        push += spot(d, s * 0.72, -0.14, 0.68, 0.22) * 0.022;
        push -= spot(d, s * 0.62, -0.45, 0.65, 0.2) * 0.012;
        const fold = spot(d, s * 0.33, -0.28, 0.9, 0.09);
        ao -= fold * 0.35;
        push -= fold * 0.006;
      }
      const forehead = smooth(0.36, 0.5, d.y) * (1 - smooth(0.62, 0.75, d.y)) * smooth(0.5, 0.85, d.z);
      const wr = Math.sin(d.y * 55 + d.x * d.x * 8);
      push += wr * forehead * 0.0028;
      ao -= Math.max(0, -wr) * forehead * 0.28;
      p.addScaledVector(d, push).add(C);
      // open mouth: flatten the underside of the face along a grinning curve
      if (p.z > 0.035 && p.y < mouthY(p.x)) {
        ao *= 1 - smooth(0, 0.02, mouthY(p.x) - p.y) * 0.75;
        p.y = mouthY(p.x);
        p.z -= 0.01;
      }
      return { p, ao };
    });
    this._add('head', 'skin', head);

    // cavity
    this._add('head', 'clay', ball(1, 0.082, 0.045, 0.072).translate(0, 0.022, 0.065), COL.mouth);

    // crooked hooked nose
    const nose = [[0, 0.128, 0.142], [0.007, 0.108, 0.188], [-0.004, 0.084, 0.212], [0.006, 0.058, 0.232], [0.004, 0.036, 0.219]];
    this._add('head', 'skin', tube(nose, (t) => (t < 0.8 ? lerp(0.015, 0.028, Math.pow(t / 0.8, 1.6)) + gauss(t - 0.3, 0.1) * 0.005 : lerp(0.028, 0.01, (t - 0.8) / 0.2)), 24, 12));
    for (const s of [1, -1]) {
      this._add('head', 'skin', ball(0.019, 1, 0.85, 1).translate(s * 0.022, 0.056, 0.184));
      this._add('head', 'clay', ball(0.008, 1, 0.5, 1).translate(s * 0.02, 0.042, 0.196), COL.mouth);

      // eyes: glossy eyeball, iris, slit pupil, heavy lids
      const e = V(s * 0.052, 0.103, 0.119);
      this._add('head', 'gloss', ball(0.028, 1.05, 0.95, 1).translate(e.x, e.y, e.z), COL.eye);
      const look = V(-s * 0.12, -0.05, 1).normalize();
      const iris = e.clone().addScaledVector(look, 0.0255);
      this._add('head', 'gloss', ball(0.01, 1, 1, 0.45).translate(iris.x, iris.y, iris.z), COL.iris);
      this._add('head', 'gloss', ball(0.005, 0.8, 1.15, 0.5).translate(iris.x + look.x * 0.004, iris.y, iris.z + 0.0042), COL.pupil);
      this._add('head', 'skin', tube([[s * 0.022, 0.104, 0.14], [s * 0.05, 0.121, 0.146], [s * 0.084, 0.119, 0.126]], 0.0065, 10, 6));
      this._add('head', 'skin', tube([[s * 0.024, 0.093, 0.138], [s * 0.052, 0.08, 0.14], [s * 0.082, 0.096, 0.125]], 0.0045, 10, 6));
      // angry brow ridge & cheek crease
      this._add('head', 'skin', tube([[s * 0.006, 0.12, 0.152], [s * 0.038, 0.13, 0.162], [s * 0.08, 0.152, 0.138], [s * 0.112, 0.14, 0.095]], (t) => 0.0115 * Math.sin(Math.PI * (0.15 + t * 0.75)), 14, 8));
      this._add('head', 'skin', tube([[s * 0.036, 0.062, 0.17], [s * 0.072, 0.05, 0.14], [s * 0.096, 0.05, 0.1]], (t) => 0.01 * Math.sin(Math.PI * (0.1 + t * 0.8)), 10, 6));
    }

    // lips
    const upper = [-0.092, -0.066, -0.035, 0, 0.035, 0.066, 0.092].map((x) => V(x, mouthY(x) + 0.001, 0.152 - x * x * 7.5));
    this._add('head', 'skin', tube(upper, (t) => 0.004 + 0.003 * Math.sin(Math.PI * t), 24, 7), '#b9a890');

    // teeth (jagged, uneven)
    const r = rng(11);
    const curveU = new THREE.CatmullRomCurve3(upper);
    for (let i = 0; i < 13; i++) {
      if (i === 8) continue; // missing tooth
      const p = curveU.getPoint(0.06 + (i / 12) * 0.88);
      p.z -= 0.006;
      p.y -= 0.002;
      const fang = i === 3 || i === 9;
      this._add('head', 'clay', cone(fang ? 0.0075 : 0.0062, (fang ? 0.031 : 0.017) * (0.8 + r() * 0.4), p, V((r() - 0.5) * 0.3, -1, 0.1), 5), COL.tooth);
    }

    // ---- jaw (own bone)
    const jl = (x, y, z) => V(x, y, z).sub(J);
    const lower = [jl(-0.094, 0.05, 0.08), jl(-0.068, 0.012, 0.125), jl(-0.035, -0.01, 0.146), jl(0, -0.016, 0.151), jl(0.035, -0.01, 0.146), jl(0.068, 0.012, 0.125), jl(0.094, 0.05, 0.08)];
    this._add('jaw', 'skin', tube(lower, (t) => 0.007 + 0.0055 * Math.sin(Math.PI * t), 26, 8));
    this._add('jaw', 'skin', ball(1, 0.082, 0.038, 0.078, 22, 14).translate(...jl(0, -0.033, 0.072).toArray()));
    this._add('jaw', 'skin', ball(1, 0.042, 0.035, 0.038).translate(...jl(0, -0.044, 0.128).toArray()));
    this._add('jaw', 'clay', ball(1, 0.04, 0.012, 0.055).translate(...jl(0, -0.001, 0.085).toArray()), '#6b2a22');
    const curveL = new THREE.CatmullRomCurve3(lower);
    for (let i = 0; i < 11; i++) {
      if (i === 3) continue;
      const p = curveL.getPoint(0.1 + (i / 10) * 0.8);
      p.z -= 0.009;
      p.y += 0.008;
      const fang = i === 2 || i === 8;
      this._add('jaw', 'clay', cone(fang ? 0.007 : 0.0056, (fang ? 0.03 : 0.015) * (0.8 + r() * 0.4), p, V((r() - 0.5) * 0.3, 1, 0.05), 5), COL.tooth);
    }

    // ---- long pointed ears
    for (const [bone, s] of [['earL', 1], ['earR', -1]]) {
      const axis = V(s, 0.32, -0.28).normalize();
      const up = V(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
      const nrm = V().crossVectors(axis, up).multiplyScalar(s).normalize();
      if (nrm.z < 0) nrm.negate();
      const make = (front) => {
        const g = new THREE.PlaneGeometry(1, 1, 12, 8);
        const pos = g.attributes.position;
        const col = [];
        const skinC = new THREE.Color(1, 1, 1);
        const inner = new THREE.Color(COL.skinPink);
        const base = new THREE.Color(COL.skin);
        for (let i = 0; i < pos.count; i++) {
          const u = pos.getX(i) + 0.5, v = pos.getY(i) * 2;
          const w = 0.052 * Math.pow(1 - u, 0.75) * (0.7 + 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.3)));
          const cup = front ? -0.022 * (1 - v * v) * (1 - u) + 0.004 : -0.03 * (1 - v * v) * (1 - u) - 0.008 * (1 - u) - 0.001;
          const p = axis.clone().multiplyScalar(u * 0.25 - 0.015)
            .addScaledVector(up, v * w + u * u * 0.035)
            .addScaledVector(nrm, cup + (1 - v * v) * 0.003);
          pos.setXYZ(i, p.x, p.y, p.z);
          const k = front ? (1 - smooth(0.45, 0.95, Math.abs(v))) : 0;
          const c = front ? base.clone().lerp(inner, clamp(k + u * 0.7, 0, 1)) : skinC;
          col.push(c.r, c.g, c.b);
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        if ((s > 0) !== front) g.index.array.reverse();
        g.computeVertexNormals();
        return g;
      };
      this._add(bone, 'clay', make(true));
      this._add(bone, 'skin', make(false));
      for (const v of [1, -1]) {
        const pts = [0, 0.25, 0.5, 0.75, 1].map((u) => {
          const w = 0.052 * Math.pow(1 - u, 0.75) * (0.7 + 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.3)));
          return axis.clone().multiplyScalar(u * 0.25 - 0.015).addScaledVector(up, v * w + u * u * 0.035).addScaledVector(nrm, -0.001);
        });
        this._add(bone, 'skin', tube(pts, (t) => 0.0085 * (1 - t) + 0.002, 14, 6));
      }
    }

    // ---- dreadlock hair
    const hr = rng(42);
    const onSkull = (az, el, k = 1) => V(Math.sin(az) * Math.cos(el) * 0.138 * k, Math.sin(el) * 0.152 * k, Math.cos(az) * Math.cos(el) * 0.14 * k).add(C);
    const lock = (bone, pts, rad, color) => {
      const off = VA(RIG[bone][1]).sub(H);
      const rel = pts.map((p) => p.clone().sub(off));
      const ph = hr() * 6;
      this._add(bone, 'clay', tube(rel, (t) => rad * (1 - t * 0.78) * (1 + 0.14 * Math.sin(t * 38 + ph)), 16, 6), color);
    };
    const jit = (s) => V((hr() - 0.5) * s, (hr() - 0.5) * s, (hr() - 0.5) * s);
    // scalp cap
    this._add('head', 'clay', sculpt(28, 20, (d) => {
      const covered = d.y > 0.62 - (d.z < 0 ? -d.z * 0.95 : 0) + Math.max(0, d.z) * 0.22;
      const k = covered ? 1.045 + 0.02 * Math.sin(d.x * 40) : 0.9;
      return { p: V(d.x * 0.138 * k, d.y * 0.152 * k, d.z * 0.14 * k).add(C) };
    }), COL.hair);
    // swept-back locks falling over the shoulders
    for (let i = 0; i < 62; i++) {
      const az = Math.PI + (hr() - 0.5) * 4.4;
      const el = 0.25 + hr() * 1.05;
      const p0 = onSkull(az, el);
      const out = V(Math.sin(az), 0, Math.cos(az));
      const p1 = onSkull(az, el, 1.22).add(V(0, 0.02, -0.015)).add(jit(0.03));
      const p2 = p1.clone().addScaledVector(out, 0.035).add(V(0, -0.07 - hr() * 0.04, -0.035)).add(jit(0.04));
      const p3 = p2.clone().addScaledVector(out, 0.02 + hr() * 0.05).add(V(0, -0.06 - hr() * 0.1, -0.02)).add(jit(0.07));
      const side = Math.sin(az);
      const bone = side > 0.55 ? 'hairL' : side < -0.55 ? 'hairR' : 'hairB';
      lock(bone, [p0, p1, p2, p3], 0.0105 + hr() * 0.005, i % 3 ? COL.hair : COL.hair2);
    }
    // wild spikes on the crown
    for (let i = 0; i < 26; i++) {
      const az = hr() * TAU, el = 0.95 + hr() * 0.55;
      const p0 = onSkull(az, el);
      const n = p0.clone().sub(C).normalize();
      const p1 = p0.clone().addScaledVector(n, 0.038).add(V(0, 0.01, -0.025));
      const p2 = p1.clone().addScaledVector(n, 0.022 + hr() * 0.03).add(V(0, 0, -0.04)).add(jit(0.07));
      lock('head', [p0, p1, p2], 0.01, i % 2 ? COL.hair : COL.hair2);
    }
    // two locks framing the face
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) {
        const p0 = onSkull(s * (0.55 + i * 0.22), 0.82 - i * 0.04);
        const p1 = V(s * (0.125 + i * 0.008), 0.14, 0.1 - i * 0.028);
        const p2 = V(s * (0.14 + i * 0.012), 0.02, 0.085 - i * 0.026).add(jit(0.02));
        const p3 = V(s * (0.15 + hr() * 0.04), -0.1 - hr() * 0.07, 0.09 - i * 0.02).add(jit(0.03));
        lock(s > 0 ? 'hairL' : 'hairR', [p0, p1, p2, p3], 0.012, i % 2 ? COL.hair : COL.hair2);
      }
    }

    // ---- headband cords
    const band = (tilt, lift, k) => {
      const pts = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const el = Math.asin(clamp(lift + Math.sin(a) * tilt, -1, 1));
        pts.push(onSkull(a, el, k));
      }
      this._add('head', 'clay', tube(pts, 0.0055, 64, 6, true), COL.cord);
    };
    band(0.06, 0.53, 1.085);
    band(-0.1, 0.56, 1.095);
    const knot = onSkull(0.12, 0.6, 1.1);
    this._add('head', 'clay', ball(0.013).translate(knot.x, knot.y, knot.z), COL.cord);
    for (const s of [1, -1])
      this._add('head', 'clay', tube([knot, knot.clone().add(V(s * 0.018, -0.02, 0.014)), knot.clone().add(V(s * 0.03, -0.045, 0.008))], 0.004, 8, 5), COL.cord);
  }

  _buildHandsFeet() {
    for (const [S, s] of [['L', -1], ['R', 1]]) {
      // hand: fingers curl around the grip axis (local Z). s = palm direction on X.
      const bone = `hand${S}`;
      const G = GRIP[S];
      this._add(bone, 'skin', ball(1, 0.023, 0.05, 0.052).translate(-s * 0.008, -0.043, 0.002));
      const around = (deg, rad, z) => {
        const a = THREE.MathUtils.degToRad(deg);
        // 180° = back of hand, 270° = below the grip, 360° = palm side
        return V(G.x + s * Math.cos(a) * rad, G.y + Math.sin(a) * rad, z);
      };
      for (let f = 0; f < 4; f++) {
        const z = 0.036 - f * 0.025;
        const len = f === 3 ? 0.9 : 1;
        const pts = [V(-s * 0.012, -0.03, z * 0.7), around(168, 0.047, z), around(215, 0.046, z), around(280, 0.042, z), around(280 + 75 * len, 0.038, z)];
        this._add(bone, 'skin', tube(pts, (t) => (0.0145 - t * 0.0055) * (1 + 0.16 * Math.max(0, Math.sin(t * 17))), 16, 7));
        const tip = pts[4];
        const tdir = tip.clone().sub(around(280 + 45 * len, 0.038, z));
        this._add(bone, 'clay', cone(0.0065, 0.022, tip, tdir, 5), COL.claw);
        this._add(bone, 'skin', ball(0.0135).translate(...around(172, 0.047, z).toArray()));
      }
      const thumb = [V(s * 0.004, -0.028, 0.036), around(75, 0.05, 0.055), around(20, 0.042, 0.052), around(-35, 0.038, 0.044)];
      this._add(bone, 'skin', tube(thumb, (t) => 0.019 - t * 0.01, 12, 7));
      this._add(bone, 'clay', cone(0.0065, 0.022, thumb[3], thumb[3].clone().sub(thumb[2]), 5), COL.claw);

      // bare foot: sole sits 0.07 below the ankle
      const foot = `foot${S}`;
      const out = S === 'L' ? 1 : -1;
      this._add(foot, 'skin', ball(1, 0.045, 0.04, 0.05).translate(0, -0.032, -0.012));
      this._add(foot, 'skin', tube([[0, -0.005, 0], [0, -0.035, 0.055], [out * 0.004, -0.045, 0.11]], (t) => 0.035 + t * 0.008, 10, 10));
      this._add(foot, 'skin', ball(1, 0.062, 0.025, 0.05).translate(out * 0.004, -0.046, 0.108));
      for (let i = 0; i < 5; i++) {
        const x = out * (-0.044 + i * 0.022);
        const big = i === 0;
        const L = big ? 0.075 : 0.062 - i * 0.006;
        const pts = [V(x * 0.9, -0.042, 0.11), V(x * 1.12, -0.04, 0.12 + L * 0.55), V(x * 1.22, -0.056, 0.122 + L)];
        this._add(foot, 'skin', tube(pts, big ? 0.018 : 0.0128, 8, 7));
        this._add(foot, 'clay', ball(1, big ? 0.01 : 0.0072, 0.005, 0.013).translate(x * 1.22, -0.047, 0.124 + L), COL.claw);
      }
    }
  }

  _buildClothing() {
    const noise = (x) => Math.abs(((x % 1) + 1) % 1 - 0.5) * 2;

    // tan sash + dark waist wrap (skinned to hips/spine)
    const wrap = (y0, y1, grow, color, wobble) => {
      const m = this._sheet(32, 6, (u, v) => {
        const a = u * TAU;
        const y = lerp(y0, y1, v) + Math.sin(a * 2 + 1) * wobble;
        const [cz, rx, rz] = this._torsoAt(y);
        const k = 1 + 0.035 * Math.sin(v * 16 + a * 3) * Math.sin(Math.PI * v);
        const sp = smooth(1.02, 1.12, y);
        return { p: V(Math.sin(a) * (rx + grow) * k, y, cz + Math.cos(a) * (rz + grow) * k), w: { hips: 1 - sp, spine: sp }, ao: 1 - 0.25 * Math.max(0, Math.sin(v * 16 + a * 3)) };
      }, 'cloth', true);
      if (color) {
        m.material = m.material.clone();
        m.material.color.set(color);
      }
    };
    wrap(1.01, 1.11, 0.012, COL.sash, 0.012);
    wrap(0.9, 1.02, 0.016, null, 0.006);
    this._addW('hips', 'clay', tube(Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * TAU;
      return V(Math.sin(a) * 0.142, 1.015 + Math.sin(a) * 0.018, Math.cos(a) * 0.116);
    }), 0.009, 60, 6, true), COL.cord);

    // ragged loincloth flaps
    const flap = (bone, width, length, zSign, seed) => {
      const r = rng(seed);
      const teeth = Array.from({ length: 13 }, () => r());
      const g = new THREE.PlaneGeometry(1, 1, 12, 10);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i), v = 0.5 - pos.getY(i);
        const col = Math.round((u + 0.5) * 12);
        const len = length * (0.7 + teeth[col] * 0.45 - Math.abs(u) * 0.3);
        pos.setXYZ(
          i,
          u * width * (1 - v * 0.25),
          -v * len,
          zSign * (0.018 + v * 0.055 - u * u * 0.09 + Math.sin(u * 22) * 0.013 * v),
        );
      }
      g.computeVertexNormals();
      this._add(bone, 'cloth', g);
    };
    flap('loinF', 0.19, 0.4, 1, 3);
    flap('loinB', 0.24, 0.38, -1, 5);
    // hanging sash tail
    this._add('loinF', 'cloth', tube([[0.04, -0.01, 0.04], [0.06, -0.14, 0.08], [0.05, -0.26, 0.085]], (t) => 0.022 - t * 0.012, 10, 5));
    this._add('loinF', 'cloth', ball(0.034, 1.2, 0.8, 0.8).translate(0.035, -0.005, 0.042));

    // stitched leather patches
    const patch = (bone, w, h, pos, ry, rz) => {
      const g = new THREE.BoxGeometry(w, h, 0.008);
      g.rotateZ(rz);
      g.rotateY(ry);
      g.translate(...pos);
      this._add(bone, 'leather', g);
    };
    patch('loinF', 0.065, 0.075, [-0.045, -0.085, 0.043], 0, 0.15);
    patch('loinB', 0.09, 0.08, [0.04, -0.13, -0.052], 0, -0.2);
    patch('hips', 0.08, 0.07, [-0.135, -0.005, 0.07], -1.0, 0.1);

    // harness: diagonal strap + back strap
    const strap = (bone, pts, rad = 0.011) => this._addW(bone, 'leather', tube(pts, rad, 28, 5));
    strap('chest', [[0.17, 1.47, -0.01], [0.11, 1.4, 0.12], [0.0, 1.29, 0.14], [-0.11, 1.2, 0.1], [-0.155, 1.16, 0]]);
    strap('chest', [[-0.155, 1.16, 0], [-0.08, 1.22, -0.13], [0.06, 1.35, -0.19], [0.17, 1.47, -0.01]]);
    patch('chest', 0.05, 0.055, [0, 0.063, 0.158], 0, 0.75);

    // ---- tattered windswept cape
    const r = rng(9);
    const tatter = Array.from({ length: 49 }, () => r());
    const bez = (a, b, c, t) => a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(c, t * t);
    const capeLayer = (spread, hemY, grow, seed) => {
      this._sheet(48, 18, (u, v) => {
        const q = u * 2 - 1; // -1 … 1 around the back
        const th = q * spread;
        const s = Math.sin(th), c = -Math.cos(th);
        const ti = Math.round(u * 48);
        const n = tatter[(ti + seed) % 49];
        const len = 0.72 + 0.28 * noise(u * 7.5 + n * 0.35 + seed * 0.13) + (n - 0.5) * 0.2;
        const side = Math.abs(s);
        const flare = Math.pow(side, 3) * 0.2;
        const A = V(s * 0.1, 1.53 + 0.02 * Math.cos(th), c * 0.085 - 0.012);
        const B = V(s * (0.35 + grow), 1.56 - 0.02 * side, c * (0.25 + grow) - 0.02);
        const E = V(s * (0.41 + flare + grow), hemY + side * 0.26, c * (0.36 + grow) - 0.07 - side * 0.05);
        const vv = v * lerp(1, len, smooth(0.35, 0.8, v));
        const p = bez(A, B, E, vv);
        const fold = Math.sin(q * 19 + seed) * 0.028 * smooth(0.15, 0.8, vv);
        p.x += s * fold;
        p.z += c * fold;
        p.y += Math.sin(q * 11 + seed * 2) * 0.012 * vv;
        // weights: chest → side bone → tip bone
        const a = smooth(0.3, 0.6, vv), b = smooth(0.6, 0.9, vv);
        const wl = smooth(0.15, 0.75, s), wr = smooth(0.15, 0.75, -s), wc = 1 - wl - wr;
        const w = { chest: 1 - a };
        for (const [bone, k] of [['capeL', wl], ['capeC', wc], ['capeR', wr]]) {
          w[bone] = a * (1 - b) * k;
          w[`${bone}2`] = a * b * k;
        }
        return { p, w, ao: 0.85 + Math.sin(q * 19 + seed) * 0.25 };
      }, 'cloth');
    };
    capeLayer(2.25, 0.82, 0.018, 0);
    capeLayer(1.9, 1.08, 0.04, 17);

    // bunched hood/collar around the neck
    for (const [rad, y, thick, seed] of [[0.125, 1.505, 0.042, 1], [0.16, 1.475, 0.032, 4]]) {
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const a = 0.75 + (i / 14) * (TAU - 1.5);
        const front = Math.max(0, Math.cos(a));
        pts.push(V(Math.sin(a) * rad * 1.25, y - front * 0.09 + Math.sin(i * 2.3 + seed) * 0.012, Math.cos(a) * rad - 0.02));
      }
      this._addW('chest', 'cloth', tube(pts, (t) => thick * (0.35 + 0.65 * Math.sin(Math.PI * t)) * (1 + 0.18 * Math.sin(t * 40 + seed)), 40, 9));
    }
  }

  _buildAccessories() {
    const r = rng(77);
    // ---- necklaces (chest)
    const loop = (w, drop, z) => [[w, 1.5, 0.03], [w * 0.85, 1.43, 0.11], [w * 0.45, drop + 0.04, z - 0.008], [0, drop, z], [-w * 0.45, drop + 0.05, z - 0.008], [-w * 0.85, 1.43, 0.11], [-w, 1.5, 0.03]].map(VA);
    const n1 = loop(0.07, 1.34, 0.163);
    const n2 = loop(0.09, 1.24, 0.168);
    this._addW('chest', 'clay', tube(n1, 0.0045, 40, 5), COL.cordTan);
    this._addW('chest', 'clay', tube(n2, 0.0045, 40, 5), COL.cord);
    const c1 = new THREE.CatmullRomCurve3(n1);
    const beadCols = [COL.teal, COL.red, COL.bone, COL.blue, COL.teal, COL.brass];
    for (let i = 0; i < 17; i++) {
      const p = c1.getPointAt(0.16 + (i / 16) * 0.68);
      this._addW('chest', 'clay', ball(0.0115, 1, 0.85, 1, 8, 6).translate(p.x, p.y, p.z + 0.002), beadCols[i % beadCols.length]);
    }
    const c2 = new THREE.CatmullRomCurve3(n2);
    for (const t of [0.24, 0.32, 0.68, 0.77]) {
      const p = c2.getPointAt(t);
      this._addW('chest', 'clay', cone(0.011, 0.05, p.clone().add(V(0, 0, 0.008)), V((t - 0.5) * 0.6, -1, 0.15)), COL.bone);
    }
    // bird skull pendant
    const sk = V(0.075, 1.335, 0.175);
    this._addW('chest', 'clay', ball(0.028, 1, 1.05, 0.85).translate(sk.x, sk.y, sk.z), COL.bone);
    this._addW('chest', 'clay', ball(0.017, 1, 1, 0.8).translate(sk.x, sk.y - 0.028, sk.z + 0.004), COL.bone);
    for (const s of [1, -1]) this._addW('chest', 'clay', ball(0.0075).translate(sk.x + s * 0.011, sk.y + 0.001, sk.z + 0.022), COL.pupil);
    // beak charm
    this._addW('chest', 'clay', cone(0.018, 0.075, V(-0.07, 1.385, 0.155), V(-0.5, -1, 0.3), 7), COL.bone);
    // coins
    for (const [x, y, z] of [[0, 1.3, 0.158], [-0.085, 1.27, 0.14], [-0.06, 1.245, 0.15]]) {
      const coin = new THREE.CylinderGeometry(0.024, 0.024, 0.009, 14);
      coin.rotateX(Math.PI / 2 - 0.15);
      this._addW('chest', 'clay', coin.translate(x, y, z), COL.brass);
      this._addW('chest', 'clay', ring(0.012, 0.003, V(x, y, z + 0.006), V(0, 0, 1), 12, 5), COL.sash);
    }
    // cluster of dangling charms
    for (let i = 0; i < 6; i++) {
      const x = -0.05 + i * 0.02;
      this._addW('chest', 'clay', tube([[x, 1.245, 0.17], [x - 0.012, 1.2 - r() * 0.03, 0.178], [x + 0.012, 1.175 - r() * 0.02, 0.17], [x + 0.02, 1.2, 0.165]], 0.0095, 12, 6), COL.tentacle);
    }

    // ---- braided rope pauldron (right shoulder) — upper-arm local space
    for (let row = 0; row < 4; row++) {
      const y = 0.012 - row * 0.028;
      const rad = 0.074 + row * 0.0025 - (row === 0 ? 0.012 : 0);
      const n = 17;
      for (let i = 0; i < n; i++) {
        const a = ((i + (row % 2) * 0.5) / n) * TAU;
        const normal = V(Math.sin(a), 0.15, Math.cos(a));
        const g = ring(0.0125, 0.0058, V(), V(0, 0, 1), 8, 5);
        g.rotateZ(row % 2 ? 0.7 : -0.7);
        g.scale(1, 1.35, 1);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), normal.clone().normalize()));
        g.translate(Math.sin(a) * rad, y, Math.cos(a) * rad);
        this._add('upperArmR', 'clay', g, row % 2 ? COL.cord : '#8a5a3c');
      }
    }
    this._add('upperArmR', 'clay', ring(0.072, 0.009, V(0, -0.098, 0.002)), COL.sash);
    // cords on upper left arm
    for (const y of [-0.19, -0.205]) this._add('upperArmL', 'clay', ring(0.06 + (y + 0.19) * 0.2, 0.0055, V(0, y, 0.01), V(0.12, 1, 0.1)), COL.cord);
    this._add('upperArmL', 'clay', tube([[0.06, -0.19, 0.02], [0.085, -0.23, 0.025], [0.08, -0.29, 0.02]], 0.0045, 8, 5), COL.cord);

    // ---- right wrist: leather bracer with cord rings
    const bracer = new THREE.CylinderGeometry(0.054, 0.036, 0.15, 18, 3, true);
    this._add('forearmR', 'leather', bracer.translate(0, -0.27, 0));
    this._add('forearmR', 'leather', ring(0.056, 0.009, V(0, -0.197, 0)), '#aaaaaa');
    this._add('forearmR', 'leather', ring(0.038, 0.008, V(0, -0.342, 0)), '#aaaaaa');
    for (let i = 0; i < 4; i++) {
      const y = -0.225 - i * 0.03;
      this._add('forearmR', 'clay', ring(0.054 - i * 0.0036, 0.0065, V(0, y, 0), V(Math.sin(i * 2) * 0.22, 1, 0.12)), i % 2 ? COL.cordTan : COL.sash);
    }
    // left wrist: thin ties
    for (let i = 0; i < 3; i++) this._add('forearmL', 'clay', ring(0.04 - i * 0.003, 0.006, V(0, -0.27 - i * 0.02, 0), V((i - 1) * 0.18, 1, 0)), i === 1 ? COL.cordTan : COL.cord);
    for (const s of [1, -1]) this._add('forearmL', 'clay', tube([[0.04, -0.29, 0], [0.075, -0.27, s * 0.02], [0.095, -0.23, s * 0.035]], (t) => 0.006 - t * 0.003, 8, 5), COL.cordTan);
    // ankle tie
    for (const y of [-0.36, -0.378]) this._add('shinL', 'clay', ring(0.036, 0.0055, V(0, y, 0), V(0.1, 1, 0.1)), COL.cord);

    // ---- trophy heads hanging from the belt (stylised clay, closed eyes)
    const trophy = (center, radius, color, yaw, hair) => {
      const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
      const put = (g, c) => {
        g.applyQuaternion(q);
        g.translate(center.x, center.y, center.z);
        this._add('trophy', 'clay', g, c);
      };
      const R = radius;
      put(ball(R, 0.92, 1.08, 0.95, 20, 16), color);
      put(tube([[0, R * 0.22, R * 0.86], [0, -R * 0.08, R * 1.14], [0, -R * 0.24, R * 0.98]], R * 0.14, 8, 7), color);
      for (const s of [1, -1]) {
        put(tube([[s * R * 0.1, R * 0.28, R * 0.93], [s * R * 0.35, R * 0.38, R * 0.89], [s * R * 0.6, R * 0.26, R * 0.73]], R * 0.085, 8, 6), color);
        put(tube([[s * R * 0.18, R * 0.12, R * 0.91], [s * R * 0.34, R * 0.09, R * 0.91], [s * R * 0.5, R * 0.12, R * 0.82]], R * 0.04, 6, 5), COL.gripWrap);
        put(ball(R * 0.2, 0.45, 1, 0.8, 10, 8).translate(s * R * 0.93, 0, 0), color);
      }
      put(tube([[-R * 0.32, -R * 0.52, R * 0.76], [0, -R * 0.45, R * 0.86], [R * 0.32, -R * 0.52, R * 0.76]], R * 0.055, 8, 5), COL.gripWrap);
      if (hair) {
        for (let i = 0; i < 26; i++) {
          const a = 1.3 + r() * 3.7, e = 0.45 + r() * 0.9;
          const p = V(Math.sin(a) * Math.cos(e) * R * 0.92, Math.sin(e) * R * 1.08, Math.cos(a) * Math.cos(e) * R * 0.95);
          put(tube([p, p.clone().multiplyScalar(1.15), p.clone().multiplyScalar(1.12).add(V(0, -R * 0.55, 0))], (t) => R * 0.085 * (1 - t * 0.6), 8, 5), '#4a281c');
        }
      }
    };
    const h1 = V(-0.09, -0.12, 0.025), h2 = V(-0.11, -0.28, -0.02);
    trophy(h1, 0.092, COL.trophyA, -0.65, false);
    trophy(h2, 0.08, COL.trophyB, -1.25, true);
    this._add('trophy', 'clay', tube([V(0.03, 0, 0), h1.clone().add(V(0, 0.095, 0))], 0.006, 6, 5), COL.cord);
    this._add('trophy', 'clay', tube([V(0.02, 0, -0.02), V(-0.04, -0.13, -0.07), h2.clone().add(V(0, 0.08, 0))], 0.006, 12, 5), COL.cord);
  }

  /* Sword local space: +Y blade, +X cutting edge, origin = right-hand grip. */
  _buildSword() {
    const cyl = (r0, r1, h, y, seg = 10) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y, 0);
    this._add('sword', 'leather', cyl(0.019, 0.019, 0.56, -0.2), '#6a5048');
    const helix = [];
    for (let i = 0; i <= 150; i++) {
      const t = i / 150, a = t * TAU * 19;
      helix.push(V(Math.cos(a) * 0.0195, -0.43 + t * 0.5, Math.sin(a) * 0.0195));
    }
    this._add('sword', 'clay', tube(helix, 0.0055, 300, 5), COL.gripWrap);
    // ringed pommel
    this._add('sword', 'iron', cyl(0.028, 0.024, 0.035, -0.485));
    this._add('sword', 'iron', ring(0.028, 0.011, V(0, -0.522, 0), V(0, 0, 1)));
    this._add('sword', 'iron', ring(0.02, 0.009, V(0.03, -0.55, 0), V(1, 0, 0.4)));
    // crossguard
    this._add('sword', 'iron', tube([[-0.105, 0.125, 0], [-0.06, 0.09, 0], [0, 0.088, 0], [0.07, 0.09, 0], [0.125, 0.06, 0]], (t) => 0.011 + Math.sin(Math.PI * t) * 0.011, 20, 8), '#c49a80');
    this._add('sword', 'leather', cyl(0.03, 0.027, 0.06, 0.095), '#777777');

    const extrude = (pts, depth, bevel) => {
      const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 });
      return g.translate(0, 0, -depth / 2);
    };
    this._add('sword', 'iron', extrude([
      [-0.028, 0.11], [-0.04, 0.34], [-0.022, 0.37], [-0.044, 0.41], [-0.055, 0.72], [-0.042, 0.88], [0.0, 1.15],
      [0.05, 1.0], [0.083, 0.83], [0.076, 0.64], [0.056, 0.585], [0.074, 0.55], [0.052, 0.24], [0.112, 0.19],
      [0.048, 0.17], [0.03, 0.11],
    ], 0.006, 0.006));
    // rusted spine reinforcement + rivets
    this._add('sword', 'iron', extrude([[-0.03, 0.11], [-0.042, 0.4], [-0.034, 0.66], [-0.008, 0.62], [-0.004, 0.4], [0.018, 0.12]], 0.022, 0.003), '#b06a48');
    for (const y of [0.18, 0.31, 0.48]) this._add('sword', 'iron', ball(0.009, 1, 1, 1.9).translate(-0.02, y, 0));
  }

  /* ------------------------------------------- secondary motion (spring bones) */
  _initDanglers() {
    // [bone, rest direction, length, gravity, stiffness, damping, maxAngle, follow-thighs sign]
    const def = [
      ['capeC', [0, -1, -0.32], 0.3, 0.45, 0.1, 0.83, 0.8], ['capeC2', [0, -1, -0.3], 0.3, 0.4, 0.09, 0.85, 0.7],
      ['capeL', [0.4, -1, -0.3], 0.28, 0.35, 0.11, 0.83, 0.65], ['capeL2', [0.25, -1, -0.2], 0.3, 0.4, 0.09, 0.85, 0.7],
      ['capeR', [-0.4, -1, -0.3], 0.28, 0.35, 0.11, 0.83, 0.65], ['capeR2', [-0.25, -1, -0.2], 0.3, 0.4, 0.09, 0.85, 0.7],
      ['loinF', [0, -1, 0.08], 0.3, 0.75, 0.14, 0.8, 1.3, 1], ['loinB', [0, -1, -0.12], 0.3, 0.7, 0.14, 0.8, 1.2, -1],
      ['trophy', [-0.55, -1, 0.1], 0.22, 0.25, 0.1, 0.86, 0.6],
      ['hairL', [0.15, -1, 0], 0.16, 0.45, 0.16, 0.8, 0.55], ['hairR', [-0.15, -1, 0], 0.16, 0.45, 0.16, 0.8, 0.55],
      ['hairB', [0, -1, -0.4], 0.18, 0.4, 0.14, 0.8, 0.55],
    ];
    this._danglers = def.map(([name, dir, len, g, k, damp, max, thigh]) => ({
      bone: this._bones[name], dir: VA(dir).normalize(), len, g, k, damp, max, thigh, tip: null, prev: V(),
    }));
    this._simTime = 0;
  }

  _simulate(delta) {
    this._simTime = Math.min(this._simTime + delta, 0.1);
    const STEP = 1 / 60;
    let steps = 0;
    while (this._simTime >= STEP) {
      this._simTime -= STEP;
      steps++;
    }
    const pivot = V(), target = V(), rest = V(), d = V(), vel = V();
    const pq = new THREE.Quaternion(), q = new THREE.Quaternion();
    const floor = this.root.getWorldPosition(V()).y + 0.02;
    // 0 = torso upright … 1 = lying flat: the cape then drapes instead of holding its shape
    const flat = smooth(0.4, 0.95, 1 - Math.abs(V(0, 1, 0).applyQuaternion(this._bones.chest.getWorldQuaternion(q)).y));
    for (const o of this._danglers) {
      const b = o.bone;
      const cape = b.name.startsWith('cape');
      const g = cape ? lerp(o.g, 0.88, flat) : o.g;
      const max = cape ? lerp(o.max, 1.7, flat) : o.max;
      b.getWorldPosition(pivot);
      b.parent.getWorldQuaternion(pq);
      rest.copy(o.dir).applyQuaternion(pq);
      target.copy(rest).multiplyScalar(1 - g).addScaledVector(DOWN, g).normalize().multiplyScalar(o.len).add(pivot);
      if (!o.tip || o.tip.distanceTo(pivot) > 1.2) {
        o.tip = target.clone();
        o.prev.copy(target);
      }
      for (let i = 0; i < steps; i++) {
        vel.subVectors(o.tip, o.prev).multiplyScalar(o.damp);
        o.prev.copy(o.tip);
        o.tip.add(vel);
        d.subVectors(target, o.tip).multiplyScalar(o.k);
        o.tip.add(d);
        o.tip.y = Math.max(o.tip.y, floor);
      }
      d.subVectors(o.tip, pivot).normalize();
      const ang = rest.angleTo(d);
      if (ang > max) {
        q.setFromUnitVectors(rest, d);
        d.copy(rest).applyQuaternion(new THREE.Quaternion().slerp(q, max / ang));
      }
      o.tip.copy(d).multiplyScalar(o.len).add(pivot);
      d.applyQuaternion(pq.invert());
      if (o.thigh) {
        // loincloth is pushed out by whichever thigh swings furthest its way
        const lim = Math.max(
          ...['thighL', 'thighR'].map((n) => rest.copy(DOWN).applyQuaternion(this._bones[n].quaternion).z * o.thigh),
        );
        if (d.z * o.thigh < lim) {
          d.z = lim * o.thigh;
          d.normalize();
        }
      }
      b.quaternion.setFromUnitVectors(o.dir, d);
      b.updateMatrixWorld(true);
    }
  }

  /* --------------------------------------------------------------- animation */
  _buildAnimations() {
    this.mixer = new THREE.AnimationMixer(this.root);
    const B = this._bones;
    const rotated = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'earL', 'earR', 'clavicleL', 'clavicleR',
      'upperArmL', 'forearmL', 'handL', 'upperArmR', 'forearmR', 'handR', 'sword', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
    const moved = ['root', 'hips', 'sword'];

    for (const [name, def] of Object.entries(CLIPS)) {
      const n = Math.ceil(def.duration * 30) + 1;
      const times = [];
      const rot = Object.fromEntries(rotated.map((b) => [b, []]));
      const pos = Object.fromEntries(moved.map((b) => [b, []]));
      const last = {};
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * def.duration;
        times.push(t);
        this._solve(def.sample(t));
        for (const b of rotated) {
          const q = B[b].quaternion.clone();
          if (last[b] && last[b].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          last[b] = q;
          rot[b].push(q.x, q.y, q.z, q.w);
        }
        for (const b of moved) pos[b].push(...B[b].position.toArray());
      }
      const tracks = [
        ...rotated.map((b) => new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, rot[b])),
        ...moved.map((b) => new THREE.VectorKeyframeTrack(`${b}.position`, times, pos[b])),
      ];
      const clip = new THREE.AnimationClip(name, def.duration, tracks);
      this.clips[name] = clip;
      this.actions[name] = this.mixer.clipAction(clip);
    }
    // restore bind pose before the mixer takes over
    for (const [name, [parent, p]] of Object.entries(RIG)) {
      B[name].quaternion.identity();
      B[name].position.fromArray(p);
      if (parent) B[name].position.sub(VA(RIG[parent][1]));
    }
    this.mixer.addEventListener('finished', (e) => this._onFinished(e));
  }

  /** Turns a high-level pose (targets) into bone rotations using FK + two-bone IK. */
  _solve(P) {
    const B = this._bones;
    const Q = () => new THREE.Quaternion();
    const euler = (b, a) => B[b].rotation.set(a[0], a[1], a[2], 'YXZ');

    B.root.position.set(0, 0, 0);
    B.hips.position.fromArray(P.hip);
    euler('hips', P.hipR);
    euler('spine', P.spine);
    euler('chest', P.chest);
    euler('neck', P.neck);
    euler('head', P.head);
    euler('jaw', [P.jaw, 0, 0]);
    euler('earL', [0, P.ear * 0.6, P.ear * 0.5]);
    euler('earR', [0, -P.ear * 0.6, -P.ear * 0.5]);
    euler('clavicleL', [0, 0, P.clL]);
    euler('clavicleR', [0, 0, -P.clR]);
    this.root.updateMatrixWorld(true);

    const basis = (x, y) => Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y)));
    const ik = (upper, lower, [a, b], target, pole, hinge) => {
      const S = B[upper].getWorldPosition(V());
      const dirn = target.clone().sub(S);
      const d = clamp(dirn.length(), Math.abs(a - b) + 0.04, a + b - 0.002);
      dirn.normalize();
      const bend = pole.clone().addScaledVector(dirn, -pole.dot(dirn)).normalize();
      const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
      const E = S.clone().addScaledVector(dirn, a * cosA).addScaledVector(bend, a * Math.sqrt(1 - cosA * cosA));
      const W = S.clone().addScaledVector(dirn, d);
      const x = V().crossVectors(dirn, bend).normalize().multiplyScalar(hinge);
      const uq = basis(x, S.clone().sub(E).normalize());
      const lq = basis(x, E.clone().sub(W).normalize());
      B[upper].quaternion.copy(B[upper].parent.getWorldQuaternion(Q()).invert().multiply(uq));
      B[lower].quaternion.copy(uq.clone().invert().multiply(lq));
      return { S, E, W, lq };
    };

    const u = VA(P.sdir).normalize();
    const gripR = VA(P.grip);
    const arm = (S, gripPoint, weight, freeTarget, pole) => {
      const upper = `upperArm${S}`, fore = `forearm${S}`, hand = B[`hand${S}`];
      const shoulder = B[upper].getWorldPosition(V());
      const f = gripPoint.clone().sub(shoulder).normalize();
      let R = Q(), res;
      for (let i = 0; i < 4; i++) {
        // hand frame: knuckle axis follows the blade, fingers continue the forearm
        const ff = f.clone().add(V(0, -0.12, 0.18));
        const y = ff.addScaledVector(u, -ff.dot(u)).normalize().negate();
        R = basis(V().crossVectors(y, u).normalize(), y);
        const wristGrip = gripPoint.clone().sub(GRIP[S].clone().applyQuaternion(R));
        const target = freeTarget.clone().lerp(wristGrip, weight);
        target.y = Math.max(target.y, 0.05);
        res = ik(upper, fore, ARM, target, pole, 1);
        f.lerp(res.W.clone().sub(res.E).normalize(), 0.7).normalize();
      }
      const free = res.lq.clone().multiply(Q().setFromEuler(new THREE.Euler(-0.2, 0, 0)));
      const world = free.slerp(R, weight);
      hand.quaternion.copy(res.lq.clone().invert().multiply(world));
      hand.updateMatrixWorld(true);
    };
    arm('R', gripR, P.rw, VA(P.rh), VA(P.eR).normalize());

    // sword: held by the right hand, or blended to its resting place on the ground
    const sword = B.sword, socket = B.weaponSocket;
    const heldPos = socket.getWorldPosition(V());
    const handQ = B.handR.getWorldQuaternion(Q());
    const orient = (axis, edge) => {
      const e = edge.clone().addScaledVector(axis, -edge.dot(axis));
      if (e.lengthSq() < 1e-4) e.set(0, 0, 1).addScaledVector(axis, -axis.z);
      return basis(e.normalize(), axis);
    };
    const heldAxis = P.rw > 0.999 ? u : V(0, 0, 1).applyQuaternion(handQ);
    const heldQ = orient(heldAxis, VA(P.edge));
    const dropAxis = VA(P.ddir).normalize();
    const dropQ = orient(dropAxis, V().crossVectors(dropAxis, UP));
    const worldPos = heldPos.clone().lerp(VA(P.dpos), P.drop);
    const worldQ = heldQ.slerp(dropQ, P.drop);
    sword.position.copy(socket.worldToLocal(worldPos.clone()));
    sword.quaternion.copy(handQ.clone().invert().multiply(worldQ));

    // left hand either rides the hilt/blade or moves freely
    const bladeAxis = V(0, 1, 0).applyQuaternion(heldQ);
    const gripL = heldPos.clone().addScaledVector(bladeAxis, P.lg);
    arm('L', gripL, P.lw, VA(P.lh), VA(P.eL).normalize());

    for (const S of ['L', 'R']) {
      const res = ik(`thigh${S}`, `shin${S}`, LEG, VA(P[`f${S}`]), VA(P[`k${S}`]).normalize(), -1);
      const [pitch, yaw] = P[`f${S}r`];
      const fq = Q().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      B[`foot${S}`].quaternion.copy(res.lq.clone().invert().multiply(fq));
    }
    B.root.position.fromArray(P.root);
    this.root.updateMatrixWorld(true);
  }
}
