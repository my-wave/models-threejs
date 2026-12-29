// src/physics/PhysicsWorld.ts
import { Vector3 } from 'three';

export const FIXED_DT = 1 / 120;

export interface BallSpec {
  kind: 'tennis' | 'basketball' | 'baseball';
  radius: number;
  drag: number; // k in a = -k|v|v
  magnus: number; // k in a = k(ω × v)
  bounciness: number; // multiplies surface restitution
  inertia: number; // I = inertia · m r²
  spinDecay: number; // 1/s
  gravityScale: number;
}

export interface BallState {
  pos: Vector3;
  vel: Vector3;
  spin: Vector3;
}

export interface Surface {
  name: 'floor' | 'front' | 'back' | 'left' | 'right' | 'ceiling';
  normal: Vector3;
  offset: number; // plane: dot(normal, x) = offset
  restitution: number;
  friction: number;
}

export interface Impact {
  surface: Surface;
  point: Vector3;
  speed: number;
}

export const ROOM = { halfWidth: 7, front: -12, back: 5, height: 7 };

const surface = (name: Surface['name'], n: [number, number, number], offset: number, restitution: number, friction: number): Surface =>
  ({ name, normal: new Vector3(...n), offset, restitution, friction });

export class PhysicsWorld {
  time = 0;
  readonly surfaces: Surface[] = [
    surface('floor', [0, 1, 0], 0, 0.76, 0.45),
    surface('front', [0, 0, 1], ROOM.front, 0.84, 0.25),
    surface('back', [0, 0, -1], -ROOM.back, 0.68, 0.3),
    surface('left', [1, 0, 0], -ROOM.halfWidth, 0.78, 0.3),
    surface('right', [-1, 0, 0], -ROOM.halfWidth, 0.78, 0.3),
    surface('ceiling', [0, -1, 0], -ROOM.height, 0.65, 0.3),
  ];

  private readonly accel = new Vector3();
  private readonly tmp = new Vector3();
  private readonly tangent = new Vector3();

  /** One fixed step of semi-implicit Euler, subdivided so the ball never travels more than half a radius. */
  step(s: BallState, spec: BallSpec, dt: number, onImpact?: (i: Impact) => void): void {
    const n = Math.min(32, Math.max(1, Math.ceil((s.vel.length() * dt) / (spec.radius * 0.5))));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.accel.set(0, -9.81 * spec.gravityScale, 0);
      this.accel.addScaledVector(s.vel, -spec.drag * s.vel.length());
      this.accel.addScaledVector(this.tmp.crossVectors(s.spin, s.vel), spec.magnus);
      s.vel.addScaledVector(this.accel, h);
      s.pos.addScaledVector(s.vel, h);
      this.collide(s, spec, h, onImpact);
    }
    s.spin.multiplyScalar(Math.exp(-spec.spinDecay * dt));
  }

  private collide(s: BallState, spec: BallSpec, h: number, onImpact?: (i: Impact) => void): void {
    const r = spec.radius;
    for (const surf of this.surfaces) {
      const nrm = surf.normal;
      const dist = nrm.dot(s.pos) - surf.offset - r;
      if (dist >= 0) continue;
      s.pos.addScaledVector(nrm, -dist);
      const vn = s.vel.dot(nrm);
      if (vn >= 0) continue;

      const resting = -vn < 0.45;
      const e = resting ? 0 : Math.min(0.92, surf.restitution * spec.bounciness);
      const dvn = -(1 + e) * vn;
      s.vel.addScaledVector(nrm, dvn);

      // Coulomb friction on the slip velocity at the contact point couples spin and motion.
      const slip = this.tangent.copy(s.vel).addScaledVector(nrm, -s.vel.dot(nrm));
      slip.add(this.tmp.crossVectors(s.spin, nrm).multiplyScalar(-r));
      const slipSpeed = slip.length();
      if (slipSpeed > 1e-5) {
        slip.divideScalar(slipSpeed);
        const j = Math.min((slipSpeed * spec.inertia) / (1 + spec.inertia), surf.friction * dvn);
        s.vel.addScaledVector(slip, -j);
        s.spin.addScaledVector(this.tmp.crossVectors(nrm, slip), j / (spec.inertia * r));
      }

      if (resting) {
        const damp = Math.exp(-0.9 * h);
        s.vel.multiplyScalar(damp);
        s.spin.multiplyScalar(damp);
      } else {
        onImpact?.({ surface: surf, point: s.pos.clone().addScaledVector(nrm, -r), speed: -vn });
      }
    }
  }

  clone(s: BallState): BallState {
    return { pos: s.pos.clone(), vel: s.vel.clone(), spin: s.spin.clone() };
  }

  /** Runs the exact same integrator forward; return true from `visit` to stop. */
  predict(start: BallState, spec: BallSpec, maxTime: number, visit: (s: BallState, t: number, hit: Impact | null) => boolean | void): void {
    const s = this.clone(start);
    let hit: Impact | null = null;
    const record = (i: Impact) => (hit ??= i);
    for (let t = FIXED_DT; t <= maxTime; t += FIXED_DT) {
      hit = null;
      this.step(s, spec, FIXED_DT, record);
      if (visit(s, t, hit)) return;
    }
  }
}
