import { CarModel, type CarInstanceConfig, type CarSpec } from '../types';
import { CarBase } from './CarBase';

export const OCTAVIA_SPEC: CarSpec = {
  model: CarModel.SkodaOctavia, label: 'Skoda Octavia', bodyType: 'liftback',
  length: 4.67, width: 1.814, height: 1.461, wheelbase: 2.686, frontOverhang: 0.92,
  wheelRadius: 0.316, tyreWidth: 0.205, clearance: 0.155,
  belt: [[-0.5, 0.98], [-0.47, 1.055], [-0.39, 1.075], [-0.25, 1.035], [0, 0.955], [0.2, 0.915], [0.35, 0.845], [0.46, 0.765], [0.5, 0.705]],
  cowlZ: 0.2, roofFrontZ: 0.045, roofRearZ: -0.18, rearBaseZ: -0.39, bPillarZ: -0.045, roofHalfWidth: 0.59,
  noseRake: 0.11, tailRake: 0.07, noseBow: 0.19, tailBow: 0.15,
  spokes: 5, roofRails: false, cladding: false, sideSteps: false,
};

export class SkodaOctavia extends CarBase {
  constructor(config: CarInstanceConfig) {
    super(OCTAVIA_SPEC, config);
  }

  protected buildFascia(): void {
    const { gloss, plastic, chrome, headOff } = this.mats;
    const head = this.lampMaterial('head');
    this.frontPatch('head', 'lights', head, [[0.4, 0.57], [0.74, 0.575], [0.75, 0.695], [0.38, 0.695]], 0.012);
    this.wrapLamp(1, head, 0.28, 0.59, 0.695);

    // Vertical-slat grille in a thick chrome surround
    this.frontPatch('grille', 'trim', gloss, [[-0.29, 0.51], [0.29, 0.51], [0.35, 0.69], [-0.35, 0.69]], 0.01, false);
    this.line('grille', chrome, [[-0.29, 0.51], [0.29, 0.51], [0.355, 0.64], [0.34, 0.695], [-0.34, 0.695], [-0.355, 0.64]], 0.017, true);
    this.slats(-0.28, 0.28, 13, 0.525, 0.68);
    this.badge(0.73, 0.042);

    this.frontPatch('intake', 'trim', plastic, [[-0.55, 0.25], [0.55, 0.25], [0.46, 0.44], [-0.46, 0.44]], 0.014, false);
    this.bar(0.345, 0.5, 0.016, gloss, 0.022);
    this.frontPatch('fogs', 'lights', headOff, [[0.56, 0.31], [0.7, 0.33], [0.7, 0.37], [0.57, 0.36]], 0.019);

    // C-shaped tail lamps
    const tail = this.lampMaterial('tail');
    this.rearPatch('tail', tail, [[0.44, 0.9], [0.77, 0.9], [0.77, 0.98], [0.42, 0.96]]);
    this.rearPatch('tail', tail, [[0.65, 0.76], [0.77, 0.76], [0.77, 0.9], [0.65, 0.9]]);
    this.rearPatch('tail', tail, [[0.5, 0.74], [0.77, 0.74], [0.77, 0.79], [0.53, 0.785]], 0.012);
    this.wrapLamp(-1, tail, 0.28, 0.76, 0.96, 0.65);
    this.badge(0.95, 0.04, -1);
    this.rearPatch('diffuser', plastic, [[-0.62, 0.29], [0.62, 0.29], [0.66, 0.45], [-0.66, 0.45]], 0.012, false, 'trim');
    this.rearPatch('strip', chrome, [[-0.55, 0.45], [0.55, 0.45], [0.55, 0.468], [-0.55, 0.468]], 0.018, false, 'trim');
  }
}
