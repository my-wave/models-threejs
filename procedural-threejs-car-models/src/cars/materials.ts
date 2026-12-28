import * as THREE from "three";
import type { PaintConfig } from "./types";

/** Per-car PBR material set. Paint and lamp materials are mutated at runtime. */
export function createMaterials(paint: PaintConfig) {
  const std = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);
  const lamp = (color: string, emissive: string, intensity: number) => {
    const m = std({ color, emissive, emissiveIntensity: intensity, roughness: 0.25, metalness: 0.1 });
    m.userData.intensity = intensity;
    return m;
  };

  const materials = {
    paint: std({ clearcoat: 1, clearcoatRoughness: 0.1, metalness: 0.8, roughness: 0.2 }),
    glass: std({
      color: "#9fb4bd", transmission: 0.9, ior: 1.52, thickness: 0.006, transparent: true,
      roughness: 0.05, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1.3,
    }),
    lens: std({
      color: "#dfe9f2", transparent: true, opacity: 0.16, roughness: 0.03, metalness: 0,
      clearcoat: 1, depthWrite: false, envMapIntensity: 1.6,
    }),
    rubber: std({ color: "#141416", roughness: 0.9, metalness: 0.1 }),
    chrome: std({ color: "#e9edf2", roughness: 0.08, metalness: 1 }),
    silver: std({ color: "#aeb4bd", roughness: 0.28, metalness: 0.95 }),
    gunmetal: std({ color: "#4a4e56", roughness: 0.35, metalness: 0.9 }),
    gloss: std({ color: "#07080a", roughness: 0.12, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 }),
    plastic: std({ color: "#17181b", roughness: 0.72, metalness: 0.1 }),
    carbon: std({ color: "#23252a", roughness: 0.38, metalness: 0.6, clearcoat: 1 }),
    interior: std({ color: "#1c1b1d", roughness: 0.85, metalness: 0 }),
    leather: std({ color: "#4a3b32", roughness: 0.65, metalness: 0 }),
    white: std({ color: "#eef0f2", roughness: 0.22, metalness: 0.2, clearcoat: 1 }),
    red: std({ color: "#c1121f", roughness: 0.3, metalness: 0.4, clearcoat: 1 }),
    blue: std({ color: "#0b4bb3", roughness: 0.25, metalness: 0.4, clearcoat: 1 }),
    steel: std({ color: "#8b8f96", roughness: 0.42, metalness: 0.9 }),
    reflector: std({ color: "#cfd6df", roughness: 0.18, metalness: 1 }),
    headLed: lamp("#ffffff", "#dcecff", 3.2),
    tailLed: lamp("#5c0007", "#ff0a1e", 2.2),
    tailDim: lamp("#5a0209", "#b00012", 0.55),
    amber: lamp("#a85400", "#ff8a00", 0.5),
  };
  applyPaint(materials.paint, paint);
  return materials;
}

export type Materials = ReturnType<typeof createMaterials>;
export type MaterialKey = keyof Materials;

export function applyPaint(material: THREE.MeshPhysicalMaterial, paint: PaintConfig) {
  material.color.set(paint.color);
  const metallic = paint.finish === "metallic";
  material.metalness = metallic ? 0.8 : 0.25;
  material.roughness = metallic ? 0.2 : 0.28;
}
