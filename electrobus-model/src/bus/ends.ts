import * as THREE from "three";
import type { Materials } from "./materials";
import { HW, Y, type Variant } from "./spec";
import { box, endPatch, gridGeometry, mesh, noseX, sideRearX, tailX, tube, v3 } from "./geo";
import { blueIconsTex, decalMat, ledMat, ledSignTex, pinLogoTex, plateTex, textTex } from "./textures";

const front = (z0: number, z1: number, y0: number | ((z: number) => number), y1: number | ((z: number) => number), mat: THREE.Material, off = 0) => {
  const me = mesh(endPatch(1, z0, z1, y0, y1, off), mat);
  return me;
};

function decalFront(map: THREE.Texture, zc: number, yc: number, w: number, h: number, off = 0.022) {
  const me = new THREE.Mesh(endPatch(1, zc - w / 2, zc + w / 2, yc - h / 2, yc + h / 2, off), decalMat(map));
  me.renderOrder = 3;
  return me;
}

/** Round LED projector with chrome bezel and glass lens, facing forward. */
function projector(m: Materials, z: number, y: number, r: number) {
  const g = new THREE.Group();
  const x = noseX(z, y) + 0.018;
  const bez = mesh(new THREE.TorusGeometry(r, r * 0.22, 12, 32), m.chrome);
  bez.rotation.y = Math.PI / 2;
  const core = mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.02, 32), m.headlight);
  core.rotation.z = Math.PI / 2;
  const lens = mesh(new THREE.SphereGeometry(r * 0.9, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), m.lens, false);
  lens.rotation.z = -Math.PI / 2;
  lens.scale.y = 0.4;
  lens.position.x = 0.008;
  g.add(bez, core, lens);
  g.position.set(x, y, z);
  g.rotation.y = Math.abs(z) > HW - 0.3 ? -Math.sign(z) * 0.35 : 0;
  return g;
}

const onNose = (z: number, y: number, off = 0.025) => v3(noseX(z, y) + off, y, z);

