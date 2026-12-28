import * as THREE from "three";
import { CarBuilder } from "./CarBuilder";
import { CAR_CONFIGS, getConfig } from "./configs";
import { applyPaint, createMaterials } from "./materials";
import { getPaint } from "./paints";
import { buildDetails } from "./parts/details";
import { buildGreenhouse } from "./parts/greenhouse";
import { buildArches, buildShell } from "./parts/shell";
import { buildWheels, type createWheelFactory } from "./parts/wheels";
import { focus, minigp, rio } from "./styling/hatches";
import { camry, octavia, solaris } from "./styling/sedans";
import { lc200, sportage, wrangler, x5 } from "./styling/suvs";
import type { CarConfig, CarId, CarInstance, PaintConfig } from "./types";

type Styler = (builder: CarBuilder, makeWheel: ReturnType<typeof createWheelFactory>) => void;

export interface CreateOptions {
  paint?: PaintConfig | string;
  lights?: boolean;
}

/**
 * Procedural vehicle factory. Call `create` with a car id or a custom CarConfig.
 * Units are metres, +X is forward, the tyres rest on y = 0.
 */
export class CarFactory {
  private readonly stylers = new Map<CarId, Styler>([
    ["camry", camry], ["octavia", octavia], ["lc200", lc200], ["x5", x5], ["wrangler", wrangler],
    ["minigp", minigp], ["solaris", solaris], ["rio", rio], ["sportage", sportage], ["focus", focus],
  ]);

  get catalogue(): readonly CarConfig[] {
    return CAR_CONFIGS;
  }

  /** Override or add model-specific styling. */
  register(id: CarId, styler: Styler) {
    this.stylers.set(id, styler);
  }

  create(car: CarId | CarConfig, options: CreateOptions = {}): CarInstance {
    const config = typeof car === "string" ? getConfig(car) : car;
    const requested = options.paint ?? config.defaultPaint;
    const materials = createMaterials(typeof requested === "string" ? getPaint(requested) : requested);
    const builder = new CarBuilder(config, materials);

    buildShell(builder);
    buildArches(builder);
    buildGreenhouse(builder);
    const makeWheel = buildWheels(builder);
    buildDetails(builder);
    this.stylers.get(config.id)?.(builder, makeWheel);

    const group = builder.group;
    group.name = config.id;

    const instance: CarInstance = {
      group,
      config,
      setPaint: (paint) => applyPaint(materials.paint, paint),
      setLights: (on) => {
        for (const m of [materials.headLed, materials.tailLed, materials.tailDim, materials.amber]) {
          m.emissiveIntensity = on ? (m.userData.intensity as number) : 0.04;
        }
      },
      dispose: () => {
        const geometries = new Set<THREE.BufferGeometry>();
        const mats = new Set<THREE.Material>(Object.values(materials));
        group.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          geometries.add(o.geometry);
          for (const m of [o.material].flat()) mats.add(m);
        });
        geometries.forEach((g) => g.dispose());
        mats.forEach((m) => {
          (m as THREE.MeshPhysicalMaterial).map?.dispose();
          m.dispose();
        });
        group.removeFromParent();
      },
    };
    instance.setLights(options.lights ?? true);
    return instance;
  }
}
