/**
 * MeshStandardMaterial.onBeforeCompile shader library.
 * All procedural patterns are evaluated in BIND-POSE object space (vBindPos) so they stick to
 * the surface while the skeleton deforms it.
 *
 * Extra vertex attribute `aData` = (shellHeight, cutMask, patchMask).
 */
import * as THREE from "three";

const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=1.79284291400159-0.85373472095314*vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
vec3 bumpNormal(vec3 surfPos, vec3 N, float h, float faceDir){
  vec3 sx=dFdx(surfPos), sy=dFdy(surfPos);
  vec3 r1=cross(sy,N), r2=cross(N,sx);
  float det=dot(sx,r1)*faceDir;
  vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  return normalize(abs(det)*N-grad);
}
`;

interface Patch {
  key: string;
  /** vertex code run after begin_vertex */
  vertex?: string;
  /** colour code, runs after vertex colour (may discard) */
  color?: string;
  /** must assign `float h` = surface height in world units */
  height?: string;
  roughness?: string;
  emissive?: string;
  metalness?: string;
  sss?: string;
  uniforms?: Record<string, THREE.IUniform>;
}

function patch(mat: THREE.MeshStandardMaterial, p: Patch) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, p.uniforms ?? {});
    const decl = "varying vec3 vBindPos;\nvarying vec3 vData;\n";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${decl}attribute vec3 aData;\nuniform float uFur;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvBindPos = position;\nvData = aData;\n${p.vertex ?? ""}`);
    let f = shader.fragmentShader.replace("#include <common>", `#include <common>\n${decl}uniform vec3 uPatchColor;\n${NOISE}`);
    if (p.color) f = f.replace("#include <color_fragment>", `#include <color_fragment>\n${p.color}`);
    if (p.roughness) f = f.replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${p.roughness}`);
    if (p.metalness) f = f.replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n${p.metalness}`);
    if (p.height)
      f = f.replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>\n{ ${p.height}\n normal = bumpNormal(-vViewPosition, normal, h, faceDirection); }`,
      );
    if (p.emissive) f = f.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${p.emissive}`);
    if (p.sss) {
      const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        "vec3 irradiance = dotNL * directLight.color;",
        `vec3 irradiance = dotNL * directLight.color;\n${p.sss}`,
      );
      f = f.replace("#include <lights_physical_pars_fragment>", chunk);
    }
    shader.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `troll-${p.key}`;
  return mat;
}

const base = (o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, ...o });

export function skinMaterial() {
  return patch(base({ roughness: 0.56 }), {
    key: "skin",
    uniforms: { uPatchColor: { value: new THREE.Color("#b27b70") } },
    color: /* glsl */ `
      {
        float big = snoise(vBindPos*3.2);
        float mid = snoise(vBindPos*9.0+4.0);
        float fine = snoise(vBindPos*31.0);
        // mossy and brown mottling
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(1.12,0.95,0.8), smoothstep(0.05,0.7,big));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.72,0.92,0.66), smoothstep(0.15,0.75,-big+mid*0.35));
        diffuseColor.rgb *= 1.0 + mid*0.1 + fine*0.045;
        float freckle = smoothstep(0.55,0.75,snoise(vBindPos*22.0+9.0));
        diffuseColor.rgb *= 1.0 - freckle*0.17;
        // wrinkle creases are darker
        float crease = 1.0-abs(snoise(vBindPos*vec3(9.0,19.0,9.0)+snoise(vBindPos*5.0)));
        diffuseColor.rgb *= 1.0 - pow(crease,7.0)*0.22;
        // fleshy salmon patch with a ragged edge (right shoulder blade)
        float pm = vData.z + snoise(vBindPos*11.0)*0.22 + snoise(vBindPos*27.0)*0.09;
        float pk = smoothstep(0.46,0.54,pm);
        vec3 pinkC = uPatchColor*(0.86+mid*0.12+fine*0.14);
        diffuseColor.rgb = mix(diffuseColor.rgb, pinkC, pk);
        diffuseColor.rgb *= 1.0 - (smoothstep(0.4,0.48,pm)-pk)*0.45;
      }`,
    height: /* glsl */ `
      float crease = 1.0-abs(snoise(vBindPos*vec3(9.0,19.0,9.0)+snoise(vBindPos*5.0)));
      float pore = snoise(vBindPos*48.0);
      float lump = snoise(vBindPos*14.0);
      float h = -pow(crease,5.0)*0.0042 + pore*0.0002 + lump*0.0028;`,
    roughness: `roughnessFactor = clamp(roughnessFactor + snoise(vBindPos*7.0)*0.14, 0.3, 1.0);`,
    sss: /* glsl */ `
      {
        float wrapNL = saturate((dot(geometryNormal, directLight.direction)+0.55)/1.55);
        reflectedLight.directDiffuse += directLight.color * max(0.0, wrapNL-dotNL) * material.diffuseContribution * vec3(0.34,0.18,0.08);
      }`,
    emissive: /* glsl */ `
      {
        float rim = pow(1.0-saturate(abs(dot(normal, normalize(vViewPosition)))), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.9,0.72,0.45) * rim * 0.2;
      }`,
  });
}

