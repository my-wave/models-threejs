/** GLSL for soft particles and the final tone-mapped output. */

const DEPTH = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform float uNear;
uniform float uFar;
float sceneDistance() {
  float d = texture2D(tDepth, gl_FragCoord.xy / uResolution).x;
  return (uNear * uFar) / (uFar - (uFar - uNear) * d);
}
`;

export const smokeVert = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iData;   // size, rotation, alpha, atlas cell
attribute vec3 iColor;
varying vec2 vUv;
varying vec2 vCorner;
varying float vAlpha;
varying vec3 vColor;
varying float vDist;
varying vec3 vWorld;
void main() {
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  float c = cos(iData.y), s = sin(iData.y);
  vec2 p = mat2(c, s, -s, c) * position.xy;
  mv.xy += p * iData.x;
  vCorner = position.xy * 2.0;
  vUv = (uv + vec2(mod(iData.w, 2.0), floor(iData.w / 2.0))) * 0.5;
  vAlpha = iData.z;
  vColor = iColor;
  vDist = -mv.z;
  vWorld = iPos;
  gl_Position = projectionMatrix * mv;
}
`;

export const smokeFrag = /* glsl */ `
uniform sampler2D tPuff;
uniform float uSoftness;
uniform vec3 uFlashPos;
uniform float uFlash;
varying vec2 vUv;
varying vec2 vCorner;
varying float vAlpha;
varying vec3 vColor;
varying float vDist;
varying vec3 vWorld;
${DEPTH}
void main() {
  vec4 t = texture2D(tPuff, vUv);
  // soft intersection with walls, floor and the rifle; fade before the near plane
  float soft = clamp((sceneDistance() - vDist) / uSoftness, 0.0, 1.0);
  float a = t.a * vAlpha * soft * smoothstep(0.04, 0.5, vDist);
  if (a < 0.003) discard;
  // cheap volume shading: lit from above, billows from the noise
  vec3 col = vColor * (0.35 + 1.15 * t.r + 0.14 * vCorner.y);
  vec3 toFlash = vWorld - uFlashPos;
  col += vec3(1.0, 0.55, 0.2) * uFlash / (1.0 + dot(toFlash, toFlash) * 6.0);
  gl_FragColor = vec4(col, a);
}
`;

export const flashVert = /* glsl */ `
varying vec2 vUv;
varying float vDist;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const flashFrag = /* glsl */ `
uniform sampler2D tFlash;
uniform float uIntensity;
varying vec2 vUv;
varying float vDist;
${DEPTH}
void main() {
  vec4 t = texture2D(tFlash, vUv);
  float soft = clamp((sceneDistance() - vDist) / 0.03 + 0.15, 0.0, 1.0);
  gl_FragColor = vec4(t.rgb * uIntensity, t.a * soft);
}
`;

export const quadVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const copyFrag = /* glsl */ `
uniform sampler2D tColor;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(tColor, vUv); }
`;

export const outputFrag = /* glsl */ `
uniform sampler2D tColor;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  c *= 1.0 - 0.28 * pow(length(vUv - 0.5) * 1.35, 3.0); // vignette
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
