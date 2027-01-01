/**
 * Metallic car paint: base colour + flake sparkle + clear-coat + micro
 * scratches, composed with Weathering and SnowOverlay. Every car gets its own
 * uniforms but all share a single compiled program.
 */
import * as THREE from 'three';
import { RUST_COLORS } from '../palettes/RustColors';
import type { ShaderUniforms } from '../types';
import { patchMaterial, sharedUniforms } from './common';
import { SNOW_GLSL, SNOW_MASK_GLSL } from './SnowOverlay';
import { WEATHERING_GLSL } from './Weathering';

export interface BodyPaintParams {
  color: THREE.Color;
  rustLevel: number;
  paintFade: number;
  dentIntensity: number;
  burn: number;
  seed: number;
}

export type BodyPaintUniforms = ShaderUniforms & { uBurn: THREE.IUniform<number>; uSeed: THREE.IUniform<number> };

const c = (hex: string) => ({ value: new THREE.Color(hex) });

export function createBodyPaintMaterial(p: BodyPaintParams): THREE.MeshPhysicalMaterial {
  const uniforms: BodyPaintUniforms = {
    uBaseColor: { value: p.color.clone() },
    uSeason: sharedUniforms.uSeason,
    uTime: sharedUniforms.uTime,
    uRustLevel: { value: p.rustLevel },
    uPaintFade: { value: p.paintFade },
    uDentIntensity: { value: p.dentIntensity },
    uNoiseScale: { value: 1 },
    uBurn: { value: p.burn },
    uSeed: { value: p.seed },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    side: THREE.DoubleSide, // back faces render as bare inner steel
  });
  material.userData.uniforms = uniforms;

  return patchMaterial(material, {
    key: 'body-paint',
    uniforms: {
      ...uniforms,
      uRustLight: c(RUST_COLORS.light),
      uRustMedium: c(RUST_COLORS.medium),
      uRustHeavy: c(RUST_COLORS.heavy),
      uRustBurnt: c(RUST_COLORS.burnt),
      uDirtSummer: c(RUST_COLORS.dirtSummer),
      uDirtWinter: c(RUST_COLORS.dirtWinter),
      uPrimer: c(RUST_COLORS.primer),
      uBareMetal: c(RUST_COLORS.bareMetal),
    },
    vertexHead: /* glsl */ `
      attribute float aEdge;
      attribute float aDent;
      varying float vEdge;
      varying float vDent;
      ${SNOW_MASK_GLSL}
    `,
    vertexBody: /* glsl */ `
      vEdge = aEdge;
      vDent = aDent;
      // Physical snow thickness on up-facing steel
      float sm = snowMask((modelMatrix * vec4(position, 1.0)).xyz, vWNormal);
      transformed += objectNormal * sm * 0.022 * smoothstep(0.0, 0.07, aEdge);
    `,
    fragmentHead: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform float uNoiseScale;
      varying float vEdge;
      varying float vDent;
      ${SNOW_GLSL}
      ${WEATHERING_GLSL}
    `,
    fragmentSurface: /* glsl */ `
      vec3 wn = normalize(vWNormal) * (gl_FrontFacing ? 1.0 : -1.0);
      vec3 p = vObjPos * uNoiseScale;

      // Base coat + metallic flake
      float flake = hash13(floor(p * 420.0));
      vec3 col = uBaseColor * (0.93 + 0.14 * flake);
      col *= 0.96 + 0.08 * vnoise(p * 3.0);

      // Micro-scratches: thin anisotropic streaks in clustered areas
      vec3 sp = p + vec3(0.0, p.z * 0.23, p.y * 0.4);
      float scratch = smoothstep(0.80, 0.9, vnoise(sp * vec3(190.0, 190.0, 5.0)))
                    * smoothstep(0.5, 0.75, fbm(p * 3.3 + 40.0));
      col = mix(col, col * 1.5 + 0.08, scratch * 0.6);
      roughnessFactor += scratch * 0.3 + flake * 0.06;

      // Panel shut-lines
      float gap = 1.0 - smoothstep(0.004, 0.011, vEdge);

      float clear = 1.0;
      applyWeathering(vObjPos, wn, vEdge, vDent, col, roughnessFactor, metalnessFactor, clear);

      if (!gl_FrontFacing) {
        // Inside of the shell: dull primer / soot
        col = mix(vec3(0.045, 0.042, 0.04), uRustHeavy * 0.5, smoothstep(0.5, 0.7, fbm(p * 4.0)) * uRustLevel);
        roughnessFactor = 0.9;
        metalnessFactor = 0.1;
        clear = 0.0;
      } else {
        col = mix(col, vec3(0.008), gap);
        clear *= 1.0 - gap;
        applySnow(vWPos, wn, col, roughnessFactor, metalnessFactor, clear);
      }
      diffuseColor.rgb = col;
      roughnessFactor = clamp(roughnessFactor, 0.06, 1.0);
      gClearcoat = clear;
    `,
  });
}
