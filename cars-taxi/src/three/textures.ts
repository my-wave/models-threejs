import * as THREE from "three";
import type { BodySurface } from "./body";
import { CarSpec, Pt } from "./spec";

export const TAXI_YELLOW = "#ffc600";
const INK = "#0c0d10";
const FONT = "'Arial', 'Helvetica Neue', 'DejaVu Sans', sans-serif";

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Side-projected livery + panel gaps. `sign` -1 = left side (text is un-mirrored there). */
export function liveryTexture(spec: CarSpec, sign: -1 | 1) {
  const W = 4096, H = 1536;
  const rear = -spec.length / 2;
  const sx = W / spec.length, sy = H / 1.3;
  return canvasTexture(W, H, (c) => {
    c.fillStyle = TAXI_YELLOW;
    c.fillRect(0, 0, W, H);
    const P = (x: number, y: number): Pt => [(x - rear) * sx, H - y * sy];
    const poly = (pts: Pt[], fill: string) => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(...P(x, y)) : c.moveTo(...P(x, y))));
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    };
    const gap = (pts: Pt[], width = 0.008) => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(...P(x, y)) : c.moveTo(...P(x, y))));
      c.strokeStyle = "rgba(20,12,0,0.75)";
      c.lineWidth = width * sy;
      c.lineJoin = "round";
      c.stroke();
    };
    /** Draw content in metre units around (x,y), reading correctly from outside. */
    const local = (x: number, y: number, fn: () => void) => {
      c.save();
      c.translate(...P(x, y));
      c.scale((sign === -1 ? -1 : 1) * (sx / 1000), sy / 1000);
      fn();
      c.restore();
    };
    const text = (str: string, ox: number, oy: number, size: number, color: string, weight = 700) => {
      c.font = `${weight} ${size}px ${FONT}`;
      c.fillStyle = color;
      c.textBaseline = "middle";
      c.textAlign = "left";
      c.fillText(str, ox, oy);
      return c.measureText(str).width;
    };
    const yandex = (ox: number, oy: number, size: number) => {
      const a = text("Я", ox, oy, size, "#e3161d");
      return a + text("ндекс", ox + a, oy, size, INK);
    };
    const checker = (x: number, y: number) =>
      local(x, y, () => {
        const s = 34;
        c.fillStyle = INK;
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) c.fillRect(-102 + i * s, -34 + j * s, s, s);
      });

    if (spec.id === "camry") {
      poly([[-0.76, 1.02], [-1.33, 1.04], [-1.3, 0.86], [-1.03, 0.55], [-0.7, 0.8]], "#f7f7f4");
      poly([[-0.7, 0.8], [-1.03, 0.55], [-0.97, 0.26], [-0.33, 0.26]], INK);
      checker(0.89, 0.73);
      checker(-1.86, 0.975);
      local(0.66, 0.74, () => {
        const w = yandex(0, 0, 100);
        text(" Такси", w, 0, 88, INK, 400);
      });
      if (sign === -1) local(-0.36, 0.87, () => text("415", 0, 0, 92, INK, 400));
      else local(-0.55, 0.87, () => text("415", 0, 0, 92, INK, 400));
      // doors, boot and fuel flap
      gap([[0.86, 1.0], [0.9, 0.75], [0.87, 0.45], [0.8, 0.27], [-0.27, 0.27], [-0.27, 1.02]]);
      gap([[-0.27, 0.27], [-0.88, 0.27], [-0.97, 0.55], [-1.17, 0.76], [-1.43, 0.86], [-1.48, 1.07]]);
      gap([[2.2, 0.76], [1.8, 0.84], [1.08, 0.95]], 0.006);
      gap([[-2.06, 0.94], [-1.65, 1.04]], 0.006);
      if (sign === -1) gap([[-1.65, 0.99], [-1.82, 0.99], [-1.84, 0.84], [-1.67, 0.83], [-1.65, 0.99]], 0.006);
      // sill shadow line
      gap([[1.03, 0.27], [-0.92, 0.27]], 0.018);
    } else {
      poly([[-0.58, 1.135], [-1.2, 1.16], [-1.18, 0.82], [-0.97, 0.69], [-0.52, 1.0]], "#f7f7f4");
      poly([[-0.29, 0.34], [-0.29, 0.55], [-0.74, 0.9], [-1.12, 0.69], [-0.93, 0.34]], INK);
      checker(0.93, 0.93);
      checker(-1.66, 1.04);
      local(0.66, 0.91, () => {
        const w = yandex(0, 0, 105);
        c.fillStyle = INK;
        c.beginPath();
        c.roundRect(w + 22, -64, 160, 128, 38);
        c.fill();
        text("Go", w + 42, 3, 92, "#ffffff", 800);
        text("Такси", 0, 118, 100, INK);
        text("✆ (495) 999-99-99", 0, 222, 74, INK);
      });
      local(-0.56, 0.98, () => {
        c.fillStyle = "#e3161d";
        c.beginPath();
        c.arc(0, 0, 78, 0, Math.PI * 2);
        c.fill();
        c.textAlign = "center";
        c.font = `800 112px ${FONT}`;
        c.fillStyle = "#fff";
        c.textBaseline = "middle";
        c.fillText("Я", 0, 4);
      });
      gap([[0.83, 1.09], [0.85, 0.7], [0.8, 0.33], [-0.27, 0.33], [-0.27, 1.11]]);
      gap([[-0.27, 0.33], [-0.86, 0.33], [-0.94, 0.62], [-1.15, 0.81], [-1.34, 0.9], [-1.3, 1.17]]);
      gap([[1.95, 0.88], [1.5, 0.98], [1.08, 1.04]], 0.006);
      if (sign === -1) gap([[-1.4, 1.07], [-1.62, 1.08], [-1.62, 0.92], [-1.52, 0.86], [-1.4, 0.92], [-1.4, 1.07]], 0.006);
      // black lower bumpers
      poly([[-2.3, 0], [-2.3, 0.7], [-1.93, 0.66], [-1.72, 0.45], [-1.6, 0]], "#101114");
      poly([[2.3, 0], [2.3, 0.4], [1.9, 0.38], [1.7, 0]], "#101114");
      poly([[1.0, 0], [1.0, 0.33], [-1.0, 0.33], [-1.0, 0]], "#101114");
    }
  });
}

