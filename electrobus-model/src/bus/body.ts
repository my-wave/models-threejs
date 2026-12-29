import * as THREE from "three";
import type { Materials } from "./materials";
import { ARCH_R, DOORS, FRONT_AXLE, HW, REAR_AXLE, SPEC, XF, XR, Y, type Variant } from "./spec";
import { box, mesh, polyShape, sideFrontX, sideRearX, sideSlab, tube, v3 } from "./geo";
import { crestTex, redStickerTex, sideDecal, sloganTex, textTex, waveTex, whiteIconsTex, ledSignTex, ledMat } from "./textures";

const AY = SPEC.tyreRadius;
const archA = Math.asin((AY - Y.floor) / ARCH_R);
const archDx = Math.cos(archA) * ARCH_R;

/** Lower body panel between x0 and x1, with wheel-arch cutouts. */
function lowerShape(x0: number, x1: number) {
  const s = new THREE.Shape();
  s.moveTo(x0, Y.floor);
  for (const ax of [REAR_AXLE, FRONT_AXLE]) {
    if (ax > x0 && ax < x1) {
      s.lineTo(ax - archDx, Y.floor);
      s.absarc(ax, AY, ARCH_R, Math.PI + archA, -archA, true);
    }
  }
  s.lineTo(x1, Y.floor);
  s.lineTo(x1, Y.sill);
  s.lineTo(x0, Y.sill);
  s.closePath();
  return s;
}

/** Band between two heights whose ends follow the nose / tail profile. */
function profileBand(x0: number | null, x1: number | null, y0: number, y1: number) {
  const pts: [number, number][] = [];
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const y = y0 + ((y1 - y0) * i) / n;
    pts.push([x1 ?? sideFrontX(y), y]);
  }
  for (let i = n; i >= 0; i--) {
    const y = y0 + ((y1 - y0) * i) / n;
    pts.push([x0 ?? sideRearX(y), y]);
  }
  return polyShape(pts);
}

