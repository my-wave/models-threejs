/** scene (HDR + depth) -> copy -> soft particles -> tone-mapped output */
import * as THREE from "three";
import { copyFrag, outputFrag, quadVert } from "./effects/shaders";
import type { Effects } from "./effects/particles";

export class Pipeline {
  private sceneRT: THREE.WebGLRenderTarget;
  private compRT: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private copy: THREE.ShaderMaterial;
  private out: THREE.ShaderMaterial;
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.sceneRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    this.sceneRT.depthTexture = new THREE.DepthTexture(2, 2);
    this.compRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    const mat = (fragmentShader: string) =>
      new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader, uniforms: { tColor: { value: null } }, depthTest: false, depthWrite: false });
    this.copy = mat(copyFrag);
    this.out = mat(outputFrag);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copy);
    this.quadScene.add(this.quad);
  }

  setSize(w: number, h: number) {
    this.sceneRT.setSize(w, h);
    this.compRT.setSize(w, h);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, fx: Effects) {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);
    r.setRenderTarget(this.compRT);
    this.quad.material = this.copy;
    this.copy.uniforms.tColor.value = this.sceneRT.texture;
    r.render(this.quadScene, this.quadCam);
    fx.uniforms.tDepth.value = this.sceneRT.depthTexture;
    fx.uniforms.uResolution.value.set(this.compRT.width, this.compRT.height);
    r.autoClear = false;
    r.render(fx.scene, camera);
    r.autoClear = true;
    r.setRenderTarget(null);
    this.quad.material = this.out;
    this.out.uniforms.tColor.value = this.compRT.texture;
    r.render(this.quadScene, this.quadCam);
  }
}
