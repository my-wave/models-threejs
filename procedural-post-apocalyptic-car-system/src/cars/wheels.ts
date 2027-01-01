/**
 * Wheel assembly: lathe tyre, alloy rim with extruded spokes, brake disc,
 * caliper and hub. Wheel-local frame: axle along +X (outer face), origin at
 * the hub. Geometry is cached per tyre size and shared between cars.
 */
import * as THREE from 'three';
import type { CarSpec, WheelPosition } from '../types';
import { box, mergeAll, prep, slab } from './geometry';
import type { CarMaterials } from './materials';

const cache = new Map<string, THREE.BufferGeometry>();

function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = make();
    g.userData.shared = true;
    cache.set(key, g);
  }
  return g;
}

export function disposeWheelCache(): void {
  cache.forEach((g) => g.dispose());
  cache.clear();
}

export const rimRadius = (spec: CarSpec) => spec.wheelRadius - (spec.wheelRadius > 0.37 ? 0.12 : 0.105);

/** Hub height above ground for a corner in a given state. */
export function rideHeight(spec: CarSpec, w: WheelPosition): number {
  if (w.isBlock) return spec.wheelRadius * 0.82;
  if (!w.exists) return rimRadius(spec) * 0.8; // resting on the brake disc
  return w.flat ? spec.wheelRadius * 0.74 : spec.wheelRadius;
}

function lathe(points: [number, number][], segments: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(points.map(([r, a]) => new THREE.Vector2(r, a)), segments);
  g.rotateZ(-Math.PI / 2); // lathe axis Y -> axle X
  return g;
}

function tyreGeometry(spec: CarSpec): THREE.BufferGeometry {
  const R = spec.wheelRadius;
  const Ri = rimRadius(spec);
  const w = spec.tyreWidth;
  const h = R - Ri;
  const half: [number, number][] = [
    [Ri, -0.4], [Ri + 0.014, -0.47], [Ri + h * 0.45, -0.525], [R - 0.032, -0.5],
    [R - 0.01, -0.44], [R, -0.36], [R, -0.2], [R - 0.012, -0.18], [R - 0.012, -0.13], [R, -0.11], [R, -0.02],
    [R - 0.012, 0],
  ];
  const profile = [...half, ...half.slice(0, -1).reverse().map(([r, a]) => [r, -a] as [number, number])]
    .map(([r, a]) => [r, a * w] as [number, number]);
  const g = lathe(profile, 64);
  g.computeVertexNormals();
  const count = g.attributes.position.count;
  g.setAttribute('aRest', g.attributes.position.clone());
  const dim = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) dim.set([R, Ri], i * 2);
  g.setAttribute('aDim', new THREE.BufferAttribute(dim, 2));
  return g;
}

/** Squash the contact patch of a tyre against the ground and bulge the walls. */
function flatten(source: THREE.BufferGeometry, ride: number, R: number): THREE.BufferGeometry {
  const g = source.clone();
  g.userData.shared = false;
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const low = THREE.MathUtils.smoothstep(-y / R, 0.35, 1);
    x *= 1 + low * 0.28;
    z *= 1 + low * 0.08;
    if (y < -ride) y = -ride + (y + ride) * 0.03;
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

function rimGeometry(spec: CarSpec): THREE.BufferGeometry {
  const Ri = rimRadius(spec);
  const w = spec.tyreWidth;
  const parts: THREE.BufferGeometry[] = [
    prep(lathe([
      [Ri * 0.98, -0.41 * w], [Ri * 0.9, -0.36 * w], [Ri * 0.88, 0.26 * w],
      [Ri * 0.93, 0.38 * w], [Ri * 1.035, 0.43 * w], [Ri * 1.0, 0.36 * w],
    ], 40)),
    prep(lathe([[0.075, 0.28 * w], [0.07, 0.37 * w], [0.045, 0.4 * w], [0.001, 0.41 * w]], 20)),
  ];
  for (let i = 0; i < spec.spokes; i++) {
    const shape = new THREE.Shape();
    const inner = spec.spokes > 7 ? 0.014 : 0.026;
    const outer = spec.spokes > 7 ? 0.012 : 0.022;
    shape.moveTo(-inner, 0.045);
    shape.lineTo(inner, 0.045);
    shape.lineTo(outer, Ri * 0.93);
    shape.lineTo(-outer, Ri * 0.93);
    shape.closePath();
    const spoke = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 1 });
    spoke.rotateY(Math.PI / 2);
    spoke.translate(0.26 * w, 0, 0);
    spoke.rotateX((i / spec.spokes) * Math.PI * 2);
    parts.push(prep(spoke));
  }
  for (let i = 0; i < 5; i++) {
    const nut = new THREE.CylinderGeometry(0.009, 0.009, 0.03, 6);
    nut.rotateZ(Math.PI / 2);
    const a = (i / 5) * Math.PI * 2 + 0.3;
    nut.translate(0.39 * w, Math.cos(a) * 0.052, Math.sin(a) * 0.052);
    parts.push(prep(nut));
  }
  return mergeAll(parts);
}

function discGeometry(spec: CarSpec): THREE.BufferGeometry {
  const Ri = rimRadius(spec);
  const cyl = (r: number, h: number, x: number) => {
    const g = new THREE.CylinderGeometry(r, r, h, 32);
    g.rotateZ(Math.PI / 2);
    g.translate(x, 0, 0);
    return prep(g);
  };
  return mergeAll([cyl(Ri * 0.76, 0.026, 0.01), cyl(Ri * 0.34, 0.06, 0.035), cyl(0.045, spec.tyreWidth * 0.75, -0.04), cyl(0.012, 0.09, 0.09)]);
}

const caliperGeometry = (spec: CarSpec) => box(0.07, 0.07, 0.14, 0.01, 0, -rimRadius(spec) * 0.68);

export function buildWheel(spec: CarSpec, state: WheelPosition, mats: CarMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = `wheel${state.name}`;
  const key = `${spec.wheelRadius}_${spec.tyreWidth}`;
  const add = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  add('brakeDisc', cached(`disc_${key}`, () => discGeometry(spec)), mats.disc);
  add('hub', cached(`caliper_${key}`, () => caliperGeometry(spec)), mats.chassis);

  if (state.exists) {
    const tyre = cached(`tyre_${key}`, () => tyreGeometry(spec));
    add('tyre', state.flat ? flatten(tyre, rideHeight(spec, state), spec.wheelRadius) : tyre, mats.tyre);
    add('rim', cached(`rim_${key}_${spec.spokes}`, () => rimGeometry(spec)), mats.rim);
  } else if (state.isBlock) {
    // Concrete cinder blocks stacked under the hub
    const h = rideHeight(spec, state) - 0.05;
    const layer = h / 2;
    add('block', mergeAll([
      slab(0.22, layer - 0.006, 0.42, 0.01).translate(-0.06, -rideHeight(spec, state) + layer / 2, 0),
      slab(0.22, layer - 0.006, 0.36, 0.01).rotateY(0.25).translate(-0.07, -rideHeight(spec, state) + layer * 1.5, 0),
    ]), mats.concrete);
  }
  return group;
}
