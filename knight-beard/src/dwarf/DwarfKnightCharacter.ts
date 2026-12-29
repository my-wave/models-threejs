import * as THREE from "three";
import {
  CLIP_BY_NAME,
  CLIP_DEFS,
  COMPASS,
  DwarfAnimationEngine,
  compassYaw,
  type BuildContext,
  type ClipDef,
  type ClipEventType,
  type Compass,
  type Loadout,
  type WeaponId,
} from "./DwarfAnimationEngine";
import { DwarfArmory, type ItemData } from "./DwarfArmory";
import { DwarfMaterials } from "./DwarfMaterials";
import { DwarfProceduralGeometry } from "./DwarfProceduralGeometry";
import { DwarfSkeleton, REST, type SlotName } from "./DwarfSkeleton";

interface Flying {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  kind: "projectile" | "drop";
  resting: boolean;
}

interface Sand {
  points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  vel: Float32Array;
  life: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Verlet rope that drives the four cloak joints. */
class CloakSim {
  private rest = [REST.Cloak_Jnt01, REST.Cloak_Jnt02, REST.Cloak_Jnt03, REST.Cloak_Jnt04, new THREE.Vector3(0, 0.1, -0.37)];
  private pts = this.rest.map(() => new THREE.Vector3());
  private prev = this.rest.map(() => new THREE.Vector3());
  private ready = false;
  private acc = 0;
  private time = 0;
  private skel: DwarfSkeleton;

  constructor(skel: DwarfSkeleton) {
    this.skel = skel;
  }

  reset() {
    this.ready = false;
  }

  update(dt: number, wind: THREE.Vector3, enabled: boolean) {
    const bones = [1, 2, 3, 4].map((i) => this.skel.get(`Cloak_Jnt0${i}`));
    if (!enabled) {
      for (const b of bones) b.quaternion.identity();
      this.ready = false;
      return;
    }
    const chest = this.skel.get("Chest_Jnt");
    const chestQ = chest.getWorldQuaternion(new THREE.Quaternion());
    const chestInv = chestQ.clone().invert();
    const anchor = bones[0].getWorldPosition(new THREE.Vector3());
    const follow = this.rest.map((r) => r.clone().sub(this.rest[0]).applyQuaternion(chestQ).add(anchor));
    if (!this.ready || this.pts[0].distanceTo(anchor) > 0.6) {
      follow.forEach((p, i) => {
        this.pts[i].copy(p);
        this.prev[i].copy(p);
      });
      this.ready = true;
    }
    this.acc = Math.min(this.acc + dt, 0.1);
    const h = 1 / 60;
    while (this.acc >= h) {
      this.acc -= h;
      this.time += h;
      this.pts[0].copy(anchor);
      for (let i = 1; i < this.pts.length; i++) {
        const p = this.pts[i];
        const vel = p.clone().sub(this.prev[i]).multiplyScalar(0.9);
        this.prev[i].copy(p);
        p.add(vel);
        p.y -= 3.5 * h * h;
        const gust = 0.35 + 0.35 * Math.sin(this.time * 1.7 + i) * Math.sin(this.time * 0.6 + i * 2.1);
        p.addScaledVector(wind, h * h * (0.6 + gust) * (i / 2));
        p.lerp(follow[i], 0.085 / Math.sqrt(i));
      }
      for (let i = 1; i < this.pts.length; i++) {
        const p = this.pts[i];
        const len = this.rest[i].distanceTo(this.rest[i - 1]);
        // the cloak may not pass forward through the back
        const local = p.clone().sub(anchor).applyQuaternion(chestInv);
        const limit = this.rest[i].z - this.rest[0].z + 0.035;
        if (local.z > limit) {
          local.z = limit;
          p.copy(local.applyQuaternion(chestQ).add(anchor));
        }
        const dir = p.clone().sub(this.pts[i - 1]).normalize();
        p.copy(this.pts[i - 1]).addScaledVector(dir, len);
        if (p.y < 0.045) p.y = 0.045;
      }
    }
    let parentQ = chestQ;
    for (let i = 0; i < 4; i++) {
      const restDir = this.rest[i + 1].clone().sub(this.rest[i]).normalize().applyQuaternion(chestQ);
      const now = this.pts[i + 1].clone().sub(this.pts[i]).normalize();
      const worldQ = new THREE.Quaternion().setFromUnitVectors(restDir, now).multiply(chestQ);
      bones[i].quaternion.copy(parentQ.clone().invert().multiply(worldQ));
      parentQ = worldQ;
    }
  }
}

export interface CharacterOptions {
  /** swap weapons automatically to suit combat clips */
  autoLoadout?: boolean;
}

/** The complete entity: geometry, rig, materials, arsenal, animation and secondary motion. */
export class DwarfKnightCharacter {
  /** add to your scene */
  readonly object = new THREE.Group();
  /** world-space projectiles, dropped weapons and particles; add to your scene too */
  readonly effects = new THREE.Group();
  readonly materials = new DwarfMaterials();
  readonly skeleton = new DwarfSkeleton();
  readonly armory = new DwarfArmory(this.materials);
  readonly engine: DwarfAnimationEngine;
  mesh!: THREE.SkinnedMesh;

