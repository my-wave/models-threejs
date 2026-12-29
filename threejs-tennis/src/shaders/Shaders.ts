// src/shaders/Shaders.ts — custom GLSL materials
import * as THREE from 'three';

export const KEY_LIGHT_DIR = new THREE.Vector3(5, 12, 7).normalize();

const vertexShader = /* glsl */ `
  varying vec3 vObj;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec2 vUv;
  #include <fog_pars_vertex>
  void main() {
    vObj = position;
    vUv = uv;
    vNormalV = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const common = /* glsl */ `
  uniform vec3 uLightDir;
  varying vec3 vObj;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec2 vUv;
  #include <fog_pars_fragment>

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // Warm key + hemisphere fill, matching the scene lights (view space).
  vec3 shade(vec3 albedo, vec3 N, vec3 V, float rough, float specStrength) {
    vec3 L = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float wrap = max((dot(N, L) + 0.3) / 1.3, 0.0);
    vec3 hemi = mix(vec3(0.34, 0.22, 0.14), vec3(0.72, 0.78, 0.92), dot(N, up) * 0.5 + 0.5);
    float spec = pow(max(dot(N, normalize(L + V)), 0.0), mix(90.0, 6.0, rough)) * (1.0 - rough) * specStrength;
    return albedo * (vec3(1.0, 0.9, 0.76) * wrap * 1.35 + hemi * 0.75) + vec3(1.0, 0.92, 0.82) * spec;
  }
  // Screen-space bump from a scalar height field.
  vec3 bump(vec3 N, float height) {
    vec3 dpx = dFdx(vViewPos), dpy = dFdy(vViewPos);
    vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
    return normalize(abs(det) * N - grad);
  }
`;

const output = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;

function material(body: string, extra: Record<string, THREE.IUniform> = {}, options: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
  uniforms.uLightDir = { value: KEY_LIGHT_DIR };
  Object.assign(uniforms, extra);
  return new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    vertexShader,
    fragmentShader: `${common}\n${body.replace('OUTPUT', output)}`,
    ...options,
  });
}

export function createSkinMaterial(): THREE.ShaderMaterial {
  return material(/* glsl */ `
    void main() {
      vec3 V = normalize(-vViewPos);
      float blotch = noise(vObj * 55.0);
      float pores = noise(vObj * 620.0);
      vec3 N = bump(normalize(vNormalV), pores * 0.00018 + noise(vObj * 190.0) * 0.00035);
      vec3 base = mix(vec3(0.50, 0.235, 0.145), vec3(0.60, 0.31, 0.19), blotch);
      base = mix(base, vec3(0.55, 0.19, 0.13), smoothstep(0.55, 0.9, noise(vObj * 28.0)) * 0.35);
      float rough = 0.55 + (noise(vObj * 90.0) - 0.5) * 0.35;
      vec3 col = shade(base, N, V, rough, 0.28);
      float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      col += vec3(1.0, 0.42, 0.24) * fres * 0.22;
      gl_FragColor = vec4(col, 1.0);
      OUTPUT
    }
  `);
}

// Classic tennis / baseball seam: one closed curve on the sphere.
const seamCurve = /* glsl */ `
  vec3 seamPoint(float t) {
    const float a = 0.70, b = 0.30;
    return vec3(a * cos(t) + b * cos(3.0 * t), a * sin(t) - b * sin(3.0 * t), 2.0 * sqrt(a * b) * sin(2.0 * t));
  }
  // returns (distance to seam, arc parameter, signed side)
  vec3 seamInfo(vec3 p) {
    float best = 10.0, bestT = 0.0, side = 1.0;
    vec3 prev = seamPoint(0.0);
    for (int i = 1; i <= 64; i++) {
      float t = float(i) * 6.2831853 / 64.0;
      vec3 cur = seamPoint(t);
      vec3 seg = cur - prev;
      float h = clamp(dot(p - prev, seg) / dot(seg, seg), 0.0, 1.0);
      float d = length(p - prev - seg * h);
      if (d < best) {
        best = d;
        bestT = t - (1.0 - h) * 6.2831853 / 64.0;
        side = sign(dot(p - prev, cross(p, seg)));
      }
      prev = cur;
    }
    return vec3(best, bestT, side);
  }