export function createFront(m: Materials, variant: Variant) {
  const g = new THREE.Group();
  const isNew = variant === "new";
  const W = HW;
  const inner = HW - 0.085; // windscreen half width inside blue corner posts

  // Bumper & lower fascia (blue)
  const maskBottom = isNew ? (z: number) => 0.74 + 0.14 * Math.min(1, Math.abs(z) / 1.0) ** 3 : () => 0.66;
  g.add(front(-W, W, Y.floor, maskBottom, m.blue));
  // Black mask
  g.add(front(-inner, inner, maskBottom, 1.38, m.black, 0.002));
  // Windscreen
  const ws = front(-inner, inner, 1.38, 2.56, m.windscreen);
  ws.castShadow = false;
  g.add(ws);
  // Destination-sign glass area and black forehead
  g.add(front(-inner, inner, 2.56, Y.signTop, m.black, 0.002));
  // Blue corner posts
  for (const s of [-1, 1]) {
    const a = s > 0 ? inner : -W;
    const b = s > 0 ? W : -inner;
    g.add(front(a, b, maskBottom, isNew ? Y.signTop : 2.62, m.blue, 0.003));
    if (!isNew) g.add(front(a, b, 2.62, Y.signTop, m.black, 0.003));
  }

  // Frit / gaskets
  for (const y of [1.385, 2.555]) {
    const pts = Array.from({ length: 25 }, (_, i) => onNose(-inner + (i / 24) * inner * 2, y, 0.004));
    g.add(tube(pts, 0.014, m.matte, 48));
  }
  for (const z of [-inner, inner])
    g.add(tube(Array.from({ length: 10 }, (_, i) => onNose(z, 1.38 + (i / 9) * 1.66, 0.006)), 0.012, m.matte, 24));

  // Front roof cap (rounded dome flowing back to the roof deck)
  const cap = gridGeometry(48, 14, (u, v) => {
    const z = W - u * W * 2;
    const edge = Math.max(0, (Math.abs(z) - (W - 0.3)) / 0.3);
    const x0 = noseX(z, Y.signTop);
    const x = x0 + (4.15 - x0) * v;
    const y = Y.signTop + 0.165 * Math.sin((Math.min(v * 2.2, 1) * Math.PI) / 2) * (1 - edge * edge * 0.75);
    return v3(x, y, z);
  }, true);
  g.add(mesh(cap, isNew ? m.black : m.matte));
  g.add(box(0.04, 0.2, W * 2 - 0.2, m.matte, 4.15, 3.1, 0));
  // Roof marker lamps
  for (const z of [-1.0, 1.0]) g.add(box(0.05, 0.035, 0.11, m.drl, noseX(z, 2.99) + 0.012, 2.99, z, 0.012));

  // LED destination sign
  const sign = new THREE.Mesh(
    endPatch(1, -0.88, 0.88, 2.62, 2.93, 0.02),
    ledMat(ledSignTex(1100, 200, isNew ? "73" : "76", isNew ? ["ВДНХ-южная", "6 мкр. Бибирева"] : ["Холмогорская ул.", "М. ВДНХ"])),
  );
  g.add(sign);

  // Wipers
  for (const [zp, zt] of [
    [0.55, -0.25],
    [-0.75, -0.1],
  ]) {
    g.add(tube([onNose(zp, 1.32, 0.04), onNose((zp + zt) / 2, 1.5, 0.06), onNose(zt, 1.66, 0.045)], 0.012, m.matte, 16));
    g.add(tube([onNose(zt + 0.42, 1.55, 0.03), onNose(zt, 1.66, 0.035), onNose(zt - 0.42, 1.73, 0.03)], 0.014, m.rubber, 16));
  }

  if (!isNew) {
    // Vertical headlight clusters with diagonal LED blades (430xxx)
    for (const s of [-1, 1]) {
      projector(m, s * 1.04, 0.84, 0.062);
      g.add(projector(m, s * 0.99, 0.82, 0.062));
      g.add(projector(m, s * 1.035, 1.0, 0.058));
      g.add(projector(m, s * 1.09, 1.17, 0.042));
      g.add(tube([onNose(s * 0.74, 0.68), onNose(s * 0.82, 0.95), onNose(s * 0.9, 1.27)], 0.017, m.drl, 16));
      g.add(box(0.03, 0.06, 0.09, m.amber, noseX(s * 1.11, 0.73) + 0.01, 0.73, s * 1.11, 0.015));
    }
  } else {
    // Slim horizontal headlights with chrome brow (431xxx)
    for (const s of [-1, 1]) {
      g.add(tube([onNose(s * 0.84, 1.17), onNose(s * 1.0, 1.19), onNose(s * 1.14, 1.23), onNose(s * 1.21, 1.3)], 0.014, m.drl, 32));
      g.add(tube([onNose(s * 0.82, 1.215, 0.022), onNose(s * 1.0, 1.235, 0.022), onNose(s * 1.13, 1.285, 0.022)], 0.012, m.chrome, 32));
      for (const [z, y] of [
        [0.91, 1.09],
        [1.02, 1.11],
        [1.13, 1.14],
      ])
        g.add(projector(m, s * z, y, 0.04));
      g.add(box(0.03, 0.04, 0.2, m.drl, noseX(s * 0.92, 0.6) + 0.008, 0.6, s * 0.92, 0.012));
    }
    // Lower central air intake
    g.add(front(-0.62, 0.62, 0.72, 0.84, m.black, 0.01));
  }

  // Fleet number, pin logo, accessibility icons, plate. Screen-left = +Z.
  const num = isNew ? "431684" : "430212";
  g.add(decalFront(textTex([num], 256, 80, { weight: 700, size: 68 }), -0.6, 1.16, 0.44, 0.14));
  g.add(decalFront(pinLogoTex(), 0, isNew ? 1.04 : 0.98, 0.24, 0.24));
  g.add(decalFront(blueIconsTex(["walk", "wheelchair", "stroller"]), 0.53, 1.12, 0.45, 0.15));
  g.add(decalFront(plateTex(isNew ? "РВ 690" : "НУ 704", "77"), 0, isNew ? 0.56 : 0.51, 0.52, 0.113));
  // Bumper split line
  g.add(tube(Array.from({ length: 25 }, (_, i) => onNose(-1.22 + (i / 24) * 2.44, 0.43, 0.002)), 0.008, m.matte, 48));

  return g;
}

