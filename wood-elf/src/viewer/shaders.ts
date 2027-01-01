/* Hand-written GLSL used by the viewer. */

export const backdropVert = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const backdropFrag = /* glsl */ `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  float h = vDir.y;
  vec3 c = h > 0.0 ? mix(uHorizon, uTop, smoothstep(0.0, 0.55, h)) : mix(uHorizon, uBottom, smoothstep(0.0, 0.35, -h));
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/* Skinned, flowing magic energy for the removable FX mesh */
export const tendrilVert = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform float uTime;
varying vec2 vUv; varying vec3 vN; varying vec3 vView;
void main(){
  vUv = uv;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  float w = sin(position.y * 90.0 + uTime * 5.0) * sin(position.x * 70.0 - uTime * 3.7);
  transformed += objectNormal * w * 0.0016;
  transformed.y += sin(position.x * 45.0 + position.z * 60.0 + uTime * 2.6) * 0.0045;
  #include <skinning_vertex>
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vN = normalize(transformedNormal);
  vView = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
}`;

export const tendrilFrag = /* glsl */ `
uniform float uTime; uniform float uIntensity;
varying vec2 vUv; varying vec3 vN; varying vec3 vView;
void main(){
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 1.6);
  float flow = 0.5 + 0.5 * sin(vUv.y * 120.0 + uTime * 9.0);
  float pulse = pow(0.5 + 0.5 * sin(vUv.y * 37.0 + uTime * 5.0), 6.0);
  vec3 amber = vec3(1.0, 0.56, 0.11);
  vec3 core = vec3(1.0, 0.92, 0.62);
  vec3 col = mix(amber, core, pulse) * (0.55 + 0.45 * flow + pulse);
  float a = clamp(0.28 + fres * 0.55 + pulse * 0.4, 0.0, 1.0);
  gl_FragColor = vec4(col * uIntensity, a);
  #include <colorspace_fragment>
}`;

export const moteVert = /* glsl */ `
uniform float uTime; uniform vec3 uHandL; uniform vec3 uHandR; uniform float uScale;
attribute vec4 seed;
varying float vA;
void main(){
  float life = fract(seed.x + uTime * (0.18 + seed.y * 0.22));
  float ang = seed.z * 6.2831 + uTime * (1.0 + seed.y * 2.0) + life * 5.0;
  float r = 0.025 + seed.w * 0.07 * (0.4 + life);
  vec3 base = seed.y > 0.5 ? uHandL : uHandR;
  vec3 p = base + vec3(cos(ang) * r, -0.03 + life * 0.22, sin(ang) * r);
  vA = sin(life * 3.14159);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uScale * (0.004 + seed.w * 0.006) / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const moteFrag = /* glsl */ `
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float g = exp(-d * d * 3.5);
  gl_FragColor = vec4(vec3(1.0, 0.7, 0.25) * g * vA * 1.3, g * vA);
  #include <colorspace_fragment>
}`;

/* Ground: studio pool of light, or a hobby cutting mat like the reference photo */
export const floorVert = /* glsl */ `
varying vec3 vW;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const floorFrag = /* glsl */ `
uniform float uMat; uniform vec2 uScroll; uniform float uOpacity;
varying vec3 vW;
float line(vec2 p, float cell, float w){
  vec2 g = abs(fract(p / cell - 0.5) - 0.5) / (fwidth(p / cell) + 1e-5);
  return 1.0 - min(min(g.x, g.y) / w, 1.0);
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + 1.0), f.x), f.y);
}
void main(){
  vec2 p = vW.xz + uScroll;
  float r = length(vW.xz);
  float fade = 1.0 - smoothstep(1.3, 3.2, r);
  float fine = line(p, 0.1, 1.0), major = line(p, 0.5, 1.3);
  vec3 studio = vec3(0.32, 0.27, 0.22) * (0.35 + 0.65 * exp(-r * r * 0.7)) + (fine * 0.035 + major * 0.08) * vec3(1.0, 0.85, 0.65);
  vec3 matc = vec3(0.022, 0.105, 0.09) * (0.75 + 0.5 * noise(p * 9.0)) + (fine * 0.12 + major * 0.3) * vec3(0.3, 0.55, 0.45);
  matc = mix(matc, vec3(0.25, 0.4, 0.12), smoothstep(0.86, 0.92, noise(p * 17.0 + 4.0)) * 0.6);
  vec3 c = mix(studio, matc, uMat);
  float contact = 1.0 - 0.45 * exp(-r * r * 14.0);
  gl_FragColor = vec4(c * contact, fade * uOpacity);
  #include <colorspace_fragment>
}`;
