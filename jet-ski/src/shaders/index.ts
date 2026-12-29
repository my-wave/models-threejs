// src/shaders/index.ts

/** Shared sky radiance, used by the sky dome, water reflection and glossy paint. */
export const SKY_FUNCTION = /* glsl */ `
vec3 skyColor(vec3 d, vec3 sunDir) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 horizon = vec3(0.50, 0.66, 0.80);
  vec3 zenith = vec3(0.035, 0.17, 0.48);
  vec3 col = mix(horizon, zenith, pow(h, 0.55));
  float s = max(dot(d, sunDir), 0.0);
  col += vec3(1.0, 0.72, 0.42) * pow(s, 12.0) * 0.18;
  col += vec3(1.0, 0.86, 0.62) * pow(s, 250.0) * 0.6;
  return col;
}
`;

const LIT_VERTEX = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vObjPos;
varying vec2 vUv;
void main() {
  vUv = uv;
  vObjPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize((vec4(normalMatrix * normal, 0.0) * viewMatrix).xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const LIT_COMMON = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyLight;
uniform vec3 uGroundLight;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vObjPos;
varying vec2 vUv;
${SKY_FUNCTION}
vec3 facingNormal(vec3 V) {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  if (dot(n, V) < -0.25) n = -n;
  return n;
}
vec3 hemiSun(vec3 n) {
  vec3 amb = mix(uGroundLight, uSkyLight, n.y * 0.5 + 0.5);
  return amb + uSunColor * max(dot(n, uSunDir), 0.0);
}
float aastep(float edge, float x) {
  float w = max(fwidth(x), 1e-5);
  return smoothstep(edge - w, edge + w, x);
}
float band(float lo, float hi, float x) {
  return aastep(lo, x) * (1.0 - aastep(hi, x));
}
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
`;

export const PAINT_VERTEX = LIT_VERTEX;

/**
 * Gel-coat paint. uMode: 0 solid, 1 topsides graphics, 2 deck graphics, 3 bottom (nose cap only).
 * Hull UVs: x = station (0 bow .. 1 stern), y = girth coordinate.
 */
export const PAINT_FRAGMENT = /* glsl */ `
${LIT_COMMON}
uniform vec3 uColor;
uniform vec3 uAccent;
uniform float uMode;
uniform float uGloss;
uniform float uMetal;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 n = facingNormal(V);
  vec3 albedo = uColor;
  float u = vUv.x;
  float v = vUv.y;
  if (uMode > 0.5) {
    float lime = 0.0;
    float black = 0.0;
    if (uMode < 1.5) {
      float lo = mix(0.62, 0.16, smoothstep(0.02, 0.72, u));
      float hi = lo + 0.1 + 0.34 * smoothstep(0.15, 0.85, u);
      lime = band(lo, hi, v) * band(0.1, 0.97, u + v * 0.06);
      lime = max(lime, band(lo - 0.12, lo - 0.06, v) * band(0.22, 0.9, u - v * 0.1));
      black = band(hi + 0.025, hi + 0.075, v) * band(0.3, 0.86, u + v * 0.1);
    } else if (uMode < 2.5) {
      lime = aastep(0.92, u);
      lime = max(lime, band(0.09, 0.22, v) * band(0.12, 0.5, u + v * 0.3));
      lime = max(lime, band(0.62, 0.7, v) * band(0.1, 0.33, u));
    }
    lime = max(lime, 1.0 - aastep(0.085, u - 0.02 * v));
    albedo = mix(albedo, vec3(0.008), black);
    albedo = mix(albedo, uAccent, lime);
  }
  vec3 H = normalize(V + uSunDir);
  float spec = pow(max(dot(n, H), 0.0), uGloss) * (uGloss / 90.0);
  float F = 0.035 + 0.965 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  vec3 R = reflect(-V, n);
  vec3 env = R.y > 0.0 ? skyColor(R, uSunDir) : mix(skyColor(vec3(R.x, 0.0, R.z), uSunDir), vec3(0.01, 0.07, 0.09), clamp(-R.y * 4.0, 0.0, 1.0));
  float reflectivity = clamp(F + uMetal, 0.0, 1.0) * clamp(uGloss / 90.0, 0.0, 1.0);
  vec3 col = albedo * hemiSun(n) * (1.0 - uMetal * 0.5);
  col = mix(col, env, reflectivity * 0.7) + uSunColor * spec * 0.6;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export const WETSUIT_VERTEX = LIT_VERTEX;

/** Neoprene with seam/panel accents driven by limb UVs (x = around, y = along). */
export const WETSUIT_FRAGMENT = /* glsl */ `
${LIT_COMMON}
uniform vec3 uBase;
uniform vec3 uAccent;
uniform vec3 uTrim;
uniform float uSideStripe;
uniform vec2 uBand;
uniform float uNeoprene;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 n = facingNormal(V);
  vec3 albedo = uBase;
  float grain = noise3(vObjPos * 260.0);
  albedo *= 1.0 + (grain - 0.5) * 0.45 * uNeoprene;
  float u = fract(vUv.x);
  float side = min(abs(u - 0.25), abs(u - 0.75));
  float inLength = band(0.04, 0.96, vUv.y);
  albedo = mix(albedo, uAccent, (1.0 - aastep(0.028, side)) * uSideStripe * inLength);
  albedo = mix(albedo, uTrim, band(0.04, 0.062, side) * uSideStripe * inLength);
  float b = band(uBand.x, uBand.y, vUv.y);
  albedo = mix(albedo, uTrim, b);
  float edge = max(band(uBand.x - 0.035, uBand.x, vUv.y), band(uBand.y, uBand.y + 0.035, vUv.y));
  albedo = mix(albedo, uAccent, edge * step(0.0, uBand.x));
  float seam = (1.0 - aastep(0.004, abs(u - 0.5))) * uNeoprene;
  albedo = mix(albedo, uAccent * 0.55, seam * step(0.5, fract(vUv.y * 40.0)));
  float ndl = dot(n, uSunDir);
  vec3 light = hemiSun(n) + uSunColor * max(ndl * 0.5 + 0.5, 0.0) * 0.12;
  vec3 H = normalize(V + uSunDir);
  float sheen = pow(max(dot(n, H), 0.0), 18.0) * 0.07 * uNeoprene;
  float rim = pow(1.0 - max(dot(n, V), 0.0), 4.0) * 0.08;
  vec3 col = albedo * light + uSunColor * sheen + uSkyLight * rim;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export const DECK_VERTEX = LIT_VERTEX;

/** Matte black plastics and EVA traction mat (procedural grip texture). */
export const DECK_FRAGMENT = /* glsl */ `
${LIT_COMMON}
uniform vec3 uColor;
uniform sampler2D uGrip;
uniform vec2 uRepeat;
uniform float uGripStrength;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 n = facingNormal(V);
  float g = texture2D(uGrip, vUv * uRepeat).r;
  float grain = noise3(vObjPos * 180.0);
  vec3 albedo = uColor * (1.0 + (grain - 0.5) * 0.35);
  albedo *= mix(1.0, 0.25 + g * 1.6, uGripStrength);
  vec3 H = normalize(V + uSunDir);
  float spec = pow(max(dot(n, H), 0.0), 24.0) * 0.06 * mix(1.0, g, uGripStrength);
  float rim = pow(1.0 - max(dot(n, V), 0.0), 4.0) * 0.06;
  vec3 col = albedo * hemiSun(n) + uSunColor * spec + uSkyLight * rim;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** Shared Gerstner definitions; must mirror WaterSurface's CPU formulas exactly. */
const GERSTNER = /* glsl */ `
uniform float uTime;
uniform vec4 uWaveA[4]; // dirX, dirZ, amplitude, wavelength
uniform vec2 uWaveB[4]; // steepness, speed
`;

export const WATER_VERTEX = /* glsl */ `
${GERSTNER}
uniform vec2 uCenter;
varying vec3 vWorldPos;
varying vec2 vParam;
void main() {
  vec2 p = position.xz + uCenter;
  vec3 world = vec3(p.x, 0.0, p.y);
  for (int i = 0; i < 4; i++) {
    vec2 D = uWaveA[i].xy;
    float A = uWaveA[i].z;
    float k = 6.283185307179586 / uWaveA[i].w;
    float Q = uWaveB[i].x;
    float theta = k * (dot(D, p) - uWaveB[i].y * uTime);
    world.x += Q * A * D.x * cos(theta);
    world.z += Q * A * D.y * cos(theta);
    world.y += A * sin(theta);
  }
  vWorldPos = world;
  vParam = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

export const WATER_FRAGMENT = /* glsl */ `
${GERSTNER}
#define WAKE_COUNT 48
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec4 uWake[WAKE_COUNT]; // x, z, birth time, strength
uniform float uAmpSum;
varying vec3 vWorldPos;
varying vec2 vParam;
${SKY_FUNCTION}
float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 tx = vec3(1.0, 0.0, 0.0);
  vec3 tz = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < 4; i++) {
    vec2 D = uWaveA[i].xy;
    float A = uWaveA[i].z;
    float k = 6.283185307179586 / uWaveA[i].w;
    float Q = uWaveB[i].x;
    float theta = k * (dot(D, vParam) - uWaveB[i].y * uTime);
    float s = sin(theta) * Q * A * k;
    float c = cos(theta) * A * k;
    tx += vec3(-s * D.x * D.x, c * D.x, -s * D.x * D.y);
    tz += vec3(-s * D.x * D.y, c * D.y, -s * D.y * D.y);
  }
  vec3 N = normalize(cross(tz, tx));
  float dist = length(cameraPosition - vWorldPos);
  // Shading-only ripples (too small to affect buoyancy).
  float fade = 1.0 / (1.0 + dist * 0.035);
  vec2 q = vWorldPos.xz;
  vec2 e = vec2(0.08, 0.0);
  vec2 q1 = q * 1.3 + uTime * vec2(0.7, 0.35);
  vec2 q2 = q * 3.1 - uTime * vec2(0.5, 0.9);
  float h0 = noise2(q1) + 0.45 * noise2(q2);
  float hx = noise2(q1 + e.xy * 1.3) + 0.45 * noise2(q2 + e.xy * 3.1);
  float hz = noise2(q1 + e.yx * 1.3) + 0.45 * noise2(q2 + e.yx * 3.1);
  N = normalize(N + vec3(-(hx - h0), 0.0, -(hz - h0)) * 1.1 * fade);

  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 reflection = skyColor(R, uSunDir);

  float crest = clamp(vWorldPos.y / max(uAmpSum, 0.001) * 0.5 + 0.5, 0.0, 1.0);
  vec3 deep = vec3(0.002, 0.028, 0.06);
  vec3 shallow = vec3(0.005, 0.17, 0.17);
  vec3 body = mix(deep, shallow, clamp(crest * crest * 0.8 + (1.0 - NdV) * 0.15, 0.0, 1.0));
  float sss = pow(max(dot(V, -uSunDir * vec3(1.0, -1.0, 1.0)), 0.0), 3.0) * crest;
  body += vec3(0.0, 0.11, 0.08) * sss;

  vec3 col = mix(body, reflection, F);
  vec3 H = normalize(V + uSunDir);
  float NdH = max(dot(N, H), 0.0);
  col += uSunColor * (pow(NdH, 420.0) * 1.8 + pow(NdH, 80.0) * 0.12);

  vec2 cell = q * 11.0;
  float sp = hash2(floor(cell) + floor(uTime * 6.0) * 0.37);
  float glint = 1.0 - smoothstep(0.08, 0.42, length(fract(cell) - 0.5));
  float nearFade = 1.0 - smoothstep(12.0, 45.0, dist);
  col += uSunColor * step(0.975, sp) * glint * pow(NdH, 40.0) * 2.2 * nearFade;

  float fn = noise2(q * 2.3 + uTime * 0.4) * 0.65 + noise2(q * 7.0 - uTime * 0.7) * 0.35;
  float foam = smoothstep(0.78, 0.98, crest) * smoothstep(0.42, 0.75, fn);

  float wake = 0.0;
  for (int i = 0; i < WAKE_COUNT; i++) {
    if (uWake[i].w <= 0.0) continue;
    float age = uTime - uWake[i].z;
    float radius = 0.45 + age * 0.75;
    float d = distance(q, uWake[i].xy);
    if (d > radius || age < 0.0) continue;
    float edge = smoothstep(radius, radius * 0.45, d) * (0.55 + 0.45 * smoothstep(0.2, 0.8, d / radius));
    wake = max(wake, edge * uWake[i].w * exp(-age * 0.55));
  }
  foam = clamp(foam + wake * smoothstep(0.15, 0.85, fn + wake * 0.35), 0.0, 1.0);
  vec3 foamColor = vec3(0.62, 0.7, 0.72) + uSunColor * max(dot(N, uSunDir), 0.0) * 0.18;
  col = mix(col, foamColor, foam * 0.9);

  float fog = 1.0 - exp(-pow(dist * 0.0028, 2.0));
  vec3 horizonDir = normalize(vec3(-V.x, 0.0, -V.z));
  col = mix(col, skyColor(horizonDir, uSunDir), fog);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;

export const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uSunDir;
varying vec3 vDir;
${SKY_FUNCTION}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d, uSunDir);
  col += vec3(8.0, 6.5, 4.5) * smoothstep(0.99955, 0.9998, dot(d, uSunDir));
  float x = d.x / max(d.y + 0.12, 0.05);
  float z = d.z / max(d.y + 0.12, 0.05);
  float c = sin(x * 1.3 + sin(z * 0.9) * 1.7) * sin(z * 1.7 + sin(x * 0.7) * 2.1) + 0.45 * sin(x * 4.1 + z * 2.3) * sin(z * 3.7 - x);
  col = mix(col, vec3(0.82, 0.85, 0.9), smoothstep(0.35, 1.3, c) * smoothstep(0.02, 0.2, d.y) * 0.55);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export const SPRAY_VERTEX = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vAlpha = aAlpha * smoothstep(0.4, 2.0, -mv.z);
  gl_PointSize = min(aSize * uScale / max(-mv.z, 0.1), 96.0);
  gl_Position = projectionMatrix * mv;
}
`;

export const SPRAY_FRAGMENT = /* glsl */ `
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float a = (1.0 - smoothstep(0.2, 1.0, dot(c, c))) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(0.78, 0.86, 0.9), a);
  #include <colorspace_fragment>
}
`;
