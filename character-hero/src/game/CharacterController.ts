import * as THREE from "three";
import { AnimationBuilder, DIRECTIONS, HEADING, type ClipInfo, type Direction, type Loadout } from "./AnimationBuilder";
import { CharacterRig } from "./CharacterRig";
import { HIT_REGIONS, type HitRegion } from "./CharacterShaders";
import { Effects } from "./Effects";
import { WeaponFactory, itemInfo, type ItemId } from "./WeaponFactory";

export type Locomotion = "idle" | "walk" | "run";

export interface ControllerState {
  clip: string;
  locomotion: Locomotion;
  right: ItemId | null;
  left: ItemId | null;
  cloak: boolean;
  fallen: boolean;
  heading: Direction;
  mirrored: boolean;
  hasDropped: boolean;
  time: number;
  duration: number;
}

const REACTION: Record<string, HitRegion> = {
  head: "Head",
  left_arm: "LeftArm",
  right_arm: "RightArm",
  chest: "Torso",
  abdomen: "Torso",
  left_leg: "LeftLeg",
  right_leg: "RightLeg",
};

const UP = new THREE.Vector3(0, 1, 0);

export class CharacterController {
  readonly rig = new CharacterRig();
  readonly weapons = new WeaponFactory();
  readonly animations = new AnimationBuilder();
  readonly effects = new Effects();
  readonly mixer: THREE.AnimationMixer;

  private load: Loadout = { right: null, left: "sword_long" };
  private cloakOn = true;
  private locomotion: Locomotion = "idle";
  private action!: THREE.AnimationAction;
  private clipName = "idle";
  private fallen = false;
  private heading = 0;
  private lastTime = 0;
  private finished = false;
  private held: { right: THREE.Group | null; left: THREE.Group | null } = { right: null, left: null };
  private drawing = false;
  private handArrow: THREE.Group | null = null;
  private hasDropped = false;
  private hitHold = 0;
  private cloakSwing = { x: 0, vx: 0, z: 0, vz: 0 };
  private prevHips = new THREE.Vector3();
  private turnSpeed = 0;
  private listeners = new Set<(s: ControllerState) => void>();
  groundSpeed = 0;

  constructor() {
    this.mixer = new THREE.AnimationMixer(this.rig.group);
    this.mixer.addEventListener("finished", (e) => {
      // handled after mixer.update returns: actions must not be restarted mid-iteration
      if (e.action === this.action) this.finished = true;
    });
    this.refreshWeapons();
    this.start("idle", 0);
  }

  /* -------------------------------- public API ------------------------------- */
  subscribe(fn: (s: ControllerState) => void) {
    this.listeners.add(fn);
    fn(this.state);
    return () => void this.listeners.delete(fn);
  }

  get state(): ControllerState {
    const h = DIRECTIONS.reduce((best, d) =>
      Math.abs(angleDiff(HEADING[d], this.heading)) < Math.abs(angleDiff(HEADING[best], this.heading)) ? d : best,
    );
    return {
      clip: this.clipName,
      locomotion: this.locomotion,
      right: this.load.right,
      left: this.load.left,
      cloak: this.cloakOn,
      fallen: this.fallen,
      heading: h,
      mirrored: !!this.info?.mirrored,
      hasDropped: this.hasDropped,
      time: this.action?.time ?? 0,
      duration: this.action?.getClip().duration ?? 0,
    };
  }

  private get info(): ClipInfo | undefined {
    return this.action?.getClip().userData as unknown as ClipInfo | undefined;
  }

  setEquipment(slot: "cloak", value: boolean): void;
  setEquipment(slot: "right" | "left", value: ItemId | null): void;
  setEquipment(slot: "cloak" | "right" | "left", value: boolean | ItemId | null) {
    if (slot === "cloak") {
      this.cloakOn = !!value;
      this.rig.cloak.visible = this.cloakOn;
      this.emit();
      return;
    }
    this.equip(slot, value as ItemId | null);
    this.hasDropped = false;
    this.effects.clearDropped();
    this.refreshWeapons();
    if (!this.fallen) this.start(this.locomotion, 0.22);
    else this.emit();
  }

  setWind(v: number) {
    this.rig.uniforms.uWind.value = v;
  }

  triggerHit(region: HitRegion, injure = true) {
    const i = HIT_REGIONS.indexOf(region);
    const mask = this.rig.uniforms.uHitRegion.value;
    mask.fill(0);
    mask[i] = 1;
    this.rig.uniforms.uHitIntensity.value = 1;
    this.hitHold = 0.08;
    if (injure) {
      const inj = this.rig.uniforms.uInjury.value;
      inj[i] = Math.min(1, inj[i] + 0.34);
    }
  }

  heal() {
    this.rig.uniforms.uInjury.value.fill(0);
    this.rig.uniforms.uHitIntensity.value = 0;
  }

