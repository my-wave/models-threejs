// src/sports/BaseballMode.ts — same flow as tennis, everything quicker
import { Vector3 } from 'three';
import { makePose } from '../anim/Tween';
import type { BallSpec } from '../physics/PhysicsWorld';
import type { Bat } from '../rig/Bat';
import type { SportContext } from './SportMode';
import { StrikeSport, type StrikeConfig } from './StrikeSport';

export class BaseballMode extends StrikeSport {
  readonly name = 'BASEBALL';
  readonly hint = 'Quick toss, fast swing — line drives off the wall';
  readonly ballSpec: BallSpec = {
    kind: 'baseball', radius: 0.037, drag: 0.006, magnus: 0.0009,
    bounciness: 1.06, inertia: 0.4, spinDecay: 0.25, gravityScale: 1,
  };

  protected readonly config: StrikeConfig = {
    tossRise: 0.14,
    tossDelay: 0.12,
    windup: 0.18,
    forward: 0.09,
    follow: 0.14,
    recover: 0.34,
    minSpeed: 19,
    maxSpeed: 46,
    lift: 0.055,
    spin: 170,
    contact: new Vector3(0.02, 0.02, -0.9),
    contactAxis: new Vector3(-0.62, 0.3, -0.72),
    ready: makePose([0.37, -0.27, -0.66], [0.12, 0.9, -0.4], [-0.75, 0, -0.66]),
    back: makePose([0.44, -0.14, -0.46], [0.75, 0.62, 0.24], [0, -0.2, -1]),
    through: makePose([-0.14, -0.14, -0.55], [-0.92, 0.32, 0.22], [0.1, -0.3, -0.95]),
  };

  constructor(ctx: SportContext, protected readonly implement: Bat) {
    super(ctx);
  }
}
