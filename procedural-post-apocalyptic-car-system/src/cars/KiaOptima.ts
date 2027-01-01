import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { CarBase } from './CarBase';

export const OPTIMA_SPEC: CarSpec = {
  model: CarModel.KiaOptima, label: 'Kia Optima', bodyType: 'sedan',
  length: 4.855, width: 1.86, height: 1.465, wheelbase: 2.805, frontOverhang: 0.965,
  wheelRadius: 0.33, tyreWidth: 0.215, clearance: 0.15,
  belt: [[-0.5, 0.97], [-0.46, 1.04], [-0.33, 1.045], [-0.2, 1.01], [0, 0.945], [0.2, 0.9], [0.36, 0.815], [0.47, 0.72], [0.5, 0.67]],
  cowlZ: 0.205, roofFrontZ: 0.035, roofRearZ: -0.15, rearBaseZ: -0.33, bPillarZ: -0.045, roofHalfWidth: 0.59,
  noseRake: 0.16, tailRake: 0.08, noseBow: 0.24, tailBow: 0.18,
  spokes: 10, roofRails: false, cladding: false, sideSteps: false,
};

export class KiaOptima extends CarBase {
  constructor(config: CarInstanceConfig) {
    super(OPTIMA_SPEC, config);
  }

  protected buildFascia(): void {
    const { gloss, plastic, chrome, amber } = this.mats;
    const head = this.lampMaterial('head');
    this.frontPatch('head', 'lights', head, [[0.43, 0.545], [0.74, 0.545], [0.76, 0.665], [0.43, 0.635]], 0.012);
    this.wrapLamp(1, head, 0.42, 0.56, 0.665, 0.8);

    // Wide full-width tiger nose with diamond-mesh slats
    this.frontPatch('grille', 'trim', gloss, [[-0.4, 0.54], [0.4, 0.54], [0.43, 0.65], [-0.43, 0.65]], 0.01, false);
    this.line('grille', chrome, [[-0.4, 0.535], [-0.08, 0.535], [0, 0.56], [0.08, 0.535], [0.4, 0.535], [0.435, 0.65], [0.08, 0.65], [0, 0.625], [-0.08, 0.65], [-0.435, 0.65]], 0.012, true);
    this.slats(-0.36, 0.36, 15, 0.565, 0.625, 0.008);
    this.badge(0.68, 0.036, 1, 1.9);

    this.frontPatch('intake', 'trim', plastic, [[-0.4, 0.24], [0.4, 0.24], [0.34, 0.43], [-0.34, 0.43]], 0.014, false);
    this.bar(0.31, 0.35, 0.012, gloss, 0.022);
    this.frontPatch('curtain', 'trim', plastic, [[0.56, 0.26], [0.74, 0.28], [0.75, 0.48], [0.65, 0.45]], 0.015);
    this.line('curtain', chrome, [[0.57, 0.265], [0.73, 0.285], [0.74, 0.46]], 0.008);
    this.line('curtain', chrome, [[-0.57, 0.265], [-0.73, 0.285], [-0.74, 0.46]], 0.008);

    const tail = this.lampMaterial('tail');
    this.rearPatch('tail', tail, [[0.38, 0.83], [0.8, 0.79], [0.8, 0.93], [0.38, 0.9]]);
    this.wrapLamp(-1, tail, 0.34, 0.8, 0.93, 0.7);
    this.rearPatch('bar', tail, [[-0.38, 0.865], [0.38, 0.865], [0.38, 0.89], [-0.38, 0.89]], 0.012, false);
    this.rearPatch('tail', amber, [[0.62, 0.805], [0.76, 0.8], [0.76, 0.825], [0.62, 0.83]], 0.016);
    this.badge(0.95, 0.034, -1, 1.9);
    this.rearPatch('diffuser', plastic, [[-0.64, 0.27], [0.64, 0.27], [0.68, 0.46], [-0.68, 0.46]], 0.012, false, 'trim');
    this.rearPatch('strip', chrome, [[-0.6, 0.46], [0.6, 0.46], [0.6, 0.48], [-0.6, 0.48]], 0.018, false, 'trim');
  }
}