/** Colour + alpha maps of the greenhouse in (x, s) space. */
export function cabinTextures(body: BodySurface) {
  const W = 2048, H = 1024;
  const spec = body.spec;
  const [x0, x1] = body.cabinX;
  const P = (x: number, s: number): Pt => [((x - x0) / (x1 - x0)) * W, (1 - s) * H];
  const path = (c: CanvasRenderingContext2D, pts: Pt[]) => {
    c.beginPath();
    pts.forEach(([x, s], i) => (i ? c.lineTo(...P(x, s)) : c.moveTo(...P(x, s))));
    c.closePath();
  };
  const side = (poly: Pt[]): Pt[] =>
    poly.flatMap((a, i) => {
      const b = poly[(i + 1) % poly.length];
      return Array.from({ length: 24 }, (_, k): Pt => {
        const x = a[0] + ((b[0] - a[0]) * k) / 24, y = a[1] + ((b[1] - a[1]) * k) / 24;
        return [x, body.cabinS(x, y)];
      });
    });
  const windows = spec.sideWindows.map(side);
  const screen = ([a, b]: [number, number], low: number): Pt[] => [
    [a, low + 0.03], [a + 0.05, low], [b - 0.05, low - 0.02], [b, low + 0.04], [b + 0.015, 0.75], [b + 0.025, 1.02],
    [a, 1.02], [a - 0.015, 0.75],
  ];
  const screens = [screen(spec.windshield, 0.55), screen(spec.rearWindow, 0.58)];

  const color = canvasTexture(W, H, (c) => {
    c.fillStyle = TAXI_YELLOW;
    c.fillRect(0, 0, W, H);
    c.lineJoin = "round";
    // gloss black pillar appliqués
    const black = (pts: Pt[]) => { path(c, side(pts)); c.fillStyle = INK; c.fill(); };
    const [f, r, q] = spec.sideWindows;
    black([[f[f.length - 2][0] + 0.01, f[f.length - 1][1]], [f[f.length - 2][0] + 0.01, f[f.length - 2][1]], [r[1][0] - 0.01, r[1][1]], [r[0][0] - 0.01, r[0][1]]]);
    if (spec.id === "coolray") {
      // floating roof: black C/D pillar
      black([[-1.02, 1.16], [-1.02, 1.455], [-1.5, 1.43], [-1.85, 1.34], [-1.5, 1.25], [-1.15, 1.17]]);
    } else {
      black([[r[4][0] + 0.01, r[4][1]], [r[3][0] + 0.01, r[3][1]], [q[1][0] - 0.01, q[1][1]], [q[0][0] - 0.01, q[0][1]]]);
    }
    // glazing frit
    c.strokeStyle = INK;
    c.lineWidth = 30;
    for (const w of [...windows, ...screens]) { path(c, w); c.stroke(); }
  });

  const alpha = canvasTexture(W, H, (c) => {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#000";
    for (const w of [...windows, ...screens]) { path(c, w); c.fill(); }
  }, false);
  return { color, alpha };
}

export function roofSignTexture() {
  return canvasTexture(1024, 256, (c) => {
    c.fillStyle = "#fbfbf7";
    c.fillRect(0, 0, 1024, 256);
    c.textBaseline = "middle";
    c.font = `italic 700 132px ${FONT}`;
    const a = c.measureText("Я").width, b = c.measureText("ндекс").width;
    c.font = `italic 400 122px ${FONT}`;
    const t = c.measureText(" Такси").width;
    const s = Math.min(1, 900 / (a + b + t));
    c.translate(512 - ((a + b + t) * s) / 2, 138);
    c.scale(s, 1);
    c.font = `italic 700 132px ${FONT}`;
    c.fillStyle = "#e3161d";
    c.fillText("Я", 0, 0);
    c.fillStyle = INK;
    c.fillText("ндекс", a, 0);
    c.font = `italic 400 122px ${FONT}`;
    c.fillText(" Такси", a + b, 0);
  });
}

export function checkerTexture() {
  return canvasTexture(512, 96, (c) => {
    c.fillStyle = "#ff8a00";
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = INK;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) c.fillRect(112 + i * 24, 26 + j * 24, 24, 24);
  });
}

export function plateTexture(text: string, bg: string) {
  return canvasTexture(512, 112, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, 512, 112);
    c.strokeStyle = INK;
    c.lineWidth = 7;
    c.strokeRect(5, 5, 502, 102);
    c.fillStyle = INK;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `700 74px ${FONT}`;
    c.fillText(text, 256, 60);
  });
}

export function labelTexture(text: string, color = "#e9edf2", size = 70) {
  return canvasTexture(512, 112, (c) => {
    c.fillStyle = color;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `700 ${size}px ${FONT}`;
    c.fillText(text, 256, 58);
  });
}
