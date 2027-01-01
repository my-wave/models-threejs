/**
 * Rolls a randomised damage configuration per car instance: missing / flat
 * wheels, flipped or on-side pose, crashes, broken windows, missing panels,
 * rust level and paint fade. CarBase consumes the result.
 */
import * as THREE from 'three';
import { CAR_PALETTES, weatheredVariant } from '../palettes/CarColors';
import {
  DamageState, Season, type CarInstanceConfig, type CarModel, type WheelName,
  type WheelPosition, type WindowName, type WindowState,
} from '../types';
import { createRng } from './DeformationManager';

export interface DamageRequest {
  model: CarModel;
  state: DamageState;
  season: Season;
  seed: number;
  position: THREE.Vector3;
  rotationY: number;
  /** For flipped cars: lie on a side instead of the roof. */
  onSide?: boolean;
}

export const DAMAGE_LABELS: Record<DamageState, string> = {
  [DamageState.Pristine]: 'Pristine',
  [DamageState.LightlyDamaged]: 'Worn',
  [DamageState.HeavilyDamaged]: 'Wrecked',
  [DamageState.Totaled]: 'Totaled',
  [DamageState.Flipped]: 'Flipped',
  [DamageState.Burned]: 'Burned out',
};

const WHEELS: WheelName[] = ['FL', 'FR', 'RL', 'RR'];
const WINDOWS: WindowName[] = ['windshield', 'frontLeft', 'frontRight', 'rearLeft', 'rearRight', 'rearWindow'];

export function createDamageConfig(req: DamageRequest): CarInstanceConfig {
  const { model, state, season, seed } = req;
  const rng = createRng(seed);
  const range = (a: number, b: number) => a + (b - a) * rng();
  const chance = (p: number) => rng() < p;
  const int = (a: number, b: number) => Math.floor(range(a, b + 0.999));
  const pick = <T,>(items: T[], n: number): Set<T> => {
    const copy = [...items];
    const out = new Set<T>();
    while (out.size < n && copy.length) out.add(copy.splice(Math.floor(rng() * copy.length), 1)[0]);
    return out;
  };

  const palette = CAR_PALETTES[model];
  const paint = palette[Math.floor(rng() * palette.length)];

  // Per-state envelope
  const P = {
    [DamageState.Pristine]:       { rust: [0.03, 0.1], fade: [0.0, 0.12], dent: [0, 0], gone: [0, 0], flat: [0, 0], broken: [0, 0] },
    [DamageState.LightlyDamaged]: { rust: [0.22, 0.38], fade: [0.25, 0.55], dent: [0.15, 0.3], gone: [0, 0], flat: [0, 2], broken: [0, 1] },
    [DamageState.HeavilyDamaged]: { rust: [0.45, 0.65], fade: [0.4, 0.75], dent: [0.6, 0.8], gone: [1, 2], flat: [1, 2], broken: [2, 4] },
    [DamageState.Totaled]:        { rust: [0.62, 0.85], fade: [0.4, 0.8], dent: [0.85, 1], gone: [2, 4], flat: [1, 2], broken: [5, 6] },
    [DamageState.Flipped]:        { rust: [0.3, 0.55], fade: [0.2, 0.5], dent: [0.4, 0.65], gone: [0, 1], flat: [0, 1], broken: [3, 5] },
    [DamageState.Burned]:         { rust: [0.7, 0.9], fade: [0.5, 0.9], dent: [0.25, 0.45], gone: [0, 2], flat: [4, 4], broken: [6, 6] },
  }[state];

  const flipped = state === DamageState.Flipped && !req.onSide;
  const onSide = state === DamageState.Flipped && !!req.onSide;
  const severe = state === DamageState.HeavilyDamaged || state === DamageState.Totaled;

  const missingSet = pick(WHEELS, int(P.gone[0], P.gone[1]));
  const flatSet = pick(WHEELS.filter((w) => !missingSet.has(w)), int(P.flat[0], P.flat[1]));
  const wheels: WheelPosition[] = WHEELS.map((name) => ({
    name,
    offset: new THREE.Vector3(),
    exists: !missingSet.has(name),
    flat: flatSet.has(name),
    isBlock: missingSet.has(name) && !flipped && !onSide && chance(0.5),
  }));

  const brokenSet = pick(WINDOWS, int(P.broken[0], P.broken[1]));
  const windows: WindowState[] = WINDOWS.map((name) => {
    const broken = brokenSet.has(name);
    const missing =
      (state === DamageState.Burned && name !== 'windshield') ||
      (broken && name !== 'windshield' && chance(0.25));
    return { name, broken, missing, frosted: season === Season.Winter && chance(0.35) };
  });

  const doors = pick(
    ['FL', 'FR', 'RL', 'RR'],
    severe ? int(1, 2) : state === DamageState.Burned ? int(0, 2) : 0,
  );

  return {
    model,
    season,
    damage: state,
    color: weatheredVariant(paint.hex, state === DamageState.Pristine ? 0 : range(P.fade[0], P.fade[1]) * 0.6),
    colorName: paint.name,
    rustLevel: range(P.rust[0], P.rust[1]),
    paintFade: range(P.fade[0], P.fade[1]),
    dentIntensity: range(P.dent[0], P.dent[1]),
    position: req.position.clone(),
    rotationY: req.rotationY,
    flipped,
    onSide,
    missingHood: severe ? chance(state === DamageState.Totaled ? 0.8 : 0.6) : state === DamageState.Burned && chance(0.5),
    missingDoorFL: doors.has('FL'),
    missingDoorFR: doors.has('FR'),
    missingDoorRL: doors.has('RL'),
    missingDoorRR: doors.has('RR'),
    missingTrunk: state === DamageState.Totaled ? chance(0.6) : severe && chance(0.3),
    crashFront: severe || (state === DamageState.Flipped && chance(0.5)),
    crashRear: state === DamageState.Totaled ? chance(0.6) : state === DamageState.HeavilyDamaged && chance(0.25),
    roofCrush: flipped ? range(0.22, 0.4) : onSide ? range(0.05, 0.18) : state === DamageState.Totaled ? range(0.12, 0.35) : 0,
    burned: state === DamageState.Burned,
    headlightsOn: state === DamageState.Pristine || (state === DamageState.LightlyDamaged && chance(0.5)),
    seed,
    wheels,
    windows,
  };
}
