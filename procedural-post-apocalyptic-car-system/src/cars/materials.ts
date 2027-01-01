/** Materials shared between all cars (one program, few instances). */
import * as THREE from 'three';
import { createSurfaceMaterial } from '../shaders/SnowOverlay';
import { createTireMaterial } from '../shaders/TireRubber';

function build() {
  const lamp = (color: number, emissive: number, intensity: number, roughness = 0.12, metalness = 0.6) => {
    const m = createSurfaceMaterial({ color, roughness, metalness, rust: 0, dust: 0.25 });
    m.emissive.set(emissive);
    m.emissiveIntensity = intensity;
    return m;
  };
  return {
    plastic: createSurfaceMaterial({ color: 0x17181a, roughness: 0.72, rust: 0.05, dust: 0.55 }),
    gloss: createSurfaceMaterial({ color: 0x0a0b0c, roughness: 0.22, metalness: 0.4, rust: 0.05 }),
    chrome: createSurfaceMaterial({ color: 0xc9cdd1, roughness: 0.2, metalness: 1, rust: 0.28 }),
    plate: createSurfaceMaterial({ color: 0xc9c8c0, roughness: 0.55, rust: 0.3 }),
    chassis: createSurfaceMaterial({ color: 0x242220, roughness: 0.65, metalness: 0.55, rust: 0.6, side: THREE.DoubleSide }),
    exhaust: createSurfaceMaterial({ color: 0x5a5148, roughness: 0.55, metalness: 0.75, rust: 0.75 }),
    spring: createSurfaceMaterial({ color: 0x6d2618, roughness: 0.5, metalness: 0.6, rust: 0.55 }),
    engine: createSurfaceMaterial({ color: 0x4d4f50, roughness: 0.55, metalness: 0.7, rust: 0.45 }),
    fabric: createSurfaceMaterial({ color: 0x2b2825, roughness: 0.96, rust: 0, dust: 0.6, snow: false }),
    cabinPlastic: createSurfaceMaterial({ color: 0x18191b, roughness: 0.65, rust: 0, dust: 0.5, snow: false }),
    rim: createSurfaceMaterial({ color: 0xa9adb2, roughness: 0.34, metalness: 0.9, rust: 0.34, side: THREE.DoubleSide }),
    disc: createSurfaceMaterial({ color: 0x6b625a, roughness: 0.45, metalness: 0.8, rust: 0.7 }),
    concrete: createSurfaceMaterial({ color: 0x8b8882, roughness: 0.95, metalness: 0, rust: 0.12, flatShading: true }),
    tyre: createTireMaterial(),
    headLit: lamp(0xd9d2bd, 0xffdf9e, 1.35),
    headOff: lamp(0x9aa7ad, 0x000000, 0, 0.06, 0.85),
    headDead: lamp(0x25292b, 0x000000, 0, 0.4, 0.5),
    tailLit: lamp(0x8a0d0d, 0xff1608, 1.5, 0.18, 0.2),
    tailOff: lamp(0x5e0a0c, 0x180000, 1, 0.15, 0.35),
    amber: lamp(0xb86a10, 0x241000, 1, 0.15, 0.3),
  };
}

export type CarMaterials = ReturnType<typeof build>;

let cache: CarMaterials | null = null;

export function carMaterials(): CarMaterials {
  return (cache ??= build());
}

export function disposeCarMaterials(): void {
  if (cache) Object.values(cache).forEach((m) => m.dispose());
  cache = null;
}
