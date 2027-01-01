export type PropName = "sword_L" | "sword_R" | "shield" | "bow" | "arrow" | "crossbow" | "axe" | "javelin" | "sand";

export const GROUPS: { title: string; clips: string[] }[] = [
  { title: "Showcase", clips: ["reference_pose"] },
  { title: "Locomotion", clips: ["idle", "walk", "run", "crouch_sneak", "taunt"] },
  { title: "Turns", clips: ["turn_N", "turn_NE", "turn_E", "turn_SE", "turn_S", "turn_SW", "turn_W", "turn_NW"] },
  {
    title: "Attacks & actions",
    clips: ["hit_left_weapon", "hit_right_weapon", "hit_two_handed", "hit_shield", "shield_bash", "shoot_bow", "reload_bow", "shoot_crossbow",
      "reload_crossbow", "throw_axe", "throw_javelin", "blind_sand", "disarm", "impale", "trip", "drop_left", "drop_right"],
  },
  { title: "Targeted combat", clips: ["attack_head", "attack_left_arm", "attack_right_arm", "attack_chest", "attack_abdomen", "attack_left_leg", "attack_right_leg"] },
  { title: "Parries", clips: ["parry_left", "parry_right", "parry_shield", "parry_bow", "parry_prone_left", "parry_prone_right", "parry_prone_twohanded"] },
  {
    title: "Reactions & recovery",
    clips: ["hit_react_head", "hit_react_left_arm", "hit_react_right_arm", "hit_react_chest", "hit_react_abdomen", "hit_react_left_leg",
      "hit_react_right_leg", "knockback_fall", "arise"],
  },
];

export const isLoop = (n: string) => ["reference_pose", "idle", "walk", "run", "crouch_sneak"].includes(n);

export function equipFor(n: string): PropName[] {
  if (n === "hit_left_weapon" || n === "drop_left") return ["sword_L"];
  if (/^(hit_right|hit_two|attack_|impale|disarm|drop_right)/.test(n)) return ["sword_R"];
  if (/shield/.test(n)) return ["shield", "sword_R"];
  if (n === "parry_bow") return ["bow"];
  if (/bow$/.test(n) && !/crossbow/.test(n)) return ["bow", "arrow"];
  if (/crossbow/.test(n)) return ["crossbow"];
  if (n === "throw_axe") return ["axe"];
  if (n === "throw_javelin") return ["javelin"];
  if (n === "blind_sand") return ["sand"];
  if (/^parry/.test(n)) return ["sword_R"];
  return [];
}