export function createSides(m: Materials, variant: Variant) {
  const g = new THREE.Group();
  const isNew = variant === "new";

  for (const s of [1, -1] as const) {
    const doors = s > 0 ? DOORS : [];
    // Segments between door openings
    const segs: [number | null, number | null][] = [];
    let prev: number | null = null;
    for (const [a, b] of doors) {
      segs.push([prev, a]);
      prev = b;
    }
    segs.push([prev, null]);

    for (const [a, b] of segs) {
      const x0 = a ?? XR + 0.18;
      const x1 = b ?? XF - 0.34;
      g.add(sideSlab(lowerShape(x0, x1), s, m.blue));

      // Window glass
      const glass = sideSlab(profileBand(a, b, Y.sill, Y.winTop), s, m.sideGlass, 0.012, -0.008);
      glass.castShadow = false;
      g.add(glass);

      // Black sill trim
      g.add(box(x1 - x0, 0.035, 0.03, m.black, (x0 + x1) / 2, Y.sill, s * (HW - 0.008)));
    }

    // Black cant-rail above windows (runs over the doors too)
    g.add(sideSlab(profileBand(null, null, Y.winTop, Y.signTop), s, m.black));

    // Window pillars (flush black)
    const pillars = s > 0 ? [-5.35, -2.95, -1.9, 1.75, 2.95] : [-5.0, -3.6, -2.3, -0.95, 0.4, 1.75, 3.1, 4.45];
    for (const x of pillars) g.add(box(0.075, Y.winTop - Y.sill, 0.022, m.black, x, (Y.sill + Y.winTop) / 2, s * (HW - 0.004)));
    // Hopper-window frames
    const vents = s > 0 ? [-2.4, 2.35, 3.6] : [-4.3, -0.28, 2.42];
    for (const x of vents) {
      const fw = 0.9;
      for (const [w, h, dx, dy] of [
        [fw, 0.035, 0, 2.3],
        [fw, 0.035, 0, 2.58],
        [0.035, 0.3, -fw / 2, 2.44],
        [0.035, 0.3, fw / 2, 2.44],
      ])
        g.add(box(w, h, 0.02, m.matte, x + dx, dy, s * (HW + 0.002)));
    }

    // Wheel-arch trims, flares and wells
    for (const ax of [REAR_AXLE, FRONT_AXLE]) {
      const trim = mesh(new THREE.TorusGeometry(ARCH_R + 0.012, 0.028, 10, 48, Math.PI + 2 * archA), m.matte);
      trim.position.set(ax, AY, s * (HW - 0.012));
      trim.rotation.z = -archA;
      g.add(trim);

      const well = mesh(new THREE.CylinderGeometry(ARCH_R + 0.02, ARCH_R + 0.02, 0.72, 32, 1, true, Math.PI / 2, Math.PI), m.matte);
      well.rotation.x = Math.PI / 2;
      well.position.set(ax, AY, s * (HW - 0.4));
      g.add(well);
      // wheel box cover inside the saloon
      g.add(box(1.25, 0.06, 0.74, m.interior, ax, 1.09, s * (HW - 0.43), 0.02));

      if (isNew) {
        const flare = new THREE.Shape();
        const R0 = ARCH_R + 0.03;
        flare.moveTo(ax - R0 - 0.34, 0.9);
        flare.bezierCurveTo(ax - R0 - 0.05, 0.98, ax - R0 + 0.02, 1.34, ax - 0.34, 1.36);
        flare.lineTo(ax + 0.34, 1.36);
        flare.bezierCurveTo(ax + R0 - 0.02, 1.34, ax + R0 + 0.05, 0.98, ax + R0 + 0.34, 0.9);
        flare.lineTo(ax + R0 - 0.02, 0.62);
        flare.absarc(ax, AY, R0 - 0.02, 0.25, Math.PI - 0.25, false);
        flare.closePath();
        g.add(sideSlab(flare, s, m.blue, 0.03, 0.016));
      }
    }

    // New livery: black lower glazing band between the arches
    if (isNew) {
      const R0 = ARCH_R + 0.2;
      const spans: [number, number][] = [
        [XR + 0.25, REAR_AXLE - R0],
        [REAR_AXLE + R0, FRONT_AXLE - R0],
        [FRONT_AXLE + R0, sideFrontX(1)],
      ];
      for (const [a, b] of spans) {
        let parts: [number, number][] = [[a, b]];
        if (s > 0)
          for (const [d0, d1] of DOORS)
            parts = parts.flatMap(([p, q]) => {
              if (d1 <= p || d0 >= q) return [[p, q] as [number, number]];
              const out: [number, number][] = [];
              if (d0 > p) out.push([p, d0]);
              if (d1 < q) out.push([d1, q]);
              return out;
            });
        for (const [p, q] of parts)
          g.add(sideSlab(polyShape([[p, 0.82], [q, 0.82], [q, Y.sill + 0.02], [p, Y.sill + 0.02]]), s, m.black, 0.02, 0.008));
      }
    }

    // Panel seams
    for (const x of s > 0 ? [-5.3, -2.05, 1.95, 2.75] : [-4.6, -3.5, -1.5, 0.1, 1.7, 4.6]) {
      g.add(box(0.008, (isNew ? 0.82 : Y.sill) - Y.floor, 0.004, m.matte, x, ((isNew ? 0.82 : Y.sill) + Y.floor) / 2, s * (HW + 0.001)));
    }
    // Amber side markers
    for (const x of [-5.6, -3.45, -1.2, 1.3, 2.7, 5.1]) {
      if (s > 0 && DOORS.some(([a, b]) => x > a - 0.1 && x < b + 0.1)) continue;
      g.add(box(0.12, 0.045, 0.02, m.amber, x, 0.72, s * (HW + 0.012), 0.008));
    }

    g.add(createFairing(m, s));
  }

  addGraphics(g, m, variant);
  return g;
}

/** Raised blue roof fairing with the white wave ornament. */
function createFairing(m: Materials, s: 1 | -1) {
  const g = new THREE.Group();
  const sh = new THREE.Shape();
  sh.moveTo(sideRearX(Y.band), Y.band);
  sh.lineTo(4.95, Y.band);
  sh.lineTo(sideFrontX(Y.signTop) - 0.02, Y.signTop + 0.02);
  sh.quadraticCurveTo(5.1, 3.16, 4.2, 3.22);
  sh.lineTo(-4.6, 3.23);
  sh.quadraticCurveTo(-5.7, 3.13, sideRearX(2.98), 2.96);
  sh.closePath();
  g.add(sideSlab(sh, s, m.blue, 0.11, 0.003));

  const wave = sideDecal(waveTex(), 9.5, 0.3, -0.55, 2.955, s, 0.01);
  g.add(wave);
  return g;
}

