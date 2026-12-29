import * as THREE from "three";
import { drape, symmetric, trim } from "./body";
import { BACK, baseCar, box, Car, exhaust, FWD, handles, mirrors, mirrorZ, outward, pair, plate, SIDES, tube } from "./common";
import { CAMRY, Pt } from "./spec";
import { checkerTexture, roofSignTexture } from "./textures";

export function buildCamry(): Car {
  const ctx = baseCar(CAMRY);
  const { body, m, g, add, spec } = ctx;
  const front = (z: number, y: number) => body.onFront(z, y, 0.012);
  const rear = (z: number, y: number) => body.onRear(z, y, 0.012);

  // ---- upper grille: black slot, twin chrome blades and emblem
  add(drape(symmetric([[0, 0.645], [0.36, 0.65], [0.47, 0.69], [0.52, 0.742], [0, 0.748]]), body.onFront, FWD, m.glossBlack));
  add(trim([[-0.55, 0.748], [-0.28, 0.757], [0, 0.76], [0.28, 0.757], [0.55, 0.748]], front, 0.011, m.chrome));
  add(trim([[-0.46, 0.695], [-0.2, 0.71], [0, 0.712], [0.2, 0.71], [0.46, 0.695]], front, 0.0055, m.chrome));
  // Toyota emblem: three interlocking ellipses
  const logo = new THREE.Group();
  const ring = (rx: number, ry: number, y = 0) => {
    const c = new THREE.EllipseCurve(0, y, rx, ry, 0, Math.PI * 2);
    const path = new THREE.CatmullRomCurve3(c.getPoints(48).slice(0, -1).map((p) => new THREE.Vector3(p.x, p.y, 0)), true);
    return new THREE.Mesh(new THREE.TubeGeometry(path, 64, 0.0065, 8, true), m.chrome);
  };
  const badgeBack = new THREE.Mesh(new THREE.CircleGeometry(1, 40), m.glossBlack);
  badgeBack.scale.set(0.082, 0.056, 1);
  badgeBack.position.z = -0.005;
  logo.add(badgeBack, ring(0.085, 0.058), ring(0.064, 0.022, 0.022), ring(0.024, 0.052, -0.003));
  logo.rotation.y = Math.PI / 2;
  logo.position.copy(body.onFront(0, 0.705, 0.035));
  add(logo);

  // ---- lower trapezoid grille with horizontal louvres
  add(drape(symmetric([[0, 0.265], [0.52, 0.27], [0.7, 0.37], [0.64, 0.555], [0.42, 0.59], [0, 0.595]]), body.onFront, FWD, m.plastic));
  for (const [y, w] of [[0.305, 0.52], [0.36, 0.62], [0.415, 0.64], [0.47, 0.63], [0.525, 0.6]] as Pt[])
    add(trim([[-w, y], [0, y + 0.004], [w, y]], front, 0.0085, m.glossBlack));
  add(trim(symmetricLine([[0, 0.597], [0.42, 0.592], [0.64, 0.556]]), front, 0.008, m.glossBlack));
  for (const s of SIDES) {
    // chrome "hockey stick" around the fog lamps
    add(trim(mirrorZ([[0.46, 0.258], [0.66, 0.272], [0.75, 0.33], [0.78, 0.415]], s), (z, y) => body.onFront(z, y, 0.02), 0.012, m.chrome));
    const fogP = body.onFront(s * 0.655, 0.335, 0.016);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.009, 8, 32), m.chrome);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.038, 24, 12), m.fog);
    lamp.scale.z = 0.45;
    for (const o of [bezel, lamp]) { o.position.copy(fogP); o.rotation.y = Math.PI / 2 + s * -0.3; add(o); }
  }
  pair(ctx, "front", [[0.73, 0.43], [0.775, 0.55], [0.84, 0.56], [0.81, 0.45], [0.76, 0.39]], m.glossBlack);

  // ---- swept headlamps
  const head: Pt[] = [[0.485, 0.695], [0.545, 0.752], [0.68, 0.772], [0.855, 0.818], [0.868, 0.778], [0.79, 0.702], [0.66, 0.668], [0.54, 0.668]];
  pair(ctx, "front", head, m.silver, 0.007);
  pair(ctx, "front", [[0.56, 0.69], [0.62, 0.737], [0.74, 0.748], [0.79, 0.73], [0.73, 0.695], [0.62, 0.685]], m.headlamp, 0.012);
  for (const s of SIDES) {
    add(trim(mirrorZ(head, s), (z, y) => body.onFront(z, y, 0.012), 0.006, m.chrome, true));
    add(trim(mirrorZ([[0.55, 0.678], [0.68, 0.68], [0.79, 0.715], [0.85, 0.775]], s), (z, y) => body.onFront(z, y, 0.019), 0.008, m.drl));
    for (const [z, y, r] of [[0.645, 0.718, 0.027], [0.745, 0.737, 0.022]]) {
      const lens = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 14), m.lensClear);
      lens.position.copy(body.onFront(s * z, y, 0.008));
      const halo = new THREE.Mesh(new THREE.TorusGeometry(r + 0.004, 0.005, 8, 28), m.chrome);
      halo.position.copy(body.onFront(s * z, y, 0.02));
      halo.rotation.y = Math.PI / 2 + s * -0.35;
      add(lens, halo);
    }
  }

  // ---- tail: wrap-around lamps, chrome garnish, diffuser
  pair(ctx, "rear", [[0.42, 0.875], [0.5, 0.965], [0.79, 0.978], [0.8, 0.865], [0.68, 0.835], [0.48, 0.84]], m.tail);
  pair(ctx, "rear", [[0.55, 0.905], [0.77, 0.922], [0.77, 0.942], [0.56, 0.93]], m.tailLed, 0.014);
  for (const s of SIDES) {
    add(drape([[-2.405, 0.862], [-2.08, 0.937], [-2.17, 0.976], [-2.405, 0.978]], (x, y) => body.onSide(s, x, y, 0.012), outward(s), m.tail));
  }
  add(trim([[-0.42, 0.925], [0, 0.932], [0.42, 0.925]], rear, 0.014, m.chrome));
  add(drape(symmetric([[0, 0.45], [0.68, 0.47], [0.74, 0.54], [0.8, 0.45], [0.7, 0.34], [0, 0.34]]), body.onRear, BACK, m.plastic));
  exhaust(ctx, 0.55, 0.41, 0.045);
  const t = new THREE.Group();
  for (const [rx, ry] of [[0.055, 0.037], [0.037, 0.014], [0.014, 0.033]]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.09, 8, 36), m.chrome);
    r.scale.set(rx, ry, 0.05);
    t.add(r);
  }
  t.rotation.y = -Math.PI / 2;
  t.position.copy(body.onRear(0, 0.975, 0.018));
  add(t);
  plate(ctx, "front", 0.435, "ТАКСИ · 415", "#ffa31a");
  plate(ctx, "rear", 0.73, "АМ 415  77", "#ffd21f");

  // ---- glazing trim
  for (const s of SIDES) {
    const onGlass = (x: number, y: number) => body.onCabin(s, x, body.cabinS(x, y), 0.004);
    for (const w of spec.sideWindows) add(trim(w, onGlass, 0.0075, m.glossBlack, true));
    add(trim([[0.87, 1.012], [0.5, 1.24], [0.25, 1.342], [0.0, 1.388], [-0.33, 1.395], [-0.7, 1.388], [-1.02, 1.325], [-1.22, 1.245], [-1.47, 1.095]], onGlass, 0.0085, m.chrome));
    add(trim([[0.87, 1.003], [-0.3, 1.005], [-1.0, 1.028], [-1.47, 1.085]], onGlass, 0.0085, m.chrome));
    // shoulder character line + sill
    add(trim([[1.98, 0.76], [1.2, 0.845], [0.2, 0.875], [-1.0, 0.91], [-2.15, 0.925]], (x, y) => body.onSide(s, x, y, -0.001), 0.005, m.yellow));
    add(trim([[1.02, 0.215], [0, 0.205], [-0.9, 0.215]], (x, y) => body.onSide(s, x, y, 0.004), 0.022, m.yellow));
  }
  handles(ctx, [[-0.1, 0.875], [-1.02, 0.9]], m.chrome);
  mirrors(ctx, 0.83, 1.02, m.red);

  // ---- "Яндекс Такси" roof light box
  const sign = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.48, 0);
  shape.lineTo(0.48, 0);
  shape.quadraticCurveTo(0.47, 0.18, 0.41, 0.215);
  shape.lineTo(-0.41, 0.215);
  shape.quadraticCurveTo(-0.47, 0.18, -0.48, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.19, bevelThickness: 0.025, bevelSize: 0.015, bevelSegments: 4 });
  geo.translate(0, 0, -0.095);
  geo.rotateY(Math.PI / 2);
  const lampMat = new THREE.MeshPhysicalMaterial({ color: 0xf7f7f2, roughness: 0.25, clearcoat: 1, emissive: 0xffffff, emissiveIntensity: 0.06 });
  sign.add(new THREE.Mesh(geo, lampMat));
  const tex = roofSignTexture();
  const faceMat = new THREE.MeshPhysicalMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.25, clearcoat: 1 });
  for (const d of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.19), faceMat);
    face.position.set(d * 0.122, 0.105, 0);
    face.rotation.y = (d * Math.PI) / 2;
    sign.add(face);
  }
  sign.position.set(-0.36, 1.555, 0);
  add(sign);
  const ct = checkerTexture();
  const base = new THREE.MeshPhysicalMaterial({ map: ct, emissiveMap: ct, emissive: 0xffffff, emissiveIntensity: 0.5, clearcoat: 1 });
  const orange = new THREE.MeshPhysicalMaterial({ color: 0xff8a00, emissive: 0xff7a00, emissiveIntensity: 0.4 });
  add(box(0.1, 0.065, 0.4, orange, -0.1, 1.5, 0));
  const chk = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.06), base);
  chk.position.set(-0.047, 1.502, 0);
  chk.rotation.y = Math.PI / 2;
  add(chk);
  for (const s of SIDES) {
    add(box(0.09, 0.1, 0.05, m.plastic, -0.36, 1.508, s * 0.4));
    add(tube([new THREE.Vector3(-0.42, 1.56, s * 0.44), new THREE.Vector3(-0.5, 1.47, s * 0.58), body.onCabin(s, -0.56, 0.45, 0.012)], 0.011, m.plastic));
  }
  g.name = "camry";
  return { spec, group: g, wheels: ctx.wheels, mats: m };
}

function symmetricLine(half: Pt[]): Pt[] {
  return [...half.slice(1).reverse().map(([z, y]): Pt => [-z, y]), ...half];
}
