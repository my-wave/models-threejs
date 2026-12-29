import * as THREE from "three";

/** Order of the uHitRegion / uInjury arrays. */
export const HIT_REGIONS = ["Head", "Torso", "LeftArm", "RightArm", "LeftLeg", "RightLeg"] as const;
export type HitRegion = (typeof HIT_REGIONS)[number];

export interface CharacterUniforms {
  [key: string]: THREE.IUniform;
  uTime: { value: number };
  uWind: { value: number };
  uHitIntensity: { value: number };
  uHitRegion: { value: number[] };
  uInjury: { value: number[] };
  uHitColor: { value: THREE.Color };
}

export const createCharacterUniforms = (): CharacterUniforms => ({
  uTime: { value: 0 },
  uWind: { value: 0.45 },
  uHitIntensity: { value: 0 },
  uHitRegion: { value: [0, 0, 0, 0, 0, 0] },
  uInjury: { value: [0, 0, 0, 0, 0, 0] },
  uHitColor: { value: new THREE.Color(1.0, 0.12, 0.05) },
});

const NOISE = /* glsl */ `
float chHash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float chNoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(chHash(i),chHash(i+vec3(1,0,0)),f.x), mix(chHash(i+vec3(0,1,0)),chHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(chHash(i+vec3(0,0,1)),chHash(i+vec3(1,0,1)),f.x), mix(chHash(i+vec3(0,1,1)),chHash(i+vec3(1,1,1)),f.x),f.y), f.z);
}
`;

export const VERTEX_PARS = /* glsl */ `
attribute vec3 aRegionA;   // head, torso, leftArm
attribute vec3 aRegionB;   // rightArm, leftLeg, rightLeg
attribute float aFlutter;  // cloth freedom 0..1
uniform float uTime;
uniform float uWind;
uniform float uHitRegion[6];
uniform float uInjury[6];
varying float vHit;
varying float vInjury;
varying vec3 vBindPos;
${NOISE}
float cloakWave(vec3 p){
  float t = uTime * (2.2 + uWind * 2.4);
  return sin(p.y*9.0 + p.x*5.0 - t*2.1) * 0.55
       + sin(p.x*21.0 + p.y*4.0 + t*1.55) * 0.3
       + (chNoise(p*6.0 + vec3(0.0, t*0.9, -t*0.6)) - 0.5) * 0.9;
}
float cloakAmp(){ return aFlutter * aFlutter * (0.006 + uWind * 0.042); }
`;

/** Bend the normal by the gradient of the displacement so lighting follows the ripples. */
export const VERTEX_NORMAL = /* glsl */ `
#include <beginnormal_vertex>
if (aFlutter > 0.0) {
  const float e = 0.012;
  float w0 = cloakWave(position);
  vec3 grad = vec3(cloakWave(position+vec3(e,0,0))-w0, cloakWave(position+vec3(0,e,0))-w0, cloakWave(position+vec3(0,0,e))-w0) / e;
  grad -= objectNormal * dot(grad, objectNormal);
  objectNormal = normalize(objectNormal - grad * cloakAmp());
}
`;

export const VERTEX_DISPLACE = /* glsl */ `
#include <begin_vertex>
vBindPos = position;
if (aFlutter > 0.0) {
  transformed += normal * cloakWave(position) * cloakAmp();
  // steady wind lift away from the back
  transformed.z -= aFlutter * aFlutter * max(uWind - 0.3, 0.0) * (0.11 + 0.025*sin(uTime*3.1 + position.x*7.0));
}
vHit = dot(aRegionA, vec3(uHitRegion[0], uHitRegion[1], uHitRegion[2])) + dot(aRegionB, vec3(uHitRegion[3], uHitRegion[4], uHitRegion[5]));
vInjury = dot(aRegionA, vec3(uInjury[0], uInjury[1], uInjury[2])) + dot(aRegionB, vec3(uInjury[3], uInjury[4], uInjury[5]));
`;

