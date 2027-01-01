import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { CarBase } from './CarBase';

export const CRETA_SPEC: CarSpec = {
  model: CarModel.HyundaiCreta, label: 'Hyundai Creta', bodyType: 'suv',
  length: 4.27, width: 1.78, height: 1.63, wheelbase: 2.59, frontOverhang: 0.84,
  wheelRadius: 0.345, tyreWidth: 0.215, clearance: 0.2,
  belt: [[-0.5, 1.04], [-0.45, 1.13], [-0.26, 1.13], [0, 1.065], [0.22, 1.025], [0.34, 0.975], [0.46, 0.9], [0.5, 0.835]],
  cowlZ: 0.215, roofFrontZ: 0.075, roofRearZ: -0.39, rearBaseZ: -0.47, bPillarZ: -0.045, roofHalfWidth: 0.6,
  noseRake: 0.12, tailRake: 0.07, noseBow: 0.2, tailBow: 0.14,
  spokes: 5, roofRails: true, cladding: true, sideSteps: false,
};

export class HyundaiCreta extends CarBase {
  constructor(config: CarInstanceConfig) {
    super(CRETA_SPEC, config);
  }

  protected buildFascia(): void {
    const { gloss, plastic, chrome, headOff, amber } = this.mats;
    const head = this.lampMaterial('head');
    this.frontPatch('head', 'lights', head, [[0.43, 0.7], [0.71, 0.68], [0.73, 0.825], [0.42, 0.8]], 0.012);
    this.wrapLamp(1, head, 0.28, 0.7, 0.82);

    this.frontPatch('grille', 'trim', gloss, [[-0.31, 0.53], [0.31, 0.53], [0.41, 0.79], [-0.41, 0.79]], 0.01, false);
    this.line('grille', chrome, [[-0.31, 0.53], [0.31, 0.53], [0.415, 0.7], [0.39, 0.795], [-0.39, 0.795], [-0.415, 0.7]], 0.013, true);
    for (const [y, w] of [[0.6, 0.34], [0.665, 0.375], [0.73, 0.39]]) this.bar(y, w, 0.022);
    this.badge(0.69, 0.052, 1, 1.45);

    this.frontPatch('intake', 'trim', plastic, [[-0.68, 0.24], [0.68, 0.24], [0.7, 0.49], [-0.7, 0.49]], 0.013, false);
    this.frontPatch('skid', 'trim', chrome, [[-0.36, 0.245], [0.36, 0.245], [0.42, 0.31], [-0.42, 0.31]], 0.022, false);
    this.frontPatch('fogs', 'lights', headOff, [[0.54, 0.33], [0.62, 0.33], [0.63, 0.46], [0.56, 0.46]], 0.022);

    const tail = this.lampMaterial('tail');
    this.rearPatch('tail', tail, [[0.52, 0.85], [0.76, 0.84], [0.76, 1.04], [0.45, 1.03]]);
    this.wrapLamp(-1, tail, 0.24, 0.86, 1.04);
    this.rearPatch('tail', amber, [[0.55, 0.87], [0.72, 0.865], [0.72, 0.9], [0.55, 0.905]], 0.016);
    this.badge(0.96, 0.045, -1, 1.45);
    this.rearPatch('diffuser', plastic, [[-0.72, 0.32], [0.72, 0.32], [0.74, 0.56], [-0.74, 0.56]], 0.014, false, 'trim');
    this.rearPatch('skid', chrome, [[-0.34, 0.33], [0.34, 0.33], [0.4, 0.39], [-0.4, 0.39]], 0.022, false, 'trim');
  }
}
