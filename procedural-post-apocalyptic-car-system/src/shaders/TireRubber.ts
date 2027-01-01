/**
 * Worn rubber with tread blocks and sidewall lettering drawn as signed
 * distance fields (a 16-segment stroke font), no textures.
 *
 * Geometry requirements:
 *   aRest (vec3) — un-deformed wheel-local position, axle along X
 *   aDim  (vec2) — (outer radius, rim radius)
 */
import * as THREE from 'three';
import { patchMaterial } from './common';
import { SNOW_GLSL } from './SnowOverlay';

// Segment order — bit index in the glyph mask
const SEGMENTS = ['a1', 'a2', 'b', 'c', 'd2', 'd1', 'e', 'f', 'g1', 'g2', 'h', 'i', 'j', 'k', 'l', 'm'];

const FONT: Record<string, string> = {
  ' ': '',
  '0': 'a1 a2 b c d2 d1 e f',
  '1': 'b c',
  '2': 'a1 a2 b g2 g1 e d1 d2',
  '5': 'a1 a2 f g1 g2 c d2 d1',
  '6': 'a1 a2 f e d1 d2 c g1 g2',
  '9': 'a1 a2 f b c d2 d1 g1 g2',
  '/': 'j k',
  D: 'a1 a2 b c d2 d1 i l',
  G: 'a1 a2 f e d1 d2 c g2',
  I: 'a1 a2 i l d1 d2',
  P: 'a1 a2 b f e g1 g2',
  R: 'a1 a2 b f e g1 g2 m',
  S: 'a1 a2 f g1 g2 c d2 d1',
  T: 'a1 a2 i l',
  U: 'f e d1 d2 c b',
  V: 'f e k j',
};

const SIDEWALL_TEXT = 'RUSTGRIP 205/55R16 91V';

const masks = [...SIDEWALL_TEXT].map((ch) =>
  (FONT[ch] ?? '').split(' ').filter(Boolean).reduce((m, s) => m | (1 << SEGMENTS.indexOf(s)), 0),
);

const FONT_GLSL = /* glsl */ `
const int TEXT_LEN = ${masks.length};
const int TEXT[TEXT_LEN] = int[TEXT_LEN](${masks.join(',')});
const vec4 SEG[16] = vec4[16](
  vec4(0,1,.5,1),  vec4(.5,1,1,1), vec4(1,1,1,.5),  vec4(1,.5,1,0),
  vec4(1,0,.5,0),  vec4(.5,0,0,0), vec4(0,0,0,.5),  vec4(0,.5,0,1),
  vec4(0,.5,.5,.5),vec4(.5,.5,1,.5),vec4(0,1,.5,.5),vec4(.5,1,.5,.5),
  vec4(1,1,.5,.5), vec4(0,0,.5,.5), vec4(.5,0,.5,.5),vec4(1,0,.5,.5)
);
float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
/** Distance (metres) to the strokes of one glyph; p in metres inside a w×h box. */
float sdGlyph(vec2 p, int mask, vec2 size) {
  float d = 1.0;
  for (int i = 0; i < 16; i++) {
    if (((mask >> i) & 1) == 0) continue;
    d = min(d, sdSeg(p, SEG[i].xy * size, SEG[i].zw * size));
  }
  return d;
}
`;

export function createTireMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.88, metalness: 0 });
  return patchMaterial(material, {
    key: 'tire-rubber',
    vertexHead: /* glsl */ `
      attribute vec3 aRest;
      attribute vec2 aDim;
      varying vec3 vRest;
      varying vec2 vDim;
    `,
    vertexBody: /* glsl */ `
      vRest = aRest;
      vDim = aDim;
    `,
    fragmentHead: /* glsl */ `
      varying vec3 vRest;
      varying vec2 vDim;
      ${FONT_GLSL}
      ${SNOW_GLSL}
    `,
    fragmentSurface: /* glsl */ `
      float R = vDim.x, Ri = vDim.y;
      float r = length(vRest.yz);
      float side = sign(vRest.x);
      float theta = atan(-vRest.z * side, vRest.y);
      float wear = fbm(vRest * 14.0);
      diffuseColor.rgb *= 0.75 + 0.6 * wear;

      if (r > R - 0.012) {
        // Tread: chevron sipes between circumferential grooves
        float chev = fract(theta * R / 0.055 + abs(vRest.x) * 9.0);
        float groove = 1.0 - smoothstep(0.16, 0.24, chev);
        float worn = smoothstep(0.45, 0.65, fbm(vRest * 6.0));
        diffuseColor.rgb *= 1.0 - groove * 0.75 * (1.0 - worn);
      } else {
        float h = R - Ri;
        float charH = h * 0.36;
        float base = Ri + h * 0.34;
        // Concentric moulding ridges
        float ridge = smoothstep(0.0025, 0.0, abs(r - (R - h * 0.2))) + smoothstep(0.0025, 0.0, abs(r - (Ri + h * 0.22)));
        diffuseColor.rgb += ridge * 0.022;
        if (r > base - 0.006 && r < base + charH + 0.006) {
          float pitch = charH * 0.78;
          float rc = base + charH * 0.5;
          float half_ = 3.14159265 * rc;
          // Lettering repeats twice around the tyre
          float s = mod(theta * rc + float(TEXT_LEN) * pitch * 0.5, half_);
          int idx = int(floor(s / pitch));
          if (idx >= 0 && idx < TEXT_LEN) {
            vec2 q = vec2(mod(s, pitch) - pitch * 0.2, r - base);
            float d = sdGlyph(q, TEXT[idx], vec2(pitch * 0.6, charH));
            float ink = 1.0 - smoothstep(0.0016, 0.0036, d);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.23, 0.21) * (0.6 + wear * 0.7), ink);
          }
        }
      }

      vec3 wn = normalize(vWNormal);
      float dust = smoothstep(0.35, 0.75, fbm(vRest * 5.0 + 9.0)) * (1.0 - uSeason);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.12, 0.07), dust * 0.55);
      applySnow(vWPos, wn, diffuseColor.rgb, roughnessFactor, metalnessFactor, gClearcoat);
    `,
  });
}
