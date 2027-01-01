import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { CarBase } from './CarBase';

export const LAND_CRUISER_SPEC: CarSpec = {
  model: CarModel.ToyotaLandCruiser, label: 'Toyota Land Cruiser 200', bodyType: 'suv',
  length: 4.95, width: 1.98, height: 1.945, wheelbase: 2.85, frontOverhang: 0.975,
  wheelRadius: 0.4, tyreWidth: 0.285, clearance: 0.27,
  belt: [[-0.5, 1.23], [-0.46, 1.31], [-0.26, 1.31], [0, 1.28], [0.2, 1.25], [0.36, 1.2], [0.47, 1.13], [0.5, 1.05]],
  cowlZ: 0.2, roofFrontZ: 0.095, roofRearZ: -0.44, rearBaseZ: -0.478, bPillarZ: -0.045, roofHalfWidth: 0.71,
  noseRake: 0.08, tailRake: 0.05, noseBow: 0.15, tailBow: 0.09,
  spokes: 6, roofRails: true, cladding: true, sideSteps: true,
};

export class ToyotaLandCruiser extends CarBase {
  constructor(config: CarInstanceConfig) {
    super(LAND_CRUISER_SPEC, config);
  }

  protected buildFascia(): void {
    const { gloss, plastic, chrome, headOff, amber } = this.mats;
    const head = this.lampMaterial('head');
    this.frontPatch('head', 'lights', head, [[0.52, 0.86], [0.83, 0.85], [0.83, 1.03], [0.5, 1.03]], 0.012);
    this.wrapLamp(1, head, 0.3, 0.86, 1.03, 0.5);

    // Huge chrome-barred trapezoid grille
    this.frontPatch('grille', 'trim', gloss, [[-0.38, 0.7], [0.38, 0.7], [0.49, 1.05], [-0.49, 1.05]], 0.01, false);
    this.line('grille', chrome, [[-0.38, 0.7], [0.38, 0.7], [0.495, 1.05], [-0.495, 1.05]], 0.024, true);
    for (const [y, w] of [[0.775, 0.39], [0.85, 0.415], [0.925, 0.44], [1.0, 0.46]]) this.bar(y, w, 0.03);
    this.badge(0.89, 0.075, 1, 1.35);

    this.frontPatch('intake', 'trim', plastic, [[-0.82, 0.31], [0.82, 0.31], [0.84, 0.62], [-0.84, 0.62]], 0.013, false);
    this.frontPatch('skid', 'trim', chrome, [[-0.4, 0.32], [0.4, 0.32], [0.48, 0.44], [-0.48, 0.44]], 0.024, false);
    this.frontPatch('fogs', 'lights', headOff, [[0.62, 0.48], [0.78, 0.48], [0.78, 0.57], [0.62, 0.57]], 0.024);

    const tail = this.lampMaterial('tail');
    this.rearPatch('tail', tail, [[0.6, 0.93], [0.87, 0.92], [0.87, 1.22], [0.5, 1.21]]);
    this.wrapLamp(-1, tail, 0.22, 0.93, 1.22, 0.4);
    this.rearPatch('tail', amber, [[0.64, 0.97], [0.82, 0.965], [0.82, 1.02], [0.64, 1.025]], 0.017);
    this.rearPatch('strip', chrome, [[-0.48, 1.1], [0.48, 1.1], [0.48, 1.15], [-0.48, 1.15]], 0.016, false, 'trim');
    this.badge(1.05, 0.055, -1, 1.35);
    this.rearPatch('diffuser', plastic, [[-0.86, 0.38], [0.86, 0.38], [0.88, 0.68], [-0.88, 0.68]], 0.018, false, 'trim');
  }
}
