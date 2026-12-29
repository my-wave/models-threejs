/**
 * CrossCountrySkierController
 * Fully procedural cross-country skier: geometry, rig, GLSL materials, animation,
 * dual camera and a sandbox demo scene. No external assets.
 *
 * Conventions: skier forward = +Z, up = +Y, skier's LEFT = +X (side = +1).
 */
import * as THREE from 'three';

/* ────────────────────────────────────────────────────────────────────────── */
/*  Types & constants                                                          */
/* ────────────────────────────────────────────────────────────────────────── */

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  skate: boolean;
  /** Edge-triggered: set true once, consumed by update(). */
  toggleCamera: boolean;
}

export const createInputState = (): InputState => ({
  forward: false,
  backward: false,
  left: false,
  right: false,
  skate: false,
  toggleCamera: false,
});

export type LocomotionMode = 'Idle' | 'Classic Stride' | 'Skate V2' | 'Snowplough' | 'Glide';
export type CameraMode = 'third' | 'pov';
export type HeightFn = (x: number, z: number) => number;

export interface SkierTelemetry {
  mode: LocomotionMode;
  camera: CameraMode;
  speedKmh: number;
  distance: number;
}

const COM_HEIGHT = 0.95;
const THIGH = 0.44;
const SHIN = 0.43;
const UPPER_ARM = 0.3;
const FOREARM = 0.29;
const POLE_LENGTH = 1.45;
const BINDING_Y = 0.036;
const BOOT_PIVOT_Z = 0.19;
const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

const damp = THREE.MathUtils.damp;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const fract = (v: number) => v - Math.floor(v);
const hash = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);

/* ────────────────────────────────────────────────────────────────────────── */
/*  1. SkierShaders                                                            */
/* ────────────────────────────────────────────────────────────────────────── */

const NOISE_GLSL = /* glsl */ `
float sk_hash(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.17,0.13)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float sk_noise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(sk_hash(i),sk_hash(i+vec3(1,0,0)),f.x), mix(sk_hash(i+vec3(0,1,0)),sk_hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(sk_hash(i+vec3(0,0,1)),sk_hash(i+vec3(1,0,1)),f.x), mix(sk_hash(i+vec3(0,1,1)),sk_hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
vec3 sk_bump(vec3 surfPos, vec3 N, float h){
  vec3 sx = dFdx(surfPos), sy = dFdy(surfPos);
  vec3 r1 = cross(sy, N), r2 = cross(N, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(h)*r1 + dFdy(h)*r2);
  return normalize(abs(det)*N - grad);
}
`;

/** Analytic alpine sky, shared by the sky dome and the goggle reflection. */
const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
vec3 sk_sky(vec3 d){
  float h = d.y;
  vec3 zen = vec3(0.045,0.16,0.42), hor = vec3(0.55,0.68,0.82);
  vec3 col = mix(hor, zen, pow(clamp(h,0.0,1.0),0.55));
  float s = max(dot(d,uSunDir),0.0);
  col += vec3(1.0,0.72,0.45)*pow(s,8.0)*0.25 + vec3(1.0,0.93,0.8)*pow(s,900.0)*8.0;
  float a = atan(d.z,d.x);
  float ridge = 0.085 + 0.04*sin(a*3.0+1.0) + 0.022*sin(a*7.0) + 0.012*sin(a*17.0+2.0) + 0.004*sin(a*53.0);
  float m = 1.0 - smoothstep(ridge-0.002, ridge+0.002, h);
  vec3 mcol = mix(vec3(0.07,0.13,0.25), vec3(0.75,0.8,0.9), smoothstep(ridge-0.03, ridge-0.012, h + 0.009*sin(a*31.0) + 0.005*sin(a*79.0)));
  col = mix(col, mix(mcol, hor, 0.16), m);
  col = mix(col, vec3(0.6,0.68,0.8), 1.0 - smoothstep(-0.03,0.015,h));
  return col;
}
`;

interface Patch {
  key: string;
  uniforms?: Record<string, THREE.IUniform>;
  vertexHead?: string;
  vertexMain?: string;
  fragmentHead?: string;
  color?: string;
  roughness?: string;
  normal?: string;
  emissive?: string;
}

export class SkierShaders {
  /** Injects procedural GLSL into MeshStandardMaterial so lights, shadows and fog keep working. */
  static patched(params: THREE.MeshStandardMaterialParameters, p: Patch): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial(params);
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, p.uniforms ?? {});
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
varying vec3 vObj; varying vec3 vObjN; varying vec2 vSkUv; varying vec3 vWorld;
${p.vertexHead ?? ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vObj = position; vObjN = normal; vSkUv = uv;
vWorld = (modelMatrix * vec4(position,1.0)).xyz;
${p.vertexMain ?? ''}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vObj; varying vec3 vObjN; varying vec2 vSkUv; varying vec3 vWorld;
${NOISE_GLSL}
${p.fragmentHead ?? ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${p.color ?? ''}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${p.roughness ?? ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${p.normal ?? ''}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${p.emissive ?? ''}`);
    };
    mat.customProgramCacheKey = () => p.key;
    return mat;
  }

  /** Nordic Jacquard knit with V-stitch bump mapping and wool-fuzz rim light. */
  static knit(ribbed: boolean): THREE.MeshStandardMaterial {
    const uniforms = {
      uNavy: { value: new THREE.Color('#1d2b53') },
      uMustard: { value: new THREE.Color('#d9a21b') },
      uOrange: { value: new THREE.Color('#bf5700') },
      uCream: { value: new THREE.Color('#efe6d0') },
    };
    const mat = SkierShaders.patched(
      { roughness: 1, metalness: 0, side: THREE.DoubleSide },
      {
        key: `knit-${ribbed}`,
        uniforms,
        fragmentHead: /* glsl */ `
uniform vec3 uNavy, uMustard, uOrange, uCream;
const float COLS = 64.0;
float knitH; vec3 knitCol;
vec3 chart(vec2 c){
  ${ribbed ? `
  if (c.y == 2.0) return uMustard;
  if (c.y == 4.0) return uOrange;
  return uNavy;` : `
  float y = c.y; float x = mod(c.x, 8.0);
  if (y < 2.0) return uNavy;
  if (y < 4.0) return uOrange;
  if (y < 5.0) return uCream;
  if (y < 8.0) { float z = abs(mod(c.x,6.0)-3.0); return abs(z-(y-5.0))<0.6 ? uMustard : uNavy; }
  if (y < 9.0) return uCream;
  if (y < 18.0) {
    vec2 q = vec2(x-4.0, y-13.0); float ax = abs(q.x), ay = abs(q.y);
    bool flake = (ax+ay == 4.0) || (ax < 0.5 && ay < 3.0) || (ay < 0.5 && ax < 3.0) || (ax == ay && ax < 2.0);
    return flake ? uCream : uNavy;
  }
  if (y < 19.0) return uCream;
  if (y < 22.0) { float z = abs(mod(c.x+3.0,6.0)-3.0); return abs(z-(y-19.0))<0.6 ? uNavy : uMustard; }
  if (y < 24.0) return uOrange;
  if (y < 25.0) return uCream;
  return uNavy;`}
}
void knit(){
  vec2 g = vec2(vSkUv.x * COLS, vSkUv.y * ${ribbed ? '7.0' : '29.0'});
  vec2 cell = floor(g), f = fract(g);
  float side = f.x < 0.5 ? 1.0 : -1.0;
  float lx = f.x < 0.5 ? f.x : 1.0 - f.x;
  float d = abs(lx - (0.14 + 0.24 * fract(f.y + 0.15)));
  float strand = sqrt(max(0.0, 1.0 - pow(d / 0.24, 2.0)));
  float fibre = sk_noise(vec3(g.x*7.0 + side*g.y*3.0, g.y*9.0, 1.0));
  float aa = clamp(1.4 - max(fwidth(g.x), fwidth(g.y)) * 1.6, 0.0, 1.0);
  knitH = mix(0.6, strand * 0.85 + fibre * 0.15, aa) * 0.0026;
  ${ribbed ? 'knitH += pow(abs(sin(vSkUv.x * 3.14159265 * 32.0)), 0.6) * 0.006;' : ''}
  knitCol = chart(cell) * mix(0.92, 0.62 + 0.45*strand + 0.15*fibre, aa);
  ${ribbed ? 'knitCol *= 0.7 + 0.3*abs(sin(vSkUv.x * 3.14159265 * 32.0));' : ''}
}`,
        color: `knit(); diffuseColor.rgb = knitCol;`,
        normal: `normal = sk_bump(-vViewPosition, normal, knitH);`,
        emissive: /* glsl */ `
float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
float fuzz = 0.55 + 0.9 * sk_noise(vObj * 420.0);
totalEmissiveRadiance += (knitCol * 0.8 + vec3(0.07,0.08,0.1)) * fres * fuzz;`,
      },
    );
    return mat;
  }

  /** Thermal ski fabric: ripstop weave, panels, zipper, settled snow and sparkling flecks. */
  static fabric(base: string, accent: string, opts: { jacket?: boolean; snow?: number; pov?: THREE.IUniform } = {}): THREE.MeshStandardMaterial {
    return SkierShaders.patched(
      { roughness: 0.74, metalness: 0.02 },
      {
        key: `fabric-${!!opts.jacket}`,
        uniforms: {
          uBase: { value: new THREE.Color(base) },
          uAccent: { value: new THREE.Color(accent) },
          uSnow: { value: opts.snow ?? 1 },
          uPov: opts.pov ?? { value: 0 },
        },
        // In first person the jacket tucks its chest down and back so it never blocks the view.
        vertexHead: `uniform float uPov;`,
        vertexMain: opts.jacket
          ? `float tuck = uPov * smoothstep(0.2, 0.52, position.y); transformed.y -= tuck * 0.13; transformed.z -= tuck * 0.1;`
          : '',
        fragmentHead: /* glsl */ `uniform vec3 uBase, uAccent; uniform float uSnow; float snowAmt;`,
        color: /* glsl */ `
vec3 col = uBase;
${opts.jacket ? `
float chev = vObj.y - 0.29 + abs(vObj.x) * 0.45;
col = mix(col, uAccent, step(abs(chev), 0.035));
col = mix(col, vec3(0.82,0.8,0.74), step(abs(chev + 0.055), 0.009));
if (vObj.y > 0.44) col = mix(col, vec3(0.02,0.025,0.035), 0.85);
if (vObj.z > 0.0 && abs(vObj.x) < 0.006) col = vec3(0.012) + 0.25*step(0.5, fract(vObj.y*120.0));
` : `
col = mix(col, uAccent, step(0.93, abs(normalize(vObjN.xz + 1e-5).x)) * 0.9);
`}
float weave = sk_noise(vObj * 600.0);
float rip = max(step(0.9, fract(vSkUv.x*40.0)), step(0.9, fract(vObj.y*75.0)));
col *= 0.9 + 0.18*weave - 0.07*rip;
float upness = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
snowAmt = smoothstep(0.66, 0.88, sk_noise(vObj*38.0)*0.6 + sk_noise(vObj*130.0)*0.4 + max(upness,0.0)*0.16) * smoothstep(0.1,0.9,upness) * uSnow;
float fleck = step(0.982, sk_noise(vObj*210.0)) * uSnow;
snowAmt = clamp(snowAmt*0.75 + fleck*0.8, 0.0, 1.0);
diffuseColor.rgb = mix(col, vec3(0.85,0.9,0.96), snowAmt);`,
        roughness: `roughnessFactor = mix(roughnessFactor, 0.95, snowAmt);`,
        emissive: /* glsl */ `
float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)),0.0,1.0), 3.0);
totalEmissiveRadiance += diffuseColor.rgb * rim * 0.35;`,
      },
    );
  }

  /** Glossy graphic top sheet. */
  static skiTop(): THREE.MeshStandardMaterial {
    return SkierShaders.patched(
      { roughness: 0.14, metalness: 0.25 },
      {
        key: 'ski-top',
        color: /* glsl */ `
float z = vObj.z, x = vObj.x;
vec3 col = vec3(0.012,0.018,0.035);
float weave = step(0.5, fract((x+z)*160.0)) * step(0.5, fract((x-z)*160.0));
col += weave * 0.018;
if (z > 0.34) col = mix(vec3(0.55,0.03,0.02), col, smoothstep(0.34,0.36, z - abs(x)*3.0) * (1.0 - step(0.62, z - abs(x)*3.0)));
float chev = fract((z + abs(x)*2.2) * 11.0);
if (z > 0.38 && z < 0.66) col = mix(col, vec3(0.8,0.36,0.01), step(0.6, chev));
if (z > 0.86) col = vec3(0.75,0.72,0.62);
if (z < -0.5 && z > -0.72) col = mix(col, vec3(0.75,0.72,0.62), step(abs(abs(x)-0.01), 0.004));
if (z < -0.78) col = vec3(0.6,0.04,0.02);
col = mix(col, vec3(0.7,0.5,0.05), step(abs(z - 0.78), 0.012));
diffuseColor.rgb = col;`,
      },
    );
  }

  /** Matte sintered P-Tex glide base with structure lines. */
  static skiBase(): THREE.MeshStandardMaterial {
    return SkierShaders.patched(
      { roughness: 0.92, metalness: 0 },
      {
        key: 'ski-base',
        color: /* glsl */ `
float line = step(0.5, fract(vObj.x * 420.0));
diffuseColor.rgb = vec3(0.018) + line*0.008 + sk_noise(vObj*300.0)*0.012;
if (abs(vObj.z - 0.55) < 0.12 && abs(vObj.x) < 0.012) diffuseColor.rgb = vec3(0.6,0.45,0.05);`,
      },
    );
  }

  static carbon(tint = '#14161c'): THREE.MeshStandardMaterial {
    return SkierShaders.patched(
      { roughness: 0.28, metalness: 0.55, color: new THREE.Color(tint) },
      {
        key: 'carbon',
        color: /* glsl */ `
float a = atan(vObj.x, vObj.z) * 3.0;
float tw = step(0.0, sin(a + vObj.y*420.0) * sin(a - vObj.y*420.0));
diffuseColor.rgb *= 0.75 + 0.6*tw;
if (vObj.y < -0.3 && vObj.y > -0.4) diffuseColor.rgb = vec3(0.65,0.25,0.01);
if (vObj.y < -0.41 && vObj.y > -0.425) diffuseColor.rgb = vec3(0.8,0.78,0.7);`,
      },
    );
  }

  /** Iridescent mirror visor reflecting the analytic sky and snowfield. */
  static goggles(sunDir: THREE.Vector3): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { uSunDir: { value: sunDir }, uTime: { value: 0 } },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