  autoLoadout: boolean;
  cloakPhysics = true;
  /** compass heading of the body in radians */
  heading = 0;
  onAnimationChange?: (name: string) => void;
  onEvent?: (type: ClipEventType) => void;
  onEquipmentChange?: () => void;

  private cloak: CloakSim;
  private items: Partial<Record<SlotName, THREE.Object3D>> = {};
  private dropped: SlotName[] = [];
  private droppedIds = new Map<SlotName, THREE.Object3D>();
  private hidden: THREE.Object3D | null = null;
  private quiver: THREE.Group | null = null;
  private handArrow: THREE.Object3D | null = null;
  private flying: Flying[] = [];
  private sand: Sand[] = [];
  private lastProgress = 0;
  private drawing = false;
  private requested = "idle";
  private headPrev = new THREE.Vector3();
  private headVel = new THREE.Vector3();
  private beardAngle = 0;
  private beardSpeed = 0;

  constructor(options: CharacterOptions = {}) {
    this.autoLoadout = options.autoLoadout ?? true;
    this.object.name = "DwarfKnight";
    this.engine = new DwarfAnimationEngine(this.object);
    this.cloak = new CloakSim(this.skeleton);
  }

  get animationNames() {
    return this.engine.names;
  }
  get currentAnimation() {
    return this.requested;
  }
  get groundSpeed() {
    return this.engine.currentDef?.speed ?? 0;
  }
  get progress() {
    return this.engine.progress;
  }

  init(): this {
    const { geometry, materials } = DwarfProceduralGeometry.build(this.skeleton.index);
    this.mesh = new THREE.SkinnedMesh(
      geometry,
      materials.map((k) => this.materials.all[k]),
    );
    this.mesh.name = "DwarfKnight_Body";
    this.mesh.add(this.skeleton.root);
    this.mesh.bind(this.skeleton.skeleton);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.object.add(this.mesh);
    this.equip("rightHand", this.armory.create("halberd"));
    this.playAnimation("idle", 0);
    return this;
  }

  /* ------------------------------- equipment ------------------------------- */

  equip(slot: SlotName, item: THREE.Object3D, refresh = true) {
    this.unequip(slot, false);
    if (!item.userData.tip) {
      // third-party object: derive grip information from its bounds
      const box = new THREE.Box3().setFromObject(item);
      const data: ItemData = { kind: "weapon", twoHanded: box.max.y - box.min.y > 1.15, tip: box.max.y, butt: -box.min.y };
      Object.assign(item.userData, { ...data, ...item.userData });
    }
    this.skeleton.sockets[slot].add(item);
    this.items[slot] = item;
    this.syncQuiver();
    if (refresh) this.refresh();
    this.onEquipmentChange?.();
  }

  unequip(slot: SlotName, refresh = true) {
    const item = this.items[slot];
    if (item) this.skeleton.sockets[slot].remove(item);
    delete this.items[slot];
    this.syncQuiver();
    if (refresh) {
      this.refresh();
      this.onEquipmentChange?.();
    }
  }

  equipped(slot: SlotName): string | null {
    return this.items[slot]?.name ?? null;
  }

  setWeapon(slot: "rightHand" | "leftHand", id: WeaponId | null) {
    this.restoreDropped();
    if (id) this.equip(slot, this.armory.create(id));
    else this.unequip(slot);
  }

  private applyLoadout(l: Loadout) {
    for (const [slot, id] of [
      ["rightHand", l.right],
      ["leftHand", l.left],
    ] as const) {
      if ((this.items[slot]?.name ?? null) === id) continue;
      if (id) this.equip(slot, this.armory.create(id), false);
      else this.unequip(slot, false);
    }
    this.onEquipmentChange?.();
  }

  private syncQuiver() {
    const want = this.items.leftHand?.userData.kind === "bow";
    if (want && !this.quiver) {
      this.quiver = this.armory.quiver();
      this.quiver.position.set(-0.19, 0.13, -0.39);
      this.quiver.rotation.set(-0.12, 0, 0.42);
      this.skeleton.get("Chest_Jnt").add(this.quiver);
    } else if (!want && this.quiver) {
      this.quiver.removeFromParent();
      this.quiver = null;
    }
  }