  /** Return to the pose and kit of the reference figure. */
  reset() {
    this.load = { right: null, left: "sword_long" };
    this.fallen = false;
    this.locomotion = "idle";
    this.heading = 0;
    this.rig.group.rotation.y = 0;
    this.heal();
    this.setEquipment("cloak", true);
    this.effects.clearDropped();
    this.hasDropped = false;
    this.refreshWeapons();
    this.start("idle", 0);
  }

  /** Play any named clip. Returns false if it is not possible in the current state. */
  play(name: string): boolean {
    if (this.fallen && name !== "arise") return false;
    if (name === "arise" && !this.fallen) {
      // knock down first so that there is something to get up from
      this.play("knockback_fall");
      return true;
    }
    if (name === "idle" || name === "walk" || name === "run") {
      this.locomotion = name;
      this.start(name, 0.28);
      return true;
    }
    if (name.startsWith("turn_")) {
      this.turnTo(name.slice(5) as Direction);
      return true;
    }
    this.prepare(name);

    const react = name.startsWith("hit_react_") ? REACTION[name.slice(10)] : null;
    if (react) this.triggerHit(react);
    if (name === "knockback_fall") {
      this.fallen = true;
      this.triggerHit("Torso");
    }
    this.start(name, name === "arise" ? 0.05 : 0.16);
    return true;
  }

  turnTo(dir: Direction) {
    if (this.fallen) return;
    const delta = angleDiff(HEADING[dir], this.heading);
    this.start(`turn_${dir}`, 0.12, delta);
  }

  /* --------------------------------- internals ------------------------------- */
  /** Make sure the hands hold whatever the requested action needs. */
  private prepare(name: string) {
    const before = `${this.load.right}|${this.load.left}`;
    const r = this.load.right ? itemInfo(this.load.right) : null;
    const l = this.load.left ? itemInfo(this.load.left) : null;
    const melee = (c?: string) => c === "onehand" || c === "twohand" || c === "polearm" || c === "javelin" || c === "sling";

    if (name === "shoot_bow" || name === "reload_bow" || name === "parry_bow") {
      if (this.load.left !== "bow_short") this.equip("left", "bow_short");
    } else if (name.endsWith("_crossbow")) {
      if (this.load.right !== "crossbow") this.equip("right", "crossbow");
    } else if (name === "shield_bash" || name === "parry_shield") {
      if (this.load.left !== "shield_heater") {
        this.equip("left", "shield_heater");
        if (!this.load.right) this.equip("right", "sword_long");
      }
    } else if (name === "throw_axe") {
      if (!["axe_hand", "hatchet", "dagger", "dart", "axe_battle", "eating_knife"].includes(this.load.right ?? ""))
        this.equip("right", "axe_hand");
    } else if (name === "throw_javelin") {
      if (this.load.right !== "javelin" && this.load.right !== "shortspear") this.equip("right", "javelin");
    } else if (name === "hit_left_weapon") {
      if (!l || !melee(l.cls)) this.equip("left", "dagger");
    } else if (name === "hit_right_weapon") {
      if (!r || !melee(r.cls)) this.equip("right", "sword_long");
    } else if (name === "drop_right") {
      if (!r) this.equip("right", "mace");
    } else if (name === "drop_left") {
      if (!l) this.equip("left", "dagger");
    } else if (/^(attack_|hit_shield|disarm|impale|parry_left|parry_right)/.test(name)) {
      const armed = (r && melee(r.cls)) || (l && melee(l.cls) && (!r || r.cls === "shield"));
      if (!armed) this.equip("right", "sword_long");
    }
    if (before !== `${this.load.right}|${this.load.left}`) this.refreshWeapons();
  }

  private equip(slot: "right" | "left", id: ItemId | null) {
    const other = slot === "right" ? "left" : "right";
    this.load[slot] = id;
    if (!id) return;
    const info = itemInfo(id);
    if (info.hand !== "either" && info.hand !== slot) {
      this.load[slot] = null;
      this.equip(info.hand, id);
      return;
    }
    const otherInfo = this.load[other] ? itemInfo(this.load[other]!) : null;
    const bothHands = (c?: string) => c === "twohand" || c === "polearm" || c === "crossbow";
    if (bothHands(info.cls) || (otherInfo && bothHands(otherInfo.cls))) this.load[other] = null;
  }

  private refreshWeapons() {
    const { rightWeapon, leftWeapon, leftShield } = this.rig.sockets;
    for (const s of [rightWeapon, leftWeapon, leftShield]) s.clear();
    this.handArrow = null;
    this.drawing = false;
    this.held = { right: null, left: null };
    if (this.load.right) {
      this.held.right = this.weapons.create(this.load.right);
      rightWeapon.add(this.held.right);
    }
    if (this.load.left) {
      this.held.left = this.weapons.create(this.load.left);
      (this.load.left === "shield_heater" ? leftShield : leftWeapon).add(this.held.left);
    }
  }

