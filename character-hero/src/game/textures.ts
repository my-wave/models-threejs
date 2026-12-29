import * as THREE from "three";

/** Deterministic PRNG so every build of the figure looks identical. */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Painter = (g: CanvasRenderingContext2D, size: number, rnd: () => number) => void;

function canvasTexture(size: number, seed: number, paint: Painter, repeat: [number, number] = [1, 1]) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  paint(g, size, mulberry32(seed));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 8;
  return tex;
}

function speckle(g: CanvasRenderingContext2D, size: number, rnd: () => number, n: number, colors: string[], w = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(rnd() * colors.length) | 0];
    g.fillRect(rnd() * size, rnd() * size, w * (0.5 + rnd()), w * (0.5 + rnd()));
  }
}

/** Silver-grey damask with gold and steel-blue paisley motifs (the tunic). */
export const brocadeTexture = () =>
  canvasTexture(
    512,
    11,
    (g, s, rnd) => {
      g.fillStyle = "#8a8c89";
      g.fillRect(0, 0, s, s);
      speckle(g, s, rnd, 9000, ["#9b9a93", "#73767a", "#85837a"], 3);
      const motif = (x: number, y: number, flip: number) => {
        g.save();
        g.translate(x, y);
        g.scale(flip, 1);
        // paisley teardrop
        g.fillStyle = "#96773a";
        g.beginPath();
        g.moveTo(0, -46);
        g.bezierCurveTo(34, -26, 38, 30, 0, 36);
        g.bezierCurveTo(-30, 32, -30, -4, -4, -14);
        g.bezierCurveTo(10, -22, 8, -36, 0, -46);
        g.fill();
        g.fillStyle = "#466377";
        g.beginPath();
        g.ellipse(2, 10, 14, 18, 0.3, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#d3c9a8";
        g.beginPath();
        g.arc(2, 12, 6, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "#77694a";
        g.lineWidth = 3;
        g.stroke();
        for (let k = 0; k < 9; k++) {
          const a = -1.2 + k * 0.45;
          g.fillStyle = k % 2 ? "#d8cda6" : "#7b8f99";
          g.beginPath();
          g.arc(Math.cos(a) * 44, Math.sin(a) * 40, 5, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      };
      for (let row = -1; row <= 4; row++)
        for (let col = -1; col <= 4; col++) {
          const x = col * 128 + (row & 1 ? 64 : 0);
          const y = row * 128;
          motif(x + 32, y + 40, col & 1 ? -1 : 1);
          g.strokeStyle = "rgba(120,108,76,0.75)";
          g.lineWidth = 4;
          g.beginPath();
          g.arc(x + 96, y + 100, 26, 0, Math.PI * 1.5);
          g.arc(x + 96, y + 100, 13, Math.PI * 1.5, Math.PI * 0.4, true);
          g.stroke();
        }
      speckle(g, s, rnd, 5000, ["rgba(255,250,230,.35)", "rgba(40,40,45,.25)"], 2);
    },
    [2, 2],
  );

/** Gold embroidered braid used on hem, cuffs and placket. */
export const trimTexture = () =>
  canvasTexture(256, 5, (g, s, rnd) => {
    g.fillStyle = "#9b7a35";
    g.fillRect(0, 0, s, s);
    g.fillStyle = "#5c4a22";
    g.fillRect(0, 0, s, 26);
    g.fillRect(0, s - 26, s, 26);
    g.fillStyle = "#e2c46d";
    g.fillRect(0, 34, s, 12);
    g.fillRect(0, s - 46, s, 12);
    for (let x = 0; x < s; x += 64) {
      g.fillStyle = "#e8cf7e";
      g.beginPath();
      g.moveTo(x + 32, 56);
      g.lineTo(x + 60, 128);
      g.lineTo(x + 32, 200);
      g.lineTo(x + 4, 128);
      g.fill();
      g.fillStyle = "#4f6675";
      g.beginPath();
      g.arc(x + 32, 128, 16, 0, Math.PI * 2);
      g.fill();
    }
    speckle(g, s, rnd, 2500, ["rgba(255,240,180,.5)", "rgba(60,40,10,.4)"], 3);
  });

/** Silver-blue embroidered epaulette panel. */
export const patchTexture = () =>
  canvasTexture(256, 9, (g, s, rnd) => {
    g.fillStyle = "#8c9ba3";
    g.fillRect(0, 0, s, s);
    g.strokeStyle = "#c2ad72";
    g.lineWidth = 18;
    g.strokeRect(9, 9, s - 18, s - 18);
    for (let y = 46; y < s - 20; y += 42)
      for (let x = 46; x < s - 20; x += 42) {
        g.strokeStyle = "#dfe2da";
        g.lineWidth = 6;
        g.beginPath();
        g.arc(x, y, 15, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = (x + y) % 84 < 42 ? "#3f6d8a" : "#bfa260";
        g.beginPath();
        g.arc(x, y, 7, 0, Math.PI * 2);
        g.fill();
      }
    speckle(g, s, rnd, 1800, ["rgba(255,255,255,.35)", "rgba(20,30,40,.3)"], 3);
  });

export const woolTexture = (color: string, light: string, dark: string, repeat = 6) =>
  canvasTexture(
    256,
    21,
    (g, s, rnd) => {
      g.fillStyle = color;
      g.fillRect(0, 0, s, s);
      speckle(g, s, rnd, 7000, [light, dark, color], 2);
    },
    [repeat, repeat],
  );

export const leatherTexture = () =>
  canvasTexture(
    256,
    31,
    (g, s, rnd) => {
      g.fillStyle = "#633620";
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 500; i++) {
        g.fillStyle = rnd() > 0.5 ? "rgba(140,80,45,.09)" : "rgba(35,15,8,.1)";
        g.beginPath();
        g.ellipse(rnd() * s, rnd() * s, 3 + rnd() * 14, 2 + rnd() * 8, rnd() * 3, 0, Math.PI * 2);
        g.fill();
      }
      speckle(g, s, rnd, 2500, ["rgba(20,8,4,.35)", "rgba(180,110,70,.2)"], 2);
    },
    [2, 2],
  );

export const woodTexture = () =>
  canvasTexture(256, 41, (g, s, rnd) => {
    g.fillStyle = "#70482a";
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = rnd() > 0.5 ? "rgba(45,24,10,.45)" : "rgba(160,110,65,.3)";
      g.lineWidth = 1 + rnd() * 3;
      const x = rnd() * s;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + rnd() * 16 - 8, s / 3, x + rnd() * 16 - 8, (s * 2) / 3, x, s);
      g.stroke();
    }
  });

export const heraldryTexture = () =>
  canvasTexture(512, 51, (g, s, rnd) => {
    g.fillStyle = "#12688f";
    g.fillRect(0, 0, s, s);
    g.fillStyle = "#d9b657";
    g.beginPath();
    g.moveTo(0, s * 0.62);
    g.lineTo(s / 2, s * 0.3);
    g.lineTo(s, s * 0.62);
    g.lineTo(s, s * 0.76);
    g.lineTo(s / 2, s * 0.44);
    g.lineTo(0, s * 0.76);
    g.fill();
    const star = (x: number, y: number, r: number) => {
      g.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 ? r * 0.42 : r;
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.fill();
    };
    star(s * 0.26, s * 0.24, 48);
    star(s * 0.74, s * 0.24, 48);
    star(s * 0.5, s * 0.72, 56);
    speckle(g, s, rnd, 3000, ["rgba(255,255,255,.14)", "rgba(0,0,0,.2)"], 3);
  });
