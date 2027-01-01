/**
 * Automotive glass: tinted reflective panes with a black frit border,
 * refracted interior silhouettes, Voronoi crack webs, punched-out shards,
 * dust films and winter frost.
 *
 * Geometry requirements: `uv` in METRES across the pane, `aEdge` = distance to
 * the pane border in metres.
 */
import * as THREE from 'three';
import { RUST_COLORS } from '../palettes/RustColors';
import { patchMaterial } from './common';

export interface GlassParams {
  broken: boolean;
  frosted: boolean;
  /** Pane size in metres (matches the uv range). */
  size: THREE.Vector2;
  seed: number;
  /** Draw head-rest silhouettes behind the pane. */
  silhouette: number;
  dirt: number;
  /** Radius of the punched hole when broken, metres. */
  hole: number;
}

export function createGlassMaterial(p: GlassParams): THREE.MeshStandardMaterial {
  const rand = (k: number) => {
    const s = Math.sin(p.seed * 12.9898 + k * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const material = new THREE.MeshStandardMaterial({
    color: 0x14201f,
    roughness: 0.06,
    metalness: 0.55,
    envMapIntensity: 1.6,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return patchMaterial(material, {
    key: 'broken-glass',
    uniforms: {
      uBroken: { value: p.broken ? 1 : 0 },
      uFrosted: { value: p.frosted ? 1 : 0 },
      uSize: { value: p.size },
      uImpact: { value: new THREE.Vector2((0.2 + 0.6 * rand(1)) * p.size.x, (0.25 + 0.5 * rand(2)) * p.size.y) },
      uHole: { value: p.hole },
      uSilhouette: { value: p.silhouette },
      uDirt: { value: p.dirt },
      uSeedG: { value: p.seed % 37 },
      uDustColor: { value: new THREE.Color(RUST_COLORS.dirtSummer) },
    },
    vertexHead: /* glsl */ `
      attribute float aEdge;
      varying float vEdge;
      varying vec2 vPane;
    `,
    vertexBody: /* glsl */ `
      vEdge = aEdge;
      vPane = uv;
    `,
    fragmentHead: /* glsl */ `
      uniform float uBroken, uFrosted, uHole, uSilhouette, uDirt, uSeedG;
      uniform vec2 uSize, uImpact;
      uniform vec3 uDustColor;
      varying float vEdge;
      varying vec2 vPane;
    `,
    fragmentSurface: /* glsl */ `
      vec2 uvm = vPane;
      float alpha = 0.42;
      float crack = 0.0;
      vec2 tilt = vec2(0.0);

      if (uBroken > 0.5) {
        vec2 d = uvm - uImpact;
        float r = length(d);
        float a = atan(d.y, d.x);
        // Polar Voronoi -> radial spokes and concentric fractures
        float jitter = (vnoise(vec3(uvm * 14.0, uSeedG)) - 0.5) * 0.25;
        vec2 polar = vec2((a + jitter * 0.5) * 2.5465, log(r + 0.03) * 3.2 + uSeedG);
        vec3 vp = voronoi(polar);
        vec3 vc = voronoi(uvm * 13.0 + uSeedG);
        float web = 1.0 - smoothstep(0.012, 0.045, vp.y);
        float dense = (1.0 - smoothstep(0.02, 0.07, vc.y)) * (1.0 - smoothstep(uHole, uHole + 0.22, r));
        crack = max(web * (1.0 - smoothstep(0.35, 0.95, r)), dense);
        tilt = (vec2(vp.z, fract(vp.z * 13.7)) - 0.5) * 0.7;

        // Punch out shards around the impact point
        vec3 shard = voronoi(uvm * 17.0 + uSeedG * 3.0);
        float holeR = uHole * (0.7 + 0.7 * shard.z) + (vnoise(vec3(uvm * 23.0, 1.0)) - 0.5) * 0.06;
        if (r < holeR && vEdge > 0.018 + 0.05 * shard.z * shard.z) discard;
      }

      // Refraction: a perturbed view ray picks up the dim cabin behind the pane
      vec3 V = normalize(cameraPosition - vWPos);
      vec3 N = normalize(vWNormal) * (gl_FrontFacing ? 1.0 : -1.0);
      vec3 R = refract(-V, normalize(N + vec3(tilt.x, tilt.y, tilt.x * 0.5)), 0.66);
      vec2 suv = uvm / uSize + R.xy * 0.12 * (1.0 + uBroken);
      float heads = 0.0;
      for (int i = 0; i < 2; i++) {
        vec2 c = vec2(0.3 + 0.4 * float(i), 0.44);
        vec2 q = (suv - c) * uSize;
        float head = smoothstep(0.015, -0.015, length(q * vec2(1.25, 1.0)) - 0.1);
        float back = smoothstep(0.02, -0.02, max(abs(q.x) - 0.17, q.y + 0.13));
        heads = max(heads, max(head, back));
      }
      vec3 col = diffuseColor.rgb * mix(1.0, 0.65 + 0.8 * clamp(R.y + 0.5, 0.0, 1.0), 0.6);
      col = mix(col, vec3(0.006), heads * uSilhouette);
      alpha = mix(alpha, 0.8, heads * uSilhouette);

      // Dust film heavier towards the lower edge, with a swept wiper arc
      float film = uDirt * clamp(1.15 - uvm.y / uSize.y + (fbm(vec3(uvm * 5.0, uSeedG)) - 0.5) * 1.2, 0.0, 1.0);
      float wiper = smoothstep(0.03, 0.0, abs(length((uvm - vec2(uSize.x * 0.5, -0.1)) * vec2(0.7, 1.0)) - uSize.y * 0.62) - uSize.y * 0.22);
      film *= 1.0 - wiper * 0.55;
      col = mix(col, uDustColor * 0.8, film * (1.0 - uSeason) * 0.75);
      alpha = mix(alpha, 0.85, film * (1.0 - uSeason));
      roughnessFactor = mix(roughnessFactor, 0.7, film);
      metalnessFactor = mix(metalnessFactor, 0.1, film);

      // Crack lines catch light
      col = mix(col, vec3(0.55, 0.65, 0.66), crack * 0.85);
      alpha = max(alpha, crack * 0.9);
      roughnessFactor = mix(roughnessFactor, 0.45, crack);

      // Frost creeps in from the rim in winter
      float rim = 1.0 - smoothstep(0.02, 0.22, vEdge + (fbm(vec3(uvm * 9.0, uSeedG + 4.0)) - 0.5) * 0.22);
      float ferns = smoothstep(0.35, 0.75, fbm(vec3(uvm * 28.0, uSeedG)));
      float fres = pow(1.0 - clamp(abs(dot(V, N)), 0.0, 1.0), 2.0);
      float frost = uSeason * clamp(rim * (0.6 + ferns) + fres * 0.35 + uFrosted * (0.45 + ferns * 0.5), 0.0, 1.0);
      col = mix(col, vec3(0.68, 0.78, 0.88), frost);
      alpha = mix(alpha, 0.94, frost);
      roughnessFactor = mix(roughnessFactor, 0.75, frost);
      metalnessFactor = mix(metalnessFactor, 0.0, frost);

      // Snow settles on sloped panes
      float up = abs(N.y) + (fbm(vWPos * 4.0) - 0.5) * 0.6;
      float snow = smoothstep(0.72, 0.84, up) * smoothstep(0.35, 1.0, uSeason);
      col = mix(col, vec3(0.86, 0.9, 0.95), snow);
      alpha = mix(alpha, 1.0, snow);
      roughnessFactor = mix(roughnessFactor, 0.85, snow);
      metalnessFactor = mix(metalnessFactor, 0.0, snow);

      // Black ceramic frit / rubber seal
      float seal = 1.0 - smoothstep(0.018, 0.026, vEdge);
      col = mix(col, vec3(0.008), seal * (1.0 - snow));
      alpha = max(alpha, seal);
      metalnessFactor = mix(metalnessFactor, 0.0, seal);

      diffuseColor = vec4(col, alpha);
    `,
  });
}
