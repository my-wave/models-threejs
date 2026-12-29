import type * as THREE from "three";

export type HitPart = "head" | "chest" | "abdomen" | "arm_left" | "arm_right" | "leg_left" | "leg_right";

export const GOBLIN_CLIPS: string[];
export const HIT_PARTS: HitPart[];

export class GoblinCharacter {
  root: THREE.Group;
  mesh: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  clips: Record<string, THREE.AnimationClip>;
  currentAction: THREE.AnimationAction | null;
  currentName: string | null;
  locomotion: "idle" | "walk";
  autoRecover: boolean;
  walkSpeed: number;
  onStateChange: ((name: string) => void) | null;
  play(name: string, crossfadeDuration?: number, loop?: boolean): boolean;
  playHitReaction(bodyPart: HitPart): boolean;
  update(delta: number): void;
  dispose(): void;
}