varying vec3 vN; varying vec3 vW; varying vec3 vO;
void main(){
  vec4 w = modelMatrix * vec4(position,1.0);
  vW = w.xyz; vO = position; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */ `
uniform float uTime;
varying vec3 vN; varying vec3 vW; varying vec3 vO;
${SKY_GLSL}
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  if (dot(N,V) < 0.0) N = -N;
  vec3 R = reflect(-V, N);
  R.y += 0.06 * sin(vO.x*30.0);
  float f = pow(1.0 - max(dot(N,V),0.0), 3.0);
  float t = vO.x*4.5 + vO.y*9.0 + f*2.0 + dot(N,V)*1.5;
  vec3 iri = 0.55 + 0.45*cos(6.28318*(t*0.45 + vec3(0.0,0.33,0.62)));
  vec3 env = R.y > 0.0 ? sk_sky(normalize(R)) : mix(vec3(0.55,0.65,0.78), vec3(0.85,0.9,0.95), clamp(-R.y*2.0,0.0,1.0));
  vec3 col = env * mix(iri, vec3(1.0), f*0.7) * 0.95 + iri*0.06;
  col += vec3(1.0,0.95,0.85) * pow(max(dot(R,uSunDir),0.0), 120.0) * 3.0;
  col += 0.25 * smoothstep(0.012, 0.0, abs(vO.x + vO.y*1.4 - 0.05));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
  }

  static sky(sunDir: THREE.Vector3): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { uSunDir: { value: sunDir } },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vD; ${SKY_GLSL}
void main(){ gl_FragColor = vec4(sk_sky(normalize(vD)),1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    });
  }

  /** Groomed snow with corduroy, classic tracks and view-dependent sparkle. */
  static snow(): THREE.MeshStandardMaterial {
    return SkierShaders.patched(
      { color: new THREE.Color('#e9f0fa'), roughness: 0.82, metalness: 0 },
      {
        key: 'snow',
        fragmentHead: `float snowH;`,
        color: /* glsl */ `
float n = sk_noise(vec3(vWorld.xz*0.35, 0.0));
float n2 = sk_noise(vec3(vWorld.xz*7.0, 3.0));
float fw = fwidth(vWorld.x);
float aa = clamp(1.0 - fw*30.0, 0.0, 1.0);
float cord = sin(vWorld.x * 6.28318 * 16.0) * aa;
snowH = cord*0.0022 + n2*0.006*clamp(1.0-fw*6.0,0.0,1.0) + n*0.05;
diffuseColor.rgb *= mix(vec3(0.86,0.9,0.98), vec3(1.0), n);
float gx = abs(mod(vWorld.x + 5.0, 10.0) - 5.0);
diffuseColor.rgb *= 1.0 - 0.035*step(gx, 2.2)*(1.0 - cord*0.6);`,
        normal: `normal = sk_bump(-vViewPosition, normal, snowH);`,
        emissive: /* glsl */ `
vec3 vd = normalize(cameraPosition - vWorld);
vec3 cellP = floor(vWorld*55.0);
float sp = step(0.995, sk_hash(cellP)) * step(0.72, fract(sk_hash(cellP+7.0)*9.0 + dot(vd, vec3(11.0,7.0,13.0))));
totalEmissiveRadiance += vec3(1.3,1.35,1.5) * sp * clamp(1.0 - length(vViewPosition)/22.0, 0.0, 1.0);`,
      },
    );
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  2. SkierProceduralMeshBuilder                                              */
/* ────────────────────────────────────────────────────────────────────────── */

/** [y, radiusX, radiusZ, offsetZ?] */
type Ring = [number, number, number, number?];

/** Elliptical cross-section loft. Rings must be listed with ascending y. */
function loft(rings: Ring[], segments = 24): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const cols = segments + 1;
  rings.forEach(([y, rx, rz, oz = 0], i) => {
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments) * TAU;
      pos.push(Math.sin(a) * rx, y, Math.cos(a) * rz + oz);
      uv.push(j / segments, i / (rings.length - 1));
    }
  });
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // weld normals across the UV seam
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < rings.length; i++) {
    a.fromBufferAttribute(n, i * cols);
    b.fromBufferAttribute(n, i * cols + segments);
    a.add(b).normalize();
    n.setXYZ(i * cols, a.x, a.y, a.z);
    n.setXYZ(i * cols + segments, a.x, a.y, a.z);
  }
  return g;
}

/** Rounded tapered bone hanging from the pivot along -Y. */
function limb(length: number, rTop: number, rMid: number, rBot: number): THREE.BufferGeometry {
  return loft([
    [-length - rBot * 0.8, 0.002, 0.002],
    [-length - rBot * 0.55, rBot * 0.75, rBot * 0.75],
    [-length, rBot, rBot],
    [-length * 0.7, (rMid + rBot) / 2, (rMid + rBot) / 2],
    [-length * 0.35, rMid, rMid],
    [0, rTop, rTop],
    [rTop * 0.6, rTop * 0.75, rTop * 0.75],
    [rTop * 0.95, 0.002, 0.002],
  ], 16);
}

export interface LegRig {
  thigh: THREE.Group;
  shin: THREE.Group;
}
export interface ArmRig {
  upper: THREE.Group;
  fore: THREE.Group;
  hand: THREE.Group;
  pole: THREE.Group;
}
export interface SkiRig {
  ski: THREE.Group;
  bootPivot: THREE.Group;
}
export interface SkierRig {
  root: THREE.Group;
  /** Ground-level space in which all IK is solved. */
  body: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  eye: THREE.Object3D;
  pompom: THREE.Group;
  legs: [LegRig, LegRig];
  arms: [ArmRig, ArmRig];
  skis: [SkiRig, SkiRig];
  headMaterials: THREE.Material[];
  visor: THREE.ShaderMaterial;
  /** Drives first-person-only vertex adjustments. */
  povUniform: THREE.IUniform<number>;
}

export class SkierProceduralMeshBuilder {
  private povUniform = { value: 0 };
  private jacket = SkierShaders.fabric('#0f5e63', '#d9641e', { jacket: true, snow: 0.7, pov: this.povUniform });
  private sleeve = SkierShaders.fabric('#0f5e63', '#d9641e');
  private pants = SkierShaders.fabric('#151b2b', '#d9a21b', { snow: 0.9 });
  private glove = SkierShaders.fabric('#1a1a1f', '#bf5700', { snow: 0.5 });
  private bootShell = SkierShaders.fabric('#17181d', '#b8381a', { snow: 0.7 });
  private carbon = SkierShaders.carbon();
  private top = SkierShaders.skiTop();
  private base = SkierShaders.skiBase();
  private sidewall = new THREE.MeshStandardMaterial({ color: '#c9861a', roughness: 0.35 });
  private metal = new THREE.MeshStandardMaterial({ color: '#b9c0cc', roughness: 0.25, metalness: 0.9 });
  private plastic = new THREE.MeshStandardMaterial({ color: '#0c0d10', roughness: 0.5 });
  private accent = new THREE.MeshStandardMaterial({ color: '#d9641e', roughness: 0.45 });
  private skin = new THREE.MeshStandardMaterial({ color: '#d99a78', roughness: 0.7 });
  private sunDir: THREE.Vector3;

  constructor(sunDir: THREE.Vector3) {
    this.sunDir = sunDir;
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], parent: THREE.Object3D,
    x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private group(parent: THREE.Object3D, x = 0, y = 0, z = 0, name = ''): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.name = name;
    parent.add(g);
    return g;
  }

  build(): SkierRig {
    const root = new THREE.Group();
    root.name = 'skierRoot';
    const body = this.group(root, 0, -COM_HEIGHT, 0, 'rigSpace');

    /* Hips & pelvis */
    const hips = this.group(body, 0, 0.9, 0, 'hips');
    this.mesh(loft([
      [-0.11, 0.002, 0.002], [-0.095, 0.09, 0.07], [-0.04, 0.165, 0.11], [0.03, 0.155, 0.11],
      [0.09, 0.14, 0.1], [0.12, 0.002, 0.002],
    ]), this.pants, hips);
    this.mesh(loft([[0.045, 0.157, 0.114], [0.08, 0.148, 0.108]]), this.plastic, hips);

    /* Torso, neck, head */
    const spine = this.group(hips, 0, 0.06, 0, 'spine');
    this.mesh(loft([
      [0, 0.142, 0.105], [0.08, 0.135, 0.1], [0.18, 0.155, 0.11], [0.3, 0.19, 0.132, 0.008],
      [0.39, 0.205, 0.125, 0.004], [0.46, 0.185, 0.1], [0.505, 0.12, 0.085], [0.53, 0.062, 0.062], [0.54, 0.002, 0.002],
    ], 32), this.jacket, spine);
    // small hydration belt pack
    this.mesh(loft([[-0.02, 0.002, 0.002], [0, 0.085, 0.04], [0.09, 0.085, 0.04], [0.11, 0.002, 0.002]]),
      this.accent, spine, 0, 0.03, -0.125);

    const neck = this.group(spine, 0, 0.51, 0.005, 'neck');
    this.mesh(loft([[0, 0.058, 0.058], [0.055, 0.064, 0.064], [0.11, 0.05, 0.05]]), this.glove, neck);
    const head = this.group(neck, 0, 0.09, 0.012, 'head');
    const visor = this.buildHead(head);
    const eye = new THREE.Object3D();
    eye.position.set(0, 0.095, 0.1);
    head.add(eye);
    const pompom = this.buildHat(head);

    /* Legs */
    const legs = [1, -1].map((s) => {
      const thigh = this.group(hips, s * 0.095, -0.03, 0, 'thigh');
      this.mesh(limb(THIGH, 0.092, 0.078, 0.056), this.pants, thigh);
      const shin = this.group(thigh, 0, -THIGH, 0, 'shin');
      this.mesh(limb(SHIN - 0.03, 0.057, 0.06, 0.048), this.pants, shin);
      return { thigh, shin };
    }) as [LegRig, LegRig];

    /* Arms, hands, poles */
    const arms = [1, -1].map((s) => {
      const upper = this.group(spine, s * 0.2, 0.43, 0, 'shoulder');
      this.mesh(new THREE.SphereGeometry(0.068, 20, 14), this.sleeve, upper);
      this.mesh(limb(UPPER_ARM, 0.063, 0.054, 0.043), this.sleeve, upper);
      const fore = this.group(upper, 0, -UPPER_ARM, 0, 'forearm');
      this.mesh(limb(FOREARM - 0.04, 0.046, 0.045, 0.033), this.sleeve, fore);
      this.mesh(loft([[-FOREARM + 0.01, 0.039, 0.039], [-FOREARM + 0.055, 0.041, 0.041]]), this.accent, fore);
      const hand = this.group(fore, 0, -FOREARM, 0, 'hand');
      const pole = this.buildPole(hand, s);
      return { upper, fore, hand, pole };
    }) as [ArmRig, ArmRig];

    /* Skis & boots */
    const skis = [1, -1].map((s) => this.buildSki(body, s)) as [SkiRig, SkiRig];

    // Give head parts private material instances so POV can hide them while keeping their shadows.
    const headMaterials: THREE.Material[] = [];
    const cache = new Map<THREE.Material, THREE.Material>();
    neck.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const src = o.material as THREE.Material;
      let copy = cache.get(src);
      if (!copy) {
        copy = src.clone();
        copy.onBeforeCompile = src.onBeforeCompile;
        copy.customProgramCacheKey = src.customProgramCacheKey;
        cache.set(src, copy);
        headMaterials.push(copy);
      }
      o.material = copy;
    });

    root.traverse((o) => (o.frustumCulled = false));
    return { root, body, hips, spine, neck, head, eye, pompom, legs, arms, skis, headMaterials, visor, povUniform: this.povUniform };
  }

  private buildHead(head: THREE.Group): THREE.ShaderMaterial {
    const skull = this.mesh(new THREE.SphereGeometry(0.105, 32, 24), this.skin, head, 0, 0.08, 0);
    skull.scale.set(0.96, 1.1, 1.02);
    this.mesh(new THREE.SphereGeometry(0.02, 12, 10), this.skin, head, 0, 0.055, 0.108).scale.set(0.8, 1.1, 1);
    for (const s of [1, -1]) this.mesh(new THREE.SphereGeometry(0.024, 10, 8), this.skin, head, s * 0.101, 0.075, 0).scale.set(0.5, 1, 0.8);
    // neck buff pulled over the chin
    this.mesh(loft([[-0.035, 0.066, 0.066], [0, 0.082, 0.088, 0.006], [0.035, 0.09, 0.1, 0.008]]), this.accent, head);
    const mouth = this.mesh(new THREE.TorusGeometry(0.02, 0.004, 8, 16, Math.PI), this.plastic, head, 0, 0.042, 0.11);
    mouth.rotation.z = Math.PI;

    const visor = SkierShaders.goggles(this.sunDir);
    const start = Math.PI / 2 - 1.15;
    const lens = this.mesh(new THREE.SphereGeometry(0.119, 48, 16, start, 2.3, 1.31, 0.44), visor, head, 0, 0.085, 0.004);
    lens.scale.set(1, 1.05, 1.04);
    // frame: rim tubes following the lens outline
    const rimPts: THREE.Vector3[] = [];
    const sph = (phi: number, th: number) => new THREE.Vector3(
      -0.12 * Math.cos(phi) * Math.sin(th), 0.085 + 0.126 * Math.cos(th), 0.004 + 0.1248 * Math.sin(phi) * Math.sin(th));
    for (let i = 0; i <= 20; i++) rimPts.push(sph(start + (2.3 * i) / 20, 1.31));
    for (let i = 20; i >= 0; i--) rimPts.push(sph(start + (2.3 * i) / 20, 1.75 - 0.09 * Math.exp(-(((i - 10) / 1.8) ** 2))));
    this.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 96, 0.0052, 8, true), this.plastic, head);
    const strap = this.mesh(loft([[0.07, 0.108, 0.114], [0.098, 0.108, 0.114]], 40), this.plastic, head);
    strap.scale.set(1, 1, 0.98);
    return visor;
  }

  private buildHat(head: THREE.Group): THREE.Group {
    // folded, ribbed brim
    this.mesh(loft([
      [0.118, 0.108, 0.114], [0.116, 0.119, 0.126], [0.135, 0.125, 0.132], [0.162, 0.123, 0.129],
      [0.176, 0.115, 0.12, -0.002], [0.178, 0.104, 0.108, -0.002],
    ], 96), SkierShaders.knit(true), head);
    // slouched crown
    this.mesh(loft([
      [0.162, 0.112, 0.118], [0.192, 0.115, 0.12, -0.006], [0.218, 0.108, 0.112, -0.012], [0.243, 0.09, 0.094, -0.022],
      [0.264, 0.064, 0.068, -0.032], [0.278, 0.036, 0.038, -0.039], [0.284, 0.002, 0.002, -0.042],
    ], 96), SkierShaders.knit(false), head);

    const pom = this.group(head, 0, 0.278, -0.04, 'pompom');
    const inner = this.group(pom, 0, 0.042, 0);
    const R = 0.048;
    const core = new THREE.IcosahedronGeometry(R, 4);
    const p = core.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = Math.sin(v.x * 310) * Math.sin(v.y * 270 + 1.7) * Math.sin(v.z * 290 + 0.6);
      v.multiplyScalar(1 + n * 0.22);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    core.computeVertexNormals();
    const wool = new THREE.MeshStandardMaterial({ color: '#d9cfb8', roughness: 1 });
    this.mesh(core, wool, inner);

    // yarn fibres: instanced tapered tufts on a Fibonacci sphere
    const COUNT = 900;
    const tuft = new THREE.ConeGeometry(0.0034, 0.028, 4, 1, true);
    tuft.translate(0, 0.014, 0);
    const fibres = new THREE.InstancedMesh(tuft, new THREE.MeshStandardMaterial({
      roughness: 1, emissive: '#2a2520',
    }), COUNT);
    const q = new THREE.Quaternion(), m = new THREE.Matrix4(), s = new THREE.Vector3();
    const colors = ['#efe6d0', '#efe6d0', '#efe6d0', '#d9a21b', '#bf5700'].map((c) => new THREE.Color(c));
    for (let i = 0; i < COUNT; i++) {
      const y = 1 - (2 * (i + 0.5)) / COUNT;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      v.set(Math.cos(a) * r, y, Math.sin(a) * r);
      const dir = v.clone().add(new THREE.Vector3(hash(i) - 0.5, hash(i + 9) - 0.5, hash(i + 21) - 0.5).multiplyScalar(0.8)).normalize();
      q.setFromUnitVectors(UP, dir);
      s.setScalar(0.65 + hash(i + 3) * 0.65);
      m.compose(v.multiplyScalar(R * 0.88), q, s);
      fibres.setMatrixAt(i, m);
      fibres.setColorAt(i, colors[Math.floor(hash(i + 77) * colors.length)]);
    }
    fibres.castShadow = true;
    inner.add(fibres);
    return pom;
  }

  /** Pole: grip at the origin, shaft along -Y. */
  private buildPole(hand: THREE.Group, side: number): THREE.Group {
    // glove
    this.mesh(loft([[-0.05, 0.002, 0.002], [-0.04, 0.03, 0.034], [0, 0.04, 0.043], [0.035, 0.035, 0.035], [0.05, 0.03, 0.03]]),
      this.glove, hand);
    const thumb = this.mesh(new THREE.CapsuleGeometry(0.014, 0.035, 4, 8), this.glove, hand, -side * 0.025, -0.002, 0.036);
    thumb.rotation.set(0.9, 0, side * 0.4);

    const pole = this.group(hand, 0, 0, 0.012, 'pole');
    this.mesh(loft([
      [-0.11, 0.011, 0.011], [-0.04, 0.015, 0.016], [-0.005, 0.014, 0.016], [0.035, 0.018, 0.022],
      [0.06, 0.017, 0.021, -0.004], [0.075, 0.002, 0.002, -0.006],
    ], 14), this.accent, pole);
    const strap = this.mesh(new THREE.TorusGeometry(0.035, 0.0042, 6, 24), this.plastic, pole, 0, 0.032, -0.01);
    strap.rotation.set(Math.PI / 2 - 0.4, 0, 0);
    strap.scale.set(1, 1.25, 1);
    const shaftLen = POLE_LENGTH - 0.11;
    const shaft = new THREE.CylinderGeometry(0.0092, 0.0056, shaftLen, 12, 8, true);
    shaft.translate(0, -shaftLen / 2 - 0.1, 0);
    this.mesh(shaft, this.carbon, pole);
    // asymmetric snow basket: swept back with a short toe
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.018);
    shape.bezierCurveTo(0.028, -0.018, 0.04, 0.03, 0.018, 0.062);
    shape.quadraticCurveTo(0, 0.078, -0.018, 0.062);
    shape.bezierCurveTo(-0.04, 0.03, -0.028, -0.018, 0, -0.018);
    for (const s of [1, -1]) {
      const hole = new THREE.Path();
      hole.absellipse(s * 0.013, 0.033, 0.007, 0.017, 0, TAU, true, -s * 0.2);
      shape.holes.push(hole);
    }
    const basket = new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false, curveSegments: 10 });
    basket.rotateX(-Math.PI / 2); // shape +Y now points to -Z (behind)
    this.mesh(basket, this.plastic, pole, 0, -POLE_LENGTH + 0.075, 0).rotation.x = -0.35;
    const tip = new THREE.ConeGeometry(0.0065, 0.055, 8);
    tip.rotateX(Math.PI);
    this.mesh(tip, this.metal, pole, 0, -POLE_LENGTH + 0.027, 0);
    return pole;
  }

  /** Cambered, side-cut cross-country ski with an upturned tip. Groups: top, base, sidewall. */
  private skiGeometry(): THREE.BufferGeometry {
    const Z0 = -0.88, Z1 = 1.07, N = 90;
    const halfWidth = (z: number) => {
      const u = (z - Z0) / (Z1 - Z0);
      let w = z > 0 ? lerp(0.022, 0.03, Math.min(1, z / 0.8) ** 2) : lerp(0.022, 0.026, Math.min(1, -z / 0.8) ** 2);
      if (u > 0.9) w *= Math.sqrt(Math.max(0.02, 1 - ((u - 0.9) / 0.1) ** 2));
      if (u < 0.015) w *= 0.8;
      return w;
    };
    const bottom = (z: number) => {
      const camber = z > -0.72 && z < 0.78 ? 0.02 * Math.sin((Math.PI * (z + 0.72)) / 1.5) ** 1.5 : 0;
      const tip = z > 0.78 ? 0.13 * ((z - 0.78) / (Z1 - 0.78)) ** 2.2 : 0;
      const tail = z < -0.72 ? 0.02 * ((-0.72 - z) / 0.16) ** 2 : 0;
      return camber + tip + tail + 0.004;
    };
    const thick = (z: number) => 0.007 + 0.011 * Math.exp(-((z / 0.42) ** 2));
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const g = new THREE.BufferGeometry();
    let groupStart = 0;
    // each face gets its own vertices for crisp edges
    const strip = (mat: number, a: (z: number) => [number, number], b: (z: number) => [number, number]) => {
      const first = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const z = Z0 + ((Z1 - Z0) * i) / N;
        const [ax, ay] = a(z);
        const [bx, by] = b(z);
        pos.push(ax, ay, z, bx, by, z);
        uv.push(0, i / N, 1, i / N);
      }
      for (let i = 0; i < N; i++) {
        const k = first + i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
      g.addGroup(groupStart, N * 6, mat);
      groupStart += N * 6;
    };
    const tl = (z: number): [number, number] => [-halfWidth(z) * 0.82, bottom(z) + thick(z)];
    const tr = (z: number): [number, number] => [halfWidth(z) * 0.82, bottom(z) + thick(z)];
    const bl = (z: number): [number, number] => [-halfWidth(z), bottom(z)];
    const br = (z: number): [number, number] => [halfWidth(z), bottom(z)];
    strip(0, tl, tr);
    strip(1, br, bl);
    strip(2, bl, tl);
    strip(2, tr, br);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  private buildSki(parent: THREE.Group, side: number): SkiRig {
    const ski = this.group(parent, side * 0.13, 0, 0, side > 0 ? 'skiLeft' : 'skiRight');
    ski.rotation.order = 'YXZ';
    this.mesh(this.skiGeometry(), [this.top, this.base, this.sidewall], ski);

    // binding hardware
    const box = (w: number, h: number, d: number, m: THREE.Material, p: THREE.Object3D, x: number, y: number, z: number) =>
      this.mesh(new THREE.BoxGeometry(w, h, d), m, p, x, y, z);
    box(0.046, 0.008, 0.4, this.plastic, ski, 0, 0.038, 0.04);
    box(0.006, 0.008, 0.27, this.metal, ski, 0, 0.044, -0.02);
    box(0.056, 0.022, 0.05, this.plastic, ski, 0, 0.048, BOOT_PIVOT_Z + 0.025);
    box(0.03, 0.008, 0.035, this.accent, ski, 0, 0.062, BOOT_PIVOT_Z + 0.042);
    box(0.04, 0.006, 0.05, this.accent, ski, 0, 0.044, -0.13);

    /* Boot, hinged at the toe bar */
    const boot = this.group(ski, 0, BINDING_Y + 0.012, BOOT_PIVOT_Z, 'bootPivot');
    const bar = this.mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 8), this.metal, boot);
    bar.rotation.z = Math.PI / 2;
    box(0.078, 0.02, 0.3, this.plastic, boot, 0, 0.012, -0.13);
    // foot shell: loft along Y then laid forward
    const foot = loft([
      [-0.29, 0.002, 0.002], [-0.28, 0.038, 0.035], [-0.22, 0.048, 0.048], [-0.13, 0.047, 0.042, 0.006],
      [-0.05, 0.043, 0.03, 0.016], [0.005, 0.033, 0.02, 0.024], [0.02, 0.002, 0.002, 0.026],
    ], 20);
    foot.rotateX(Math.PI / 2); // y -> z, z -> -y
    this.mesh(foot, this.bootShell, boot, 0, 0.063, 0);
    this.mesh(loft([[0.055, 0.052, 0.062], [0.11, 0.05, 0.056], [0.17, 0.055, 0.06], [0.185, 0.05, 0.055]]),
      this.bootShell, boot, 0, 0, -0.19);
    this.mesh(loft([[0.168, 0.058, 0.063], [0.186, 0.057, 0.062]]), this.accent, boot, 0, 0, -0.19);
    // buckles: strap, ratchet lever and teeth
    const buckle = (y: number, z: number, w: number, tilt: number) => {
      const g = this.group(boot, 0, y, z);
      g.rotation.x = tilt;
      box(w, 0.012, 0.018, this.plastic, g, 0, 0, 0);
      box(0.034, 0.008, 0.014, this.metal, g, side * w * 0.22, 0.008, 0);
      for (let i = 0; i < 4; i++) box(0.003, 0.004, 0.016, this.metal, g, -side * (0.006 + i * 0.008), 0.008, 0);
      for (const s of [1, -1]) this.mesh(new THREE.SphereGeometry(0.006, 8, 6), this.metal, g, s * w * 0.5, 0, 0);
    };
    buckle(0.148, -0.128, 0.07, Math.PI / 2 - 0.1);
    buckle(0.112, -0.125, 0.07, 0.9);
    buckle(0.098, -0.08, 0.076, 0.2);
    for (let i = 0; i < 3; i++) box(0.04, 0.004, 0.006, this.metal, boot, 0, 0.1 - i * 0.008, -0.055 + i * 0.022);
    return { ski, bootPivot: boot };
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  3. SkierAnimationEngine                                                    */
/* ────────────────────────────────────────────────────────────────────────── */

// Pose vector layout: two skis (7), two arms (6), body (7). Index 0 = left, 1 = right.
const SKI = 7, ARM = 6, ARM0 = SKI * 2, BODY = ARM0 + ARM * 2, POSE_SIZE = BODY + 7;

/** Periodic cubic Hermite through keyframes [time, ...channels]. */
function sampleLoop(keys: number[][], t: number): number[] {
  const n = keys.length;
  t = fract(t);
  let i = n - 1;
  while (i > 0 && keys[i][0] > t) i--;
  const at = (k: number) => {
    const w = Math.floor(k / n);
    const key = keys[k - w * n];
    return { t: key[0] + w, key };
  };
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
  const h = p2.t - p1.t;
  const s = (t - p1.t) / h;
  const s2 = s * s, s3 = s2 * s;
  const out: number[] = [];
  for (let c = 1; c < p1.key.length; c++) {
    const m1 = ((p2.key[c] - p0.key[c]) / (p2.t - p0.t)) * h;
    const m2 = ((p3.key[c] - p1.key[c]) / (p3.t - p1.t)) * h;
    out.push((2 * s3 - 3 * s2 + 1) * p1.key[c] + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * p2.key[c] + (s3 - s2) * m2);
  }
  return out;
}

/*                 t     x     z     lift  yaw  roll pitch heel */
const CLASSIC_SKI = [
  [0.0, 0.13, 0.36, 0, 0, 0, 0, 0],
  [0.25, 0.13, 0.06, 0, 0, 0, 0, 0],
  [0.48, 0.13, -0.33, 0, 0, 0, 0, 0.55],
  [0.6, 0.13, -0.36, 0.05, 0, 0, 0.03, 0.8],
  [0.78, 0.13, -0.04, 0.035, 0, 0, 0.02, 0.2],
  [0.92, 0.13, 0.31, 0.004, 0, 0, 0, 0],
];
const SKATE_SKI = [
  [0.0, 0.17, 0.1, 0.015, 0.28, -0.03, 0, 0],
  [0.25, 0.21, 0.04, 0, 0.31, 0.03, 0, 0],
  [0.48, 0.29, -0.04, 0, 0.36, 0.24, 0, 0.08],
  [0.65, 0.43, -0.2, 0, 0.43, 0.38, 0, 0.35],
  [0.78, 0.37, -0.24, 0.12, 0.34, 0.12, 0.07, 0.5],
  [0.9, 0.2, -0.03, 0.1, 0.27, 0, 0.03, 0.15],
];
/*                 t     x     y     z     theta contact splay */
const CLASSIC_ARM = [
  [0.0, 0.23, 1.2, 0.56, 0.55, 1, 0.06],
  [0.18, 0.24, 0.94, 0.24, 0.9, 1, 0.08],
  [0.36, 0.26, 0.82, -0.18, 1.2, 1, 0.1],
  [0.5, 0.28, 0.87, -0.3, 1.38, 0, 0.1],
  [0.72, 0.28, 0.9, 0.08, 1.05, 0, 0.1],
  [0.9, 0.24, 1.15, 0.48, 0.75, 0, 0.07],
];
const SKATE_ARM = [
  [0.0, 0.22, 1.27, 0.58, 0.5, 1, 0.08],
  [0.15, 0.23, 1.02, 0.38, 0.8, 1, 0.1],
  [0.32, 0.27, 0.8, -0.02, 1.1, 1, 0.12],
  [0.48, 0.31, 0.82, -0.28, 1.35, 0, 0.14],
  [0.7, 0.3, 0.98, 0.12, 1.15, 0, 0.14],
  [0.88, 0.25, 1.24, 0.5, 0.75, 0, 0.1],
];

export class SkierAnimationEngine {
  phase = 0;
  /** Blend weights: idle, classic, skate, brake. */
  weights = [1, 0, 0, 0];
  /** 0..1 impulse fired on each pole plant (drives camera recoil). */
  recoil = 0;
  private time = 0;
  private plantedBefore = [false, false];
  private pose = new Float64Array(POSE_SIZE);
  private tmp = new Float64Array(POSE_SIZE);
  private pomVel = new THREE.Vector2();
  private pomPos = new THREE.Vector2();
  private lastHeadY = 0;
  private rig: SkierRig;

  constructor(rig: SkierRig) {
    this.rig = rig;
  }

  private idlePose(out: Float64Array) {
    const br = Math.sin(this.time * 1.7);
    for (let i = 0; i < 2; i++) {
      out.set([0.13, 0, 0, 0, 0, 0, 0], i * SKI);
      out.set([0.28, 0.95 + br * 0.006, 0.24, 0.86, 1, 0.12], ARM0 + i * ARM);
    }
    out.set([0, 0.915 + br * 0.006, -0.03, 0, 0.24 + br * 0.012, 0, 0], BODY);
  }

  private classicPose(out: Float64Array) {
    const ph = this.phase;
    for (let i = 0; i < 2; i++) {
      const own = fract(ph + i * 0.5);
      out.set(sampleLoop(CLASSIC_SKI, own), i * SKI);
      // reciprocal poling: each arm follows the opposite leg
      out.set(sampleLoop(CLASSIC_ARM, own + 0.5), ARM0 + i * ARM);
    }
    const c = Math.cos(TAU * ph), c2 = Math.cos(2 * TAU * ph);
    out.set([
      0.05 * Math.sin(TAU * (ph + 0.02)), 0.875 - 0.028 * c2, -0.02,
      -0.09 * c, 0.4 + 0.05 * c2, -0.035 * Math.sin(TAU * ph), 0.17 * c,
    ], BODY);
  }

  private skatePose(out: Float64Array) {
    const ph = this.phase;
    const armPhase = fract(ph * 2 - 0.02); // V2: one double-pole per leg stride
    const arm = sampleLoop(SKATE_ARM, armPhase);
    for (let i = 0; i < 2; i++) {
      out.set(sampleLoop(SKATE_SKI, ph + i * 0.5), i * SKI);
      out.set(arm, ARM0 + i * ARM);
    }
    const sway = Math.sin(TAU * (ph - 0.02));
    const crunch = Math.max(0, Math.sin(Math.PI * clamp(armPhase / 0.55, 0, 1)));
    out.set([
      0.17 * sway, 0.875 - 0.055 * crunch, -0.08,
      0.14 * sway, 0.52 + 0.24 * crunch, -0.1 * sway, -0.08 * sway,
    ], BODY);
  }

  private brakePose(out: Float64Array) {
    const jitter = Math.sin(this.time * 23) * 0.004;
    for (let i = 0; i < 2; i++) {
      out.set([0.31, 0.02, 0, -0.29, 0.24, 0, 0], i * SKI);
      out.set([0.38, 0.98 + jitter, 0.3, 1.12, 0, 0.3], ARM0 + i * ARM);
    }
    out.set([0, 0.8 + jitter, -0.07, 0, 0.46, 0, 0], BODY);
  }

  update(delta: number, speed: number, input: InputState, povBlend = 0) {
    this.time += delta;
    const braking = input.backward;
    const moving = input.forward && !braking;
    const target = braking ? 3 : moving ? (input.skate ? 2 : 1) : 0;

    let sum = 0;
    for (let i = 0; i < 4; i++) {
      this.weights[i] = damp(this.weights[i], i === target ? 1 : 0, 6, delta);
      sum += this.weights[i];
    }
    const locomotion = this.weights[1] + this.weights[2];
    if (locomotion > 0.02) {
      const skating = this.weights[2] / locomotion;
      const cadence = lerp(0.55 + speed * 0.12, 0.38 + speed * 0.045, skating);
      this.phase = fract(this.phase + delta * cadence * (moving ? 1 : 0.4));
    }

    const pose = this.pose.fill(0);
    const builders = [this.idlePose, this.classicPose, this.skatePose, this.brakePose];
    builders.forEach((build, s) => {
      const w = this.weights[s] / sum;
      if (w < 0.001) return;
      build.call(this, this.tmp);
      for (let i = 0; i < POSE_SIZE; i++) pose[i] += this.tmp[i] * w;
    });
    // first-person framing: carry the hands a little higher and further forward
    for (let i = 0; i < 2; i++) {
      pose[ARM0 + i * ARM + 1] += 0.11 * povBlend;
      pose[ARM0 + i * ARM + 2] += 0.17 * povBlend;
    }
    this.apply(pose, delta);
  }

  /* ── pose → rig ── */

  private apply(pose: Float64Array, delta: number) {
    const rig = this.rig;
    const [hx, hy, hz, hyaw, lean, roll, twist] = pose.subarray(BODY, BODY + 7);

    rig.hips.position.set(hx, hy, hz);
    rig.hips.rotation.set(lean * 0.25, hyaw, roll);
    rig.spine.rotation.set(lean * 0.75, twist, -roll * 0.5);
    rig.neck.rotation.set(-lean * 0.4, -(twist + hyaw) * 0.5, -roll * 0.25);
    rig.head.rotation.set(-lean * 0.45, -(twist + hyaw) * 0.4, -roll * 0.25);

    // skis and boots
    rig.skis.forEach((s, i) => {
      const side = i === 0 ? 1 : -1;
      const [x, z, lift, yaw, edge, pitch, heel] = pose.subarray(i * SKI, i * SKI + SKI);
      // keep the lower edge on top of the snow when edging
      const edgeLift = Math.abs(Math.sin(edge)) * 0.024;
      s.ski.position.set(side * x, Math.max(0, lift) + edgeLift, z);
      s.ski.rotation.set(pitch, side * yaw, side * edge);
      s.bootPivot.rotation.x = Math.max(0, heel);
    });

    // legs: two-bone IK from hip socket to the boot ankle
    const hipsM = this.rigMatrix(rig.hips);
    const hipsQ = new THREE.Quaternion().setFromRotationMatrix(hipsM);
    rig.legs.forEach((leg, i) => {
      const s = rig.skis[i];
      const ankle = new THREE.Vector3(0, 0.125, -0.19).applyMatrix4(this.rigMatrix(s.bootPivot));
      const hip = leg.thigh.position.clone().applyMatrix4(hipsM);
      const hint = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, s.ski.rotation.y * 0.8);
      this.solveLimb(leg.thigh, leg.shin, hipsQ, hip, ankle, THIGH, SHIN, hint, hint);
    });

    // arms & poles
    const spineM = this.rigMatrix(rig.spine);
    const spineQ = new THREE.Quaternion().setFromRotationMatrix(spineM);
    let plantImpulse = false;
    rig.arms.forEach((arm, i) => {
      const side = i === 0 ? 1 : -1;
      const [x, y, z, theta, contact, splay] = pose.subarray(ARM0 + i * ARM, ARM0 + i * ARM + ARM);
      const shoulder = arm.upper.position.clone().applyMatrix4(spineM);
      const target = new THREE.Vector3(side * x + hx * 0.6, y, z);
      const hint = new THREE.Vector3(side * 0.8, -0.3, -1).normalize();
      const forward = new THREE.Vector3(0, 0, 1);
      const { end, lowerQ } = this.solveLimb(arm.upper, arm.fore, spineQ, shoulder, target, UPPER_ARM, FOREARM, hint, forward);

      // Pole angle: when planted, solve so the tip meets the snow.
      const c = clamp(contact, 0, 1);
      const planted = Math.acos(clamp((end.y - 0.01) / POLE_LENGTH, -1, 1));
      const angle = lerp(Math.max(theta, planted - 0.04), planted, c);
      const dir = new THREE.Vector3(side * splay, -Math.cos(angle), -Math.sin(angle)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      arm.hand.quaternion.copy(lowerQ).invert().multiply(q);

      const isPlanted = c > 0.7;
      if (isPlanted && !this.plantedBefore[i]) plantImpulse = true;
      this.plantedBefore[i] = isPlanted;
    });
    const active = this.weights[1] + this.weights[2];
    this.recoil = plantImpulse && active > 0.5 ? 0.5 + this.weights[2] * 0.5 : this.recoil * Math.exp(-9 * delta);

    // pompom: damped spring driven by head motion
    const headY = hy - lean * 0.2;
    const kick = clamp((headY - this.lastHeadY) / Math.max(delta, 1e-3), -1, 1);
    this.lastHeadY = headY;
    this.pomVel.x += (-this.pomPos.x * 160 - this.pomVel.x * 7 - kick * 6) * delta;
    this.pomVel.y += (-this.pomPos.y * 160 - this.pomVel.y * 7 + (twist + roll) * 8) * delta;
    this.pomPos.addScaledVector(this.pomVel, delta);
    rig.pompom.rotation.set(clamp(this.pomPos.x, -0.5, 0.5), 0, clamp(this.pomPos.y, -0.5, 0.5));
  }

  /** Transform of a joint expressed in rig (body) space. */
  private rigMatrix(o: THREE.Object3D): THREE.Matrix4 {
    const m = new THREE.Matrix4();
    for (let n: THREE.Object3D | null = o; n && n !== this.rig.body; n = n.parent) {
      n.updateMatrix();
      m.premultiply(n.matrix);
    }
    return m;
  }

  private boneQuat(dir: THREE.Vector3, forward: THREE.Vector3): THREE.Quaternion {
    const y = dir.clone().negate().normalize();
    const z = forward.clone().addScaledVector(y, -forward.dot(y));
    if (z.lengthSq() < 1e-6) z.set(1, 0, 0).addScaledVector(y, -y.x);
    z.normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  private solveLimb(
    upper: THREE.Group, lower: THREE.Group, parentQ: THREE.Quaternion,
    root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number,
    bendHint: THREE.Vector3, forward: THREE.Vector3,
  ) {
    const to = target.clone().sub(root);
    const d = clamp(to.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.004);
    const dir = to.normalize();
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const bend = bendHint.clone().addScaledVector(dir, -bendHint.dot(dir)).normalize();
    const mid = root.clone().addScaledVector(dir, l1 * cosA).addScaledVector(bend, l1 * Math.sqrt(1 - cosA * cosA));
    const end = root.clone().addScaledVector(dir, d);
    const upperQ = this.boneQuat(mid.clone().sub(root), forward);
    const lowerQ = this.boneQuat(end.clone().sub(mid), forward);
    upper.quaternion.copy(parentQ).invert().multiply(upperQ);
    lower.quaternion.copy(upperQ).invert().multiply(lowerQ);
    return { end, lowerQ };
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  4. SkierCameraController                                                   */
/* ────────────────────────────────────────────────────────────────────────── */

export class SkierCameraController {
  mode: CameraMode = 'third';
  private blend = 0;
  /** 0 = third person, 1 = fully first person. */
  get povBlend() { return this.blend; }
  private yaw = 0;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private zoom = 1;
  private lookYaw = 0;
  private lookPitch = 0;
  private tilt = 0;
  private time = 0;
  private dragging = false;
  private dragIdle = 10;
  private follow = new THREE.Vector3();
  private initialised = false;
  private dom?: HTMLElement;
  private camera: THREE.PerspectiveCamera;
  private rig: SkierRig;

  constructor(camera: THREE.PerspectiveCamera, rig: SkierRig, dom?: HTMLElement) {
    this.camera = camera;
    this.rig = rig;
    this.dom = dom;
    dom?.addEventListener('pointerdown', this.onDown);
    dom?.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('pointermove', this.onMove);
  }

  private onDown = () => { this.dragging = true; };
  private onUp = () => { this.dragging = false; };
  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.dragIdle = 0;
    if (this.mode === 'third') {
      this.orbitYaw -= e.movementX * 0.006;
      this.orbitPitch = clamp(this.orbitPitch + e.movementY * 0.005, -0.35, 1.0);
    } else {
      this.lookYaw = clamp(this.lookYaw - e.movementX * 0.004, -1.6, 1.6);
      this.lookPitch = clamp(this.lookPitch - e.movementY * 0.004, -0.7, 0.7);
    }
  };
  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.001), 0.45, 2.2);
  };

  toggle() {
    this.mode = this.mode === 'third' ? 'pov' : 'third';
    this.lookYaw = this.lookPitch = 0;
  }

  update(delta: number, heading: number, speed: number, turnRate: number, recoil: number, phase: number) {
    this.time += delta;
    this.dragIdle += delta;
    this.blend = clamp(this.blend + (this.mode === 'pov' ? 1 : -1) * delta * 1.8, 0, 1);
    const t = THREE.MathUtils.smootherstep(this.blend, 0, 1);

    const root = this.rig.root;
    if (!this.initialised) {
      this.follow.copy(root.position);
      this.yaw = heading;
      this.initialised = true;
    }

    /* third person: trailing lag in both position and yaw */
    this.follow.x = damp(this.follow.x, root.position.x, 9, delta);
    this.follow.y = damp(this.follow.y, root.position.y, 6, delta);
    this.follow.z = damp(this.follow.z, root.position.z, 9, delta);
    this.yaw += Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw)) * (1 - Math.exp(-3.2 * delta));
    if (!this.dragging && this.dragIdle > 1.5 && speed > 0.8) {
      this.orbitYaw = damp(this.orbitYaw, 0, 1.5, delta);
      this.orbitPitch = damp(this.orbitPitch, 0, 1.5, delta);
    }
    const yaw = this.yaw + this.orbitYaw;
    const pitch = Math.atan2(2.0 - 0.15, 4.5) + this.orbitPitch;
    const dist = Math.hypot(4.5, 2.0 - 0.15) * this.zoom;
    const look = this.follow.clone();
    look.y += 0.15;
    const thirdPos = look.clone().add(new THREE.Vector3(
      -Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, -Math.cos(yaw) * Math.cos(pitch) * dist));
    const thirdQ = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(thirdPos, look, UP));

    /* first person: eye anchor inside the goggles */
    this.rig.root.updateMatrixWorld(true);
    const povPos = this.rig.eye.getWorldPosition(new THREE.Vector3());
    povPos.x -= Math.sin(heading) * 0.19;
    povPos.z -= Math.cos(heading) * 0.19;
    povPos.y += 0.13;
    const effort = clamp(speed / 7, 0, 1);
    povPos.y += Math.sin(phase * TAU * 2) * 0.014 * effort - recoil * 0.025;
    povPos.x += Math.sin(this.time * 61) * recoil * 0.004;
    this.tilt = damp(this.tilt, clamp(turnRate * speed * 0.022, -0.14, 0.14), 6, delta);
    const povQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      -0.55 + this.lookPitch - recoil * 0.02 + Math.sin(this.time * 47) * recoil * 0.004,
      heading + Math.PI + this.lookYaw,
      -this.tilt + Math.sin(phase * TAU) * 0.012 * effort,
      'YXZ'));

    this.camera.position.lerpVectors(thirdPos, povPos, t);
    this.camera.quaternion.slerpQuaternions(thirdQ, povQ, t);
    const stretch = clamp(speed / 8, 0, 1);
    const fov = lerp(52 + stretch * 14, 82 + stretch * 3, t);
    this.camera.fov = damp(this.camera.fov, fov, 8, delta);
    this.camera.updateProjectionMatrix();

    this.rig.povUniform.value = t;
    const hideHead = t > 0.7;
    for (const m of this.rig.headMaterials) {
      m.colorWrite = !hideHead;
      m.depthWrite = !hideHead;
    }
  }

  dispose() {
    this.dom?.removeEventListener('pointerdown', this.onDown);
    this.dom?.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('pointermove', this.onMove);
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  5. CrossCountrySkierController                                             */
/* ────────────────────────────────────────────────────────────────────────── */

export interface SkierOptions {
  heightAt?: HeightFn;
  domElement?: HTMLElement;
  sunDirection?: THREE.Vector3;
  /** Attach window keyboard listeners that write into `input`. */
  keyboard?: boolean;
}

export class CrossCountrySkierController {
  readonly input: InputState = createInputState();
  readonly rig: SkierRig;
  readonly animation: SkierAnimationEngine;
  readonly cameraController: SkierCameraController;
  readonly position = new THREE.Vector3();
  heading = 0;
  speed = 0;
  distance = 0;
  private turnRate = 0;
  private heightAt: HeightFn;
  private tiltQ = new THREE.Quaternion();
  private keys = new Set<string>();
  private keyboard: boolean;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, options: SkierOptions = {}) {
    this.heightAt = options.heightAt ?? (() => 0);
    const sun = options.sunDirection ?? new THREE.Vector3(0.5, 0.6, 0.3).normalize();
    this.rig = new SkierProceduralMeshBuilder(sun).build();
    scene.add(this.rig.root);
    this.animation = new SkierAnimationEngine(this.rig);
    this.cameraController = new SkierCameraController(camera, this.rig, options.domElement);
    this.keyboard = options.keyboard ?? true;
    if (this.keyboard) {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
    }
  }

  private syncKeys() {
    const k = this.keys;
    this.input.forward = k.has('KeyW');
    this.input.backward = k.has('KeyS');
    this.input.left = k.has('KeyA');
    this.input.right = k.has('KeyD');
    this.input.skate = k.has('ShiftLeft') || k.has('ShiftRight');
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.code === 'KeyV' || e.code === 'KeyC') && !e.repeat) this.input.toggleCamera = true;
    if (/^(Key[WASD]|Shift(Left|Right))$/.test(e.code)) {
      e.preventDefault();
      this.keys.add(e.code);
      this.syncKeys();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (this.keys.delete(e.code)) this.syncKeys();
  };

  private onBlur = () => {
    this.keys.clear();
    this.syncKeys();
  };

  update(delta: number, inputState: InputState = this.input) {
    delta = clamp(delta, 0, 0.05);
    if (inputState.toggleCamera) {
      this.cameraController.toggle();
      inputState.toggleCamera = false;
    }

    /* physics */
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const slope = (this.heightAt(this.position.x + fx * 0.5, this.position.z + fz * 0.5)
      - this.heightAt(this.position.x - fx * 0.5, this.position.z - fz * 0.5));
    if (inputState.backward) {
      this.speed = Math.max(0, this.speed - (2.2 + this.speed * 0.8) * delta);
    } else if (inputState.forward) {
      const max = (inputState.skate ? 7.5 : 4.0) - slope * 5;
      this.speed = damp(this.speed, Math.max(1, max), this.speed > max ? 0.5 : 0.9, delta);
    } else {
      this.speed = Math.max(0, this.speed - (0.45 + this.speed * 0.22 + slope * 2) * delta);
    }
    const steer = (inputState.left ? 1 : 0) - (inputState.right ? 1 : 0);
    this.turnRate = damp(this.turnRate, steer * (inputState.backward ? 1.2 : 1.7), 8, delta);
    this.heading += this.turnRate * delta;
    this.position.x += Math.sin(this.heading) * this.speed * delta;
    this.position.z += Math.cos(this.heading) * this.speed * delta;
    this.distance += this.speed * delta;

    /* place on terrain, aligned with the local slope */
    const { x, z } = this.position;
    this.position.y = this.heightAt(x, z);
    const e = 0.6;
    const normal = new THREE.Vector3(
      this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e,
      this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
    this.tiltQ.slerp(new THREE.Quaternion().setFromUnitVectors(UP, normal), 1 - Math.exp(-10 * delta));
    const root = this.rig.root;
    root.quaternion.setFromAxisAngle(UP, this.heading).premultiply(this.tiltQ);
    root.position.copy(this.position).addScaledVector(new THREE.Vector3(0, COM_HEIGHT, 0).applyQuaternion(this.tiltQ), 1);
    // lean into corners
    root.rotateZ(clamp(-this.turnRate * this.speed * 0.018, -0.18, 0.18));

    this.animation.update(delta, this.speed, inputState, this.cameraController.povBlend);
    this.rig.visor.uniforms.uTime.value += delta;
    this.cameraController.update(delta, this.heading, this.speed, this.turnRate, this.animation.recoil, this.animation.phase);
  }

  get mode(): LocomotionMode {
    const i = this.input;
    if (i.backward) return 'Snowplough';
    if (i.forward) return i.skate ? 'Skate V2' : 'Classic Stride';
    return this.speed > 0.3 ? 'Glide' : 'Idle';
  }

  getTelemetry(): SkierTelemetry {
    return { mode: this.mode, camera: this.cameraController.mode, speedKmh: this.speed * 3.6, distance: this.distance };
  }

  dispose() {
    if (this.keyboard) {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
    }
    this.cameraController.dispose();
    this.rig.root.removeFromParent();
    disposeTree(this.rig.root);
  }
}

function disposeTree(obj: THREE.Object3D) {
  obj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) (m as THREE.Material).dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Sandbox demo: terrain, trees, tracks, lighting and render loop             */
/* ────────────────────────────────────────────────────────────────────────── */

export const terrainHeight: HeightFn = (x, z) =>
  0.9 * Math.sin(x * 0.045) * Math.cos(z * 0.037) + 0.35 * Math.sin(z * 0.085 + x * 0.021) + 0.12 * Math.sin(x * 0.17 - z * 0.11);

/** Snow grid that re-centres on the skier, giving an endless field. */
class SnowTerrain {
  readonly mesh: THREE.Mesh;
  private cx = NaN;
  private cz = NaN;
  constructor() {
    const geo = new THREE.PlaneGeometry(240, 240, 240, 240);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, SkierShaders.snow());
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }
  update(p: THREE.Vector3) {
    const cx = Math.round(p.x / 8) * 8, cz = Math.round(p.z / 8) * 8;
    if (cx === this.cx && cz === this.cz) return;
    this.cx = cx;
    this.cz = cz;
    this.mesh.position.set(cx, 0, cz);
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i) + cx, pos.getZ(i) + cz));
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

class PineForest {
  readonly group = new THREE.Group();
  private readonly trees: { x: number; z: number; s: number; wx: number; wz: number }[] = [];
  private meshes: THREE.InstancedMesh[] = [];
  private readonly span = 180;
  constructor(count = 260) {
    const needles = new THREE.MeshStandardMaterial({ color: '#173d35', roughness: 0.95, flatShading: true });
    const snow = new THREE.MeshStandardMaterial({ color: '#dfe9f5', roughness: 0.9, flatShading: true });
    const bark = new THREE.MeshStandardMaterial({ color: '#3d2a20', roughness: 1 });
    const parts: [THREE.BufferGeometry, THREE.Material, number][] = [
      [new THREE.CylinderGeometry(0.12, 0.2, 1.2, 7), bark, 0.5],
    ];
    for (let k = 0; k < 4; k++) {
      const r = 1.35 - k * 0.27, h = 1.35 - k * 0.12, y = 1.35 + k * 0.72;
      parts.push([new THREE.ConeGeometry(r, h, 11), needles, y]);
      parts.push([new THREE.ConeGeometry(r * 0.66, h * 0.64, 11), snow, y + h * 0.2]);
    }
    for (const [geo, mat, y] of parts) {
      geo.translate(0, y, 0);
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.castShadow = true;
      m.frustumCulled = false;
      this.meshes.push(m);
      this.group.add(m);
    }
    for (let i = 0; i < count; i++) {
      const x = hash(i * 3.1) * this.span;
      let z = hash(i * 7.7 + 5) * this.span;
      // keep a groomed corridor around x = 0 (mod span)
      let tx = x;
      if (tx < 9 || tx > this.span - 9) tx = 9 + hash(i + 100) * (this.span - 18);
      z = fract(z / this.span) * this.span;
      this.trees.push({ x: tx, z, s: 0.7 + hash(i * 1.9) * 1.0, wx: NaN, wz: NaN });
    }
  }
  /** Wraps trees around the skier and pushes the skier out of trunks. */
  update(skier: CrossCountrySkierController) {
    const p = skier.position, S = this.span, m = new THREE.Matrix4(), q = new THREE.Quaternion();
    let dirty = false;
    this.trees.forEach((t, i) => {
      const wx = t.x + Math.round((p.x - t.x) / S) * S;
      const wz = t.z + Math.round((p.z - t.z) / S) * S;
      if (wx !== t.wx || wz !== t.wz) {
        t.wx = wx;
        t.wz = wz;
        dirty = true;
        m.compose(new THREE.Vector3(wx, terrainHeight(wx, wz) - 0.1, wz), q, new THREE.Vector3(t.s, t.s, t.s));
        this.meshes.forEach((mesh) => mesh.setMatrixAt(i, m));
      }
      const dx = p.x - wx, dz = p.z - wz, d = Math.hypot(dx, dz), r = 0.55 * t.s;
      if (d < r && d > 1e-4) {
        p.x = wx + (dx / d) * r;
        p.z = wz + (dz / d) * r;
        skier.speed *= 0.9;
      }
    });
    if (dirty) this.meshes.forEach((mesh) => (mesh.instanceMatrix.needsUpdate = true));
  }
}

/** Ring-buffer ribbon of compressed snow behind each ski. */
class SkiTracks {
  readonly mesh: THREE.Mesh;
  private readonly segments = 900;
  private cursor = 0;
  private last: (THREE.Vector3[] | null)[] = [null, null];
  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.segments * 4 * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < this.segments; i++) {
      const k = i * 4;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: '#7e9cc4', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.mesh.frustumCulled = false;
  }
  update(rig: SkierRig) {
    const attr = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    rig.skis.forEach((s, i) => {
      if (s.ski.position.y > 0.035) {
        this.last[i] = null;
        return;
      }
      const edges = [-0.028, 0.028].map((x) => {
        const v = s.ski.localToWorld(new THREE.Vector3(x, 0, -0.3));
        v.y = terrainHeight(v.x, v.z) + 0.012;
        return v;
      });
      const prev = this.last[i];
      if (!prev) {
        this.last[i] = edges;
        return;
      }
      const d = prev[0].distanceTo(edges[0]);
      if (d < 0.14) return;
      if (d < 1) {
        [...prev, ...edges].forEach((v, k) => attr.setXYZ(this.cursor * 4 + k, v.x, v.y, v.z));
        this.cursor = (this.cursor + 1) % this.segments;
        attr.needsUpdate = true;
      }
      this.last[i] = edges;
    });
  }
}

export function createSkierDemo(container: HTMLElement, onFrame?: (t: SkierTelemetry) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(0.55, 0.68, 0.82), 35, 115);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.04, 600);
  const sunDir = new THREE.Vector3(0.55, 0.55, -0.35).normalize();

  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), SkierShaders.sky(sunDir));
  sky.frustumCulled = false;
  scene.add(sky);
  scene.add(new THREE.HemisphereLight('#bcd6ff', '#8fa3c4', 1.25));
  const sun = new THREE.DirectionalLight('#fff0d8', 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -9;
  sc.right = sc.top = 9;
  sc.near = 1;
  sc.far = 60;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.015;
  scene.add(sun, sun.target);

  const terrain = new SnowTerrain();
  const forest = new PineForest();
  const tracks = new SkiTracks();
  scene.add(terrain.mesh, forest.group, tracks.mesh);

  const skier = new CrossCountrySkierController(scene, camera, {
    heightAt: terrainHeight,
    domElement: renderer.domElement,
    sunDirection: sunDir,
  });

  const resize = () => {
    const w = container.clientWidth || window.innerWidth, h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  let last = performance.now();
  renderer.setAnimationLoop((now: number) => {
    const delta = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    forest.update(skier);
    skier.update(delta, skier.input);
    terrain.update(skier.position);
    skier.rig.root.updateMatrixWorld(true);
    tracks.update(skier.rig);
    sky.position.copy(camera.position);
    sun.target.position.copy(skier.position);
    sun.position.copy(skier.position).addScaledVector(sunDir, 25);
    renderer.render(scene, camera);
    onFrame?.(skier.getTelemetry());
  });

  return {
    controller: skier,
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      skier.dispose();
      disposeTree(scene);
      sun.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
