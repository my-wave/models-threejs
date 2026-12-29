import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/* ------------------------------------------------------------------ */
/*  GLSL noise                                                         */
/* ------------------------------------------------------------------ */

/** 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT). Range [-1, 1]. */
export const SIMPLEX_GLSL = /* glsl */ `
vec3 mod289(vec3 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
vec4 mod289(vec4 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
vec4 permute(vec4 x){ return mod289(((x*34.0)+1.0)*x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
`;

/** Periodic (tileable) gradient fBm and 3D Voronoi used to bake the noise volume. */
const BAKE_FRAG = /* glsl */ `
precision highp float;
uniform float uZ;
in vec2 vUv;
out vec4 outColor;

vec3 hash3(vec3 p){
  p = vec3(dot(p, vec3(127.1,311.7,74.7)), dot(p, vec3(269.5,183.3,246.1)), dot(p, vec3(113.5,271.9,124.6)));
  return fract(sin(p) * 43758.5453123);
}
float gnoise(vec3 p, float period){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f*f*f*(f*(f*6.0-15.0)+10.0);
  float r = 0.0;
  for(int k=0;k<8;k++){
    vec3 o = vec3(float(k&1), float((k>>1)&1), float((k>>2)&1));
    vec3 g = hash3(mod(i+o, period))*2.0-1.0;
    vec3 w = mix(1.0-u, u, o);
    r += dot(g, f-o) * w.x*w.y*w.z;
  }
  return r;
}
float fbm(vec3 p, float period, int oct){
  float a = 0.5, s = 0.0;
  for(int i=0;i<5;i++){
    if(i>=oct) break;
    s += a * gnoise(p*period, period);
    period *= 2.0; a *= 0.55;
  }
  return s;
}
vec2 voronoi(vec3 x, float period){
  vec3 p = x*period, i = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int xx=-1;xx<=1;xx++){
    vec3 b = vec3(float(xx), float(y), float(z));
    vec3 r = b - f + hash3(mod(i+b, period));
    float d = dot(r,r);
    if(d<f1){ f2=f1; f1=d; } else if(d<f2){ f2=d; }
  }
  return sqrt(vec2(f1,f2));
}
void main(){
  vec3 p = vec3(vUv, uZ);
  float n = fbm(p, 4.0, 4) * 1.15 + 0.5;
  vec3 wp = p + 0.035*vec3(fbm(p+0.31,4.0,3), fbm(p+0.57,4.0,3), fbm(p+0.83,4.0,3));
  vec2 v = voronoi(fract(wp), 6.0);
  vec2 v2 = voronoi(p, 11.0);
  float hi = fbm(p+0.17, 12.0, 3) * 1.15 + 0.5;
  outColor = vec4(n, v.y - v.x, v2.x, hi);
}
`;

const NOISE_SIZE = 96;