  private context(): BuildContext {
    const r = this.items.rightHand?.userData as ItemData | undefined;
    const l = this.items.leftHand?.userData as ItemData | undefined;
    return {
      twoHanded: !!r?.twoHanded,
      leftKind: l?.kind ?? "none",
      weapon: r ? { tip: r.tip, butt: r.butt } : null,
    };
  }

  /** Re-bake the current clip for the new grip without restarting it. */
  private refresh() {
    const def = this.engine.currentDef;
    if (!def || !this.engine.current) return;
    const time = this.engine.current.time;
    const next = this.engine.play(def, this.context(), 0);
    next.time = time;
    this.engine.update(0);
  }

  /* ------------------------------- animation ------------------------------- */

  playAnimation(name: string, blendDuration = 0.25) {
    let def: ClipDef | undefined = CLIP_BY_NAME.get(name);
    if (!def) throw new Error(`Unknown animation "${name}"`);
    this.requested = name;

    // interrupting a turn: keep the facing it had reached
    let blend = blendDuration;
    if (this.engine.currentDef?.turn !== undefined && this.engine.current) {
      const e = new THREE.Euler().setFromQuaternion(this.skeleton.get("Root_Jnt").quaternion, "YXZ");
      this.setHeading(this.heading + e.y);
      blend = 0;
    }
    // turn_X means "face compass point X" from wherever we are now
    if (def.turn !== undefined) {
      const delta = wrapAngle(compassYaw(name.slice(5) as Compass) - this.heading);
      const match = COMPASS.find((c) => Math.abs(wrapAngle(compassYaw(c) - delta)) < 0.3)!;
      def = CLIP_BY_NAME.get(`turn_${match}`)!;
    }

    this.restoreDropped();
    this.cleanupClipState();
    if (this.autoLoadout) this.applyLoadout(def.loadout);
    this.start(def, blend);
  }

  private start(def: ClipDef, blend: number) {
    this.engine.play(def, this.context(), blend);
    this.lastProgress = -1e-4;
    this.engine.update(0);
    this.onAnimationChange?.(this.requested);
  }

  setHeading(yaw: number) {
    this.heading = wrapAngle(yaw);
    this.object.rotation.y = this.heading;
  }

  private cleanupClipState() {
    if (this.hidden) this.hidden.visible = true;
    this.hidden = null;
    this.handArrow?.removeFromParent();
    this.handArrow = null;
    this.drawing = false;
    this.items.leftHand?.userData.setNock?.(null);
    this.items.rightHand?.userData.setCocked?.(true);
  }

  private restoreDropped() {
    for (const slot of this.dropped) {
      const item = this.droppedIds.get(slot)!;
      item.removeFromParent();
      item.position.set(0, 0, 0);
      item.quaternion.identity();
      this.flying = this.flying.filter((f) => f.obj !== item);
      if (!this.items[slot]) {
        this.skeleton.sockets[slot].add(item);
        this.items[slot] = item;
      }
    }
    if (this.dropped.length) {
      this.dropped = [];
      this.syncQuiver();
      this.onEquipmentChange?.();
    }
  }

  private forward() {
    return new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, this.object.rotation.y);
  }

  private launch(obj: THREE.Object3D, speed: number, lift: number, spin = 0) {
    const dir = this.forward();
    const side = dir.clone().cross(UP).normalize();
    this.effects.add(obj);
    this.flying.push({
      obj,
      vel: dir.multiplyScalar(speed).add(new THREE.Vector3(0, lift, 0)),
      spin: side.multiplyScalar(-spin),
      life: 4,
      kind: "projectile",
      resting: false,
    });
  }

