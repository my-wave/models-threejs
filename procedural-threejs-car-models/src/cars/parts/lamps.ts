import * as THREE from "three";
import type { CarBuilder, End } from "../CarBuilder";
import { circle, rounded, type V2 } from "../geometry";
import type { MaterialKey } from "../materials";

const centroid = (p: V2[]): V2 => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];

export const shrink = (p: V2[], k: number): V2[] => {
  const [cz, cy] = centroid(p);
  return p.map(([z, y]) => [cz + (z - cz) * k, cy + (y - cy) * k]);
};

/** LED headlamp cluster: housing, projector modules, DRL signature and clear cover. Mirrored. */
export function headlamp(b: CarBuilder, outline: V2[], drl: V2[][], projectors: [number, number, number][] = []) {
  const shape = rounded(outline, 0.025);
  b.patch("front", shape, "gloss", 1, true);
  b.strip("front", shape, 0.007, "chrome", true, true);
  for (const [z, y, r] of projectors) {
    b.patch("front", circle(z, y, r, r, 24), "reflector", 2, true);
    b.patch("front", circle(z, y, r * 0.58, r * 0.58, 20), "headLed", 3, true);
    b.strip("front", circle(z, y, r, r, 20), 0.006, "chrome", true, true, 3);
  }
  for (const line of drl) b.strip("front", line, 0.01, "headLed", true, false, 3);
  b.patch("front", shape, "lens", 5, true);
}

/** Red tail cluster with light-pipe signature. Mirrored. */
export function taillamp(b: CarBuilder, outline: V2[], signature: V2[][], base: MaterialKey = "tailDim") {
  const shape = rounded(outline, 0.025);
  b.patch("rear", shape, base, 2, true);
  b.strip("rear", shape, 0.006, "gloss", true, true);
  for (const line of signature) b.strip("rear", line, 0.012, "tailLed", true, false, 3);
  b.patch("rear", shape, "lens", 5, true);
}

export type GrillePattern = "horizontal" | "vertical" | "mesh";

/** Framed grille opening with procedural slats clipped to its outline (centred on z = 0 unless offset). */
export function grille(
  b: CarBuilder,
  outline: V2[],
  opts: { pattern: GrillePattern; spacing: number; bar?: number; material?: MaterialKey; frame?: MaterialKey; frameRadius?: number; end?: End; mirror?: boolean },
) {
  const { pattern, spacing, bar = 0.005, material = "gunmetal", frame, frameRadius = 0.012, end = "front", mirror = false } = opts;
  b.patch(end, outline, "rubber", 1, mirror);

  const zs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const lines = (axis: 0 | 1, slope = 0) => {
    const min = Math.min(...(axis ? ys : zs)) - (slope ? 0.4 : 0);
    const max = Math.max(...(axis ? ys : zs)) + (slope ? 0.4 : 0);
    for (let v = min + spacing / 2; v < max; v += spacing) {
      // intersect the line with the polygon (u = coordinate along the bar)
      const hits: number[] = [];
      outline.forEach((p, i) => {
        const q = outline[(i + 1) % outline.length];
        const f = (pt: V2) => (axis ? pt[1] - slope * pt[0] : pt[0]) - v;
        const a = f(p), c = f(q);
        if (a * c < 0) {
          const t = a / (a - c);
          hits.push(axis ? p[0] + (q[0] - p[0]) * t : p[1] + (q[1] - p[1]) * t);
        }
      });
      hits.sort((a, c) => a - c);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const [u0, u1] = [hits[i] + 0.008, hits[i + 1] - 0.008];
        if (u1 - u0 < 0.02) continue;
        const path: V2[] = axis ? [[u0, v + slope * u0], [u1, v + slope * u1]] : [[v, u0], [v, u1]];
        b.strip(end, path, bar, material, mirror, false, 2);
      }
    }
  };
  if (pattern === "horizontal") lines(1);
  else if (pattern === "vertical") lines(0);
  else {
    lines(1, 0.75);
    lines(1, -0.75);
  }
  if (frame) b.strip(end, outline, frameRadius, frame, mirror, true, 3);
}

/** Flat circular emblem on the nose or tail, facing outward. */
export function emblem(b: CarBuilder, end: End, y: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, z = 0) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = Math.round((256 * h) / w);
  const g = canvas.getContext("2d")!;
  draw(g, canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshPhysicalMaterial({ map, transparent: true, metalness: 0.65, roughness: 0.25, clearcoat: 1 });
  const dir = end === "front" ? 1 : -1;
  const x = Math.max(...[-h / 2, 0, h / 2].map((dy) => dir * b.surface.endX(z, y + dy, dir))) * dir;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  plate.position.set(x + dir * 0.03, y, z);
  plate.rotation.y = (dir * Math.PI) / 2;
  b.group.add(plate);
  return plate;
}

export function licensePlate(b: CarBuilder, end: End, y: number, text: string) {
  const plate = emblem(
    b, end, y,
    (g, w, h) => {
      g.fillStyle = "#f4f5f7";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#111";
      g.lineWidth = 7;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = "#111";
      g.font = `700 ${h * 0.62}px Arial, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, w / 2, h / 2 + 3, w - 24);
    },
    0.46, 0.11,
  );
  (plate.material as THREE.MeshPhysicalMaterial).metalness = 0;
  return plate;
}
