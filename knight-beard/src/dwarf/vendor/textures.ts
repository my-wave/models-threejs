// Vendored from github.com/my-wave/models-threejs (character-hero/src/game/textures.ts)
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

