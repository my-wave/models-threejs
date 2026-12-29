import * as THREE from "three";
import type { Materials } from "./materials";
import { ARCH_R, DOORS, FRONT_AXLE, HW, REAR_AXLE, XF, XR, Y } from "./spec";
import { box, mesh, tube, v3 } from "./geo";

export function createInterior(m: Materials) {
  const g = new THREE.Group();
  // Floor: narrow centre aisle, plus full-width sections that stop short of the wheel wells.
  g.add(box(11.9, 0.05, 1.2, m.floor, -0.02, 0.4, 0));
  const clear = ARCH_R + 0.04;
  const between: [number, number][] = [
    [XR + 0.23, REAR_AXLE - clear],
    [REAR_AXLE + clear, FRONT_AXLE - clear],
    [FRONT_AXLE + clear, XF - 0.27],
  ];
  for (const [a, b] of between)
    for (const s of [-1, 1]) g.add(box(b - a, 0.05, HW - 0.66, m.floor, (a + b) / 2, 0.4, s * (0.6 + (HW - 0.66) / 2)));
  // Underbody
  g.add(box(3.6, 0.07, 2.2, m.matte, 0.35, 0.37, 0));
  g.add(box(0.25, 0.25, 1.9, m.steelDark, -2.72, 0.48, 0));
  g.add(box(0.2, 0.16, 1.9, m.steelDark, 3.45, 0.46, 0));

  // Seats
  const seat = (x: number, z: number, base = 0.43, face = 1) => {
    const s = new THREE.Group();
    s.add(box(0.44, 0.11, 0.43, m.seat, 0, 0.46, 0, 0.045));
    const back = box(0.1, 0.66, 0.43, m.seat, -0.2 * face, 0.84, 0, 0.045);
    back.rotation.z = 0.1 * face;
    s.add(back);
    s.add(box(0.07, 0.42, 0.07, m.steelDark, 0, 0.22, 0));
    s.add(tube([v3(-0.26 * face, 1.19, -0.18), v3(-0.27 * face, 1.25, 0), v3(-0.26 * face, 1.19, 0.18)], 0.016, m.yellow, 12));
    s.position.set(x, base, z);
    g.add(s);
  };
  for (const x of [-5.4, -2.75, -1.9, 1.4, 2.25, 3.2]) {
    // Seats above the wheel boxes sit higher.
    const overWheel = Math.abs(x - FRONT_AXLE) < 0.4 || Math.abs(x - REAR_AXLE) < 0.4;
    const raise = overWheel ? 0.9 : x < -1.8 ? 0.62 : 0.43;
    seat(x, -1.0, raise);
    seat(x, -0.54, raise);
    if (!DOORS.some(([a, b]) => x > a - 0.3 && x < b + 0.3)) {
      seat(x, 1.0, raise);
      if (x < 0) seat(x, 0.54, raise);
    }
  }

  // Yellow handrails and stanchions
  for (const z of [-0.45, 0.45]) g.add(tube([v3(-5.4, 2.3, z), v3(4.0, 2.3, z)], 0.018, m.yellow, 2));
  for (const x of [-4.9, -3.45, -2.3, -0.9, 0.65, 1.9, 4.15])
    for (const z of [-0.42, 0.45]) g.add(tube([v3(x, 0.42, z), v3(x, 2.93, z)], 0.018, m.yellow, 2));
  for (const [a, b] of DOORS)
    for (const x of [a + 0.06, b - 0.06]) g.add(tube([v3(x, 0.75, 1.14), v3(x + (x < (a + b) / 2 ? 0.25 : -0.25), 1.5, 1.05)], 0.016, m.yellow, 2));

  // Ceiling LED strips
  for (const z of [-0.75, 0.75]) g.add(box(9.6, 0.02, 0.08, m.cabinLight, -0.7, 2.925, z));
  // Inner side trim under windows
  for (const [a, b] of between) g.add(box(b - a, 0.8, 0.03, m.interior, (a + b) / 2, 0.84, -HW + 0.09));

  // Cab: partition, dashboard, wheel, seat and driver (left side = -Z)
  g.add(box(0.06, 1.3, 1.1, m.matte, 4.15, 1.05, -0.65, 0.02));
  g.add(box(0.5, 0.35, 2.3, m.matte, XF - 0.55, 1.14, 0, 0.12));
  g.add(box(0.3, 0.24, 0.55, m.matte, XF - 0.8, 1.35, -0.65, 0.07));
  g.add(box(0.04, 0.13, 0.3, m.drl, XF - 0.955, 1.39, -0.65, 0.01));
  const wheel = mesh(new THREE.TorusGeometry(0.22, 0.022, 10, 40), m.rubber);
  wheel.position.set(XF - 1.02, 1.42, -0.65);
  wheel.rotation.set(0, Math.PI / 2, 0);
  wheel.rotateX(-0.9);
  g.add(wheel);
  seat(XF - 1.55, -0.65, 0.72);

  const torso = mesh(new THREE.CapsuleGeometry(0.17, 0.36, 6, 16), m.shirt);
  torso.position.set(XF - 1.55, 1.6, -0.65);
  const head = mesh(new THREE.SphereGeometry(0.115, 24, 18), m.skin);
  head.position.set(XF - 1.52, 2.04, -0.65);
  g.add(torso, head);
  for (const z of [-0.85, -0.45]) g.add(tube([v3(XF - 1.52, 1.75, z), v3(XF - 1.3, 1.48, z), v3(XF - 1.07, 1.53, -0.65 + (z + 0.65) * 0.8)], 0.045, m.shirt, 12));

  // Rear bulkhead
  g.add(box(0.06, 1.2, 2.3, m.interior, XR + 0.32, 1.02, 0));
  g.add(box(0.03, Y.winTop - Y.sill, 0.05, m.matte, XR + 0.3, 1.96, 0));
  return g;
}