export function bakeNoiseVolume(renderer: THREE.WebGLRenderer): THREE.WebGL3DRenderTarget {
  const rt = new THREE.WebGL3DRenderTarget(NOISE_SIZE, NOISE_SIZE, NOISE_SIZE, { depthBuffer: false });
  const tex = rt.texture;
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.generateMipmaps = false;

  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: `in vec3 position; out vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }`,
    fragmentShader: BAKE_FRAG,
    uniforms: { uZ: { value: 0 } },
    depthTest: false,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(geo, material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.Camera();
  for (let z = 0; z < NOISE_SIZE; z++) {
    material.uniforms.uZ.value = (z + 0.5) / NOISE_SIZE;
    renderer.setRenderTarget(rt, z);
    renderer.render(scene, cam);
  }
  renderer.setRenderTarget(null);
  geo.dispose();
  material.dispose();
  return rt;
}

/* ------------------------------------------------------------------ */
/*  Procedural PBR surfaces (MeshStandardMaterial + onBeforeCompile)    */
/* ------------------------------------------------------------------ */

export type SurfaceKind = 'stone' | 'floor' | 'rock' | 'dirt' | 'wood' | 'iron' | 'cloth' | 'straw';

const VERT_PARS = /* glsl */ `
attribute vec3 aLocal;
attribute vec3 aHalf;
attribute float aSeed;
varying vec3 vLocal;
varying vec3 vHalf;
varying float vSeed;
varying vec3 vWPos;
varying vec3 vWNormal;
`;

const FRAG_PARS = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uNoise;
varying vec3 vLocal;
varying vec3 vHalf;
varying float vSeed;
varying vec3 vWPos;
varying vec3 vWNormal;
float sHeight = 0.0;
float sRough = 0.9;
float sMetal = 0.0;
float sAO = 1.0;
${SIMPLEX_GLSL}

/* distance (m) from the fragment to the nearest edge of its (box) part */
float edgeDistance(){
  vec3 d = max(vHalf - abs(vLocal), 0.0);
  float mn = min(d.x, min(d.y, d.z));
  float mx = max(d.x, max(d.y, d.z));
  return d.x + d.y + d.z - mn - mx;
}
/* fades out detail that is smaller than a pixel to avoid shimmering */
float detailFade(float featureSize){
  float px = length(fwidth(vWPos));
  return 1.0 - smoothstep(featureSize*0.35, featureSize*1.2, px);
}
`;

const SURFACE: Record<SurfaceKind, string> = {
  stone: /* glsl */ `
    vec3 p = vWPos + vSeed*vec3(0.37,0.11,0.73);
    vec4 n1 = texture(uNoise, p*0.55);
    vec4 n2 = texture(uNoise, p*1.9 + 0.31);
    float macro = snoise(vWPos*0.8);
    float fine = detailFade(0.02);
    float crack = (1.0 - smoothstep(0.0, 0.07, n1.g)) * smoothstep(0.46, 0.62, n2.r);
    float pits = (1.0 - smoothstep(0.12, 0.34, n2.b)) * smoothstep(0.42, 0.66, n1.a);
    float e = edgeDistance();
    float edge = smoothstep(0.0, 0.028, e);
    sHeight = (n1.r-0.5)*0.028 + (n2.r-0.5)*0.010 + (n2.a-0.5)*0.004*fine - crack*0.006 - pits*0.004;
    float tone = clamp(n1.r*0.9 + n2.a*0.55 - 0.2, 0.0, 1.0);
    vec3 alb = mix(vec3(0.68,0.66,0.63), vec3(1.22,1.19,1.12), tone);
    alb *= 1.0 + macro*0.16;
    alb = mix(alb, alb*vec3(1.12,0.98,0.82), smoothstep(0.1,0.7,snoise(vWPos*1.7+4.0)));
    alb *= mix(0.55, 1.0, edge) * (1.0 - crack*0.55) * (1.0 - pits*0.35);
    float moss = smoothstep(0.35,0.75, snoise(vWPos*2.3+11.0)) * (1.0 - smoothstep(0.05,0.55,vWPos.y));
    alb = mix(alb, alb*vec3(0.62,0.82,0.45), moss*0.7);
    diffuseColor.rgb *= alb;
    sRough = 0.9 - (n2.a-0.5)*0.3 + moss*0.05;
    sAO = (1.0 - crack*0.5 - pits*0.3) * mix(0.65,1.0,edge);
  `,
  floor: /* glsl */ `
    vec3 p = vWPos + vSeed*vec3(0.19,0.0,0.53);
    vec4 n1 = texture(uNoise, p*0.62);
    vec4 n2 = texture(uNoise, p*2.1 + 0.13);
    float macro = snoise(vWPos*0.65);
    float fine = detailFade(0.02);
    float crack = (1.0 - smoothstep(0.0, 0.06, n1.g)) * smoothstep(0.48, 0.6, n2.r);
    float pits = (1.0 - smoothstep(0.1, 0.3, n2.b)) * smoothstep(0.45, 0.68, n1.a);
    float e = edgeDistance();
    float edge = smoothstep(0.0, 0.03, e);
    sHeight = (n1.r-0.5)*0.016 + (n2.r-0.5)*0.008 + (n2.a-0.5)*0.003*fine - crack*0.005 - pits*0.003;
    vec3 alb = mix(vec3(0.72,0.70,0.66), vec3(1.2,1.16,1.08), clamp(n1.r*0.8+n2.a*0.6-0.2,0.0,1.0));
    alb *= 1.0 + macro*0.14;
    float patchM = smoothstep(0.42,0.62, snoise(vWPos*0.9+vec3(7.0,0.0,3.0)) + (n2.r-0.5)*0.9);
    alb = mix(alb, alb*vec3(1.12,0.72,0.5), patchM*0.8);
    alb *= mix(0.55,1.0,edge) * (1.0 - crack*0.5) * (1.0 - pits*0.35);
    diffuseColor.rgb *= alb;
    sRough = 0.86 - (n2.a-0.5)*0.4 - (1.0-patchM)*0.04;
    sAO = (1.0 - crack*0.45 - pits*0.25) * mix(0.7,1.0,edge);
  `,
  rock: /* glsl */ `
    vec3 q = vWPos;
    vec4 st = texture(uNoise, q*vec3(1.5,0.28,1.5));
    vec4 n1 = texture(uNoise, q*0.7);
    vec4 n2 = texture(uNoise, q*2.4);
    float groove = 1.0 - smoothstep(0.0, 0.12, st.g);
    sHeight = (st.r-0.5)*0.07 - groove*0.014 + (n2.r-0.5)*0.016 + (n2.a-0.5)*0.006*detailFade(0.02);
    vec3 alb = mix(vec3(0.62), vec3(1.3,1.27,1.22), clamp(st.r*0.7+n1.r*0.7-0.2,0.0,1.0));
    alb *= 1.0 - groove*0.3;
    float moss = smoothstep(0.2,0.7, snoise(q*1.4)) * smoothstep(0.3,0.9, vWNormal.y + (n2.r-0.5));
    moss += 0.5*smoothstep(0.3,0.8, snoise(q*0.9+9.0)) * (1.0-smoothstep(0.0,0.7,q.y));
    alb = mix(alb, alb*vec3(0.72,0.9,0.45), clamp(moss,0.0,1.0));
    diffuseColor.rgb *= alb;
    sRough = 0.93;
    sAO = (1.0 - groove*0.45) * mix(0.55,1.0, smoothstep(-0.05,0.7,q.y));
  `,
  dirt: /* glsl */ `
    vec4 n1 = texture(uNoise, vWPos*0.33);
    vec4 n2 = texture(uNoise, vWPos*1.35);
    vec4 n3 = texture(uNoise, vWPos*2.9);
    float peb = (1.0 - smoothstep(0.14,0.3,n3.b)) * smoothstep(0.5,0.65,n2.a);
    float crack = (1.0 - smoothstep(0.0,0.05,n2.g)) * smoothstep(0.55,0.7,n1.r);
    sHeight = (n1.r-0.5)*0.035 + (n2.r-0.5)*0.014 + peb*0.007 - crack*0.005;
    vec3 alb = mix(vec3(0.68,0.66,0.63), vec3(1.22,1.16,1.06), clamp(n1.r*0.9+n2.a*0.5-0.2,0.0,1.0));
    alb *= 1.0 + 0.18*snoise(vWPos*0.55);
    alb = mix(alb, vec3(1.35,1.3,1.2), peb*0.6);
    alb *= 1.0 - crack*0.35;
    diffuseColor.rgb *= alb;
    sRough = 0.95 - peb*0.15;
    sAO = 1.0 - crack*0.35;
  `,
  wood: /* glsl */ `
    /* grain runs along local Y */
    vec3 q = vLocal + fract(vSeed*vec3(3.17,7.73,5.39))*3.0;
    float warp = texture(uNoise, q*vec3(1.3,0.4,1.3)).r;
    float fibers = texture(uNoise, q*vec3(5.0,0.45,5.0)).a;
    float micro = texture(uNoise, q*vec3(11.0,1.1,11.0)).a;
    vec2 c = vec2(vLocal.x + (fract(vSeed*13.1)-0.5)*0.2, vLocal.z + 0.12 + fract(vSeed*5.7)*0.1);
    float r = length(c*vec2(1.0,1.5));
    float ring = fract(r*34.0 + warp*5.5 + snoise(q*vec3(3.0,1.1,3.0))*0.45);
    float late = smoothstep(0.45,0.82,ring) * (1.0 - smoothstep(0.86,1.0,ring));
    float fine = detailFade(0.015);
    float splinter = smoothstep(0.64,0.74, texture(uNoise, q*vec3(9.0,0.9,9.0)+0.4).r + (micro-0.5)*0.6);
    float e = edgeDistance();
    float edge = smoothstep(0.0, 0.022, e);
    float blotch = texture(uNoise, q*0.8).r;
    vec3 alb = mix(vec3(0.20,0.098,0.040), vec3(0.092,0.040,0.016), late);
    alb *= 0.55 + fibers*0.9;
    alb *= 1.0 + (micro-0.5)*0.8*fine;
    alb *= mix(0.65, 1.2, smoothstep(0.3,0.7,blotch));
    alb *= 1.0 - splinter*0.45;
    alb *= mix(0.38, 1.0, edge);
    diffuseColor.rgb *= alb;
    sHeight = (fibers-0.5)*0.004 - late*0.0009 + (micro-0.5)*0.0016*fine - splinter*0.002;
    sRough = clamp(mix(0.36, 0.82, smoothstep(0.35,0.68,blotch)) + splinter*0.2 + (1.0-edge)*0.15, 0.0, 1.0);
    sAO = mix(0.55,1.0,edge) * (1.0 - splinter*0.3);
  `,
  iron: /* glsl */ `
    vec3 p = vWPos + vSeed*0.3;
    vec4 v1 = texture(uNoise, p*1.7);
    vec4 v2 = texture(uNoise, p*5.0);
    float crev = 1.0 - smoothstep(0.0,0.02, edgeDistance());
    float rustN = v1.r + (0.25 - v1.g)*0.45 + (v2.r-0.5)*0.55 + crev*0.12;
    float rust = smoothstep(0.54, 0.72, rustN);
    float pit = (1.0 - smoothstep(0.1,0.35,v2.b)) * (0.35 + rust);
    vec3 metal = vec3(0.15,0.14,0.135) * (0.7 + v2.a*0.7);
    vec3 oxide = mix(vec3(0.085,0.028,0.009), vec3(0.34,0.12,0.025), smoothstep(0.35,0.7,v2.r));
    diffuseColor.rgb *= mix(metal, oxide, rust);
    sHeight = rust*0.0018 - pit*0.0022 + (v1.a-0.5)*0.001;
    sRough = mix(0.34 + v2.a*0.2, 0.93, rust);
    sMetal = mix(0.92, 0.18, rust);
    sAO = 1.0 - pit*0.3;
  `,
  cloth: /* glsl */ `
    vec4 n1 = texture(uNoise, vWPos*0.9);
    vec4 n2 = texture(uNoise, vWPos*4.0);
    float weave = sin(vWPos.x*520.0)*sin((vWPos.z+vWPos.y)*520.0) * detailFade(0.014);
    float folds = snoise(vWPos*vec3(3.5,1.5,3.5));
    diffuseColor.rgb *= (0.75 + n1.r*0.5) * (0.85 + n2.a*0.3) * (1.0 + weave*0.12);
    sHeight = folds*0.007 + weave*0.0006 + (n2.a-0.5)*0.002;
    sRough = 0.96;
    sAO = 0.85 + folds*0.15;
  `,
  straw: /* glsl */ `
    float n = texture(uNoise, vWPos*3.0 + vSeed).a;
    diffuseColor.rgb *= (0.45 + fract(vSeed*7.31)*0.8) * (0.7 + n*0.6);
    sHeight = (n-0.5)*0.002;
    sRough = 0.85;
  `,
};

/** Screen-space-derivative bump mapping (Mikkelsen), height in metres. */
const NORMAL_PERTURB = /* glsl */ `
{
  vec3 sp = -vViewPosition;
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec2 dH = vec2(dFdx(sHeight), dFdy(sHeight));
  vec3 grad = sign(det) * (dH.x*r1 + dH.y*r2);
  normal = normalize(abs(det)*normal - grad);
}
`;

export interface MaterialLibrary {
  surfaces: Record<SurfaceKind, THREE.MeshStandardMaterial>;
  water: THREE.MeshStandardMaterial;
  mortar: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
  flame: THREE.ShaderMaterial;
  time: { value: number };
  dispose(): void;
}

function makeSurface(kind: SurfaceKind, uNoise: { value: THREE.Data3DTexture }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0 });
  mat.name = kind;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = uNoise;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vLocal = aLocal; vHalf = aHalf; vSeed = aSeed;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{${SURFACE[kind]}}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sRough, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL_PERTURB}`)
      .replace(
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse *= sAO;
         reflectedLight.directDiffuse *= mix(1.0, sAO, 0.5);
         reflectedLight.indirectSpecular *= sAO;`,
      );
  };
  mat.customProgramCacheKey = () => `dungeon-${kind}`;
  return mat;
}

function makeWater(uNoise: { value: THREE.Data3DTexture }, uTime: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2f7f72, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.86,
    emissive: 0x06201c,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = uNoise;
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix*vec4(transformed,1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         precision highp sampler3D;
         uniform sampler3D uNoise; uniform float uTime; varying vec3 vWPos; float sHeight;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float a = texture(uNoise, vec3(vWPos.xz*0.45 + uTime*0.025, uTime*0.04)).r;
         float b = texture(uNoise, vec3(vWPos.zx*0.95 - uTime*0.04, uTime*0.06)).a;
         float foam = 1.0 - smoothstep(0.0, 0.09, texture(uNoise, vec3(vWPos.xz*0.6 + (a-0.5)*0.2, uTime*0.03)).g);
         sHeight = (a-0.5)*0.05 + (b-0.5)*0.012;
         diffuseColor.rgb *= 0.7 + a*0.7;
         diffuseColor.rgb += foam*0.07;`,
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL_PERTURB}`);
  };
  mat.customProgramCacheKey = () => 'dungeon-water';
  return mat;
}

function makeFlame(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vPhase;
      void main(){
        vUv = uv;
        vec3 c = (modelMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
        float s = length(modelMatrix[0].xyz);
        vPhase = fract(c.x*1.37 + c.z*2.11)*20.0;
        vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        vec3 wp = c + right*position.x*s + vec3(0.0, position.y*s, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp,1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv; varying float vPhase;
      ${SIMPLEX_GLSL}
      void main(){
        float t = uTime + vPhase;
        vec2 p = vUv - vec2(0.5, 0.0);
        float n = snoise(vec3(p.x*5.0, p.y*3.5 - t*2.6, t*0.6));
        float n2 = snoise(vec3(p.x*11.0, p.y*8.0 - t*4.5, t));
        p.x += (n*0.13 + n2*0.05) * p.y;
        float width = 0.3 * smoothstep(0.0,0.22,vUv.y) * (1.0 - smoothstep(0.25, 0.95, vUv.y + n*0.14));
        float d = 1.0 - smoothstep(width*0.35, width+0.02, abs(p.x));
        d *= smoothstep(0.001, 0.05, width);
        float core = (1.0 - smoothstep(0.0, 0.14, length(p*vec2(1.6,0.8) - vec2(0.0,0.2))));
        vec3 col = mix(vec3(1.0,0.22,0.01), vec3(1.0,0.62,0.08), smoothstep(0.2,0.9,d));
        col = mix(col, vec3(1.0,0.93,0.62), core);
        gl_FragColor = vec4(col*1.7*d, d);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,190,90,0.9)');
  grad.addColorStop(0.3, 'rgba(255,130,30,0.3)');
  grad.addColorStop(1, 'rgba(255,90,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary & { glowSprite: THREE.SpriteMaterial } {
  const noiseRT = bakeNoiseVolume(renderer);
  const uNoise = { value: noiseRT.texture };
  const time = { value: 0 };

  const kinds: SurfaceKind[] = ['stone', 'floor', 'rock', 'dirt', 'wood', 'iron', 'cloth', 'straw'];
  const surfaces = Object.fromEntries(kinds.map((k) => [k, makeSurface(k, uNoise)])) as Record<SurfaceKind, THREE.MeshStandardMaterial>;

  // Procedural (geometry-only) environment so polished iron has something to reflect.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  surfaces.iron.envMap = envRT.texture;
  surfaces.iron.envMapIntensity = 0.45;
  room.dispose();
  pmrem.dispose();

  const water = makeWater(uNoise, time);
  const mortar = new THREE.MeshStandardMaterial({ color: 0x302c27, roughness: 1 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.6, 0.45) });
  const flame = makeFlame(time);
  const glowTex = makeGlowTexture();
  const glowSprite = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, fog: false });

  return {
    surfaces, water, mortar, glow, flame, glowSprite, time,
    dispose() {
      Object.values(surfaces).forEach((m) => m.dispose());
      [water, mortar, glow, flame, glowSprite].forEach((m) => m.dispose());
      glowTex.dispose();
      envRT.dispose();
      noiseRT.dispose();
    },
  };
}
