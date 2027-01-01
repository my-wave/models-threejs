/**
 * Post chain: scene render (MSAA) + depth-only SSAO → bloom → tone-mapping /
 * sRGB output → vignette, grade and film grain.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { sharedUniforms } from '../shaders/common';

const QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const AO_FRAG = /* glsl */ `
  uniform sampler2D tDepth;
  uniform mat4 uProj, uInvProj;
  uniform vec2 uTexel;
  varying vec2 vUv;

  vec3 viewPos(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    vec4 p = uInvProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }

  void main() {
    if (texture2D(tDepth, vUv).x >= 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 P = viewPos(vUv);
    // Normal from the closest neighbours to avoid halos at silhouettes
    vec3 r = viewPos(vUv + vec2(uTexel.x, 0.0)) - P;
    vec3 l = P - viewPos(vUv - vec2(uTexel.x, 0.0));
    vec3 u = viewPos(vUv + vec2(0.0, uTexel.y)) - P;
    vec3 b = P - viewPos(vUv - vec2(0.0, uTexel.y));
    vec3 dx = abs(r.z) < abs(l.z) ? r : l;
    vec3 dy = abs(u.z) < abs(b.z) ? u : b;
    vec3 N = normalize(cross(dx, dy));

    const float radius = 0.55;
    float screenR = radius * uProj[1][1] * 0.5 / -P.z;
    float angle = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    float occ = 0.0;
    const int N_SAMPLES = 14;
    for (int i = 0; i < N_SAMPLES; i++) {
      float f = (float(i) + 0.5) / float(N_SAMPLES);
      float a = angle + float(i) * 2.399963;
      vec2 offset = vec2(cos(a) * uProj[0][0] / uProj[1][1], sin(a)) * screenR * sqrt(f);
      vec3 v = viewPos(vUv + offset) - P;
      float d2 = dot(v, v);
      float cosine = max(0.0, dot(v, N) * inversesqrt(d2 + 1e-5) - 0.08);
      occ += cosine * max(0.0, 1.0 - d2 / (radius * radius));
    }
    float ao = clamp(1.0 - occ / float(N_SAMPLES) * 2.6, 0.0, 1.0);
    ao = mix(ao, 1.0, smoothstep(30.0, 60.0, -P.z));
    gl_FragColor = vec4(ao, -P.z, 0.0, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tColor, tAO;
  uniform vec2 uTexel;
  uniform float uEnabled;
  varying vec2 vUv;
  void main() {
    vec4 color = texture2D(tColor, vUv);
    if (uEnabled < 0.5) { gl_FragColor = color; return; }
    vec2 centre = texture2D(tAO, vUv).rg;
    float sum = 0.0, weight = 0.0;
    for (int x = -2; x <= 2; x++)
    for (int y = -2; y <= 2; y++) {
      vec2 s = texture2D(tAO, vUv + vec2(float(x), float(y)) * uTexel).rg;
      float w = max(0.0, 1.0 - abs(s.g - centre.g) * 4.0) + 0.001;
      sum += s.r * w;
      weight += w;
    }
    gl_FragColor = vec4(color.rgb * sum / weight, color.a);
  }
`;

/** Renders the scene and applies screen-space ambient occlusion from its depth. */
class SSAOScenePass extends Pass {
  enabledAO = true;
  private readonly sceneTarget: THREE.WebGLRenderTarget;
  private readonly aoTarget: THREE.WebGLRenderTarget;
  private readonly aoMaterial: THREE.ShaderMaterial;
  private readonly composite: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();

