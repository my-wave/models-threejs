/** Factory + registry for all eight models. */
import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { BMWX5, X5_SPEC } from './BMWX5';
import type { CarBase } from './CarBase';
import { CRETA_SPEC, HyundaiCreta } from './HyundaiCreta';
import { HyundaiSolaris, SOLARIS_SPEC } from './HyundaiSolaris';
import { KIA_RIO_SPEC, KiaRio } from './KiaRio';
import { KiaOptima, OPTIMA_SPEC } from './KiaOptima';
import { OCTAVIA_SPEC, SkodaOctavia } from './SkodaOctavia';
import { LAND_CRUISER_SPEC, ToyotaLandCruiser } from './ToyotaLandCruiser';
import { TIGUAN_SPEC, VolkswagenTiguan } from './VolkswagenTiguan';

export const CAR_REGISTRY: Record<CarModel, { spec: CarSpec; create: (c: CarInstanceConfig) => CarBase }> = {
  [CarModel.KiaRio]: { spec: KIA_RIO_SPEC, create: (c) => new KiaRio(c) },
  [CarModel.HyundaiCreta]: { spec: CRETA_SPEC, create: (c) => new HyundaiCreta(c) },
  [CarModel.HyundaiSolaris]: { spec: SOLARIS_SPEC, create: (c) => new HyundaiSolaris(c) },
  [CarModel.SkodaOctavia]: { spec: OCTAVIA_SPEC, create: (c) => new SkodaOctavia(c) },
  [CarModel.KiaOptima]: { spec: OPTIMA_SPEC, create: (c) => new KiaOptima(c) },
  [CarModel.VolkswagenTiguan]: { spec: TIGUAN_SPEC, create: (c) => new VolkswagenTiguan(c) },
  [CarModel.ToyotaLandCruiser]: { spec: LAND_CRUISER_SPEC, create: (c) => new ToyotaLandCruiser(c) },
  [CarModel.BMWX5]: { spec: X5_SPEC, create: (c) => new BMWX5(c) },
};

export function createCar(config: CarInstanceConfig): CarBase {
  return CAR_REGISTRY[config.model].create(config).build();
}
