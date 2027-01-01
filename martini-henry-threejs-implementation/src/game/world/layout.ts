/** Range layout as plain data, shared by rendering, physics and tests. */
import type { StaticBox } from "../physics/casings";

export const ROOM = { halfWidth: 7, back: 6, far: -56, wallHeight: 4 };

/** boards centred at eye height, distances measured from the spawn point */
export const TARGETS = [
  { distance: 10, x: -1.5, size: 0.6 },
  { distance: 25, x: 0, size: 0.9 },
  { distance: 50, x: 2.2, size: 1.4 },
];

export const CRATES: { x: number; z: number; s: number }[] = [
  { x: -4.2, z: -3, s: 0.9 },
  { x: 4.6, z: -7, s: 1.1 },
  { x: -4.8, z: -14, s: 1.2 },
];

const len = ROOM.back - ROOM.far;
const midZ = (ROOM.back + ROOM.far) / 2;

export const STATICS: StaticBox[] = [
  // firing platform (planks) flush with the earth floor
  { c: [0, -0.5, (ROOM.back - 1) / 2], h: [ROOM.halfWidth, 0.5, (ROOM.back + 1) / 2], surface: "wood" },
  { c: [0, -0.5, (ROOM.far - 1) / 2], h: [ROOM.halfWidth, 0.5, (-1 - ROOM.far) / 2], surface: "dirt" },
  { c: [-ROOM.halfWidth - 0.5, 2, midZ], h: [0.5, 2, len / 2 + 1], surface: "stone" },
  { c: [ROOM.halfWidth + 0.5, 2, midZ], h: [0.5, 2, len / 2 + 1], surface: "stone" },
  { c: [0, 2, ROOM.back + 0.5], h: [ROOM.halfWidth + 1, 2, 0.5], surface: "stone" },
  { c: [0, 2, ROOM.far - 0.5], h: [ROOM.halfWidth + 1, 2, 0.5], surface: "stone" },
  ...CRATES.map((k) => ({
    c: [k.x, k.s / 2, k.z] as [number, number, number],
    h: [k.s / 2, k.s / 2, k.s / 2] as [number, number, number],
    surface: "wood" as const,
  })),
];

/** Push the player out of walls, crates and target posts. */
export function constrainPlayer(p: { x: number; z: number }, radius: number) {
  const push = (cx: number, cz: number, r: number) => {
    const dx = p.x - cx;
    const dz = p.z - cz;
    const d = Math.hypot(dx, dz);
    if (d < r && d > 1e-5) {
      p.x = cx + (dx / d) * r;
      p.z = cz + (dz / d) * r;
    }
  };
  for (let i = 0; i < 2; i++) {
    for (const k of CRATES) push(k.x, k.z, radius + k.s * 0.6);
    for (const t of TARGETS) push(t.x, -t.distance, radius + t.size * 0.5);
    p.x = Math.max(-ROOM.halfWidth + radius, Math.min(ROOM.halfWidth - radius, p.x));
    p.z = Math.max(ROOM.far + radius, Math.min(ROOM.back - radius, p.z));
  }
}
