import * as THREE from "three";
import { PARTS } from "./geo";

export function createUniforms() {
  return {
    palette: { value: PARTS.map((p) => new THREE.Color(p.color)) },
    shadowTint: { value: new THREE.Color("#8f6a82") },
    highlight: { value: new THREE.Color("#ffd9b8") },
    bounce: { value: new THREE.Color("#8a4a3a") },
    lightDir: { value: new THREE.Vector3(0.45, 0.6, 0.65).normalize() },
    shadowAt: { value: 0.12 },
    lightAt: { value: 0.82 },
    highlightMix: { value: 0.22 },
    mode: { value: 0 },
    outline: { value: 0.003 },
  };
}
export type Uniforms = ReturnType<typeof createUniforms>;

export function celMaterial(u: Uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: u,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute float partId;
      attribute float ink;
      uniform vec3 palette[${PARTS.length}];
      varying vec3 vColor; varying vec3 vN; varying vec3 vView; varying float vInk; varying float vId;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        vN = normalize(transformedNormal);
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 world = modelMatrix * vec4(transformed, 1.0);
        world.y = max(world.y, 0.003);
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        vView = -mvPosition.xyz;
        int id = int(partId + 0.5);
        vColor = palette[id];
        vId = partId;
        vInk = ink;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 shadowTint, highlight, bounce, lightDir;
      uniform float shadowAt, lightAt, highlightMix;
      uniform int mode;
      varying vec3 vColor; varying vec3 vN; varying vec3 vView; varying float vInk; varying float vId;
      void main() {
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 c = vColor;
        if (mode == 0 && vInk > 0.01) {
          float d = dot(n, lightDir);
          float rim = 1.0 - max(dot(n, normalize(vView)), 0.0);
          if (d < shadowAt) {
            c = vColor * shadowTint;
            if (rim > 0.62) c = mix(c, bounce * (0.4 + vColor), 0.28);
          } else if (d > lightAt) {
            c = mix(vColor, highlight, highlightMix);
          }
        } else if (mode == 2) {
          float h = fract(vId * 0.381966);
          c = 0.55 + 0.4 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67)));
        } else if (mode == 3) {
          c = n * 0.5 + 0.5;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

/** Inverted hull: push vertices along the welded normal and draw back faces in ink. */
export function outlineMaterial(u: Uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: u,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 smoothNormal;
      attribute float ink;
      uniform float outline;
      void main() {
        #include <skinbase_vertex>
        #include <begin_vertex>
        transformed += smoothNormal * outline * ink;
        #include <skinning_vertex>
        vec4 world = modelMatrix * vec4(transformed, 1.0);
        world.y = max(world.y, 0.0015);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      void main() { gl_FragColor = vec4(0.06, 0.035, 0.05, 1.0); }`,
  });
}
