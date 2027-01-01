/**
 * Renderer, camera, controls, lights, fog, procedural sky / environment map
 * and airborne particles (dust in summer, snowfall in winter).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { NOISE_GLSL, sharedUniforms } from '../shaders/common';

const pair = (summer: number, winter: number) => [new THREE.Color(summer), new THREE.Color(winter)] as const;

const FOG = pair(0xb49270, 0x8599b4);
const SUN = pair(0xffd7a3, 0xcfe0ff);
const HEMI_SKY = pair(0xb9c4d2, 0xaac2e8);
const HEMI_GROUND = pair(0x5a4026, 0x59657a);

function createSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { ...sharedUniforms, uSunDir: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSeason, uTime;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 horizon = mix(vec3(0.456, 0.283, 0.157), vec3(0.235, 0.318, 0.456), uSeason);
        vec3 zenith  = mix(vec3(0.075, 0.125, 0.19), vec3(0.028, 0.056, 0.13), uSeason);
        vec3 col = mix(horizon, zenith, pow(h, 0.5));
        float cloud = fbm(d * vec3(3.0, 9.0, 3.0) + vec3(uTime * 0.006, 0.0, 0.0));
        vec3 cloudCol = mix(vec3(0.6, 0.42, 0.28), vec3(0.47, 0.53, 0.64), uSeason);
        col = mix(col, cloudCol, smoothstep(0.46, 0.75, cloud) * 0.7 * smoothstep(0.0, 0.2, h));
        float s = max(dot(d, uSunDir), 0.0);
        vec3 sun = mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.84, 1.0), uSeason);
        col += sun * (pow(s, 900.0) * 7.0 + pow(s, 12.0) * 0.28);
        if (d.y < 0.0) col = mix(horizon, horizon * 0.35, clamp(-d.y * 4.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createParticles(): THREE.Points {
  const count = 5000;
  const position = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    position.set([(Math.random() - 0.5) * 50, Math.random() * 12, (Math.random() - 0.5) * 40], i * 3);
    seed[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...sharedUniforms },
    vertexShader: /* glsl */ `
      uniform float uSeason, uTime;
      attribute float aSeed;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        bool snow = uSeason > 0.5;
        float fall = snow ? 0.7 + aSeed * 0.8 : 0.03;
        float drift = snow ? 0.35 : 0.9;
        p.y = mod(p.y - uTime * fall + aSeed * 12.0, snow ? 12.0 : 4.5);
        p.x = mod(p.x + uTime * drift + sin(uTime * 0.7 + aSeed * 40.0) * 0.4 + 25.0, 50.0) - 25.0;
        p.z += sin(uTime * 0.5 + aSeed * 90.0) * 0.35;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (snow ? 22.0 + aSeed * 22.0 : 9.0 + aSeed * 10.0) / -mv.z;
        float season = abs(uSeason - 0.5) * 2.0;
        vAlpha = season * (snow ? 0.85 : 0.3) * smoothstep(0.5, 3.0, -mv.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSeason;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        vec3 col = mix(vec3(0.75, 0.52, 0.3), vec3(0.92, 0.95, 1.0), uSeason);
        gl_FragColor = vec4(col, vAlpha * smoothstep(0.5, 0.15, d));
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.name = 'particles';
  return points;
}

export class SceneManager {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.8);
  private readonly fog = new THREE.FogExp2(0xffffff, 0.015);
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envScene = new THREE.Scene();
  private envTarget: THREE.WebGLRenderTarget | null = null;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // static scene: render on demand
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(38, container.clientWidth / container.clientHeight, 0.3, 400);
    this.camera.position.set(13, 8, 19);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 70;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.target.set(0, 0.4, 0);

    this.sun.position.set(14, 15, 11);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -18;
    cam.right = cam.top = 18;
    cam.near = 1;
    cam.far = 60;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.hemi);
    this.scene.fog = this.fog;

    const skyMaterial = createSkyMaterial();
    skyMaterial.uniforms.uSunDir.value.copy(this.sun.position).normalize();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), skyMaterial);
    sky.name = 'sky';
    this.scene.add(sky, createParticles());

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMaterial));
  }

  /** Blend lights and fog for season value t (0 summer … 1 winter). */
  applySeason(t: number): void {
    this.fog.color.lerpColors(FOG[0], FOG[1], t);
    this.fog.density = THREE.MathUtils.lerp(0.011, 0.019, t);
    this.sun.color.lerpColors(SUN[0], SUN[1], t);
    this.sun.intensity = THREE.MathUtils.lerp(3.6, 2.1, t);
    this.hemi.color.lerpColors(HEMI_SKY[0], HEMI_SKY[1], t);
    this.hemi.groundColor.lerpColors(HEMI_GROUND[0], HEMI_GROUND[1], t);
    this.hemi.intensity = THREE.MathUtils.lerp(0.75, 0.85, t);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.08, 0.88, t);
  }

  /** Re-bake the reflection map from the current sky. */
  updateEnvironment(): void {
    const next = this.pmrem.fromScene(this.envScene, 0.02);
    this.envTarget?.dispose();
    this.envTarget = next;
    this.scene.environment = next.texture;
    this.scene.environmentIntensity = 0.9;
  }

  requestShadowUpdate(): void {
    this.renderer.shadowMap.needsUpdate = true;
  }

  dispose(): void {
    this.controls.dispose();
    this.envTarget?.dispose();
    this.pmrem.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose());
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
