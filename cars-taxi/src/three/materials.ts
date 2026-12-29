import * as THREE from "three";

const phys = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);

/** Metallic clearcoat car paint (spec: clearcoat 1, ccRough 0.1, metalness 0.8, roughness 0.2). */
export const carPaint = (p: THREE.MeshPhysicalMaterialParameters = {}) =>
  phys({ color: 0xffffff, metalness: 0.8, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, ...p });

export function createMaterials() {
  const m = {
    yellow: carPaint({ color: 0xffc600 }),
    red: carPaint({ color: 0xd9141e }),
    glossBlack: phys({ color: 0x07080a, metalness: 0.4, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
    blackPaint: carPaint({ color: 0x0b0c0e }),
    plastic: phys({ color: 0x111214, metalness: 0.05, roughness: 0.65 }),
    underbody: phys({ color: 0x050506, metalness: 0, roughness: 0.95, side: THREE.DoubleSide }),
    chrome: phys({ color: 0xf2f4f8, metalness: 1, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide }),
    silver: phys({ color: 0xc4c8cf, metalness: 0.95, roughness: 0.28, clearcoat: 0.6 }),
    darkAlloy: phys({ color: 0x23262b, metalness: 0.8, roughness: 0.35, clearcoat: 0.5 }),
    steel: phys({ color: 0x6d7178, metalness: 0.9, roughness: 0.45 }),
    rubber: phys({ color: 0x0d0d0e, roughness: 0.9, metalness: 0.1 }),
    tread: phys({ color: 0x020202, roughness: 0.95, metalness: 0.1 }),
    glass: phys({
      color: 0x9fb6bd, metalness: 0, roughness: 0.05, transmission: 0.9, ior: 1.52, thickness: 0.006,
      transparent: true, envMapIntensity: 1.3, side: THREE.DoubleSide, depthWrite: false,
    }),
    lensClear: phys({
      color: 0xffffff, metalness: 0, roughness: 0.05, transmission: 0.9, ior: 1.52, thickness: 0.01,
      transparent: true, clearcoat: 1, opacity: 0.55,
    }),
    interior: phys({ color: 0x17181b, roughness: 0.85, side: THREE.DoubleSide }),
    seat: phys({ color: 0x24262b, roughness: 0.75, sheen: 0.5 }),
    skin: phys({ color: 0x9a6a50, roughness: 0.8 }),
    // LED / lamp materials: intensity is driven by the light toggles
    headlamp: phys({ color: 0xdfe8ff, emissive: 0xfff1d6, emissiveIntensity: 3.2, roughness: 0.2 }),
    drl: phys({ color: 0xffffff, emissive: 0xdce9ff, emissiveIntensity: 3.5, roughness: 0.3 }),
    tail: phys({ color: 0x5a0006, emissive: 0xff0a14, emissiveIntensity: 1.6, roughness: 0.15, clearcoat: 1 }),
    tailLed: phys({ color: 0xff3040, emissive: 0xff1a24, emissiveIntensity: 4, roughness: 0.2 }),
    amber: phys({ color: 0x9a4a00, emissive: 0xff8a00, emissiveIntensity: 0.25, roughness: 0.2, clearcoat: 1 }),
    fog: phys({ color: 0xcfd6e0, emissive: 0xfff3da, emissiveIntensity: 0.8, roughness: 0.15, metalness: 0.3 }),
  };
  return m;
}
export type Mats = ReturnType<typeof createMaterials>;
