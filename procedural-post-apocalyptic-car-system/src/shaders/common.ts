/**
 * Shared GLSL noise library, global uniforms and the helper that injects custom
 * GLSL into three.js PBR materials (so lighting, shadows, fog and reflections
 * keep working while every surface detail stays procedural).
 */
import * as THREE from 'three';

/** One object per uniform, shared by reference across ALL programs. */
export const sharedUniforms = {
  uSeason: { value: 0 }, // 0 = summer, 1 = winter
  uTime: { value: 0 },
};

export const NOISE_GLSL = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.07 + vec3(11.7, 5.3, 8.1);
    a *= 0.5;
  }
  return s / 0.9375;
}
/** Returns (F1 distance, F2 - F1 edge distance, cell id). */
vec3 voronoi(vec2 p) {
  vec2 n = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(n + g);
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; id = o.x * 7.31 + o.y; }
    else if (d < f2) { f2 = d; }
  }
  return vec3(f1, f2 - f1, fract(id));
}
`;

export interface PatchOptions {
  /** Programs with equal keys are compiled once and shared. */
  key: string;
  uniforms?: Record<string, THREE.IUniform>;
  vertexHead?: string;
  /** Runs after `transformed` is initialised (may displace it). */
  vertexBody?: string;
  fragmentHead?: string;
  /**
   * Runs after base colour, roughness and metalness are known. May modify
   * `diffuseColor`, `roughnessFactor`, `metalnessFactor`, `gClearcoat`,
   * `gEmissive`, or `discard`.
   */
  fragmentSurface?: string;
}

/**
 * All patched materials receive these varyings:
 *   vObjPos / vObjNormal — car-local space (stable noise coordinates)
 *   vWPos / vWNormal     — world space (snow follows real "up")
 */
export function patchMaterial<T extends THREE.MeshStandardMaterial>(material: T, o: PatchOptions): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, o.uniforms ?? {});

    const varyings = /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vWPos;
      varying vec3 vWNormal;
      uniform float uSeason;
      uniform float uTime;
    `;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${varyings}\n${NOISE_GLSL}\n${o.vertexHead ?? ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vObjPos = position;
         vObjNormal = objectNormal;
         vWNormal = normalize(mat3(modelMatrix) * objectNormal);
         ${o.vertexBody ?? ''}
         vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${varyings}\n${NOISE_GLSL}\n${o.fragmentHead ?? ''}`)
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
         float gClearcoat = 1.0;
         vec3 gEmissive = vec3(0.0);
         {
           ${o.fragmentSurface ?? ''}
         }`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
         #ifdef USE_CLEARCOAT
           material.clearcoat *= gClearcoat;
         #endif`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += gEmissive;');
  };
  material.customProgramCacheKey = () => o.key;
  return material;
}
