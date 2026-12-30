/**
 * Public facade:
 *   const troll = new TrollCharacter();
 *   scene.add(troll.mesh);
 *   troll.playAnimation("walk");
 *   troll.update(deltaTime);
 */
import * as THREE from "three";
import { TrollAnimationEngine, type ClipDef, type ClipEvent, type ClipMeta } from "./TrollAnimationEngine";
import { TrollGeometryBuilder } from "./TrollGeometryBuilder";
import { TrollRig } from "./TrollRig";
import { TrollSockets, type SocketName } from "./TrollSockets";
import { TrollEffects } from "./effects";
import { DIRECTIONS, buildClipDefs, headingOf, makeTurn, type Direction } from "./clips";
import { WeaponFactory, type ItemId } from "./weapons/WeaponFactory";
import { createClub } from "./weapons/club";

export type WeaponId = ItemId | "club";

export interface Equipment {
  R: WeaponId | null;
  L: WeaponId | null;
  shield: boolean;
}

export interface PlayOptions {
  fade?: number;
  /** return to the follow-up clip when a one-shot ends (default true) */
  autoReturn?: boolean;
}

const WEAPON_SCALE = 1.85;

export class TrollCharacter {
  readonly mesh: THREE.SkinnedMesh;
  readonly rig: TrollRig;
  readonly sockets: TrollSockets;
  readonly animations: Record<string, THREE.AnimationClip> = {};
  readonly mixer: THREE.AnimationMixer;
  readonly effects = new TrollEffects();
  current = "";
  onChange?: (name: string) => void;

  private engine = new TrollAnimationEngine();
  private meta: Record<string, ClipMeta> = {};
  private weapons = new WeaponFactory();
  private items = new Map<string, THREE.Group>();
  private equipment: Equipment = { R: "club", L: null, shield: false };
  private held: { R: THREE.Group | null; L: THREE.Group | null; ids: Equipment } = { R: null, L: null, ids: { R: null, L: null, shield: false } };
  private action: THREE.AnimationAction | null = null;
  private activeMeta: ClipMeta | null = null;
  private lastTime = 0;
  private heading = 0;
  private turnTarget: number | null = null;
  private autoReturn = true;
  private released: { R?: boolean; L?: boolean } = {};

  constructor() {
    const builder = new TrollGeometryBuilder();
    const geometry = builder.build();
    this.rig = new TrollRig(geometry, builder.createMaterials());
    this.mesh = this.rig.mesh;
    this.sockets = new TrollSockets(this.rig.byName);
    for (const def of buildClipDefs()) this.register(def.name, def);
    this.mixer = new THREE.AnimationMixer(this.mesh);
    this.mixer.addEventListener("finished", (e) => this.finished(e.action));
    this.playAnimation("idle", { fade: 0 });
    this.mixer.update(0);
  }

  get animationNames() {
    return Object.keys(this.animations);
  }

  get duration() {
    return this.action?.getClip().duration ?? 0;
  }

  get time() {
    return this.action?.time ?? 0;
  }

  definition(name: string): ClipDef | undefined {
    return this.meta[name]?.def;
  }

  private register(name: string, def: ClipDef) {
    const { clip, meta } = this.engine.bake(def);
    this.animations[name] = clip;
    this.meta[name] = meta;
  }

