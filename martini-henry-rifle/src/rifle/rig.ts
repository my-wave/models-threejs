import * as THREE from "three";
import type { Rifle } from "./build";

export type Pose = {
  lever: number; // degrees, 0 closed → 35 open
  trigger: number; // 0..1
  cocked: number; // 1 cocked (indicator forward) → 0 fired (flipped back)
  ladder: number; // degrees, 0 flat → 90 raised
  range: number; // 100..1000 yards
};

export type Round = {
  visible: boolean;
  live: boolean;
  pos: [number, number, number]; // cm
  rot: number; // radians about Z
};

export const CLOSED_ROUND: Round = { visible: true, live: true, pos: [0, 0, 0], rot: 0 };

const rad = THREE.MathUtils.degToRad;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const seg = (t: number, a: number, b: number) => {
  const k = clamp01((t - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** Transformation-constraint equivalents of the Blender armature. */
export function constraints(p: Pose) {
  return {
    lever: p.lever, // Bone_Lever
    block: -(p.lever / 35) * 15, // Bone_BreechBlock
    extractor: clamp01((p.lever - 30) / 5) * 10, // Bone_Extractor (last 5°)
    indicator: (1 - p.cocked) * 45, // Bone_CockingIndicator (0 = forward)
    ladder: -p.ladder, // Bone_SightLadder
    slider: -((p.range - 100) / 900) * 3.3, // Bone_SightSlider, cm along ladder
  };
}

export function applyPose(r: Rifle, p: Pose) {
  const c = constraints(p);
  const P = r.parts;
  P.GEO_Lever_Action.rotation.z = rad(c.lever);
  P.GEO_Breech_Block.rotation.z = rad(c.block);
  P.GEO_Extractor.rotation.z = rad(c.extractor);
  P.GEO_Cocking_Indicator.rotation.z = rad(c.indicator);
  P.GEO_Trigger.rotation.z = rad(-p.trigger * 13);
  P.GEO_Sight_Ladder.rotation.z = rad(c.ladder);
}

/** Slider translation and chambered round (applied after explode offsets). */
export function applyTranslations(r: Rifle, p: Pose, round: Round, explode: number) {
  const slider = r.parts.GEO_Sight_Slider;
  slider.position.x += constraints(p).slider * 0.01;
  const c = r.parts.GEO_Chambered_Round;
  c.visible = round.visible;
  c.position.x += round.pos[0] * 0.01;
  c.position.y += round.pos[1] * 0.01;
  c.position.z += round.pos[2] * 0.01;
  c.rotation.z = round.rot * (1 - explode);
  const bullet = c.getObjectByName("GEO_Lead_Bullet");
  if (bullet) bullet.visible = round.live;
}

export const CYCLE_SECONDS = 5;

/** Fire → open → extract & eject → load → close. t in 0..1 */
export function cycle(t: number): { pose: Partial<Pose>; round: Round; flash: number } {
  const open = seg(t, 0.17, 0.36) - seg(t, 0.78, 0.92);
  const lever = open * 35;
  const trigger = seg(t, 0.03, 0.08) - seg(t, 0.11, 0.16);
  const cocked = t < 0.07 ? 1 : t < 0.17 ? 1 - seg(t, 0.07, 0.09) : seg(t, 0.17, 0.3);
  const flash = t > 0.08 && t < 0.13 ? 1 - (t - 0.08) / 0.05 : 0;

  let round: Round = { ...CLOSED_ROUND };
  if (t > 0.08) round.live = false;
  if (t >= 0.31 && t < 0.4) {
    round.pos = [-3 * seg(t, 0.31, 0.4), 0, 0];
  } else if (t >= 0.4 && t < 0.56) {
    const k = (t - 0.4) / 0.16;
    round.pos = [-3 - 16 * k, 13 * k - 22 * k * k, -4 * k];
    round.rot = -k * 5;
  } else if (t >= 0.56 && t < 0.6) {
    round.visible = false;
  } else if (t >= 0.6 && t < 0.77) {
    const a = seg(t, 0.6, 0.69);
    const b = seg(t, 0.69, 0.77);
    round = {
      visible: true,
      live: true,
      pos: [-13 + 6 * a + 7 * b, 7 - 5.9 * a - 1.1 * b, 0],
      rot: -0.32 * (1 - b) - 0.1 * (1 - a),
    };
  } else if (t >= 0.77) {
    round = { ...CLOSED_ROUND };
  }
  return { pose: { lever, trigger, cocked }, round, flash };
}