`;

export function createFeltMaterial(): THREE.ShaderMaterial {
  return material(/* glsl */ `
    ${seamCurve}
    void main() {
      vec3 p = normalize(vObj);
      vec3 V = normalize(-vViewPos);
      float nap = noise(p * 48.0) * 0.6 + noise(p * 110.0) * 0.4;
      vec3 N = bump(normalize(vNormalV), nap * 0.0016);
      float d = seamInfo(p).x + (noise(p * 70.0) - 0.5) * 0.035;
      float seam = 1.0 - smoothstep(0.045, 0.075, d);
      vec3 felt = vec3(0.55, 0.76, 0.035) * (0.72 + 0.55 * nap);
      vec3 base = mix(felt, vec3(0.83, 0.85, 0.74) * (0.85 + 0.25 * nap), seam);
      vec3 col = shade(base, N, V, 0.95, 0.1);
      float fres = pow(1.0 - max(dot(normalize(vNormalV), V), 0.0), 2.2);
      col += vec3(0.75, 0.95, 0.30) * fres * (0.25 + noise(p * 85.0) * 0.55);
      gl_FragColor = vec4(col, 1.0);
      OUTPUT
    }
  `);
}

export function createBaseballMaterial(): THREE.ShaderMaterial {
  return material(/* glsl */ `
    ${seamCurve}
    void main() {
      vec3 p = normalize(vObj);
      vec3 V = normalize(-vViewPos);
      vec3 info = seamInfo(p);
      float d = info.x;
      // slanted stitch dashes on both sides of the seam form the V pattern
      float phase = fract(info.y * 15.0 + d * 5.0 * info.z);
      float stitch = step(phase, 0.42) * smoothstep(0.012, 0.028, d) * (1.0 - smoothstep(0.11, 0.135, d));
      float groove = 1.0 - smoothstep(0.0, 0.025, d);
      float grain = noise(p * 90.0);
      vec3 N = bump(normalize(vNormalV), grain * 0.0004 - groove * 0.0012 + stitch * 0.0012);
      vec3 base = vec3(0.80, 0.76, 0.66) * (0.9 + 0.12 * noise(p * 7.0) + 0.05 * grain);
      base *= 1.0 - groove * 0.45;
      base = mix(base, vec3(0.55, 0.025, 0.02), stitch);
      gl_FragColor = vec4(shade(base, N, V, 0.55, 0.3), 1.0);
      OUTPUT
    }
  `);
}

export function createBasketballMaterial(): THREE.ShaderMaterial {
  return material(/* glsl */ `
    void main() {
      vec3 p = normalize(vObj);
      vec3 V = normalize(-vViewPos);
      float d = min(abs(p.x), abs(p.y));
      d = min(d, abs(abs(p.x) - (0.56 + 0.34 * p.z * p.z)) * 0.8);
      float aa = fwidth(d) + 0.002;
      float seam = 1.0 - smoothstep(0.018 - aa, 0.018 + aa, d);
      float pebble = smoothstep(0.25, 0.8, noise(p * 46.0));
      vec3 N = bump(normalize(vNormalV), pebble * 0.0017 * (1.0 - seam) - seam * 0.002);
      vec3 leather = vec3(0.66, 0.17, 0.018) * (0.82 + 0.28 * pebble) * (0.85 + 0.3 * noise(p * 5.0));
      vec3 base = mix(leather, vec3(0.012, 0.009, 0.008), seam);
      vec3 col = shade(base, N, V, 0.6, 0.35);
      col += vec3(1.0, 0.45, 0.15) * pow(1.0 - max(dot(N, V), 0.0), 4.0) * 0.1;
      gl_FragColor = vec4(col, 1.0);
      OUTPUT
    }
  `);
}

/** Procedural string bed on a unit disc (uv 0..1). uImpact makes the strings glow and ripple on contact. */
export function createStringMaterial(): THREE.ShaderMaterial {
  return material(
    /* glsl */ `
    uniform float uImpact;
    float line(float x) {
      float w = fwidth(x);
      float d = abs(fract(x) - 0.5);
      return 1.0 - smoothstep(0.07 - w, 0.07 + w, d);
    }
    void main() {
      vec2 q = vUv - 0.5;
      if (length(q) > 0.5) discard;
      vec2 ripple = q * sin(length(q) * 45.0 - uImpact * 25.0) * uImpact * 0.06;
      vec2 g = (q + ripple) * vec2(17.0, 21.0);
      float vert = line(g.x), horiz = line(g.y);
      float a = max(vert, horiz);
      if (a < 0.08) discard;
      float weave = mod(floor(g.x) + floor(g.y), 2.0);
      vec3 col = mix(vec3(0.72, 0.74, 0.70), vec3(0.95, 0.95, 0.86), vert * weave + horiz * (1.0 - weave));
      float logo = 1.0 - smoothstep(0.012, 0.02, abs(length(q * vec2(1.0, 1.25)) - 0.17));
      col = mix(col, vec3(0.8, 0.08, 0.05), logo * step(q.y, 0.04));
      col += vec3(1.0, 0.85, 0.4) * uImpact;
      gl_FragColor = vec4(col, a);
      OUTPUT
    }
  `,
    { uImpact: { value: 0 } },
    { transparent: true, side: THREE.DoubleSide, depthWrite: false },
  );
}
