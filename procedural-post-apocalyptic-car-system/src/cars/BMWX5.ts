import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { CarBase, type P2 } from './CarBase';

export const X5_SPEC: CarSpec = {
  model: CarModel.BMWX5, label: 'BMW X5', bodyType: 'suv',
  length: 4.922, width: 2.004, height: 1.745, wheelbase: 2.975, frontOverhang: 0.89,
  wheelRadius: 0.39, tyreWidth: 0.265, clearance: 0.21,
  belt: [[-0.5, 1.08], [-0.445, 1.17], [-0.22, 1.18], [0.03, 1.11], [0.18, 1.08], [0.36, 1.015], [0.47, 0.94], [0.5, 0.875]],
  cowlZ: 0.175, roofFrontZ: 0.025, roofRearZ: -0.375, rearBaseZ: -0.47, bPillarZ: -0.07, roofHalfWidth: 0.66,
  noseRake: 0.11, tailRake: 0.08, noseBow: 0.2, tailBow: 0.16,
  spokes: 10, roofRails: true, cladding: true, sideSteps: true,
};

export class BMWX5 extends CarBase {
  constructor(config: CarInstanceConfig) {
    super(X5_SPEC, config);
  }

  protected buildFascia(): void {
    const { gloss, plastic, chrome, headOff, amber } = this.mats;
    const head = this.lampMaterial('head');
    this.frontPatch('head', 'lights', head, [[0.47, 0.75], [0.82, 0.755], [0.83, 0.87], [0.47, 0.855]], 0.012);
    this.wrapLamp(1, head, 0.34, 0.77, 0.875, 0.65);

    // Twin kidney grilles
    for (const side of [1, -1]) {
      this.frontPatch('grille', 'trim', gloss, [
        [side * 0.035, 0.63], [side * 0.36, 0.65], [side * 0.42, 0.86], [side * 0.035, 0.88],
      ], 0.01, false);
      const frame: P2[] = [[0.035, 0.65], [0.08, 0.625], [0.31, 0.64], [0.425, 0.76], [0.4, 0.865], [0.06, 0.885], [0.035, 0.855]];
      this.line('grille', chrome, frame.map(([x, y]) => [x * side, y] as P2), 0.017, true);
      this.slats(side * 0.09, side * 0.36, 6, 0.665, 0.845, 0.013);
    }
    this.badge(0.925, 0.042);

    this.frontPatch('intake', 'trim', plastic, [[-0.48, 0.25], [0.48, 0.25], [0.44, 0.5], [-0.44, 0.5]], 0.013, false);
    this.frontPatch('ducts', 'trim', plastic, [[0.6, 0.3], [0.83, 0.34], [0.84, 0.62], [0.64, 0.56]], 0.014);
    this.frontPatch('skid', 'trim', chrome, [[-0.42, 0.25], [0.42, 0.25], [0.46, 0.32], [-0.46, 0.32]], 0.022, false);
    this.frontPatch('fogs', 'lights', headOff, [[0.66, 0.45], [0.8, 0.47], [0.8, 0.5], [0.66, 0.48]], 0.022);

    // L-shaped tail lamps
    const tail = this.lampMaterial('tail');
    this.rearPatch('tail', tail, [[0.4, 1.0], [0.88, 0.99], [0.88, 1.09], [0.4, 1.06]]);
    this.rearPatch('tail', tail, [[0.74, 0.9], [0.88, 0.89], [0.88, 0.99], [0.74, 1.0]]);
    this.wrapLamp(-1, tail, 0.38, 0.94, 1.09, 0.7);
    this.rearPatch('tail', amber, [[0.5, 1.01], [0.68, 1.01], [0.68, 1.03], [0.5, 1.03]], 0.017);
    this.badge(1.03, 0.055, -1);
    this.rearPatch('diffuser', plastic, [[-0.82, 0.34], [0.82, 0.34], [0.85, 0.62], [-0.85, 0.62]], 0.014, false, 'trim');
    this.rearPatch('tips', chrome, [[0.45, 0.4], [0.68, 0.4], [0.68, 0.48], [0.45, 0.48]], 0.022, true, 'trim');
  }
}
