/** World-space effects spawned by animation events: projectiles, dropped weapons, sand and dust. */
import * as THREE from "three";

interface Body {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  align: boolean;
  stick: boolean;
  resting: boolean;
}

interface Cloud {
  points: THREE.Points;
  vel: Float32Array;
  life: number;
  max: number;
  gravity: number;
  drag: number;
}

export class TrollEffects {
  readonly group = new THREE.Group();
  private bodies: Body[] = [];
  private clouds: Cloud[] = [];
  private sprite = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();

  constructor() {
    this.group.name = "troll-effects";
  }

  launch(obj: THREE.Object3D, vel: THREE.Vector3, opts: { spin?: THREE.Vector3; align?: boolean; stick?: boolean; life?: number } = {}) {
    this.group.add(obj);
    const body: Body = {
      obj,
      vel: vel.clone(),
      spin: opts.spin ?? new THREE.Vector3(),
      life: opts.life ?? 3.5,
      align: !!opts.align,
      stick: !!opts.stick,
      resting: false,
    };
    this.bodies.push(body);
    return body;
  }

  burst(at: THREE.Vector3, dir: THREE.Vector3, opts: { count: number; color: string; speed: number; spread: number; size: number; life: number; gravity?: number }) {
    const pos = new Float32Array(opts.count * 3);
    const vel = new Float32Array(opts.count * 3);
    for (let i = 0; i < opts.count; i++) {
      const r = () => (Math.random() - 0.5) * 2;
      pos.set([at.x + r() * 0.08, at.y + r() * 0.05, at.z + r() * 0.08], i * 3);
      const v = dir.clone().multiplyScalar(opts.speed * (0.4 + Math.random() * 0.8));
      v.x += r() * opts.spread;
      v.y += r() * opts.spread * 0.5;
      v.z += r() * opts.spread;
      vel.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: opts.color, size: opts.size, map: this.sprite, transparent: true, depthWrite: false }),
    );
    points.frustumCulled = false;
    this.group.add(points);
    this.clouds.push({ points, vel, life: opts.life, max: opts.life, gravity: opts.gravity ?? 5, drag: 1.5 });
  }

  update(dt: number) {
    for (const b of this.bodies) {
      b.life -= dt;
      if (b.resting) continue;
      b.vel.y -= (b.align ? 4 : 9.8) * dt;
      b.obj.position.addScaledVector(b.vel, dt);
      if (b.align) b.obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.vel.clone().normalize());
      else if (b.spin.lengthSq() > 0) {
        const q = new THREE.Quaternion().setFromAxisAngle(b.spin.clone().normalize(), b.spin.length() * dt);
        b.obj.quaternion.premultiply(q);
      }
      if (b.obj.position.y < 0.12 && b.vel.y < 0) {
        b.obj.position.y = 0.12;
        if (b.stick || b.vel.length() < 1.6) b.resting = true;
        else {
          b.vel.y *= -0.3;
          b.vel.x *= 0.5;
          b.vel.z *= 0.5;
          b.spin.multiplyScalar(0.4);
        }
        if (!b.align) {
          // settle flat
          const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(b.obj.quaternion);
          const flat = axis.clone().setY(0).normalize();
          b.obj.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(axis, flat));
        }
      }
    }
    this.bodies = this.bodies.filter((b) => {
      if (b.life > 0) return true;
      this.group.remove(b.obj);
      return false;
    });

    this.clouds = this.clouds.filter((c) => {
      c.life -= dt;
      const attr = c.points.geometry.getAttribute("position") as THREE.BufferAttribute;
      const k = Math.exp(-c.drag * dt);
      for (let i = 0; i < attr.count; i++) {
        c.vel[i * 3] *= k;
        c.vel[i * 3 + 1] = c.vel[i * 3 + 1] * k - c.gravity * dt;
        c.vel[i * 3 + 2] *= k;
        const y = Math.max(0.02, attr.getY(i) + c.vel[i * 3 + 1] * dt);
        attr.setXYZ(i, attr.getX(i) + c.vel[i * 3] * dt, y, attr.getZ(i) + c.vel[i * 3 + 2] * dt);
      }
      attr.needsUpdate = true;
      (c.points.material as THREE.PointsMaterial).opacity = Math.max(0, Math.min(1, (c.life / c.max) * 1.6));
      if (c.life > 0) return true;
      this.group.remove(c.points);
      c.points.geometry.dispose();
      (c.points.material as THREE.Material).dispose();
      return false;
    });
  }

  dispose() {
    for (const c of this.clouds) {
      c.points.geometry.dispose();
      (c.points.material as THREE.Material).dispose();
    }
    this.sprite.dispose();
    this.group.clear();
  }
}
