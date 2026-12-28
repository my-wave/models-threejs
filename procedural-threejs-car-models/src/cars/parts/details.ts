import * as THREE from "three";
import type { CarBuilder } from "../CarBuilder";
import { prism, rounded, tube, type V2 } from "../geometry";

/** Mirrors, handles, shut lines, shark fin and exhausts common to all models. */
export function buildDetails(b: CarBuilder) {
  const { surface: s, config } = b;
  const gh = config.greenhouse;
  const id = config.id;
  const jeep = id === "wrangler";
  const xCowl = s.x(gh.cowl);

  // Door mirrors
  const mx = xCowl - (jeep ? 0.2 : 0.16);
  const my = s.topAt(mx) + 0.085;
  const firstMirrorPart = b.group.children.length;
  for (const side of [1, -1]) {
    const skin = s.widthAt(mx) * 0.9;
    const z = side * (s.halfWidth + 0.09);
    const housing = prism(rounded([[-0.075, -0.062], [0.085, -0.05], [0.07, 0.06], [-0.075, 0.066]], 0.045), 0.2, 0.035);
    b.add(housing, id === "minigp" ? "carbon" : jeep ? "plastic" : "paint", [mx, my, z]);
    b.box([0.012, 0.095, 0.165], [mx - 0.079, my, z], "reflector", 0.005);
    b.box([0.02, 0.012, 0.13], [mx + 0.082, my - 0.01, z], "amber", 0.004);
    b.add(tube([new THREE.Vector3(mx - 0.02, my - 0.075, side * skin), new THREE.Vector3(mx, my - 0.05, side * (s.halfWidth + 0.02))], 0.022), "gloss");
  }

  // mirrors are excluded from the quoted overall width
  for (const part of b.group.children.slice(firstMirrorPart)) part.userData.mirror = true;

  // Shut lines
  const sill = s.floor + 0.13;
  const beltY = (x: number) => s.topAt(x) - 0.055;
  const doorFront = xCowl - 0.08;
  const rearAxleEdge = s.axles[1] + s.archRadius + config.arches.trim + 0.03;
  const doors: number[] = [doorFront, ...gh.pillars.map((d) => s.x(d))];
  if (id !== "minigp") {
    const last = gh.pillars.length > 1 ? null : Math.max(s.x(gh.glassEnd.belt) + 0.1, s.axles[1] + 0.14);
    if (last !== null) doors.push(last);
  }
  doors.forEach((x, i) => {
    const isRear = i === doors.length - 1 && x - s.axles[1] < s.archRadius + 0.12;
    const path: V2[] = isRear
      ? [[x, beltY(x)], [x - 0.04, s.topAt(x) * 0.68], [Math.min(x, rearAxleEdge), s.sillAt(Math.min(x, rearAxleEdge)) + 0.07]]
      : [[x, beltY(x)], [x, sill]];
    b.sideLine(path, 0.0045, "plastic");
  });
  b.sideLine([[doorFront, sill], [Math.max(doors[doors.length - 1], rearAxleEdge), sill]], 0.0045, "plastic");

  // Handles
  for (let i = 1; i < doors.length; i++) {
    const x = doors[i] + 0.19;
    const y = s.topAt(x) - 0.14;
    for (const side of [1, -1]) {
      const p = b.sidePoint(side, x, y, -0.002);
      b.box([0.16, 0.032, 0.028], [p.x, p.y, p.z], id === "octavia" || id === "camry" || id === "lc200" ? "chrome" : jeep ? "plastic" : "paint", 0.012);
    }
  }

  // Sill moulding
  const a = s.axles[0] - s.archRadius - config.arches.trim;
  const z = s.axles[1] + s.archRadius + config.arches.trim;
  if (!jeep) b.sideLine([[a, s.floor + 0.06], [z, s.floor + 0.06]], 0.034, id === "minigp" ? "carbon" : "plastic", -0.03);

  // Fuel flap
  const fx = s.axles[1] - 0.12;
  const fy = s.topAt(fx) - 0.17;
  const flap: THREE.Vector3[] = [];
  for (let i = 0; i < 20; i++) {
    const t = (i / 20) * Math.PI * 2;
    flap.push(b.sidePoint(1, fx + Math.cos(t) * 0.085, fy + Math.sin(t) * 0.07, 0.002));
  }
  if (fy - 0.07 > s.sillAt(fx)) b.add(tube(flap, 0.0035, true), "plastic");

  // Shark-fin antenna
  if (!jeep && id !== "lc200") {
    const x = s.x(gh.roofRear[0]) + 0.12;
    const fin = prism([[-0.13, 0], [0.09, 0], [-0.06, 0.055], [-0.11, 0.065]], 0.035, 0.012);
    const y = Math.min(gh.roofRear[1] - 0.014, config.dimensions.height - 0.066);
    b.add(fin, gh.roof === "paint" ? "paint" : "gloss", [x, y, 0]);
  }
}

export function buildExhaust(b: CarBuilder, zs: number[], radius: number, rectangular = false) {
  const { surface: s } = b;
  const y = s.floorAt(s.xRear) + 0.02;
  for (const z of zs) {
    // seat each tip in the (rounded) bumper at its own lateral position
    const x = s.endX(z, y + 0.04, -1);
    if (rectangular) {
      b.box([0.16, radius * 1.5, radius * 3.4], [x + 0.06, y, z], "chrome", 0.025);
      b.box([0.02, radius, radius * 2.8], [x - 0.022, y, z], "rubber", 0.012);
    } else {
      const pipe = new THREE.CylinderGeometry(radius, radius, 0.2, 24, 1, true);
      pipe.rotateZ(Math.PI / 2);
      const m = b.add(pipe, "chrome", [x + 0.07, y, z]);
      const mat = b.materials.chrome.clone();
      mat.side = THREE.DoubleSide;
      m.material = mat;
      const inner = new THREE.CircleGeometry(radius * 0.86, 24);
      inner.rotateY(-Math.PI / 2);
      b.add(inner, "rubber", [x - 0.012, y, z]);
      const ring = new THREE.TorusGeometry(radius, 0.008, 8, 28);
      ring.rotateY(Math.PI / 2);
      b.add(ring, "chrome", [x - 0.03, y, z]);
    }
  }
}
