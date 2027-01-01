import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { CarBase } from './CarBase';

export const SOLARIS_SPEC: CarSpec = {
  model: CarModel.HyundaiSolaris, label: 'Hyundai Solaris', bodyType: 'sedan',
  length: 4.405, width: 1.729, height: 1.469, wheelbase: 2.6, frontOverhang: 0.84,
  wheelRadius: 0.316, tyreWidth: 0.195, clearance: 0.16,
  belt: [[-0.5, 0.99], [-0.455, 1.07], [-0.36, 1.075], [-0.24, 1.035], [0, 0.945], [0.22, 0.9], [0.35, 0.845], [0.46, 0.765], [0.5, 0.715]],
  cowlZ: 0.22, roofFrontZ: 0.05, roofRearZ: -0.165, rearBaseZ: -0.335, bPillarZ: -0.04, roofHalfWidth: 0.56,
  noseRake: 0.15, tailRake: 0.07, noseBow: 0.22, tailBow: 0.16,
  spokes: 10, roofRails: false, cladding: false, sideSteps: false,
};

export class HyundaiSolaris extends CarBase {
  constructor(config: CarInstanceConfig) {
    super(SOLARIS_SPEC, config);
  }

  protected buildFascia(): void {
    const { gloss, plastic, chrome, headOff, amber } = this.mats;
    const head = this.lampMaterial('head');
    this.frontPatch('head', 'lights', head, [[0.43, 0.59], [0.69, 0.56], [0.72, 0.71], [0.4, 0.675]], 0.012);
    this.wrapLamp(1, head, 0.34, 0.6, 0.71, 0.75);

    // Cascading hexagonal grille
    this.frontPatch('grille', 'trim', gloss, [[-0.29, 0.4], [0.29, 0.4], [0.41, 0.59], [-0.41, 0.59]], 0.01, false);
    this.frontPatch('grille', 'trim', gloss, [[-0.41, 0.59], [0.41, 0.59], [0.34, 0.67], [-0.34, 0.67]], 0.01, false);
    this.line('grille', chrome, [[-0.29, 0.4], [0.29, 0.4], [0.41, 0.59], [0.34, 0.67], [-0.34, 0.67], [-0.41, 0.59]], 0.011, true);
    for (const [y, w] of [[0.46, 0.31], [0.525, 0.35], [0.59, 0.39]]) this.bar(y, w, 0.014);
    this.badge(0.71, 0.038, 1, 1.5);

    this.frontPatch('intake', 'trim', plastic, [[-0.5, 0.25], [0.5, 0.25], [0.44, 0.35], [-0.44, 0.35]], 0.014, false);
    this.frontPatch('fogs', 'trim', plastic, [[0.52, 0.3], [0.69, 0.3], [0.7, 0.52], [0.61, 0.5]], 0.015);
    this.frontPatch('fogs', 'lights', headOff, [[0.58, 0.36], [0.66, 0.36], [0.66, 0.41], [0.59, 0.41]], 0.021);

    // Boomerang tail lamps joined by a chrome strip
    const tail = this.lampMaterial('tail');
    this.rearPatch('tail', tail, [[0.5, 0.78], [0.72, 0.7], [0.74, 0.94], [0.36, 0.91]]);
    this.wrapLamp(-1, tail, 0.3, 0.75, 0.93, 0.7);
    this.rearPatch('tail', amber, [[0.55, 0.795], [0.69, 0.765], [0.69, 0.8], [0.55, 0.825]], 0.016);
    this.rearPatch('strip', chrome, [[-0.36, 0.885], [0.36, 0.885], [0.36, 0.91], [-0.36, 0.91]], 0.014, false, 'trim');
    this.badge(0.965, 0.034, -1, 1.5);
    this.rearPatch('diffuser', plastic, [[-0.58, 0.29], [0.58, 0.29], [0.63, 0.48], [-0.63, 0.48]], 0.012, false, 'trim');
  }
}