  private mirrorFor(name: string) {
    if (name === "hit_left_weapon") return true;
    if (!/^(attack_|hit_shield|disarm|impale|parry_left|parry_right)/.test(name)) return false;
    const l = this.load.left ? itemInfo(this.load.left) : null;
    return !this.load.right && l?.cls === "onehand";
  }

  private start(name: string, fade: number, delta?: number) {
    const mirror = this.mirrorFor(name);
    const clip = this.animations.build(name, this.load, { mirror, delta });
    const info = clip.userData as unknown as ClipInfo;
    const next = this.mixer.clipAction(clip);
    const prev = this.action;

    // transient props from an interrupted clip
    if (prev) this.restoreProps();

    next.reset();
    next.setLoop(info.loop ? THREE.LoopRepeat : THREE.LoopOnce, info.loop ? Infinity : 1);
    next.clampWhenFinished = true;
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.setEffectiveTimeScale(1);
    next.play();
    if (prev && prev !== next) {
      if (fade > 0) next.crossFadeFrom(prev, fade, false);
      else prev.stop();
    }
    this.action = next;
    this.finished = false;
    this.clipName = name;
    this.lastTime = 0;
    this.emit();
  }

  private onFinished() {
    const info = this.info!;
    if (info.hold) return; // stay on the floor until "arise"
    if (info.turn !== undefined) {
      // bake the turn into the world transform and swap poses with no blending
      this.heading = angleDiff(this.heading + info.turn, 0);
      this.rig.group.rotation.y = this.heading;
      this.mixer.stopAllAction();
      this.action = undefined as unknown as THREE.AnimationAction;
      this.start(this.locomotion, 0);
      this.mixer.update(0);
      return;
    }
    if (this.clipName === "arise") this.fallen = false;
    this.start(this.locomotion, 0.25);
  }

  private restoreProps() {
    this.drawing = false;
    this.held.left?.userData.setNock?.(null);
    this.held.right?.userData.setCocked?.(true);
    if (this.held.right) this.held.right.visible = true;
    if (this.held.left) this.held.left.visible = true;
    if (this.handArrow) {
      this.handArrow.removeFromParent();
      this.handArrow = null;
    }
    // dropped items are picked up again once another action starts
    if (this.clipName.startsWith("drop_")) this.refreshWeapons();
  }

  private onEvent(type: string) {
    const name = this.clipName;
    const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, this.rig.group.rotation.y);
    this.rig.group.updateMatrixWorld(true);
    const rightPos = this.rig.sockets.rightWeapon.getWorldPosition(new THREE.Vector3());

