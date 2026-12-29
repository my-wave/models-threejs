import * as THREE from 'three';

/** 1 unit = 1 metre. Every footprint in the dungeon is a multiple of TILE_SIZE. */
export const TILE_SIZE = 0.76;
export const T = TILE_SIZE;

export const WALL_HEIGHT_TILES = 3;
export const WALL_HEIGHT = WALL_HEIGHT_TILES * TILE_SIZE; // 2.28 m
export const COURSES_PER_TILE = 3;
export const COURSE_HEIGHT = TILE_SIZE / COURSES_PER_TILE;
export const WALL_COURSES = WALL_HEIGHT_TILES * COURSES_PER_TILE; // 9 courses
export const STUB_COURSES = 2; // courses that stay visible when a wall is cut away
export const WALL_THICKNESS = TILE_SIZE / 4;
export const FLOOR_THICKNESS = 0.1;
export const FOUNDATION_DEPTH = TILE_SIZE;
export const MORTAR_GAP = 0.009;

/** Stair run: 2 tiles of going, 1 tile of rise, 5 steps -> rise 152 mm / tread 304 mm (2R+G = 608 mm). */
export const STAIR = { runTiles: 2, rise: TILE_SIZE, steps: 5 } as const;
/** Dais: 1 tile run, half tile rise, 2 steps -> rise 190 mm / tread 380 mm. */
export const DAIS_STAIR = { runTiles: 1, rise: TILE_SIZE / 2, steps: 2 } as const;

export type Dir = 'N' | 'S' | 'E' | 'W';
export const DIRS: Dir[] = ['N', 'S', 'E', 'W'];
/** Outward normal (x, z) of a perimeter wall lying on that side of a room. */
export const DIR_NORMAL: Record<Dir, [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

export const PALETTE = {
  stone: 0x8f8771,
  stoneWarm: 0x968a76,
  stoneCool: 0x7f8079,
  floor: 0x8a8069,
  mortar: 0x3b362f,
  rock: 0x75797a,
  dirt: 0x665643,
  wood: 0xffffff,
  woodDark: 0xa09088,
  iron: 0xffffff,
  carpet: 0x5a1f46,
  carpetTrim: 0x8a6a2a,
  straw: 0xb3914c,
  linen: 0x6d5a3c,
  red: 0x5e2322,
  bone: 0xc9bc9c,
  wax: 0xd8c9a0,
  background: 0x252428,
};

export const LIGHTING = {
  torchKelvin: 1950,
  torchIntensity: 4.6,
  torchDistance: 7,
  fogDensity: 0.016,
  exposure: 1.3,
  hemiIntensity: 1.6,
  moonIntensity: 2.0,
  shadowMapSize: 512,
};

/** Black-body approximation (Tanner Helland), returns an sRGB-defined THREE.Color. */
export function kelvinToColor(kelvin: number): THREE.Color {
  const t = kelvin / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (v: number) => THREE.MathUtils.clamp(v, 0, 255) / 255;
  return new THREE.Color().setRGB(c(r), c(g), c(b), THREE.SRGBColorSpace);
}

export type ViewName = 'overview' | 'throne' | 'guard' | 'storage' | 'caves' | 'workshop';

/** Camera presets in tile coordinates. */
export const VIEWS: Record<ViewName, { label: string; target: [number, number, number]; dist: number; azimuth: number; polar: number }> = {
  overview: { label: 'Overview', target: [16.5, 0, 14.5], dist: 47, azimuth: 40, polar: 45 },
  throne: { label: 'Throne Hall', target: [20, 1, 17], dist: 20, azimuth: 30, polar: 52 },
  guard: { label: 'Guard Room', target: [7, 0.5, 15], dist: 16, azimuth: 35, polar: 46 },
  storage: { label: 'Stores & Barracks', target: [22, 0.8, 5], dist: 18, azimuth: 25, polar: 48 },
  caves: { label: 'Caverns', target: [7, 0, 23], dist: 17, azimuth: 30, polar: 42 },
  workshop: { label: 'Model Workshop', target: [6, 0.8, 5], dist: 14, azimuth: 18, polar: 66 },
};

/** Small deterministic PRNG (mulberry32) so the dungeon is identical on every load. */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
}
