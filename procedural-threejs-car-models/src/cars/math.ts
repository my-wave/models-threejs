import type { ProfilePoint } from "./types";

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Monotone cubic (Fritsch–Carlson) interpolation: smooth, never overshoots. */
export function monotoneCurve(points: ProfilePoint[]): (x: number) => number {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  const n = p.length;
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  const m = p.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const a = slope[i - 1];
    const b = slope[i];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x: number) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0];
    const t = (x - p[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1]
    );
  };
}

/** Sorted, de-duplicated sample positions covering [a, b] plus required breakpoints. */
export function stations(a: number, b: number, count: number, extra: number[] = []) {
  const list: number[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    // blend linear and cosine spacing: denser at the rounded ends
    list.push(lerp(a, b, 0.45 * t + 0.55 * (0.5 - 0.5 * Math.cos(Math.PI * t))));
  }
  for (const e of extra) if (e > a && e < b) list.push(e);
  list.sort((x, y) => x - y);
  return list.filter((v, i) => i === 0 || v - list[i - 1] > 0.0008);
}
