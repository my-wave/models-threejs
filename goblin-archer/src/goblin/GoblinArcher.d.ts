import * as THREE from 'three';

export type WeaponName = 'bow' | 'dagger' | 'unarmed';
export type BodyPart = 'head' | 'chest' | 'abdomen' | 'arm_left' | 'arm_right' | 'leg_left' | 'leg_right';
export const CLIP_NAMES: string[];

export class GoblinArcher {
  root: THREE.Group;
  mesh: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  currentAction: THREE.AnimationAction | null;
  currentName: string;
  currentWeapon: WeaponName;
  state: 'alive' | 'down' | 'dead';
  readonly busy: boolean;
  joints: Record<string, any>;
  sockets: Record<string, THREE.Group>;
  bow: THREE.Group;
  dagger: THREE.Group;
  onArrowRelease: ((position: THREE.Vector3, direction: THREE.Vector3) => void) | null;
  onStateChange: (() => void) | null;
  constructor();
  play(name: string, crossfadeDuration?: number, loop?: boolean): THREE.AnimationAction | null;
  attack(): THREE.AnimationAction | null;
  walk(): void;
  idle(): void;
  parry(): void;
  equipWeapon(name: WeaponName): void;
  dropWeapon(): void;
  playHitReaction(bodyPart: BodyPart | string): THREE.AnimationAction | null;
  knockback(): void;
  getUp(): void;
  die(): void;
  reset(): void;
  createArrow(): THREE.Group;
  update(delta: number): void;
  dispose(): void;
}
export default GoblinArcher;