  constructor(private readonly scene: THREE.Scene, private readonly camera: THREE.PerspectiveCamera, targetType: THREE.TextureDataType) {
    super();
    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, { type: targetType });
    this.sceneTarget.depthTexture = new THREE.DepthTexture(1, 1);
    this.aoTarget = new THREE.WebGLRenderTarget(1, 1, { type: targetType, depthBuffer: false });
    this.aoMaterial = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: AO_FRAG,
      uniforms: {
        tDepth: { value: this.sceneTarget.depthTexture },
        uProj: { value: camera.projectionMatrix },
        uInvProj: { value: camera.projectionMatrixInverse },
        uTexel: { value: new THREE.Vector2() },
      },
    });
    this.composite = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tColor: { value: this.sceneTarget.texture },
        tAO: { value: this.aoTarget.texture },
        uTexel: { value: new THREE.Vector2() },
        uEnabled: { value: 1 },
      },
    });
  }

  setSize(width: number, height: number): void {
    this.sceneTarget.setSize(width, height);
    const w = Math.max(1, Math.floor(width / 2));
    const h = Math.max(1, Math.floor(height / 2));
    this.aoTarget.setSize(w, h);
    (this.aoMaterial.uniforms.uTexel.value as THREE.Vector2).set(1 / width, 1 / height);
    (this.composite.uniforms.uTexel.value as THREE.Vector2).set(1 / w, 1 / h);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget): void {
    renderer.setRenderTarget(this.sceneTarget);
    renderer.clear();
    renderer.render(this.scene, this.camera);

    if (this.enabledAO) {
      this.quad.material = this.aoMaterial;
      renderer.setRenderTarget(this.aoTarget);
      this.quad.render(renderer);
    }
    this.composite.uniforms.uEnabled.value = this.enabledAO ? 1 : 0;
    this.quad.material = this.composite;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.sceneTarget.depthTexture?.dispose();
    this.sceneTarget.dispose();
    this.aoTarget.dispose();
    this.aoMaterial.dispose();
    this.composite.dispose();
    this.quad.dispose();
  }
}

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uSeason: { value: 0 },
    uAmount: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uSeason, uAmount;
    varying vec2 vUv;
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      // Bleached, split-toned wasteland grade
      vec3 graded = mix(vec3(luma), col, 0.9);
      vec3 shadow = mix(vec3(0.0, 0.008, 0.016), vec3(0.0, 0.006, 0.026), uSeason);
      vec3 high = mix(vec3(1.035, 1.0, 0.95), vec3(0.965, 0.995, 1.035), uSeason);
      graded = graded * mix(vec3(1.0), high, smoothstep(0.3, 1.0, luma)) + shadow * (1.0 - luma);
      col = mix(col, graded, uAmount);
      float v = smoothstep(0.95, 0.28, length((vUv - 0.5) * vec2(1.1, 1.0)));
      col *= mix(1.0, 0.52 + 0.48 * v, uAmount);
      float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.7, vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - 0.5) * 0.055 * uAmount * (1.0 - luma * 0.6);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface PostSettings {
  ssao: boolean;
  bloom: boolean;
  film: boolean;
}

export class PostProcessing {
  private readonly composer: EffectComposer;
  private readonly ssao: SSAOScenePass;
  private readonly bloom: UnrealBloomPass;
  private readonly output = new OutputPass();
  private readonly grade = new ShaderPass(GRADE_SHADER);
  private useFallback = false;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.PerspectiveCamera) {
    const supportsHalfFloat =
      renderer.extensions.has('EXT_color_buffer_half_float') ||
      renderer.extensions.has('EXT_color_buffer_float');
    const targetType = supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const composerTarget = new THREE.WebGLRenderTarget(1, 1, { type: targetType });
    this.composer = new EffectComposer(renderer, composerTarget);
    this.ssao = new SSAOScenePass(scene, camera, targetType);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.4, 1.2);
    this.composer.addPass(this.ssao);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.output);
    this.composer.addPass(this.grade);
  }

  configure(s: PostSettings): void {
    this.ssao.enabledAO = s.ssao;
    this.bloom.enabled = s.bloom;
    this.grade.uniforms.uAmount.value = s.film ? 1 : 0;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  render(): void {
    if (this.useFallback) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.grade.uniforms.uTime.value = sharedUniforms.uTime.value;
    this.grade.uniforms.uSeason.value = sharedUniforms.uSeason.value;
    try {
      this.composer.render();
    } catch {
      this.useFallback = true;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.ssao.dispose();
    this.bloom.dispose();
    this.output.dispose();
    this.grade.dispose();
    this.composer.dispose();
  }
}