  /* --------------------------------- control -------------------------------- */
  playAnimation(name: string, options: PlayOptions = {}) {
    if (!this.animations[name]) throw new Error(`Unknown animation "${name}"`);
    let { fade = 0.22 } = options;
    this.autoReturn = options.autoReturn ?? true;

    // interrupting a turn: keep the yaw reached so far
    if (this.turnTarget !== null) {
      const root = this.rig.byName.root;
      this.heading += 2 * Math.atan2(root.quaternion.y, root.quaternion.w);
      root.quaternion.identity();
      this.mesh.rotation.y = this.heading;
      this.turnTarget = null;
      this.mixer.stopAllAction();
      this.action = null;
      fade = 0;
    }

    let key = name;
    if (name.startsWith("turn_")) {
      const dir = name.slice(5) as Direction;
      if (DIRECTIONS.includes(dir)) {
        // rotate from wherever the troll currently faces
        const target = headingOf(dir);
        const delta = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
        key = `turn@${Math.round(THREE.MathUtils.radToDeg(delta))}`;
        if (!this.animations[key]) this.register(key, makeTurn(key, delta));
        this.turnTarget = target;
        fade = Math.min(fade, 0.15);
      }
    }

    const next = this.mixer.clipAction(this.animations[key]);
    const def = this.meta[key].def;
    next.reset();
    next.enabled = true;
    next.setLoop(def.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    next.clampWhenFinished = true;
    next.setEffectiveTimeScale(1).setEffectiveWeight(1);
    next.play();
    if (this.action && this.action !== next) {
      if (fade > 0) this.action.crossFadeTo(next, fade, false);
      else this.action.stop();
    }
    this.action = next;
    this.activeMeta = this.meta[key];
    this.current = name;
    this.lastTime = -1e-4;
    this.released = {};
    this.applyLoadout(def);
    this.onChange?.(name);
  }

  private finished(action: THREE.AnimationAction) {
    if (action !== this.action) return;
    if (this.turnTarget !== null) {
      this.heading = this.turnTarget;
      this.turnTarget = null;
      this.mesh.rotation.y = this.heading;
      this.rig.byName.root.quaternion.identity();
      this.mixer.stopAllAction();
      this.action = null;
      this.playAnimation("idle", { fade: 0 });
      return;
    }
    if (this.autoReturn) this.playAnimation(this.activeMeta!.def.next ?? "idle", { fade: 0.3 });
  }

  update(deltaTime: number) {
    this.mixer.update(deltaTime);
    if (this.action && this.activeMeta) {
      const time = this.action.time;
      const events = this.activeMeta.def.events ?? [];
      const wrapped = time < this.lastTime;
      for (const e of events) {
        const hit = wrapped ? e.t > this.lastTime || e.t <= time : e.t > this.lastTime && e.t <= time;
        if (hit) this.handle(e);
      }
      this.lastTime = time;
      this.updateProps(time);
    }
    if (this.mesh.parent) {
      if (this.effects.group.parent !== this.mesh.parent) this.mesh.parent.add(this.effects.group);
      this.effects.update(deltaTime);
    }
  }

  /* -------------------------------- equipment ------------------------------- */
  get loadout(): Readonly<Equipment> {
    return this.equipment;
  }

  /** Change what the troll carries by default. */
  equip(change: Partial<Equipment>) {
    Object.assign(this.equipment, change);
    if (change.shield) this.equipment.L = null;
    else if (change.L) this.equipment.shield = false;
    if (this.activeMeta) this.applyLoadout(this.activeMeta.def);
  }

  attach(socket: SocketName, object: THREE.Object3D) {
    this.sockets.attach(socket, object);
  }

  detach(socket: SocketName) {
    return this.sockets.detach(socket);
  }

  private item(slot: string, id: WeaponId): THREE.Group {
    const key = `${slot}:${id}`;
    let g = this.items.get(key);
    if (!g) {
      if (id === "club") g = createClub();
      else {
        g = this.weapons.create(id);
        g.scale.setScalar(id === "shield_heater" ? 1.6 : id === "arrow" ? 1.6 : WEAPON_SCALE);
      }
      this.items.set(key, g);
    }
    return g;
  }

  private applyLoadout(def: ClipDef) {
    const l = def.loadout ?? {};
    const base = this.equipment;
    const ids: Equipment = {
      R: l.R !== undefined ? (l.R as WeaponId | null) : base.R,
      L: l.L !== undefined ? (l.L as WeaponId | null) : base.L,
      shield: l.shield ?? base.shield,
    };
    if (ids.shield) ids.L = null;
    for (const socket of ["socket_hand_R", "socket_hand_L", "socket_back", "socket_shield_L"] as SocketName[]) this.sockets.detach(socket);
    const R = ids.R ? this.item("R", ids.R) : null;
    const L = ids.L ? this.item("L", ids.L) : null;
    if (R) {
      R.visible = true;
      this.sockets.attach("socket_hand_R", R);
    }
    if (L) {
      L.visible = true;
      this.sockets.attach("socket_hand_L", L);
    }
    if (ids.shield) this.sockets.attach("socket_shield_L", this.item("S", "shield_heater"));
    // a displaced main weapon is slung on the back
    if (base.R && base.R !== ids.R) this.sockets.attach("socket_back", this.item("back", base.R));
    this.held = { R, L, ids };
  }

  private updateProps(time: number) {
    const frames = this.activeMeta!.frames;
    const f = frames[Math.min(frames.length - 1, Math.round((time / this.activeMeta!.def.duration) * (frames.length - 1)))];
    const { L, R, ids } = this.held;
    if (ids.L === "bow_short" && L) {
      if (f.draw > 0.5) {
        this.mesh.updateMatrixWorld(true);
        const p = this.sockets.get("socket_hand_R").getWorldPosition(new THREE.Vector3());
        L.userData.setNock(L.worldToLocal(p));
      } else L.userData.setNock(null);
      // the arrow held in the right hand while reloading
      const arrow = this.item("ammo", "arrow");
      if (f.ammo > 0.5) this.sockets.attach("socket_hand_R", arrow);
      else arrow.removeFromParent();
    }
    if (ids.R === "crossbow" && R) R.userData.setCocked(f.cock > 0.5);
    if (R && this.released.R) R.visible = false;
  }

  /* --------------------------------- events --------------------------------- */
  private handle(e: ClipEvent) {
    if (!this.mesh.parent) return;
    this.mesh.updateMatrixWorld(true);
    const world = (o: THREE.Object3D, local = new THREE.Vector3()) => o.localToWorld(local.clone());
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(this.mesh.getWorldQuaternion(new THREE.Quaternion()));
    const sockR = this.sockets.get("socket_hand_R");
    const sockL = this.sockets.get("socket_hand_L");
    const dust = (at: THREE.Vector3, strength = 1) => {
      at.y = 0.06;
      this.effects.burst(at, new THREE.Vector3(0, 0.6, 0), { count: Math.round(50 * strength), color: "#8d7a58", speed: 0.9, spread: 1.4 * strength, size: 0.17, life: 0.9, gravity: 1.5 });
    };

    switch (e.type) {
      case "impact": {
        const name = this.current;
        if (name === "knockback_fall") dust(world(this.rig.byName.spine_02), 2);
        else if (name === "taunt") dust(world(this.rig.byName.foot_L), 1.4);
        else {
          const tip = world(sockR, new THREE.Vector3(0, 0.85, 0));
          if (tip.y < 0.8) dust(tip, 1.2);
          else {
            const at = name.includes("shield") ? world(this.sockets.get("socket_shield_L"), new THREE.Vector3(0, 0, 0.2)) : name === "hit_left_weapon" ? world(sockL, new THREE.Vector3(0, 0.8, 0)) : tip;
            if (name !== "trip" && name !== "hit_left_weapon" && name !== "impale") this.effects.burst(at, forward, { count: 26, color: "#ffd27a", speed: 1.2, spread: 1.6, size: 0.07, life: 0.4 });
          }
        }
        break;
      }
      case "step":
        break;
      case "sand": {
        const at = world(sockL);
        this.effects.burst(at, forward.clone().add(new THREE.Vector3(0, 0.15, 0)), { count: 420, color: "#c5a66b", speed: 4.2, spread: 1.1, size: 0.075, life: 1.3 });
        break;
      }
      case "roar": {
        const at = world(this.rig.byName.jaw, new THREE.Vector3(0, 0, 0.35));
        this.effects.burst(at, forward, { count: 40, color: "#dfe6d8", speed: 1.8, spread: 0.6, size: 0.09, life: 0.8, gravity: 0 });
        break;
      }
      case "arrow":
      case "bolt": {
        const from = world(e.type === "arrow" ? sockL : sockR, new THREE.Vector3(0, e.type === "arrow" ? 0 : 0.5, 0));
        const g = this.weapons.createArrow(e.type === "arrow" ? 0.72 : 0.33);
        g.scale.setScalar(WEAPON_SCALE);
        g.position.copy(from);
        this.effects.launch(g, forward.clone().multiplyScalar(11).add(new THREE.Vector3(0, 0.3, 0)), { align: true, stick: true });
        break;
      }
      case "axe":
      case "javelin": {
        const id: WeaponId = e.type === "axe" ? "axe_hand" : "javelin";
        const g = this.weapons.create(id);
        g.scale.setScalar(WEAPON_SCALE);
        sockR.getWorldPosition(g.position);
        sockR.getWorldQuaternion(g.quaternion);
        this.released.R = true;
        if (e.type === "javelin") this.effects.launch(g, forward.clone().multiplyScalar(9).add(new THREE.Vector3(0, 0.9, 0)), { align: true, stick: true });
        else {
          const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.mesh.quaternion);
          this.effects.launch(g, forward.clone().multiplyScalar(7).add(new THREE.Vector3(0, 1.8, 0)), { spin: side.multiplyScalar(14), stick: true });
        }
        break;
      }
      case "dropL":
      case "dropR": {
        const slot = e.type === "dropL" ? "L" : "R";
        const held = this.held[slot];
        if (!held || !held.parent) break;
        const g = held.clone(true);
        held.getWorldPosition(g.position);
        held.getWorldQuaternion(g.quaternion);
        held.visible = false;
        this.released[slot] = true;
        const side = new THREE.Vector3(slot === "L" ? 1 : -1, 0, 0).applyQuaternion(this.mesh.quaternion);
        this.effects.launch(g, side.multiplyScalar(0.5).addScaledVector(forward, 0.4), { spin: new THREE.Vector3(1.5, 0.5, 2), life: 4 });
        break;
      }
    }
  }

  /** Scrub to an absolute time in the current clip. */
  seek(time: number) {
    if (!this.action) return;
    this.action.time = time;
    this.lastTime = time;
    this.mixer.update(0);
    this.updateProps(time);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.effects.dispose();
    this.effects.group.removeFromParent();
    this.mesh.geometry.dispose();
    for (const m of this.mesh.material as THREE.Material[]) m.dispose();
    this.rig.skeleton.dispose();
  }
}
