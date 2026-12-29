// src/anim/Tween.ts — minimal keyframe engine
import { Vector3 } from 'three';

export type Ease = (t: number) => number;

export const Easing = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
};

/** p = position, a = primary axis (handle / fingers), n = facing normal (strings / palm). Camera space. */
export interface Pose {
  p: Vector3;
  a: Vector3;
  n: Vector3;
}

export const makePose = (p = [0, 0, 0], a = [0, 1, 0], n = [0, 0, 1]): Pose => ({
  p: new Vector3(...(p as [number, number, number])),
  a: new Vector3(...(a as [number, number, number])).normalize(),
  n: new Vector3(...(n as [number, number, number])).normalize(),
});

export function copyPose(out: Pose, src: Pose): Pose {
  out.p.copy(src.p);
  out.a.copy(src.a);
  out.n.copy(src.n);
  return out;
}

export function lerpPose(out: Pose, from: Pose, to: Pose, k: number): Pose {
  out.p.lerpVectors(from.p, to.p, k);
  out.a.lerpVectors(from.a, to.a, k).normalize();
  out.n.lerpVectors(from.n, to.n, k).normalize();
  return out;
}

export interface Key {
  t: number;
  /** A function is re-evaluated every frame, so a key can track a moving target. */
  pose: Pose | (() => Pose);
  ease?: Ease;
}

export interface ClipEvent {
  t: number;
  fn: () => void;
}

export class Clip {
  readonly duration: number;
  constructor(readonly keys: Key[], readonly events: ClipEvent[] = []) {
    this.duration = keys[keys.length - 1].t;
  }

  sample(time: number, out: Pose): Pose {
    const keys = this.keys;
    let i = 1;
    while (i < keys.length - 1 && time > keys[i].t) i++;
    const a = keys[i - 1];
    const b = keys[i];
    const k = Math.min(1, Math.max(0, (time - a.t) / Math.max(1e-6, b.t - a.t)));
    const from = typeof a.pose === 'function' ? a.pose() : a.pose;
    const to = typeof b.pose === 'function' ? b.pose() : b.pose;
    return lerpPose(out, from, to, (b.ease ?? Easing.inOutQuad)(k));
  }
}

export class Animator {
  readonly pose = makePose();
  readonly rest = makePose();
  private clip: Clip | null = null;
  private time = 0;
  private fired = new Set<ClipEvent>();

  get playing(): boolean {
    return this.clip !== null;
  }

  setRest(pose: Pose): void {
    copyPose(this.rest, pose);
    this.stop();
  }

  play(clip: Clip, offset = 0): void {
    this.clip = clip;
    this.time = offset;
    this.fired.clear();
  }

  stop(): void {
    this.clip = null;
    copyPose(this.pose, this.rest);
  }

  /** Re-synchronise with an external clock (physics contact). */
  seek(time: number): void {
    if (this.clip) this.time = time;
  }

  update(dt: number): Pose {
    const clip = this.clip;
    if (!clip) return copyPose(this.pose, this.rest);
    this.time += dt;
    clip.sample(this.time, this.pose);
    for (const ev of clip.events) {
      if (this.time >= ev.t && !this.fired.has(ev)) {
        this.fired.add(ev);
        ev.fn();
      }
    }
    if (this.clip === clip && this.time >= clip.duration) this.clip = null;
    return this.pose;
  }
}