export function createRear(m: Materials, variant: Variant) {
  const isNew = variant === "new";
  const g = new THREE.Group();
  const patch = (z0: number, z1: number, y0: number, y1: number, mat: THREE.Material, off = 0) =>
    mesh(endPatch(-1, z0, z1, y0, y1, off), mat);

  g.add(patch(-HW, HW, Y.floor, 1.6, m.blue));
  g.add(patch(-HW, -1.1, 1.6, 2.72, m.blue));
  g.add(patch(1.1, HW, 1.6, 2.72, m.blue));
  g.add(patch(-1.1, 1.1, 1.6, 1.75, m.black));
  const win = patch(-1.1, 1.1, 1.75, 2.6, m.sideGlass);
  win.castShadow = false;
  g.add(win);
  g.add(patch(-1.1, 1.1, 2.6, 2.72, m.black));
  g.add(patch(-HW, HW, 2.72, 3.05, m.blue));

  // Rear cap
  const cap = gridGeometry(40, 8, (u, v) => {
    const z = -HW + u * HW * 2;
    const x0 = tailX(z, 3.05);
    return v3(x0 + (-5.25 - x0) * v, 3.05 + 0.13 * Math.sin((v * Math.PI) / 2) * (1 - (Math.abs(z) / HW) ** 8), z);
  }, true);
  g.add(mesh(cap, m.blue));

  // Tail lamp stacks
  for (const s of [-1, 1]) {
    const z = s * 1.1;
    const lamp = (y: number, h: number, mat: THREE.Material) => g.add(box(0.035, h, 0.14, mat, tailX(z, y) - 0.008, y, z, 0.016));
    lamp(1.2, 0.3, m.tail);
    lamp(0.95, 0.13, m.amber);
    lamp(0.8, 0.11, m.white);
    g.add(box(0.03, 0.04, 0.24, m.tail, tailX(s * 0.85, 2.82) - 0.008, 2.82, s * 0.85, 0.012));
  }
  // Engine-bay hatch with louvres, bumper and plate
  g.add(patch(-0.9, 0.9, 0.85, 1.45, m.blueDark, 0.006));
  for (let i = 0; i < 5; i++) g.add(box(0.02, 0.022, 1.3, m.matte, tailX(0, 1.2) - 0.012, 1.14 + i * 0.055, 0));
  g.add(patch(-HW + 0.03, HW - 0.03, Y.floor, 0.56, m.matte, 0.008));
  const plate = new THREE.Mesh(endPatch(-1, -0.26, 0.26, 0.66, 0.775, 0.015), decalMat(plateTex(isNew ? "РВ 690" : "НУ 704", "77")));
  g.add(plate);
  const n = new THREE.Mesh(endPatch(-1, 0.45, 0.95, 0.6, 0.76, 0.015), decalMat(textTex([isNew ? "431684" : "430212"], 256, 80, { weight: 700, size: 68 })));
  g.add(n);
  // Close the thin gap where side walls meet the tail
  for (const s of [-1, 1]) g.add(box(0.03, 2.3, 0.02, m.blue, sideRearX(1.4), 1.5, s * (HW - 0.012)));
  return g;
}

/** Big "horn" mirrors hanging from the front corners. */
export function createMirrors(m: Materials) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const far = s > 0;
    const zBase = s * (HW - 0.06);
    const pts = far
      ? [v3(5.78, 2.78, zBase), v3(6.22, 2.83, s * 1.38), v3(6.48, 2.68, s * 1.5), v3(6.5, 2.4, s * 1.54)]
      : [v3(5.55, 2.55, zBase), v3(5.83, 2.62, s * 1.38), v3(6.0, 2.48, s * 1.47), v3(6.0, 2.28, s * 1.48)];
    g.add(tube(pts, 0.045, m.black, 40));
    const end = pts[pts.length - 1];
    const head = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(-0.11, -0.26);
    shape.quadraticCurveTo(-0.13, 0.27, -0.05, 0.28);
    shape.lineTo(0.08, 0.26);
    shape.quadraticCurveTo(0.14, 0.2, 0.12, -0.2);
    shape.quadraticCurveTo(0.1, -0.29, -0.11, -0.26);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelSize: 0.028, bevelThickness: 0.03, bevelSegments: 5 });
    geo.center();
    geo.rotateY(Math.PI / 2);
    // housing: thin along X, wide along Z
    geo.scale(1, 1, 0.95);
    head.add(mesh(geo, m.black));
    head.add(box(0.008, 0.42, 0.17, m.chrome, -0.068, 0.01, 0, 0.003));
    head.position.set(end.x, end.y - 0.24, end.z);
    head.rotation.y = s * 0.2;
    g.add(head);
    const knuckle = mesh(new THREE.SphereGeometry(0.075, 20, 14), m.black);
    knuckle.position.copy(pts[0]);
    g.add(knuckle);
  }
  return g;
}
