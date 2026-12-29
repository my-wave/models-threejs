import * as THREE from "three";
import { drape, symmetric, trim } from "./body";
import { archPath, BACK, baseCar, box, Car, exhaust, FWD, handles, mirrors, mirrorZ, outward, pair, plate, SIDES, tube } from "./common";
import { COOLRAY, Pt } from "./spec";
import { checkerTexture, labelTexture } from "./textures";

export function buildCoolray(): Car {
  const ctx = baseCar(COOLRAY);
  const { body, m, g, add, spec } = ctx;
  const front = (z: number, y: number) => body.onFront(z, y, 0.014);

  // ---- "expanding cosmos" grille: concentric hexagons around the badge
  const hex: Pt[] = [[-0.36, 0.425], [0.36, 0.425], [0.52, 0.57], [0.42, 0.735], [-0.42, 0.735], [-0.52, 0.57]];
  add(drape(hex, body.onFront, FWD, m.glossBlack));
  add(trim(hex, front, 0.011, m.chrome, true));
  [0.86, 0.72, 0.58, 0.44, 0.3].forEach((k, i) =>
    add(trim(hex.map(([z, y]): Pt => [z * k, 0.61 + (y - 0.61) * k]), front, 0.0048, i % 2 ? m.darkAlloy : m.silver, true)));
  const badge = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.066, 32), m.blackPaint);
  badge.add(disc, new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.009, 8, 40), m.chrome));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const seg = new THREE.Mesh(new THREE.CircleGeometry(0.052, 3, a - 0.42, 0.84), m.silver);
    seg.position.z = 0.003;
    badge.add(seg);
  }
  badge.rotation.y = Math.PI / 2;
  badge.position.copy(body.onFront(0, 0.645, 0.034));
  add(badge);

  // ---- slim LED headlamps
  const head: Pt[] = [[0.45, 0.745], [0.58, 0.785], [0.82, 0.885], [0.845, 0.83], [0.72, 0.755], [0.55, 0.715]];
  pair(ctx, "front", head, m.glossBlack, 0.008);
  pair(ctx, "front", [[0.55, 0.74], [0.66, 0.775], [0.76, 0.815], [0.73, 0.775], [0.6, 0.738]], m.headlamp, 0.013);
  for (const s of SIDES) {
    add(trim(mirrorZ(head, s), (z, y) => body.onFront(z, y, 0.013), 0.005, m.chrome, true));
    add(trim(mirrorZ([[0.46, 0.752], [0.59, 0.792], [0.82, 0.876]], s), (z, y) => body.onFront(z, y, 0.019), 0.0085, m.drl));
    add(trim(mirrorZ([[0.42, 0.74], [0.5, 0.71], [0.62, 0.72]], s), front, 0.005, m.chrome));
  }

  // ---- lower intakes, fog blades, splitter
  add(drape(symmetric([[0, 0.315], [0.5, 0.32], [0.55, 0.38], [0, 0.39]]), body.onFront, FWD, m.plastic));
  pair(ctx, "front", [[0.6, 0.34], [0.63, 0.45], [0.82, 0.62], [0.855, 0.45], [0.76, 0.33]], m.glossBlack);
  for (const s of SIDES) {
    add(trim(mirrorZ([[0.66, 0.4], [0.82, 0.55]], s), front, 0.009, m.silver));
    add(trim(mirrorZ([[0.69, 0.37], [0.82, 0.47]], s), (z, y) => body.onFront(z, y, 0.018), 0.01, m.fog));
  }
  add(trim([[-0.68, 0.32], [-0.5, 0.295], [0, 0.29], [0.5, 0.295], [0.68, 0.32]], (z, y) => body.onFront(z, y, 0.03), 0.018, m.silver));

  // ---- black wheel-arch cladding, sills, silver door strip
  for (const s of SIDES) {
    const side = (off: number) => (x: number, y: number) => body.onSide(s, x, y, off);
    for (const ax of [spec.frontAxle, spec.rearAxle]) {
      const outer = archPath(ctx, ax, spec.archRadius + 0.08, -0.22);
      const inner = archPath(ctx, ax, spec.archRadius, -0.22).reverse();
      add(drape([...outer, ...inner], side(0.009), outward(s), m.plastic));
    }
    add(drape([[-0.9, 0.215], [0.82, 0.215], [0.84, 0.335], [-0.92, 0.335]], side(0.012), outward(s), m.plastic));
    add(trim([[0.82, 0.365], [-0.9, 0.365]], side(0.008), 0.011, m.chrome));
    add(trim([[0.76, 0.252], [-0.83, 0.252]], side(0.011), 0.012, m.silver));
    // body creases
    add(trim([[1.9, 0.8], [1.0, 0.94], [0.1, 0.945], [-0.7, 0.98]], side(-0.001), 0.005, m.yellow));

    // window seals + signature chrome strip rising at the rear
    const onGlass = (x: number, y: number) => body.onCabin(s, x, body.cabinS(x, y), 0.004);
    for (const w of spec.sideWindows) add(trim(w, onGlass, 0.008, m.glossBlack, true));
    add(trim([[0.84, 1.095], [0.0, 1.095], [-1.0, 1.14], [-1.3, 1.19], [-1.5, 1.285], [-1.72, 1.385]], onGlass, 0.0095, m.chrome));
    add(trim([[0.82, 1.11], [0.5, 1.33], [0.25, 1.448], [0.0, 1.485], [-0.4, 1.495], [-0.9, 1.47], [-1.45, 1.42]], onGlass, 0.0065, m.chrome));

    // roof rails
    const rail = [0.3, 0.1, -0.3, -0.7, -1.1, -1.45].map((x, i) => {
      const p = body.onCabin(s, x, 0.62, 0.008);
      p.y += i === 0 || i === 5 ? 0 : 0.016;
      return p;
    });
    add(tube(rail, 0.013, m.silver));

    // wrap-around tail lamps with diagonal LED blades
    add(drape([[-1.68, 1.045], [-1.84, 1.115], [-2.13, 1.13], [-2.14, 0.99], [-1.92, 0.975]], side(0.009), outward(s), m.tail));
    for (let i = 0; i < 3; i++) {
      const x = -1.84 - i * 0.095;
      add(trim([[x, 1.025], [x - 0.085, 1.095]], side(0.015), 0.0085, m.tailLed));
    }
    add(trim([[-1.72, 1.04], [-1.9, 1.012], [-2.11, 1.015]], side(0.015), 0.007, m.tailLed));
  }

  // ---- tail face
  pair(ctx, "rear", [[0.36, 0.99], [0.45, 1.075], [0.86, 1.13], [0.865, 0.99], [0.66, 0.945], [0.42, 0.95]], m.tail);
  for (const s of SIDES)
    for (let i = 0; i < 3; i++)
      add(trim(mirrorZ([[0.5 + i * 0.1, 0.985], [0.57 + i * 0.1, 1.065]], s), (z, y) => body.onRear(z, y, 0.018), 0.0085, m.tailLed));
  add(trim([[-0.4, 1.035], [0, 1.04], [0.4, 1.035]], (z, y) => body.onRear(z, y, 0.01), 0.012, m.glossBlack));
  const geely = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.092), new THREE.MeshPhysicalMaterial({ map: labelTexture("G E E L Y", "#3a3d44", 76), transparent: true, metalness: 0.9, roughness: 0.2 }));
  geely.position.copy(body.onRear(0, 0.95, 0.02));
  geely.rotation.y = -Math.PI / 2;
  add(geely);
  plate(ctx, "rear", 0.76, "Т 999 АК  77", "#ffd21f");
  plate(ctx, "front", 0.375, "Т 999 АК  77", "#ffd21f");
  add(drape(symmetric([[0, 0.62], [0.55, 0.625], [0.8, 0.55], [0.76, 0.4], [0.5, 0.37], [0, 0.37]]), body.onRear, BACK, m.plastic));
  add(trim([[-0.42, 0.385], [0.42, 0.385]], (z, y) => body.onRear(z, y, 0.02), 0.018, m.silver));
  for (const z of [-0.66, -0.52, 0.52, 0.66]) exhaust(ctx, z, 0.45, 0.047);

  // ---- roof spoiler (extruded side profile)
  const sp = new THREE.Shape();
  sp.moveTo(-1.55, 1.455);
  sp.quadraticCurveTo(-1.8, 1.47, -2.04, 1.415);
  sp.lineTo(-2.02, 1.388);
  sp.quadraticCurveTo(-1.82, 1.392, -1.62, 1.415);
  sp.closePath();
  const extrude = (depth: number, mat: THREE.Material, dy: number) => {
    const geo = new THREE.ExtrudeGeometry(sp, { depth, bevelThickness: 0.035, bevelSize: 0.01, bevelSegments: 4 });
    geo.translate(0, dy, -depth / 2);
    return new THREE.Mesh(geo, mat);
  };
  add(extrude(1.02, m.yellow, 0), extrude(0.86, m.glossBlack, -0.026));
  for (const s of SIDES) add(box(0.3, 0.035, 0.085, m.glossBlack, -1.86, 1.4, s * 0.54));
  add(box(0.02, 0.022, 0.24, m.tailLed, -2.045, 1.385, 0));

  // shark-fin antenna
  const fin = new THREE.Shape();
  fin.moveTo(0.12, 0);
  fin.quadraticCurveTo(0, 0.025, -0.07, 0.085);
  fin.lineTo(-0.1, 0);
  const finGeo = new THREE.ExtrudeGeometry(fin, { depth: 0.02, bevelSize: 0.008, bevelThickness: 0.012 });
  finGeo.translate(-1.3, 1.5, -0.01);
  add(new THREE.Mesh(finGeo, m.glossBlack));

  handles(ctx, [[-0.09, 0.965], [-0.98, 0.985]], m.glossBlack);
  mirrors(ctx, 0.83, 1.11, m.glossBlack);

  // ---- orange taxi roof lamp
  const ct = checkerTexture();
  const lamp = new THREE.MeshPhysicalMaterial({ color: 0xff7a00, emissive: 0xff6a00, emissiveIntensity: 1.4, roughness: 0.2, clearcoat: 1 });
  add(box(0.15, 0.03, 0.34, m.plastic, -0.2, 1.602, 0, 0.01), box(0.12, 0.085, 0.3, lamp, -0.2, 1.65, 0, 0.038));
  for (const d of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.045), new THREE.MeshPhysicalMaterial({ map: ct, emissiveMap: ct, emissive: 0xffffff, emissiveIntensity: 0.6 }));
    c.position.set(-0.2 + d * 0.0615, 1.647, 0);
    c.rotation.y = (d * Math.PI) / 2;
    add(c);
  }
  g.name = "coolray";
  return { spec, group: g, wheels: ctx.wheels, mats: m };
}
