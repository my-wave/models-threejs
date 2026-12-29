import * as THREE from "three";
import { createMaterials, type Materials } from "./materials";
import { FRONT_AXLE, HW, REAR_AXLE, SPEC, type Variant } from "./spec";
import { createDoors, createGrille, createSides, type DoorLeaf } from "./body";
import { createFront, createMirrors, createRear } from "./ends";
import { createCharger, createPantograph, createRoof, type Pantograph } from "./roof";
import { createInterior } from "./interior";
import { createWheel, type Wheel } from "./wheels";

export interface BusState {
  doors: boolean;
  lights: boolean;
  pantograph: boolean;
  drive: boolean;
}

const SPEED = 5.5; // m/s

export class Bus {
  readonly group = new THREE.Group();
  readonly materials: Materials = createMaterials();
  private wheels: (Wheel & { front: boolean })[] = [];
  private leaves: DoorLeaf[] = [];
  private panto: Pantograph;
  private charger: THREE.Group;
  private variantGroup: THREE.Group | null = null;
  private doorT = 0;
  private pantoT = 0;
  private lightT = 1;
  speed = 0;
  private base: Map<THREE.MeshPhysicalMaterial, number> = new Map();

  constructor(variant: Variant) {
    const m = this.materials;
    const doors = createDoors(m);
    this.leaves = doors.leaves;
    this.panto = createPantograph(m);
    this.charger = createCharger(m);
    this.charger.visible = false;
    this.group.add(doors.group, createMirrors(m), createRoof(m), createInterior(m), createGrille(m));
    this.group.add(this.panto.group, this.charger);

    for (const [x, kind] of [
      [FRONT_AXLE, "front"],
      [REAR_AXLE, "rear"],
    ] as const) {
      for (const s of [1, -1] as const) {
        const w = createWheel(m, s, kind);
        w.steer.position.set(x, SPEC.tyreRadius, s * (HW - SPEC.tyreWidth / 2 - 0.035));
        this.group.add(w.steer);
        this.wheels.push({ ...w, front: kind === "front" });
      }
    }
    for (const mat of [m.headlight, m.drl, m.amber, m.tail]) this.base.set(mat, mat.emissiveIntensity);
    this.setVariant(variant);
  }

  setVariant(v: Variant) {
    if (this.variantGroup) {
      this.group.remove(this.variantGroup);
      disposeTree(this.variantGroup, new Set(Object.values(this.materials)));
    }
    const g = new THREE.Group();
    g.add(createSides(this.materials, v), createFront(this.materials, v), createRear(this.materials, v));
    this.variantGroup = g;
    this.group.add(g);
  }

  update(dt: number, time: number, st: BusState) {
    const ease = (cur: number, target: number, rate: number) =>
      cur + Math.sign(target - cur) * Math.min(Math.abs(target - cur), dt * rate);

    // Doors and pantograph are interlocked with driving.
    this.speed = THREE.MathUtils.damp(this.speed, st.drive && this.doorT === 0 && this.pantoT === 0 ? SPEED : 0, 1.4, dt);
    if (this.speed < 0.02) this.speed = 0;
    const stopped = this.speed < 0.25;

    this.doorT = ease(this.doorT, st.doors && !st.drive && stopped ? 1 : 0, 0.8);
    const out = THREE.MathUtils.smoothstep(Math.min(this.doorT * 2.5, 1), 0, 1);
    const slide = THREE.MathUtils.smoothstep(Math.max(0, (this.doorT - 0.25) / 0.75), 0, 1);
    for (const l of this.leaves) {
      l.obj.position.z = HW - 0.022 + out * 0.09;
      l.obj.position.x = l.closedX + l.dir * slide * 0.56;
    }

    this.pantoT = ease(this.pantoT, st.pantograph && !st.drive && stopped ? 1 : 0, 0.5);
    this.panto.set(THREE.MathUtils.smoothstep(this.pantoT, 0, 1));
    this.charger.visible = this.pantoT > 0;

    for (const w of this.wheels) {
      w.spin.rotation.z -= (this.speed * dt) / SPEC.tyreRadius;
      if (w.front) w.steer.rotation.y = Math.sin(time * 0.6) * 0.035 * (this.speed / SPEED);
    }

    this.lightT = ease(this.lightT, st.lights ? 1 : 0, 4);
    const blink = this.doorT > 0 && Math.sin(time * 9) < 0 ? 0.15 : 1;
    for (const [mat, v] of this.base) {
      const isAmber = mat === this.materials.amber;
      mat.emissiveIntensity = v * (0.03 + 0.97 * this.lightT) * (isAmber ? blink : 1);
    }
  }

  dispose() {
    disposeTree(this.group);
    Object.values(this.materials).forEach((m) => m.dispose());
  }
}

export function disposeTree(root: THREE.Object3D, keep?: Set<THREE.Material>) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (keep?.has(mat)) continue;
      const p = mat as THREE.MeshPhysicalMaterial;
      p.map?.dispose();
      p.emissiveMap?.dispose();
      mat.dispose();
    }
  });
}
