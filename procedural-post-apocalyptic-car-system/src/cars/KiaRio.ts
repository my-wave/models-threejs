import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { CarBase } from './CarBase';

export const KIA_RIO_SPEC: CarSpec = {
  model: CarModel.KiaRio, label: 'Kia Rio', bodyType: 'sedan',
  length: 4.4, width: 1.74, height: 1.47, wheelbase: 2.6, frontOverhang: 0.83,
  wheelRadius: 0.31, tyreWidth: 0.185, clearance: 0.16,
  belt: [[-0.5, 0.97], [-0.46, 1.04], [-0.34, 1.05], [-0.22, 1.02], [0, 0.955], [0.21, 0.915], [0.33, 0.855], [0.45, 0.765], [0.5, 0.7]],
  cowlZ: 0.21, roofFrontZ: 0.05, roofRearZ: -0.17, rearBaseZ: -0.32, bPillarZ: -0.045, roofHalfWidth: 0.575,
  noseRake: 0.17, tailRake: 0.09, noseBow: 0.24, tailBow: 0.17,
  spokes: 8, roofRails: false, cladding: false, sideSteps: false,
};

export class KiaRio extends CarBase {
  constructor(config: CarInstanceConfig) {
    super(KIA_RIO_SPEC, config);
  }

  protected buildFascia(): void {
    const { gloss, plastic, chrome, amber } = this.mats;
    // Headlamps swept back from a slim "tiger nose"
    const head = this.lampMaterial('head');
    this.frontPatch('head', 'lights', head, [[0.37, 0.575], [0.7, 0.575], [0.72, 0.69], [0.37, 0.655]], 0.012);
    this.wrapLamp(1, head, 0.3, 0.59, 0.69);

    this.frontPatch('grille', 'trim', gloss, [[-0.34, 0.575], [0.34, 0.575], [0.36, 0.65], [-0.36, 0.65]], 0.009, false);
    this.line('grille', chrome, [[-0.34, 0.575], [-0.07, 0.575], [0, 0.592], [0.07, 0.575], [0.34, 0.575], [0.365, 0.65], [0.07, 0.65], [0, 0.633], [-0.07, 0.65], [-0.365, 0.65]], 0.009, true);
    this.badge(0.7, 0.036, 1, 1.9);

    // Lower intake and fog lamp pods
    this.frontPatch('intake', 'trim', plastic, [[-0.45, 0.27], [0.45, 0.27], [0.34, 0.47], [-0.34, 0.47]], 0.015, false);
    this.bar(0.33, 0.38, 0.012, gloss, 0.022);
    this.bar(0.39, 0.34, 0.012, gloss, 0.022);
    this.frontPatch('fogs', 'trim', plastic, [[0.5, 0.29], [0.7, 0.31], [0.69, 0.47], [0.57, 0.46]], 0.015);
    this.frontPatch('fogs', 'lights', amber, [[0.57, 0.35], [0.65, 0.36], [0.65, 0.39], [0.58, 0.385]], 0.021);

    const tail = this.lampMaterial('tail');
    this.rearPatch('tail', tail, [[0.4, 0.76], [0.74, 0.74], [0.74, 0.9], [0.4, 0.88]]);
    this.wrapLamp(-1, tail, 0.26, 0.75, 0.9);
    this.rearPatch('tail', this.mats.headOff, [[0.43, 0.77], [0.64, 0.765], [0.64, 0.795], [0.43, 0.8]], 0.016);
    this.badge(0.9, 0.034, -1, 1.9);
    this.rearPatch('diffuser', plastic, [[-0.6, 0.29], [0.6, 0.29], [0.64, 0.47], [-0.64, 0.47]], 0.012, false, 'trim');
  }
}