    if (name === "shoot_bow") {
      if (type === "drawStart") this.drawing = true;
      if (type === "release") {
        this.drawing = false;
        this.held.left?.userData.setNock?.(null);
        const from = this.rig.sockets.leftWeapon.getWorldPosition(new THREE.Vector3()).addScaledVector(fwd, 0.15);
        const arrow = this.weapons.createArrow();
        arrow.position.copy(from);
        this.effects.launch(arrow, fwd.clone().multiplyScalar(11), { align: true, gravity: 3 });
      }
    } else if (name === "reload_bow") {
      if (type === "grab") {
        this.handArrow = this.weapons.createArrow();
        this.handArrow.position.y = -0.05;
        this.rig.sockets.rightWeapon.add(this.handArrow);
      }
      if (type === "drawStart") {
        this.handArrow?.removeFromParent();
        this.handArrow = null;
        this.drawing = true;
      }
    } else if (name === "shoot_crossbow" && type === "release") {
      const bow = this.held.right;
      if (bow) {
        bow.userData.setCocked?.(false);
        const bolt = this.weapons.createArrow(0.33);
        bolt.position.copy(bow.localToWorld(new THREE.Vector3(0, 0.2, -0.064)));
        this.effects.launch(bolt, fwd.clone().multiplyScalar(14), { align: true, gravity: 2.5 });
      }
    } else if (name === "reload_crossbow" && type === "drawStart") {
      this.held.right?.userData.setCocked?.(true);
    } else if ((name === "throw_axe" || name === "throw_javelin") && type === "release" && this.held.right) {
      const javelin = name === "throw_javelin";
      const proj = this.weapons.create(this.load.right!);
      this.held.right.getWorldPosition(proj.position);
      this.held.right.visible = false;
      const vel = fwd.clone().multiplyScalar(javelin ? 8 : 6.5);
      vel.y = javelin ? 1.3 : 1.2;
      if (javelin) this.effects.launch(proj, vel, { align: true, gravity: 6 });
      else {
        this.held.right.getWorldQuaternion(proj.quaternion);
        this.effects.launch(proj, vel, { spin: 14, spinAxis: new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, this.heading), gravity: 6 });
      }
    } else if (name === "blind_sand" && type === "release") {
      const left = this.rig.sockets.leftWeapon.getWorldPosition(new THREE.Vector3());
      this.effects.sand(left.y > rightPos.y ? left : rightPos, fwd);
    } else if ((name === "drop_left" || name === "drop_right") && type === "release") {
      const side = name === "drop_left" ? "left" : "right";
      const item = this.held[side];
      if (item) {
        const clone = this.weapons.create(this.load[side]!);
        item.getWorldPosition(clone.position);
        item.getWorldQuaternion(clone.quaternion);
        item.removeFromParent();
        this.held[side] = null;
        this.effects.drop(clone);
        this.load[side] = null;
        this.hasDropped = true;
        this.emit();
      }
    }
  }

  private emit() {
    const s = this.state;
    this.listeners.forEach((l) => l(s));
  }

  /* ---------------------------------- update --------------------------------- */
  update(dt: number) {
    const u = this.rig.uniforms;
    u.uTime.value += dt;
    if (this.hitHold > 0) this.hitHold -= dt;
    else u.uHitIntensity.value = Math.max(0, u.uHitIntensity.value - dt * 2.6);

    this.mixer.update(dt);
    if (this.finished) {
      this.finished = false;
      this.onFinished();
    }

    const action = this.action;
    const info = this.info!;
    const t = action.time;
    for (const e of info.events) if (this.lastTime < e.t && t >= e.t) this.onEvent(e.type);
    this.lastTime = t;

    this.groundSpeed = info.speed ?? 0;
    this.turnSpeed = info.turn && action.isRunning() ? info.turn / action.getClip().duration : 0;

    if (this.drawing && this.held.left?.userData.setNock) {
      this.rig.group.updateMatrixWorld(true);
      const nock = this.rig.sockets.rightWeapon.getWorldPosition(new THREE.Vector3());
      this.held.left.userData.setNock(this.held.left.worldToLocal(nock));
    }

    this.updateCloak(Math.min(dt, 1 / 30));
    this.effects.update(dt);
  }

  /** Spring-driven secondary motion for the cloak bones plus gravity compensation. */
  private updateCloak(dt: number) {
    const { bones, group, uniforms } = this.rig;
    group.updateMatrixWorld(true);
    const inv = group.quaternion.clone().invert();
    const spineQ = bones.Spine.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv);
    const spineUp = UP.clone().applyQuaternion(spineQ);
    const upright = THREE.MathUtils.clamp((spineUp.y - 0.25) / 0.6, 0, 1);

    const hips = bones.Hips.getWorldPosition(new THREE.Vector3());
    const vel = dt > 0 ? hips.clone().sub(this.prevHips).divideScalar(dt).applyQuaternion(inv) : new THREE.Vector3();
    this.prevHips.copy(hips);

    const wind = uniforms.uWind.value;
    const time = uniforms.uTime.value;
    const targetX = THREE.MathUtils.clamp(
      this.groundSpeed * 0.2 + vel.z * 0.22 - vel.y * 0.08 + wind * 0.07 * (1 + Math.sin(time * 2.3)),
      -0.08,
      0.85,
    );
    const targetZ = THREE.MathUtils.clamp(-vel.x * 0.15 - this.turnSpeed * 0.12, -0.35, 0.35);
    const c = this.cloakSwing;
    c.vx += ((targetX - c.x) * 38 - c.vx * 6.5) * dt;
    c.vz += ((targetZ - c.z) * 30 - c.vz * 5) * dt;
    c.x += c.vx * dt;
    c.z += c.vz * dt;

    // hang toward world-down even when the torso bends
    const axisUp = new THREE.Quaternion().setFromUnitVectors(spineUp, UP);
    const comp = new THREE.Quaternion().slerp(axisUp, 0.75 * upright);
    const local = spineQ.clone().invert().multiply(comp).multiply(spineQ);
    bones.CloakRoot.quaternion.copy(local);

    const flap = this.groundSpeed * 0.035;
    (["Left", "Mid", "Right"] as const).forEach((side, i) => {
      const k = i - 1; // -1 left, +1 right
      const ripple = Math.sin(time * (6 + this.groundSpeed * 2) + i * 1.7) * flap;
      const flare = -k * (0.03 + this.groundSpeed * 0.02);
      bones[`Cloak_${side}_01`].rotation.set((c.x * 0.55 + ripple) * upright, 0, (c.z * 0.5 + flare * 0.5) * upright);
      bones[`Cloak_${side}_02`].rotation.set((c.x * 0.45 + ripple * 1.5) * upright, 0, (c.z * 0.5 + flare) * upright);
    });
  }
}

function angleDiff(to: number, from: number) {
  const d = to - from;
  return Math.atan2(Math.sin(d), Math.cos(d));
}
