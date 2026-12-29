import * as THREE from "three";

interface Body {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  spinAxis: THREE.Vector3;
  spin: number;
  gravity: number;
  life: number;
  /** align +Y with the velocity (arrows, javelins) */
  align: boolean;
  stuck: boolean;
}

interface Burst {
  points: THREE.Points;
  vel: Float32Array;
  life: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Projectiles, dropped items and thrown sand. */
export class Effects {
  readonly group = new THREE.Group();
  private bodies: Body[] = [];
  private bursts: Burst[] = [];
  private dropped: Body[] = [];

  launch(
    obj: THREE.Object3D,
    vel: THREE.Vector3,
    opts: { spin?: number; spinAxis?: THREE.Vector3; gravity?: number; align?: boolean; life?: number } = {},
  ) {
    this.group.add(obj);
    this.bodies.push({
      obj,
      vel,
      spin: opts.spin ?? 0,
      spinAxis: opts.spinAxis ?? new THREE.Vector3(1, 0, 0),
      gravity: opts.gravity ?? 9.81,
      align: opts.align ?? false,
      life: opts.life ?? 3.5,
      stuck: false,
    });
  }

  drop(obj: THREE.Object3D) {
    this.group.add(obj);
    this.dropped.push({
      obj,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.2, 0.2),
      spinAxis: new THREE.Vector3(1, 0, 0),
      spin: 0,
      gravity: 9.81,
      align: false,
      life: Infinity,
      stuck: false,
    });
  }

  clearDropped() {
    this.dropped.forEach((d) => this.group.remove(d.obj));
    this.dropped = [];
  }

  sand(origin: THREE.Vector3, forward: THREE.Vector3) {
    const n = 700;
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      origin.toArray(pos, i * 3);
      v.copy(forward)
        .multiplyScalar(1.4 + Math.random() * 2.2)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.3) * 1.0, (Math.random() - 0.5) * 1.2));
      v.toArray(vel, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: "#a98a55", size: 0.014, transparent: true }),
    );
    points.frustumCulled = false;
    this.group.add(points);
    this.bursts.push({ points, vel, life: 1.4 });
  }

  update(dt: number) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      b.life -= dt;
      if (!b.stuck) {
        b.vel.y -= b.gravity * dt;
        b.obj.position.addScaledVector(b.vel, dt);
        if (b.align) b.obj.quaternion.setFromUnitVectors(UP, b.vel.clone().normalize());
        else if (b.spin) b.obj.rotateOnWorldAxis(b.spinAxis, b.spin * dt);
        if (b.obj.position.y < 0.03) {
          b.obj.position.y = 0.03;
          b.stuck = true;
        }
      }
      if (b.life <= 0) {
        this.group.remove(b.obj);
        this.bodies.splice(i, 1);
      }
    }

    const box = new THREE.Box3();
    for (const d of this.dropped) {
      if (d.stuck) continue;
      d.vel.y -= d.gravity * dt;
      d.obj.position.addScaledVector(d.vel, dt);
      // topple flat while falling
      const axis = UP.clone().applyQuaternion(d.obj.quaternion);
      const flat = new THREE.Vector3(axis.x, 0, axis.z);
      if (flat.lengthSq() < 1e-4) flat.set(0, 0, 1);
      const target = new THREE.Quaternion().setFromUnitVectors(axis, flat.normalize()).multiply(d.obj.quaternion);
      d.obj.quaternion.slerp(target, Math.min(1, dt * 6));
      d.obj.updateMatrixWorld(true);
      box.setFromObject(d.obj);
      if (box.min.y <= 0.004) {
        d.obj.position.y -= box.min.y - 0.004;
        if (Math.abs(UP.clone().applyQuaternion(d.obj.quaternion).y) < 0.08) d.stuck = true;
        d.vel.set(0, 0, 0);
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dt;
      const attr = b.points.geometry.getAttribute("position") as THREE.BufferAttribute;
      const a = attr.array as Float32Array;
      for (let k = 0; k < a.length; k += 3) {
        if (a[k + 1] <= 0.008) continue;
        b.vel[k + 1] -= 6 * dt;
        b.vel[k] *= 1 - dt * 1.6;
        b.vel[k + 2] *= 1 - dt * 1.6;
        a[k] += b.vel[k] * dt;
        a[k + 1] = Math.max(0.006, a[k + 1] + b.vel[k + 1] * dt);
        a[k + 2] += b.vel[k + 2] * dt;
      }
      attr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = Math.min(1, b.life * 1.5);
      if (b.life <= 0) {
        this.group.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
        this.bursts.splice(i, 1);
      }
    }
  }
}