  private fire(type: ClipEventType) {
    const right = this.items.rightHand;
    const left = this.items.leftHand;
    switch (type) {
      case "draw_start":
        this.drawing = true;
        break;
      case "release": {
        const aimQ = new THREE.Quaternion().setFromUnitVectors(UP, this.forward());
        if (this.drawing && left?.userData.setNock) {
          this.drawing = false;
          left.userData.setNock(null);
          const a = this.armory.arrow();
          left.getWorldPosition(a.position);
          a.position.addScaledVector(this.forward(), -0.25);
          a.quaternion.copy(aimQ);
          this.launch(a, 9, 0.7);
        } else if (right?.userData.setCocked) {
          right.userData.setCocked(false);
          const bolt = this.armory.arrow(0.33);
          right.getWorldPosition(bolt.position);
          bolt.position.addScaledVector(this.forward(), 0.15).y += 0.06;
          bolt.quaternion.copy(aimQ);
          this.launch(bolt, 11, 0.5);
        } else if (right && (right.name === "axe_hand" || right.name === "javelin")) {
          const copy = right.clone(true);
          right.getWorldPosition(copy.position);
          if (right.name === "javelin") {
            copy.quaternion.copy(aimQ);
            this.launch(copy, 7, 1.3);
          } else {
            right.getWorldQuaternion(copy.quaternion);
            this.launch(copy, 5.5, 1.5, 15);
          }
          right.visible = false;
          this.hidden = right;
        }
        break;
      }
      case "arrow_hand":
        this.handArrow = this.armory.arrow();
        this.handArrow.position.y = -0.09;
        this.skeleton.sockets.rightHand.add(this.handArrow);
        break;
      case "nock":
        this.handArrow?.removeFromParent();
        this.handArrow = null;
        left?.userData.setNock?.(new THREE.Vector3(0, 0, -0.15));
        break;
      case "uncock":
        right?.userData.setCocked?.(false);
        break;
      case "cock":
        right?.userData.setCocked?.(true);
        break;
      case "sand":
        this.throwSand();
        break;
      case "drop_left":
        this.drop("leftHand");
        break;
      case "drop_right":
        this.drop("rightHand");
        break;
      case "impact":
        break;
    }
    this.onEvent?.(type);
  }

  private drop(slot: "leftHand" | "rightHand") {
    const item = this.items[slot];
    if (!item) return;
    this.effects.attach(item);
    delete this.items[slot];
    this.dropped.push(slot);
    this.droppedIds.set(slot, item);
    const k = slot === "leftHand" ? 1 : -1;
    const side = new THREE.Vector3(k, 0, 0).applyAxisAngle(UP, this.object.rotation.y);
    this.flying.push({
      obj: item,
      vel: side.multiplyScalar(0.55).add(new THREE.Vector3(0, 0.5, 0)),
      spin: new THREE.Vector3(1.2, 0.4, -k * 1.5),
      life: Infinity,
      kind: "drop",
      resting: false,
    });
    this.syncQuiver();
    this.onEquipmentChange?.();
  }

