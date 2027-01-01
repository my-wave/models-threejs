/** Collider wireframes, drawn from the same box data the physics uses. */
import * as THREE from "three";
import { CONFIG } from "./config";
import { boxTransform, RIFLE_BOXES, type Group } from "./physics/colliders";
import type { StaticBox } from "./physics/casings";

export class ColliderView {
  /** add to the rifle-space node */
  rifle = new THREE.Group();
  /** add to the scene */
  world = new THREE.Group();
  private moving: { line: THREE.LineSegments; group: Group; index: number }[] = [];
  private casingGeo: THREE.BufferGeometry;
  private casingMat = new THREE.LineBasicMaterial({ color: 0xffd23a, depthTest: false });

  constructor(statics: StaticBox[]) {
    const line = (h: [number, number, number], color: number) => {
      const l = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2)),
        new THREE.LineBasicMaterial({ color, depthTest: false }),
      );
      l.frustumCulled = false;
      return l;
    };
    const colors: Record<Group, number> = { body: 0x35ff8a, block: 0xff6ad5, lever: 0x52c8ff };
    for (const group of Object.keys(RIFLE_BOXES) as Group[]) {
      RIFLE_BOXES[group].forEach((b, index) => {
        const l = line(b.h, colors[group]);
        const t = boxTransform(group, b, 0);
        l.position.copy(t.pos);
        l.quaternion.copy(t.quat);
        this.rifle.add(l);
        if (group !== "body") this.moving.push({ line: l, group, index });
      });
    }
    for (const s of statics) {
      const l = line(s.h, 0x2f9e62);
      l.position.set(...s.c);
      this.world.add(l);
    }
    const c = CONFIG.casing;
    this.casingGeo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(c.radius, c.radius, c.halfLength * 2, 10).rotateZ(-Math.PI / 2), 30);
    this.set(false);
  }

  /** outline for a newly spawned casing mesh */
  casing() {
    const l = new THREE.LineSegments(this.casingGeo, this.casingMat);
    l.name = "collider";
    return l;
  }

  set(visible: boolean) {
    this.rifle.visible = this.world.visible = visible;
  }

  update(lever: number) {
    for (const m of this.moving) {
      const t = boxTransform(m.group, RIFLE_BOXES[m.group][m.index], lever);
      m.line.position.copy(t.pos);
      m.line.quaternion.copy(t.quat);
    }
  }
}
