/**
 * Ground plane: cracked asphalt lot surrounded by dry earth in summer; snow
 * drifts, ruts and ice patches in winter. Heights and colour are procedural.
 */
import * as THREE from 'three';
import { patchMaterial } from '../shaders/common';

function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(xi, zi), hash(xi + 1, zi), ux),
    THREE.MathUtils.lerp(hash(xi, zi + 1), hash(xi + 1, zi + 1), ux),
    uz,
  );
}

/** Terrain height: flat where cars stand, rolling rubble hills further out. */
export function terrainHeight(x: number, z: number): number {
  const d = Math.hypot(x * 0.8, z);
  const k = THREE.MathUtils.smoothstep(d, 16, 45);
  const n = valueNoise(x * 0.09, z * 0.09) * 0.7 + valueNoise(x * 0.27, z * 0.27) * 0.3;
  return k * (n * 5.5 - 1.2);
}

export function createTerrain(): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(240, 240, 220, 220);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i)) - 0.004);
  geometry.computeVertexNormals();

  const material = patchMaterial(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }), {
    key: 'terrain',
    vertexBody: /* glsl */ `
      // Drifts: wheels sink a little into fresh snow
      transformed.y += uSeason * (0.012 + 0.05 * smoothstep(0.35, 0.8, fbm(position * 0.55)));
    `,
    fragmentSurface: /* glsl */ `
      vec3 p = vWPos;
      vec2 q = p.xz;
      float n1 = fbm(vec3(q * 0.35, 1.0));
      float n2 = fbm(vec3(q * 2.4, 7.0));
      float grain = vnoise(vec3(q * 28.0, 2.0));

      // Dry cracked earth
      vec2 warp = vec2(fbm(vec3(q * 0.9, 3.0)), fbm(vec3(q * 0.9, 9.0))) - 0.5;
      vec3 earth = mix(vec3(0.16, 0.10, 0.055), vec3(0.30, 0.20, 0.11), n1);
      vec3 plates = voronoi(q * 1.35 + warp * 1.6);
      float mudCrack = (1.0 - smoothstep(0.015, 0.05, plates.y)) * smoothstep(0.35, 0.6, n1);
      earth *= 0.8 + 0.4 * n2;
      earth = mix(earth, earth * 0.35, mudCrack);

      // Broken asphalt lot
      vec2 lot = abs(q) - vec2(15.0, 10.0);
      float lotMask = 1.0 - smoothstep(-0.4, 0.4, max(lot.x, lot.y) + (n1 - 0.5) * 7.0);
      vec3 asphalt = vec3(0.052, 0.05, 0.048) * (0.7 + 0.9 * grain) * (0.75 + 0.5 * n1);
      vec3 slab = voronoi(q * 0.55 + warp * 2.2);
      float crack = (1.0 - smoothstep(0.004, 0.022, slab.y + (n2 - 0.5) * 0.02));
      float fine = (1.0 - smoothstep(0.01, 0.04, voronoi(q * 3.1 + warp * 4.0).y)) * smoothstep(0.52, 0.66, n1);
      asphalt = mix(asphalt, vec3(0.012, 0.009, 0.006), max(crack, fine * 0.7));
      // Faded bay markings
      float bay = (1.0 - smoothstep(0.035, 0.06, abs(mod(q.x + 1.4, 4.4) - 2.2))) * step(2.0, abs(q.y)) * step(abs(q.y), 7.4);
      asphalt = mix(asphalt, vec3(0.34, 0.31, 0.2), bay * smoothstep(0.42, 0.66, n2) * 0.75);
      // Oil stains
      float oil = smoothstep(0.66, 0.78, fbm(vec3(q * 0.75, 12.0)));
      asphalt *= 1.0 - oil * 0.6;

      vec3 col = mix(earth, asphalt, lotMask);
      float sand = smoothstep(0.46, 0.72, fbm(vec3(q * 0.5, 20.0)) + (grain - 0.5) * 0.12);
      col = mix(col, vec3(0.27, 0.18, 0.095) * (0.85 + 0.3 * grain), sand * 0.75 * (1.0 - uSeason));
      float rough = mix(0.96, mix(0.9, 0.4, oil), lotMask);

      // Winter: snow cover with ice patches and compacted ruts
      if (uSeason > 0.001) {
        float cover = smoothstep(0.0, 0.25, uSeason * 1.35 - 0.1 - n2 * 0.55 + (fbm(vec3(q * 0.23, 30.0)) - 0.35) * 0.7);
        float sparkle = step(0.975, hash13(floor(p * 70.0)));
        vec3 snow = mix(vec3(0.52, 0.59, 0.72), vec3(0.76, 0.8, 0.87), smoothstep(0.3, 0.72, fbm(vec3(q * 1.1, 4.0))));
        snow *= 0.93 + 0.12 * grain;
        float rut = 1.0 - smoothstep(0.1, 0.34, abs(abs(q.y + sin(q.x * 0.17) * 0.9) - 0.85));
        snow = mix(snow, vec3(0.3, 0.33, 0.38), rut * smoothstep(0.3, 0.6, n2) * 0.7);
        col = mix(col, col * 0.6 + vec3(0.02, 0.03, 0.05), uSeason);
        col = mix(col, snow + sparkle * 0.4, cover);
        rough = mix(rough, 0.85 - sparkle * 0.5, cover);

        float ice = smoothstep(0.6, 0.66, fbm(vec3(q * 0.42, 44.0))) * uSeason;
        vec2 bend = vec2(fbm(vec3(q * 2.3, 51.0)), fbm(vec3(q * 2.3, 63.0))) - 0.5;
        float split_ = 1.0 - smoothstep(0.003, 0.016, voronoi(q * 0.75 + bend * 1.4).y);
        vec3 iceCol = mix(vec3(0.07, 0.12, 0.18), vec3(0.2, 0.28, 0.36), fbm(vec3(q * 2.0, 70.0))) + split_ * smoothstep(0.4, 0.65, n2) * 0.2;
        col = mix(col, iceCol, ice * 0.9);
        rough = mix(rough, 0.07, ice);
        metalnessFactor = mix(metalnessFactor, 0.35, ice);
      }

      diffuseColor.rgb = col;
      roughnessFactor = rough;
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
