import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { CarBase } from './CarBase';

export const TIGUAN_SPEC: CarSpec = {
  model: CarModel.VolkswagenTiguan, label: 'VW Tiguan', bodyType: 'suv',
  length: 4.486, width: 1.839, height: 1.673, wheelbase: 2.681, frontOverhang: 0.885,
  wheelRadius: 0.35, tyreWidth: 0.235, clearance: 0.2,
  belt: [[-0.5, 1.07], [-0.45, 1.155], [-0.26, 1.15], [0, 1.09], [0.215, 1.05], [0.36, 0.995], [0.47, 0.93], [0.5, 0.87]],
  cowlZ: 0.215, roofFrontZ: 0.07, roofRearZ: -0.405, rearBaseZ: -0.475, bPillarZ: -0.045, roofHalfWidth: 0.62,
  noseRake: 0.08, tailRake: 0.06, noseBow: 0.16, tailBow: 0.12,
  spokes: 5, roofRails: true, cladding: true, sideSteps: false,
};

export class VolkswagenTiguan extends CarBase {
  constructor(config: CarInstanceConfig) {
    super(TIGUAN_SPEC, config);
  }

  protected buildFascia(): void {
    const { gloss, plastic, chrome, headOff, amber } = this.mats;
    const head = this.lampMaterial('head');
    this.frontPatch('head', 'lights', head, [[0.43, 0.715], [0.76, 0.71], [0.76, 0.845], [0.43, 0.845]], 0.012);
    this.wrapLamp(1, head, 0.25, 0.72, 0.845);

    // Horizontal-bar grille flowing into the lamps
    this.frontPatch('grille', 'trim', gloss, [[-0.42, 0.71], [0.42, 0.71], [0.42, 0.85], [-0.42, 0.85]], 0.01, false);
    for (const y of [0.72, 0.762, 0.804, 0.846]) this.bar(y, 0.43, 0.014);
    this.badge(0.785, 0.062);

    this.frontPatch('upperIntake', 'trim', gloss, [[-0.36, 0.52], [0.36, 0.52], [0.4, 0.63], [-0.4, 0.63]], 0.012, false);
    this.frontPatch('intake', 'trim', plastic, [[-0.68, 0.24], [0.68, 0.24], [0.72, 0.47], [-0.72, 0.47]], 0.013, false);
    this.bar(0.33, 0.45, 0.018, chrome, 0.022);
    this.frontPatch('fogs', 'lights', headOff, [[0.53, 0.36], [0.68, 0.36], [0.68, 0.41], [0.53, 0.41]], 0.022);

    const tail = this.lampMaterial('tail');
    this.rearPatch('tail', tail, [[0.43, 0.87], [0.79, 0.87], [0.79, 1.02], [0.43, 1.0]]);
    this.wrapLamp(-1, tail, 0.26, 0.88, 1.03);
    this.rearPatch('tail', amber, [[0.47, 0.9], [0.62, 0.9], [0.62, 0.925], [0.47, 0.925]], 0.016);
    this.badge(1.01, 0.058, -1);
    this.rearPatch('diffuser', plastic, [[-0.74, 0.32], [0.74, 0.32], [0.76, 0.55], [-0.76, 0.55]], 0.014, false, 'trim');
    this.rearPatch('strip', chrome, [[-0.5, 0.37], [0.5, 0.37], [0.5, 0.4], [-0.5, 0.4]], 0.022, false, 'trim');
  }
}
