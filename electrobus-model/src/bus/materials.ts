import * as THREE from "three";

const phys = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);

export function createMaterials() {
  const paint = (color: number) =>
    phys({
      color,
      metalness: 0.8,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      side: THREE.DoubleSide,
    });

  const glass = (color: number, thickness = 0.01) =>
    phys({
      color,
      metalness: 0,
      roughness: 0.05,
      transmission: 0.9,
      ior: 1.52,
      thickness,
      transparent: true,
      side: THREE.DoubleSide,
      envMapIntensity: 1.3,
    });

  const emissive = (color: number, intensity: number) =>
    phys({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.3 });

  return {
    blue: paint(0x1590ff),
    blueDark: paint(0x0857a8),
    white: phys({ color: 0xdfe3e6, metalness: 0.2, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    black: phys({
      color: 0x07080a,
      metalness: 0.3,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      side: THREE.DoubleSide,
    }),
    matte: phys({ color: 0x14161a, metalness: 0.2, roughness: 0.75, side: THREE.DoubleSide }),
    chrome: phys({ color: 0xf2f4f7, metalness: 1, roughness: 0.06 }),
    alloy: phys({ color: 0xb9bec5, metalness: 0.95, roughness: 0.32, clearcoat: 0.4 }),
    steelDark: phys({ color: 0x3a3e45, metalness: 0.8, roughness: 0.45 }),
    rubber: phys({ color: 0x101011, metalness: 0.1, roughness: 0.9 }),
    sideGlass: glass(0x52626e),
    windscreen: glass(0xc4d6de),
    doorGlass: glass(0x8196a2),
    headlight: emissive(0xeef5ff, 4),
    drl: emissive(0xd8ecff, 3),
    amber: emissive(0xff8a00, 2.2),
    tail: emissive(0xff0500, 1.3),
    cabinLight: emissive(0xfff0d6, 1.4),
    lens: phys({ color: 0xffffff, transmission: 0.9, ior: 1.52, roughness: 0.05, transparent: true }),
    copper: phys({ color: 0xc8753a, metalness: 1, roughness: 0.3 }),
    orange: phys({ color: 0xd8481c, metalness: 0.3, roughness: 0.4 }),
    seat: phys({ color: 0x2b4a78, roughness: 0.85, sheen: 0.6, sheenColor: new THREE.Color(0x6f92c4) }),
    floor: phys({ color: 0x6b625a, roughness: 0.7 }),
    interior: phys({ color: 0x9aa1a8, roughness: 0.6, side: THREE.DoubleSide }),
    yellow: phys({ color: 0xf5c400, metalness: 0.3, roughness: 0.35, clearcoat: 1 }),
    skin: phys({ color: 0xc9957a, roughness: 0.6 }),
    shirt: phys({ color: 0xdfe9f5, roughness: 0.8 }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;