/** Never let cloth or limbs sink through the floor (model space == floor space). */
export const VERTEX_FLOOR = /* glsl */ `
#include <skinning_vertex>
if (aFlutter > 0.0) transformed.y = max(transformed.y, 0.008 + aFlutter * 0.01);
`;

export const FRAGMENT_PARS = /* glsl */ `
uniform float uHitIntensity;
uniform vec3 uHitColor;
varying float vHit;
varying float vInjury;
varying vec3 vBindPos;
${NOISE}
`;

export const FRAGMENT_ALBEDO = /* glsl */ `
#include <color_fragment>
float chBlot = smoothstep(0.56, 0.72, chNoise(vBindPos*31.0)*0.65 + chNoise(vBindPos*74.0)*0.35);
#ifndef CH_WOOL
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.004, 0.004), clamp(chBlot * vInjury * 1.4, 0.0, 0.92));
#endif
#ifdef CH_CLOTH
  if (!gl_FrontFacing) diffuseColor.rgb *= 0.68; // inner lining
#endif
`;

export const FRAGMENT_OUTPUT = /* glsl */ `
vec3 chView = normalize(vViewPosition);
float chFres = pow(1.0 - clamp(abs(dot(normal, chView)), 0.0, 1.0), 2.5);
#ifdef CH_SKIN
  // Subsurface approximation: red-shifted wrap lighting plus back-scatter rim.
  #if NUM_DIR_LIGHTS > 0
    float ndl = dot(normal, directionalLights[0].direction);
    float wrap = clamp((ndl + 0.6) / 1.6, 0.0, 1.0) - clamp(ndl, 0.0, 1.0);
    float back = pow(clamp(dot(chView, -directionalLights[0].direction), 0.0, 1.0), 3.0);
    outgoingLight += diffuseColor.rgb * vec3(0.9, 0.22, 0.12) * directionalLights[0].color * (wrap * 0.22 + back * 0.12);
  #endif
  outgoingLight += diffuseColor.rgb * vec3(0.55, 0.14, 0.08) * chFres * 0.22;
#endif
#ifdef CH_CLOTH
  outgoingLight += diffuseColor.rgb * chFres * 0.35; // wool sheen
#endif
outgoingLight = mix(outgoingLight, uHitColor * (0.75 + chFres), clamp(vHit * uHitIntensity, 0.0, 0.85));
#include <opaque_fragment>
`;

export interface SurfaceOptions {
  skin?: boolean;
  cloth?: boolean;
  /** outer garment: takes the hit flash but no blood staining */
  wool?: boolean;
}

/** Inject the character pipeline into a standard PBR material (keeps skinning, shadows, IBL). */
export function applyCharacterShader<T extends THREE.MeshStandardMaterial>(
  material: T,
  uniforms: CharacterUniforms,
  opts: SurfaceOptions = {},
): T {
  material.defines = { ...(material.defines ?? {}) };
  if (opts.skin) material.defines.CH_SKIN = "";
  if (opts.cloth) material.defines.CH_CLOTH = "";
  if (opts.wool) material.defines.CH_WOOL = "";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <beginnormal_vertex>", VERTEX_NORMAL)
      .replace("#include <begin_vertex>", VERTEX_DISPLACE)
      .replace("#include <skinning_vertex>", VERTEX_FLOOR);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <color_fragment>", FRAGMENT_ALBEDO)
      .replace("#include <opaque_fragment>", FRAGMENT_OUTPUT);
  };
  material.customProgramCacheKey = () => `character-${opts.skin ? "s" : ""}${opts.cloth ? "c" : ""}${opts.wool ? "w" : ""}`;
  return material;
}

/** Shadow pass must use the same displacement, otherwise the cloak self-shadows wrongly. */
export function createCharacterDepthMaterial(uniforms: CharacterUniforms) {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", VERTEX_DISPLACE)
      .replace("#include <skinning_vertex>", VERTEX_FLOOR);
  };
  depth.customProgramCacheKey = () => "character-depth";
  return depth;
}
