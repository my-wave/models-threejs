import * as THREE from "three";

type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];

/* ------------------------------ shared GLSL ------------------------------ */
const NOISE_GLSL = /* glsl */ `
vec4 dk_permute(vec4 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
float dk_snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - 0.5;
  i = mod(i, 289.0);
  vec4 p = dk_permute(dk_permute(dk_permute(i.z + vec4(0.0,i1.z,i2.z,1.0)) + i.y + vec4(0.0,i1.y,i2.y,1.0)) + i.x + vec4(0.0,i1.x,i2.x,1.0));
  vec4 j = p - 49.0 * floor(p / 49.0);
  vec4 x_ = floor(j / 7.0);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = (x_ * 2.0 + 0.5) / 7.0 - 1.0;
  vec4 y = (y_ * 2.0 + 0.5) / 7.0 - 1.0;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy,h.x); vec3 p1 = vec3(a0.zw,h.y);
  vec3 p2 = vec3(a1.xy,h.z); vec3 p3 = vec3(a1.zw,h.w);
  vec4 norm = 1.79284291400159 - 0.85373472095314 * vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
vec3 dk_hash3(vec3 p){
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float dk_voronoi(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p);
  float d = 1.0;
  for(int z=-1; z<=1; z++) for(int y=-1; y<=1; y++) for(int x=-1; x<=1; x++){
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + dk_hash3(i+g) - f;
    d = min(d, dot(r,r));
  }
  return d;
}
/* derivative-based bump mapping from a procedural height (metres) */
vec3 dk_bump(vec3 surfPos, vec3 n, float h){
  vec3 sx = dFdx(surfPos); vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, n); vec3 r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - grad);
}
`;

interface Patch {
  key: string;
  uniforms?: Record<string, THREE.IUniform>;
  vertexPars?: string;
  vertex?: string;
  fragmentPars?: string;
  color?: string;
  roughness?: string;
  normal?: string;
  lighting?: string;
}