function addGraphics(g: THREE.Group, m: Materials, variant: Variant) {
  const slogan = sloganTex();
  // Large slogan across the glazing, both sides
  g.add(sideDecal(slogan, 6.7, 1.12, -1.75, 1.86, -1));
  g.add(sideDecal(slogan, 6.5, 1.08, -0.7, 1.86, 1, 0.12));

  const num = variant === "new" ? "431684" : "430212";
  const numTex = textTex([num], 256, 80, { weight: 700, size: 70 });
  g.add(sideDecal(numTex, 0.55, 0.17, variant === "new" ? 1.6 : -5.55, variant === "new" ? 1.12 : 0.62, -1, 0.04));
  g.add(sideDecal(numTex, 0.55, 0.17, -5.55, 0.62, 1));

  g.add(sideDecal(crestTex(), 0.34, 0.425, variant === "new" ? 4.8 : 5.0, 0.98, -1, 0.042));

  if (variant === "classic") {
    const t = (lines: string[], w: number, x: number, y: number, s: 1 | -1) =>
      g.add(sideDecal(textTex(lines, Math.round(w * 400), 160, { weight: 700, size: 54, align: "left" }), w, 0.4, x, y, s));
    t(["Питается от батареи", "на крыше"], 1.5, 1.0, 0.93, -1);
    t(["Как электромобиль,", "только автобус"], 1.5, -0.9, 0.93, -1);
    t(["Комфортный", "и бесшумный"], 1.0, -4.55, 0.93, -1);
    t(["Без тряски", "и вибраций"], 0.85, -1.5, 0.9, 1);
    t(["Не привязан", "к контактной сети"], 1.3, 1.85, 0.9, 1);
    g.add(sideDecal(whiteIconsTex(["wheelchair", "bike"]), 0.8, 0.4, -0.12, 0.92, 1, 0.1));
  }

  // Priority / info stickers
  const sticker = redStickerTex();
  for (const x of [-4.1, -1.55, 0.9, 3.55]) g.add(sideDecal(sticker, 0.2, 0.125, x, 2.45, -1, 0.02));

  // Side route indicator behind the glass
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.24), ledMat(ledSignTex(480, 120, "76", ["Холмогорская ул.", "М. ВДНХ"])));
  sign.position.set(3.55, 2.42, HW - 0.04);
  g.add(sign);

  // Cab driver window frame
  for (const [w, h, x, y] of [
    [0.035, 1.0, 4.62, 1.93],
    [0.035, 1.0, 5.15, 1.93],
    [0.53, 0.035, 4.885, 2.43],
    [0.53, 0.035, 4.885, 1.43],
  ])
    g.add(box(w, h, 0.02, m.matte, x, y, -HW - 0.001));
}

export interface DoorLeaf {
  obj: THREE.Group;
  closedX: number;
  dir: number;
}

/** Three double-leaf plug-sliding doors on the right side. */
export function createDoors(m: Materials) {
  const g = new THREE.Group();
  const leaves: DoorLeaf[] = [];
  const h = Y.winTop - Y.floor;
  for (const [a, b] of DOORS) {
    const lw = (b - a) / 2;
    for (const dir of [-1, 1]) {
      const leaf = new THREE.Group();
      const cx = (a + b) / 2 + (dir * lw) / 2;
      const f = 0.055;
      leaf.add(box(lw, f, 0.045, m.black, 0, h - f / 2, 0, 0.008));
      leaf.add(box(lw, 0.11, 0.045, m.black, 0, 0.055, 0, 0.008));
      leaf.add(box(f, h, 0.045, m.black, -lw / 2 + f / 2, h / 2, 0, 0.008));
      leaf.add(box(f, h, 0.045, m.black, lw / 2 - f / 2, h / 2, 0, 0.008));
      leaf.add(box(lw - 0.1, 0.05, 0.035, m.black, 0, 0.93, 0));
      const pane = box(lw - f * 2, h - 0.14, 0.012, m.doorGlass, 0, h / 2 + 0.03, 0);
      pane.castShadow = false;
      leaf.add(pane);
      leaf.add(box(lw - 0.02, 0.03, 0.012, m.yellow, 0, 0.13, 0.026));
      leaf.add(tube([v3(-dir * (lw / 2 - 0.11), 0.75, 0.035), v3(-dir * (lw / 2 - 0.11), 1.45, 0.035)], 0.012, m.chrome, 4));
      leaf.position.set(cx, Y.floor, HW - 0.022);
      g.add(leaf);
      leaves.push({ obj: leaf, closedX: cx, dir });
    }
    // Step edge and frame
    g.add(box(b - a, 0.04, 0.08, m.alloy, (a + b) / 2, Y.floor, HW - 0.06));
    for (const x of [a, b]) g.add(box(0.035, h, 0.06, m.black, x, Y.floor + h / 2, HW - 0.05));
  }
  return { group: g, leaves };
}

/** Rear-left ventilation grille (cooling). */
export function createGrille(m: Materials) {
  const g = new THREE.Group();
  g.add(box(0.72, 0.72, 0.02, m.matte, -5.55, 1.08, -HW - 0.01, 0.06));
  for (let i = 0; i < 9; i++) g.add(box(0.62, 0.03, 0.03, m.black, -5.55, 0.8 + i * 0.07, -HW - 0.022, 0.008));
  return g;
}
