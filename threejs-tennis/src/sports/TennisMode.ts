// src/sports/TennisMode.ts
import { Vector3 } from 'three';
import { makePose } from '../anim/Tween';
import type { BallSpec } from '../physics/PhysicsWorld';
import type { Racket } from '../rig/Racket';
import type { SportContext } from './SportMode';
import { StrikeSport, type StrikeConfig } from './StrikeSport';

export class TennisMode extends StrikeSport {
  readonly name = 'TENNIS';
  readonly hint = 'Toss & serve — hit the return to rally';
  readonly ballSpec: BallSpec = {
    kind: 'tennis', radius: 0.035, drag: 0.017, magnus: 0.0011,
    bounciness: 1, inertia: 0.55, spinDecay: 0.35, gravityScale: 1,
  };

  protected readonly config: StrikeConfig = {
    tossRise: 0.26,
    tossDelay: 0.2,
    windup: 0.27,
    forward: 0.14,
    follow: 0.22,
    recover: 0.45,
    minSpeed: 11,
    maxSpeed: 30,
    lift: 0.07,
    spin: 110,
    contact: new Vector3(0.05, 0.07, -0.92),
    contactAxis: new Vector3(-0.3, 0.72, -0.62),
    ready: makePose([0.37, -0.31, -0.66], [-0.06, 0.86, -0.5], [-0.62, 0.05, -0.78]),
    back: makePose([0.5, -0.24, -0.42], [0.66, 0.72, 0.2], [0.1, -0.1, -1]),
    through: makePose([-0.1, -0.2, -0.6], [-0.88, 0.42, -0.2], [-0.35, -0.55, -0.75]),
  };

  constructor(ctx: SportContext, protected readonly implement: Racket) {
    super(ctx);
  }
}