/** Splices custom GLSL into a MeshStandardMaterial while keeping three's skinning, shadows and IBL. */
function patch<T extends THREE.MeshStandardMaterial>(mat: T, p: Patch): T {
  mat.onBeforeCompile = (shader: Shader) => {
    Object.assign(shader.uniforms, p.uniforms ?? {});
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vRest;\nvarying vec2 vDkUv;\n${p.vertexPars ?? ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvRest = position;\nvDkUv = uv;\n${p.vertex ?? ""}`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vRest;\nvarying vec2 vDkUv;\n${NOISE_GLSL}\n${p.fragmentPars ?? ""}`,
      )
      .replace("#include <color_fragment>", `#include <color_fragment>\n${p.color ?? ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${p.roughness ?? ""}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${p.normal ?? ""}`)
      .replace("#include <opaque_fragment>", `${p.lighting ?? ""}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => p.key;
  return mat;
}

/* ------------------------------ damaged steel ---------------------------- */
export function createDamagedSteelMaterial(tint = "#a9acb2", wear = 1, key = "steel") {
  const m = new THREE.MeshStandardMaterial({ color: tint, metalness: 0.95, roughness: 0.4, side: THREE.DoubleSide });
  return patch(m, {
    key: `dk-${key}`,
    uniforms: { uWear: { value: wear } },
    fragmentPars: "uniform float uWear;",
    color: /* glsl */ `
      float dkN = dk_snoise(vRest*13.0) + 0.5*dk_snoise(vRest*37.0);
      float dkGrime = smoothstep(0.05, 0.95, dk_snoise(vRest*7.0+3.1) + 0.45*dk_snoise(vRest*29.0));
      diffuseColor.rgb *= mix(1.08, 0.42, dkGrime*0.85*uWear);
      float dkRust = smoothstep(0.62, 0.85, dk_snoise(vRest*46.0+11.0)) * dkGrime;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13,0.065,0.03), dkRust*0.75*uWear);
      float dkScr = smoothstep(0.74, 0.9, dk_snoise(vRest*vec3(240.0,26.0,90.0)+dk_snoise(vRest*9.0)*3.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82,0.84,0.86), dkScr*0.55*uWear);
    `,
    roughness: /* glsl */ `
      roughnessFactor = mix(0.27, 0.65, smoothstep(-0.55, 0.85, dkN));
      roughnessFactor = mix(roughnessFactor, 0.8, dkRust);
      roughnessFactor = mix(roughnessFactor, 0.2, dkScr*0.6);
    `,
    normal: /* glsl */ `
      {
        /* curvature approximation for bright worn edges */
        float dkCurv = length(fwidth(nonPerturbedNormal)) / max(length(fwidth(vViewPosition)), 1e-5);
        float dkEdge = smoothstep(28.0, 90.0, dkCurv) * smoothstep(-0.35, 0.45, dk_snoise(vRest*60.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86,0.87,0.9), dkEdge*0.7*uWear);
        roughnessFactor = mix(roughnessFactor, 0.22, dkEdge);
        float dkH = dk_voronoi(vRest*44.0)*0.001 - smoothstep(0.6,0.9,dk_snoise(vRest*105.0))*0.00018;
        normal = dk_bump(-vViewPosition, normal, dkH*uWear);
      }
    `,
    lighting: /* glsl */ `
      {
        float dkF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0);
        outgoingLight += vec3(0.09,0.095,0.105) * dkF * smoothstep(-0.2,0.6,dkN);
      }
    `,
  });
}

/* -------------------------------- chainmail ------------------------------ */
/** UVs are expected in metres. */
export function createChainmailMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: "#77797d", metalness: 0.9, roughness: 0.4, side: THREE.DoubleSide });
  return patch(m, {
    key: "dk-mail",
    fragmentPars: /* glsl */ `
      /* one lattice of tilted torus links; returns (height, tilt) */
      vec2 dk_rings(vec2 p, float shift){
        float row = floor(p.y);
        p.x += mod(row, 2.0)*0.5 + shift;
        vec2 c = vec2(fract(p.x)-0.5, fract(p.y)-0.5);
        float side = mod(row,2.0)*2.0 - 1.0;
        float d = abs(length(c*vec2(1.0,1.08)) - 0.43);
        float h = sqrt(max(0.0, 1.0 - (d*d)/(0.155*0.155)));
        return vec2(h * (1.0 + side*c.x*0.7), side);
      }
    `,
    color: /* glsl */ `
      vec2 dkP = vDkUv / vec2(0.0215, 0.0165);
      float dkAA = clamp(1.6 - length(fwidth(dkP))*2.0, 0.0, 1.0);
      vec2 dkA = dk_rings(dkP, 0.0);
      vec2 dkB = dk_rings(dkP + vec2(0.25, 0.5), 0.25);
      float dkRing = max(dkA.x, dkB.x);
      float dkCover = mix(0.6, smoothstep(0.02, 0.45, dkRing), dkAA);
      diffuseColor.rgb *= mix(0.11, 1.0, dkCover);
      diffuseColor.rgb *= 0.82 + 0.28*dk_snoise(vRest*11.0);
    `,
    roughness: /* glsl */ `roughnessFactor = mix(0.75, 0.38 + 0.14*dk_snoise(vRest*25.0), dkCover);`,
    normal: /* glsl */ `normal = dk_bump(-vViewPosition, normal, dkRing*0.0036*dkAA);`,
    lighting: /* glsl */ `
      {
        /* anisotropic glint running along the link rows */
        vec2 dx = dFdx(vDkUv), dy = dFdy(vDkUv);
        vec3 T = normalize(dFdx(-vViewPosition)*dy.y - dFdy(-vViewPosition)*dx.y + vec3(1e-6));
        T = normalize(T + normal*(dkA.x > dkB.x ? 0.35 : -0.35));
        vec3 H = normalize(normalize(vViewPosition) + normalize(vec3(0.35,0.75,0.55)));
        float th = dot(T,H);
        outgoingLight += vec3(0.14,0.145,0.16) * pow(max(0.0, 1.0-th*th), 36.0) * dkCover * saturate(dot(normal,H));
      }
    `,
  });
}

/* ------------------------------ tooled leather --------------------------- */
/** For straps: uv.x = metres along, uv.y = 0..1 across (stitches follow the edges). */
export function createLeatherMaterial(tint = "#6a3b22", stitched = true, key = "leather") {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.6, metalness: 0.03, side: THREE.DoubleSide });
  return patch(m, {
    key: `dk-${key}`,
    color: /* glsl */ `
      float dkL = dk_snoise(vRest*23.0) + 0.5*dk_snoise(vRest*71.0);
      float dkCrease = 1.0 - smoothstep(0.0, 0.16, abs(dk_snoise(vRest*vec3(34.0,70.0,34.0))));
      diffuseColor.rgb *= 0.86 + 0.28*dkL;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*2.0+0.015, dkCrease*0.3);
      float dkStitch = 0.0;
      ${
        stitched
          ? `float e = min(vDkUv.y, 1.0-vDkUv.y);
      diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 0.14, e));
      dkStitch = (1.0 - smoothstep(0.018, 0.045, abs(e-0.19))) * step(0.42, fract(vDkUv.x*95.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46,0.33,0.18), dkStitch*0.85);`
          : ""
      }
    `,
    roughness: /* glsl */ `roughnessFactor = clamp(0.62 - 0.2*dkCrease + 0.15*dkL, 0.3, 0.95);`,
    normal: /* glsl */ `normal = dk_bump(-vViewPosition, normal, dk_voronoi(vRest*150.0)*0.00055 - dkCrease*0.0007 + dkStitch*0.001);`,
  });
}

/* -------------------------------- shell fur ------------------------------ */
export interface FurOptions {
  key: string;
  root: string;
  tip: string;
  /** shell extrusion length in metres */
  length: number;
  /** strand cells per metre (across, along) */
  density: [number, number];
  droop: number;
  sheen: number;
}

/** Multi-layer shell fur. Geometry carries `aShell` (0 = skin, 1 = strand tip); UVs in metres. */
export function createFurMaterial(o: FurOptions, time: THREE.IUniform<number>) {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.93, metalness: 0, side: THREE.DoubleSide });
  m.alphaToCoverage = false;
  return patch(m, {
    key: `dk-fur-${o.key}`,
    uniforms: {
      uTime: time,
      uLen: { value: o.length },
      uDroop: { value: o.droop },
      uRoot: { value: new THREE.Color(o.root) },
      uTip: { value: new THREE.Color(o.tip) },
      uDensity: { value: new THREE.Vector2(...o.density) },
      uSheen: { value: o.sheen },
    },
    vertexPars: "attribute float aShell;\nvarying float vShell;\nuniform float uTime;\nuniform float uLen;\nuniform float uDroop;",
    vertex: /* glsl */ `
      vShell = aShell;
      transformed += normalize(normal) * aShell * uLen;
      transformed.y -= aShell*aShell*uDroop;
      transformed.x += sin(uTime*1.9 + position.y*17.0 + position.z*11.0) * aShell*aShell * uLen*0.18;
    `,
    fragmentPars:
      "varying float vShell;\nuniform vec3 uRoot;\nuniform vec3 uTip;\nuniform vec2 uDensity;\nuniform float uSheen;",
    color: /* glsl */ `
      vec2 dkWarp = vec2(dk_snoise(vRest*16.0), dk_snoise(vRest*16.0+7.3));
      vec2 dkCellP = vDkUv*uDensity + dkWarp*vec2(2.2, 0.8);
      /* stagger columns so strands do not line up into a grid */
      dkCellP.y += dk_hash3(vec3(floor(dkCellP.x), 3.0, 1.0)).x;
      vec2 dkCell = floor(dkCellP);
      vec3 dkR = dk_hash3(vec3(dkCell, 9.0));
      vec2 dkD = fract(dkCellP) - 0.5 - (dkR.xy-0.5)*0.4;
      if (vShell > 0.001) {
        float len = 0.45 + 0.55*dkR.z;
        if (vShell > len || length(dkD*vec2(1.0,0.75)) > 0.66*(1.0 - 0.65*vShell/len)) discard;
      }
      float dkClump = dk_snoise(vRest*27.0);
      diffuseColor.rgb = mix(uRoot, uTip, saturate(vShell*0.85 + dkClump*0.25 + (dkR.x-0.5)*0.55));
      diffuseColor.rgb *= mix(0.48, 1.12, pow(vShell, 0.6)) * (0.9 + 0.2*dkClump);
    `,
    lighting: /* glsl */ `
      {
        /* Kajiya-Kay anisotropic highlight along the hair flow */
        vec3 T = normalize((viewMatrix*vec4(0.0,-1.0,0.0,0.0)).xyz + normal*0.55 + (dkR.y-0.5)*0.4);
        vec3 H = normalize(normalize(vViewPosition) + normalize(vec3(0.3,0.8,0.5)));
        float th = dot(T,H);
        outgoingLight += uTip * uSheen * pow(max(0.0,1.0-th*th), 22.0) * vShell * saturate(dot(normal, H)+0.25);
      }
    `,
  });
}

/* ------------------------------- skin / wood ----------------------------- */
function createSkinMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: "#b9765a", roughness: 0.58, metalness: 0 });
  return patch(m, {
    key: "dk-skin",
    color: /* glsl */ `
      float dkS = dk_snoise(vRest*55.0);
      float dkRed = smoothstep(0.0, 0.9, dk_snoise(vRest*19.0+2.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42,0.11,0.07), dkRed*0.38);
      diffuseColor.rgb *= 0.93 + 0.12*dkS;
    `,
    normal: /* glsl */ `normal = dk_bump(-vViewPosition, normal, dk_voronoi(vRest*230.0)*0.0004 + dk_snoise(vRest*vec3(20.0,110.0,20.0))*0.0004);`,
  });
}

export function createWoodMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: "#4b2d1d", roughness: 0.55, metalness: 0 });
  return patch(m, {
    key: "dk-ash",
    color: /* glsl */ `
      float dkG = dk_snoise(vRest*vec3(95.0,3.5,95.0)) + 0.5*dk_snoise(vRest*vec3(220.0,8.0,220.0));
      diffuseColor.rgb *= 0.85 + 0.45*dkG;
      diffuseColor.rgb *= 1.0 - 0.35*smoothstep(0.2,0.8,dk_snoise(vRest*9.0));
    `,
    roughness: /* glsl */ `roughnessFactor = 0.5 + 0.2*dkG;`,
    normal: /* glsl */ `normal = dk_bump(-vViewPosition, normal, dkG*0.0004);`,
  });
}

export type MaterialKey =
  | "steel"
  | "darkSteel"
  | "brass"
  | "mail"
  | "leather"
  | "darkLeather"
  | "cloth"
  | "skin"
  | "eye"
  | "iris"
  | "hairSolid"
  | "beardFur"
  | "cloakFur"
  | "trimFur";

/** Shader/material factory. One instance per character. */
export class DwarfMaterials {
  readonly time: THREE.IUniform<number> = { value: 0 };
  readonly all: Record<MaterialKey, THREE.MeshStandardMaterial>;
  readonly wood = createWoodMaterial();

  constructor() {
    this.all = {
      steel: createDamagedSteelMaterial("#777a80", 1, "steel"),
      darkSteel: createDamagedSteelMaterial("#47484d", 1, "darksteel"),
      brass: createDamagedSteelMaterial("#85745a", 0.8, "brass"),
      mail: createChainmailMaterial(),
      leather: createLeatherMaterial("#68391f", true, "leather"),
      darkLeather: createLeatherMaterial("#3a2115", false, "darkleather"),
      cloth: new THREE.MeshStandardMaterial({ color: "#1d1713", roughness: 0.96, side: THREE.DoubleSide }),
      skin: createSkinMaterial(),
      eye: new THREE.MeshStandardMaterial({ color: "#b9aea0", roughness: 0.25 }),
      iris: new THREE.MeshStandardMaterial({ color: "#1b2730", roughness: 0.1 }),
      hairSolid: new THREE.MeshStandardMaterial({ color: "#c3b295", roughness: 0.82 }),
      beardFur: createFurMaterial(
        { key: "beard", root: "#8f7c62", tip: "#e6d8bc", length: 0.02, density: [300, 45], droop: 0.022, sheen: 0.28 },
        this.time,
      ),
      cloakFur: createFurMaterial(
        { key: "cloak", root: "#241409", tip: "#7d5836", length: 0.05, density: [330, 85], droop: 0.034, sheen: 0.3 },
        this.time,
      ),
      trimFur: createFurMaterial(
        { key: "trim", root: "#2a180c", tip: "#855e3a", length: 0.026, density: [380, 130], droop: 0.014, sheen: 0.25 },
        this.time,
      ),
    };
  }

  setWireframe(on: boolean) {
    for (const m of Object.values(this.all)) m.wireframe = on;
  }

  update(dt: number) {
    this.time.value += dt;
  }

  dispose() {
    for (const m of Object.values(this.all)) m.dispose();
    this.wood.dispose();
  }
}