  private throwSand() {
    const origin = this.skeleton.sockets.leftHand.getWorldPosition(new THREE.Vector3());
    const dir = this.forward();
    const n = 260;
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos.set([origin.x, origin.y, origin.z], i * 3);
      const v = dir
        .clone()
        .multiplyScalar(1.2 + Math.random() * 2)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.3, Math.random() * 1.1, (Math.random() - 0.5) * 1.3));
      vel.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#b59a6c", size: 0.016, transparent: true }));
    points.frustumCulled = false;
    this.effects.add(points);
    this.sand.push({ points, vel, life: 1.4 });
  }

  /* --------------------------------- update -------------------------------- */

  update(deltaTime: number) {
    const dt = Math.min(deltaTime, 0.1);
    this.materials.update(dt);
    this.engine.update(dt);

    const def = this.engine.currentDef;
    if (def) {
      const p = this.engine.progress;
      // looping clips restart their event window
      if (p < this.lastProgress) this.lastProgress = -1e-4;
      for (const e of def.events) if (e.t > this.lastProgress && e.t <= p) this.fire(e.type);
      this.lastProgress = p;

      if (!def.loop && !def.clamp && p >= 0.9999) {
        const turned = def.turn;
        this.requested = def.name === "drop_left" || def.name === "drop_right" ? def.name : "idle";
        if (turned !== undefined) this.setHeading(this.heading + turned);
        if (this.requested === "idle") {
          this.cleanupClipState();
          this.start(CLIP_BY_NAME.get("idle")!, turned !== undefined ? 0 : 0.3);
        }
      }
    }

    this.object.updateMatrixWorld(true);
    this.secondaryMotion(dt);
    this.object.updateMatrixWorld(true);

    if (this.drawing && this.items.leftHand?.userData.setNock) {
      const bow = this.items.leftHand;
      const hand = this.skeleton.sockets.rightHand.getWorldPosition(new THREE.Vector3());
      const local = bow.worldToLocal(hand);
      if (local.z < -0.15) bow.userData.setNock(local);
      else bow.userData.setNock(new THREE.Vector3(0, 0, -0.15));
    }
    this.updateProjectiles(dt);
  }

  private secondaryMotion(dt: number) {
    const speed = this.groundSpeed;
    const wind = this.forward().multiplyScalar(-(0.5 + speed * 7));
    this.cloak.update(dt, wind, this.cloakPhysics);

    // lower beard joints: damped spring driven by head motion
    const head = this.skeleton.get("Head_Jnt");
    const pos = head.getWorldPosition(new THREE.Vector3());
    if (dt > 0) {
      const vel = pos.clone().sub(this.headPrev).divideScalar(dt);
      const accel = vel.clone().sub(this.headVel).divideScalar(dt);
      this.headVel.copy(vel);
      this.headPrev.copy(pos);
      const drive = THREE.MathUtils.clamp(accel.dot(this.forward()) * 1.6 + accel.y * 0.8, -25, 25);
      this.beardSpeed += (-90 * this.beardAngle - 9 * this.beardSpeed + drive) * Math.min(dt, 0.033);
      this.beardAngle = THREE.MathUtils.clamp(this.beardAngle + this.beardSpeed * Math.min(dt, 0.033), -0.35, 0.35);
    }
    const q = head.getWorldQuaternion(new THREE.Quaternion());
    const look = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    // gravity: the beard tip stays low when the head tips back, but never enters the chest
    const tilt = Math.min(0.18, Math.max(0, look.y)) * 1.1;
    const idleSway = Math.sin(this.materials.time.value * 1.6) * 0.018;
    this.skeleton.get("Beard_Jnt02").rotation.set(Math.min(0.12, this.beardAngle + tilt * 0.5 + idleSway), 0, idleSway * 0.6);
    this.skeleton.get("Beard_Jnt03").rotation.set(Math.min(0.15, this.beardAngle * 1.4 + tilt * 0.5 + idleSway), 0, idleSway);
  }

  private updateProjectiles(dt: number) {
    const box = new THREE.Box3();
    this.flying = this.flying.filter((f) => {
      f.life -= dt;
      if (!f.resting) {
        f.vel.y -= (f.kind === "drop" ? 7 : 4) * dt;
        f.obj.position.addScaledVector(f.vel, dt);
        const spin = f.spin.length();
        if (spin > 0.01) f.obj.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(f.spin.clone().normalize(), spin * dt));
        else if (f.kind === "projectile")
          f.obj.quaternion.premultiply(
            new THREE.Quaternion().setFromUnitVectors(
              UP.clone().applyQuaternion(f.obj.quaternion),
              f.vel.clone().normalize(),
            ),
          );
        f.obj.updateMatrixWorld(true);
        box.setFromObject(f.obj);
        if (box.min.y < 0) {
          f.obj.position.y -= box.min.y;
          if (f.kind === "drop") {
            f.vel.y = Math.abs(f.vel.y) > 0.6 ? Math.abs(f.vel.y) * 0.25 : 0;
            f.vel.x *= 0.7;
            f.vel.z *= 0.7;
            f.spin.multiplyScalar(0.6);
          } else f.resting = true;
        }
        if (f.kind === "drop" && box.min.y < 0.04) {
          // settle flat on the ground
          const axis = UP.clone().applyQuaternion(f.obj.quaternion);
          const flat = axis.clone().setY(0).normalize();
          const fix = new THREE.Quaternion().setFromUnitVectors(axis, flat);
          f.obj.quaternion.premultiply(new THREE.Quaternion().slerp(fix, Math.min(1, dt * 7)));
          f.spin.multiplyScalar(1 - Math.min(1, dt * 5));
        }
      }
      if (f.life <= 0) {
        f.obj.removeFromParent();
        return false;
      }
      return true;
    });

    this.sand = this.sand.filter((s) => {
      s.life -= dt;
      const attr = s.points.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        s.vel[i * 3 + 1] -= 4.5 * dt;
        const y = attr.getY(i) + s.vel[i * 3 + 1] * dt;
        const grounded = y <= 0.008;
        attr.setXYZ(
          i,
          attr.getX(i) + (grounded ? 0 : s.vel[i * 3] * dt),
          Math.max(0.008, y),
          attr.getZ(i) + (grounded ? 0 : s.vel[i * 3 + 2] * dt),
        );
      }
      attr.needsUpdate = true;
      s.points.material.opacity = Math.min(1, s.life);
      if (s.life > 0) return true;
      s.points.removeFromParent();
      s.points.geometry.dispose();
      s.points.material.dispose();
      return false;
    });
  }

  /** Bake every clip for the current equipment (otherwise they are baked on first use). */
  bakeAll() {
    const ctx = this.context();
    return CLIP_DEFS.map((d) => this.engine.clip(d, ctx));
  }

  dispose() {
    this.engine.dispose();
    this.mesh.geometry.dispose();
    this.materials.dispose();
  }
}
