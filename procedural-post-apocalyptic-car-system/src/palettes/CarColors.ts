import * as THREE from 'three';
import { CarModel } from '../types';

export { RUST_COLORS } from './RustColors';

export interface PaintEntry {
  name: string;
  hex: string;
}

export const CAR_PALETTES: Record<CarModel, PaintEntry[]> = {
  [CarModel.KiaRio]: [
    { name: 'Fiery Red',          hex: '#C8102E' },
    { name: 'Galactic Blue',      hex: '#1B3A5C' },
    { name: 'Clear White',        hex: '#E8E8E8' },
    { name: 'Deep Forest Green',  hex: '#2D4A22' },
  ],
  [CarModel.HyundaiSolaris]: [
    { name: 'Sonata Silver',      hex: '#A8A9AD' },
    { name: 'Pure White',         hex: '#F0F0F0' },
    { name: 'Dragon Brown',       hex: '#5C4033' },
    { name: 'Phantom Black',      hex: '#1A1A1A' },
  ],
  [CarModel.HyundaiCreta]: [
    { name: 'Star Dust Grey',     hex: '#6B6E73' },
    { name: 'Polar White',        hex: '#E5E7EB' },
    { name: 'Red Passion',        hex: '#B22222' },
    { name: 'Titan Grey',         hex: '#48494B' },
  ],
  [CarModel.SkodaOctavia]: [
    { name: 'Race Blue',          hex: '#1E3F66' },
    { name: 'Brilliant Silver',   hex: '#C0C0C0' },
    { name: 'Meteor Grey',        hex: '#55585B' },
    { name: 'Steel Grey',         hex: '#71797E' },
  ],
  [CarModel.KiaOptima]: [
    { name: 'Sparkling Silver',   hex: '#BCC0C4' },
    { name: 'Ebony Black',        hex: '#0D0D0D' },
    { name: 'Gravity Blue',       hex: '#1A2E5A' },
    { name: 'Platinum Gold',      hex: '#C5B358' },
  ],
  [CarModel.VolkswagenTiguan]: [
    { name: 'Pure White',         hex: '#FFFFFF' },
    { name: 'Deep Black Pearl',   hex: '#151515' },
    { name: 'Indium Grey',        hex: '#7D868D' },
    { name: 'Cardinal Red',       hex: '#A52A2A' },
  ],
  [CarModel.ToyotaLandCruiser]: [
    { name: 'Blizzard Pearl',     hex: '#D6D2C4' },
    { name: 'Magnetic Grey',      hex: '#66696B' },
    { name: 'Attitude Black',     hex: '#101010' },
    { name: 'Tuscan Brown',       hex: '#7B5B3A' },
  ],
  [CarModel.BMWX5]: [
    { name: 'Alpine White',       hex: '#F2F2F2' },
    { name: 'Mineral White',      hex: '#E0DFDB' },
    { name: 'Carbon Black',       hex: '#1C1C1C' },
    { name: 'Sophisto Grey',      hex: '#4A4E52' },
  ],
};

/**
 * Weathered variant of a factory colour: pigment loses saturation, drifts
 * towards a chalky tone and picks up a faint warm oxide cast.
 * `amount` is 0 (factory) … 1 (abandoned for decades).
 */
export function weatheredVariant(hex: string, amount: number): THREE.Color {
  const color = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl, THREE.SRGBColorSpace);
  color.setHSL(
    hsl.h,
    hsl.s * (1 - 0.4 * amount),
    THREE.MathUtils.lerp(hsl.l, 0.46, 0.22 * amount),
    THREE.SRGBColorSpace,
  );
  return color.lerp(new THREE.Color('#8a7660'), 0.1 * amount);
}

/** Pick a random factory colour for a model. */
export function getRandomPaint(model: CarModel, rng: () => number = Math.random): PaintEntry {
  const palette = CAR_PALETTES[model];
  return palette[Math.floor(rng() * palette.length)];
}

export function getRandomColor(model: CarModel, rng: () => number = Math.random): THREE.Color {
  return new THREE.Color(getRandomPaint(model, rng).hex);
}
