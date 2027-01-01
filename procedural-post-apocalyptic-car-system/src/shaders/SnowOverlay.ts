/**
 * Top-down snow accumulation (dot(N, UP) with noise-perturbed edges), Fresnel
 * frost, and summer dust. Used by paint, trim, rubber, props and terrain.
 */
import * as THREE from 'three';
import { RUST_COLORS } from '../palettes/RustColors';
import { patchMaterial } from './common';

export const SNOW_MASK_GLSL = /* glsl */ `
/** 0..1 snow coverage. Threshold sweeps with the season so snow builds up gradually. */
float snowMask(vec3 wp, vec3 wn) {
  if (uSeason < 0.001) return 0.0;
  float up = wn.y + (fbm(wp * 2.6) - 0.5) * 0.6 + (vnoise(wp * 17.0) - 0.5) * 0.14;
  float thr = mix(1.45, 0.64, uSeason);
  return smoothstep(thr, thr + 0.1, up);
}
`;

export const SNOW_GLSL = /* glsl */ `
${SNOW_MASK_GLSL}
/** Apply snow, then Fresnel frost on whatever is not buried. */
void applySnow(vec3 wp, vec3 wn, inout vec3 col, inout float rough, inout float metal, inout float clear) {
  if (uSeason < 0.001) return;
  float m = snowMask(wp, wn);
  vec3 V = normalize(cameraPosition - wp);
  float fres = pow(1.0 - clamp(abs(dot(V, wn)), 0.0, 1.0), 3.0);
  float crystals = smoothstep(0.38, 0.72, fbm(wp * 9.0));
  float frost = uSeason * clamp(fres * 0.9 + crystals * 0.22, 0.0, 1.0) * 0.6;
  col = mix(col, vec3(0.55, 0.66, 0.78), frost * (1.0 - m));
  rough = mix(rough, 0.55, frost);

  float sparkle = step(0.965, hash13(floor(wp * 130.0)));
  vec3 snow = mix(vec3(0.70, 0.76, 0.86), vec3(0.93, 0.95, 0.98), fbm(wp * 5.0)) + sparkle * 0.25;
  col = mix(col, snow, m);
  rough = mix(rough, 0.82 - sparkle * 0.5, m);
  metal = mix(metal, 0.0, m);
  clear = mix(clear, 0.0, m);
}
`;

export interface SurfaceParams {
  color: THREE.ColorRepresentation;
  roughness?: number;
  metalness?: number;
  /** 0..1 — how much procedural rust/grime the part collects. */
  rust?: number;
  dust?: number;
  side?: THREE.Side;
  snow?: boolean;
  flatShading?: boolean;
}

const dustSummer = new THREE.Color(RUST_COLORS.dirtSummer);
const rustMid = new THREE.Color(RUST_COLORS.medium);
const rustDark = new THREE.Color(RUST_COLORS.heavy);

/**
 * Lightweight weathered material for trim, chassis, interior and props.
 * All instances share one shader program; only uniforms differ.
 */
export function createSurfaceMaterial(p: SurfaceParams): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: p.color,
    roughness: p.roughness ?? 0.7,
    metalness: p.metalness ?? 0.1,
    side: p.side ?? THREE.FrontSide,
    flatShading: p.flatShading ?? false,
  });
  return patchMaterial(material, {
    key: 'weathered-surface',
    uniforms: {
      uRust: { value: p.rust ?? 0.15 },
      uDust: { value: p.dust ?? 0.5 },
      uSnowOn: { value: p.snow === false ? 0 : 1 },
      uDustColor: { value: dustSummer },
      uRustA: { value: rustMid },
      uRustB: { value: rustDark },
    },
    fragmentHead: /* glsl */ `
      uniform float uRust, uDust, uSnowOn;
      uniform vec3 uDustColor, uRustA, uRustB;
      ${SNOW_GLSL}
    `,
    fragmentSurface: /* glsl */ `
      vec3 wn = normalize(vWNormal) * (gl_FrontFacing ? 1.0 : -1.0);
      float grain = vnoise(vWPos * 40.0);
      diffuseColor.rgb *= 0.86 + 0.28 * fbm(vWPos * 6.0);
      float thr = 1.0 - uRust * 0.62;
      float rf = fbm(vWPos * 4.2 + 17.0) + (grain - 0.5) * 0.2;
      float rust = smoothstep(thr, thr + 0.06, rf);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(uRustA, uRustB, vnoise(vWPos * 23.0)), rust);
      roughnessFactor = mix(roughnessFactor, 0.92, rust);
      metalnessFactor = mix(metalnessFactor, 0.15, rust);
      float dust = uDust * (1.0 - uSeason) * smoothstep(0.35, 0.8, fbm(vWPos * 2.3) + max(wn.y, 0.0) * 0.25);
      diffuseColor.rgb = mix(diffuseColor.rgb, uDustColor, dust * 0.5);
      roughnessFactor = mix(roughnessFactor, 0.95, dust * 0.7);
      if (uSnowOn > 0.5 && gl_FrontFacing) {
        applySnow(vWPos, wn, diffuseColor.rgb, roughnessFactor, metalnessFactor, gClearcoat);
      }
    `,
  });
}
