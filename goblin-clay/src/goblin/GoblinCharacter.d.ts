import * as THREE from 'three';

export const CLIP_NAMES: string[];
export const HIT_PARTS: string[];

export class GoblinCharacter {
  constructor(options?: { autoRecover?: boolean });
  root: THREE.Group;
  mesh: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  clips: Record<string, THREE.AnimationClip>;
  bones: Record<string, THREE.Bone>;
  currentAction: THREE.AnimationAction | null;
  currentName: string | null;
  autoRecover: boolean;
  onStateChange: ((name: string) => void) | null;
  readonly isDown: boolean;
  play(name: string, crossfadeDuration?: number, loop?: boolean): THREE.AnimationAction | null;
  playHitReaction(bodyPart: string): boolean;
  update(delta: number): void;
  dispose(): void;
}
export default GoblinCharacter;