/** Multi-shell fur: the geometry is stacked N times with aData.x = shell height. */
export function furMaterial(length: number) {
  return patch(base({ roughness: 0.95, side: THREE.DoubleSide }), {
    key: "fur",
    uniforms: { uFur: { value: length } },
    vertex: /* glsl */ `
      transformed += normal * aData.x * uFur;
      transformed.y -= aData.x * aData.x * uFur * 0.75;`,
    color: /* glsl */ `
      {
        float edge = vData.y + snoise(vBindPos*13.0)*0.28 + snoise(vBindPos*37.0)*0.14;
        if (edge < 0.5) discard;
        vec3 q = vBindPos*vec3(58.0,40.0,58.0) + snoise(vBindPos*9.0)*1.6;
        float n = snoise(q)*0.5+0.5;
        if (vData.x > 0.001 && n < 0.22 + vData.x*0.66) discard;
        float tuft = snoise(vBindPos*12.0);
        diffuseColor.rgb *= mix(0.45, 1.6, vData.x) * (1.0 + tuft*0.35);
      }`,
    height: `float h = snoise(vBindPos*40.0)*0.006;`,
  });
}

export function hairMaterial() {
  return patch(base({ roughness: 0.62, side: THREE.DoubleSide }), {
    key: "hair",
    color: `diffuseColor.rgb *= 0.85 + snoise(vBindPos*vec3(70.0,20.0,70.0))*0.35;`,
  });
}

export function leatherMaterial() {
  return patch(base({ roughness: 0.62 }), {
    key: "leather",
    color: /* glsl */ `
      diffuseColor.rgb *= 0.88 + snoise(vBindPos*24.0)*0.2 + snoise(vBindPos*80.0)*0.12;`,
    height: `float h = snoise(vBindPos*55.0)*0.0025 + snoise(vBindPos*19.0)*0.003;`,
  });
}

export function boneMaterial() {
  return patch(base({ roughness: 0.55 }), {
    key: "bone",
    color: /* glsl */ `
      {
        float pores = smoothstep(0.45,0.8,snoise(vBindPos*85.0));
        float stain = snoise(vBindPos*14.0);
        diffuseColor.rgb *= 1.0 - pores*0.4;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.7,0.55,0.38), smoothstep(-0.1,0.7,stain));
      }`,
    height: `float h = -smoothstep(0.45,0.8,snoise(vBindPos*85.0))*0.002 + snoise(vBindPos*25.0)*0.002;`,
  });
}

export function ironMaterial() {
  return patch(base({ roughness: 0.42, metalness: 0.9 }), {
    key: "iron",
    color: /* glsl */ `
      {
        // metallic edge wear: strong normal curvature reads as polished metal
        float curv = saturate(length(fwidth(vNormal))*5.0);
        float grime = snoise(vBindPos*18.0);
        float scratch = smoothstep(0.62,0.9,snoise(vBindPos*vec3(120.0,14.0,120.0)));
        diffuseColor.rgb *= 0.8 + grime*0.25;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75,0.74,0.7), max(curv*0.55, scratch*0.5));
      }`,
    roughness: `roughnessFactor = clamp(roughnessFactor + snoise(vBindPos*18.0)*0.2, 0.2, 0.8);`,
  });
}

export function woodMaterial() {
  return patch(base({ roughness: 0.66 }), {
    key: "wood",
    color: /* glsl */ `
      {
        vec3 q = vBindPos*vec3(34.0,3.5,34.0);
        float warp = snoise(vBindPos*5.0)*2.4;
        float grain = abs(snoise(q+warp));
        diffuseColor.rgb *= mix(0.55, 1.28, smoothstep(0.0,0.6,grain));
        diffuseColor.rgb *= 0.9 + snoise(vBindPos*70.0)*0.18;
      }`,
    height: `float h = smoothstep(0.0,0.5,abs(snoise(vBindPos*vec3(34.0,3.5,34.0)+snoise(vBindPos*5.0)*2.4)))*0.006;`,
  });
}

export function smoothMaterial() {
  return patch(base({ roughness: 0.36 }), {
    key: "smooth",
    color: `diffuseColor.rgb *= 0.9 + snoise(vBindPos*40.0)*0.16;`,
  });
}

/** Amber eyes; aData.y marks the glowing iris. */
export function eyeMaterial() {
  return patch(base({ roughness: 0.12 }), {
    key: "eye",
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * vData.y * 0.55;`,
  });
}
