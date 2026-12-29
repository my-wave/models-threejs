// src/rig/Implement.ts — shared contract for things held in the right hand
import type { Group } from 'three';

export interface Implement {
  readonly object: Group;
  /** Distance from grip centre to the ideal contact point along +Y. */
  readonly sweetSpot: number;
  onImpact(strength: number): void;
  update(dt: number): void;
}
