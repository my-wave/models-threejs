import * as THREE from "three";

/* Procedural, tileable PBR maps drawn on canvas (no external assets). */

let seed = 1888;
export const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (t: number) => t * t * (3 - 2 * t);
/** periodic value noise, u/v in [0,1), fx/fy integer frequencies */
function noise(u: number, v: number, fx: number, fy: number) {
  const x = u * fx;
  const y = v * fy;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = smooth(x - xi);
  const ty = smooth(y - yi);
  const h = (i: number, j: number) => hash(((i % fx) + fx) % fx, ((j % fy) + fy) % fy);
  const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * tx;
  const b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * tx;
  return a + (b - a) * ty;
}
const fbm = (u: number, v: number, fx: number, fy: number, oct = 4) => {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise(u, v, fx << i, fy << i);
    a *= 0.5;
  }
  return s / (1 - Math.pow(0.5, oct));
};

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
};

function tex(c: HTMLCanvasElement, color = false) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

function pixels(w: number, h: number, fn: (u: number, v: number) => RGB) {
  const [c, ctx] = canvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fn(x / w, y / h);
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return [c, ctx] as const;
}

function scratches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  n: number,
  style: string,
  len: number,
  spread: number,
  width = 0.7,
) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  for (let i = 0; i < n; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const a = (rnd() - 0.5) * spread;
    const l = len * (0.2 + rnd());
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
}

export function makeSteel() {
  const S = 1024;
  const [col, cc] = pixels(S, S, (u, v) => {
    const blotch = fbm(u, v, 5, 5, 5);
    const fine = noise(u, v, 300, 300);
    let c = mix([74, 74, 74], [122, 120, 116], (blotch - 0.3) * 1.9);
    const rust = fbm(u + 0.37, v + 0.11, 9, 9, 4);
    if (rust > 0.7) c = mix(c, [82, 66, 52], (rust - 0.7) * 2.6);
    const k = (fine - 0.5) * 22;
    return [c[0] + k, c[1] + k, c[2] + k];
  });
  scratches(cc, S, S, 2600, "rgba(215,212,205,0.13)", 26, 0.5);
  scratches(cc, S, S, 500, "rgba(20,18,16,0.25)", 16, 3);
  for (let i = 0; i < 380; i++) {
    cc.fillStyle = `rgba(218,216,210,${0.15 + rnd() * 0.5})`;
    cc.beginPath();
    cc.ellipse(rnd() * S, rnd() * S, rnd() * 2.2, rnd() * 1.4, rnd() * 3, 0, 7);
    cc.fill();
  }
  const [rough, rc] = pixels(S / 2, S / 2, (u, v) => {
    const r = 0.34 + fbm(u, v, 7, 7, 4) * 0.22 + (noise(u, v, 200, 200) - 0.5) * 0.08;
    const g = r * 255;
    return [g, g, g];
  });
  scratches(rc, S / 2, S / 2, 900, "rgba(40,40,40,0.35)", 20, 0.4);
  const [bump, bc] = pixels(S / 2, S / 2, (u, v) => {
    const g = 128 + (noise(u, v, 160, 160) - 0.5) * 30 + (fbm(u, v, 24, 24, 3) - 0.5) * 30;
    return [g, g, g];
  });
  scratches(bc, S / 2, S / 2, 1200, "rgba(60,60,60,0.5)", 18, 0.4);
  return { map: tex(col, true), rough: tex(rough), bump: tex(bump) };
}

export function makeWalnut() {
  const W = 2048;
  const H = 1024;
  const grain = (u: number, v: number) => {
    const warp = fbm(u, v, 3, 4, 4) * 1.1;
    const rings = Math.sin((v * 30 + warp * 3) * Math.PI);
    const streak = fbm(u, v + warp * 0.03, 6, 90, 4);
    return { rings, streak, fig: fbm(u, v, 5, 7, 4) };
  };
  const [col, cc] = pixels(W, H, (u, v) => {
    const g = grain(u, v);
    let c = mix([82, 43, 23], [134, 72, 35], (g.streak - 0.3) * 1.7);
    c = mix(c, [48, 24, 13], Math.max(0, g.rings - 0.6) * 0.6);
    c = mix(c, [170, 100, 48], Math.max(0, g.fig - 0.6) * 1.2);
    const pore = noise(u, v, 500, 500);
    const k = pore > 0.78 ? -15 : (pore - 0.5) * 8;
    return [c[0] + k, c[1] + k * 0.7, c[2] + k * 0.5];
  });
  // dents, handling scratches and varnish chips
  scratches(cc, W, H, 420, "rgba(30,14,6,0.42)", 24, 3, 1.1);
  scratches(cc, W, H, 260, "rgba(222,170,120,0.28)", 18, 3, 0.8);
  for (let i = 0; i < 140; i++) {
    cc.fillStyle = rnd() > 0.75 ? "rgba(208,170,130,0.55)" : "rgba(30,14,6,0.45)";
    cc.beginPath();
    cc.ellipse(rnd() * W, rnd() * H, 1 + rnd() * 5, 1 + rnd() * 2.5, rnd() * 3, 0, 7);
    cc.fill();
  }
  const [rough] = pixels(512, 256, (u, v) => {
    const g = (0.36 + fbm(u, v, 4, 4, 4) * 0.34) * 255;
    return [g, g, g];
  });
  const [bump, bc] = pixels(1024, 512, (u, v) => {
    const g = grain(u, v);
    const h = 128 + (g.streak - 0.5) * 70 + (noise(u, v, 320, 320) > 0.76 ? -30 : 0);
    return [h, h, h];
  });
  scratches(bc, 1024, 512, 300, "rgba(20,20,20,0.6)", 12, 3, 1.4);
  return { map: tex(col, true), rough: tex(rough), bump: tex(bump) };
}

export function makeCloth() {
  const S = 512;
  const weave = (u: number, v: number) => {
    const a = Math.sin(u * Math.PI * 2 * 96);
    const b = Math.sin(v * Math.PI * 2 * 96);
    return a * b > 0 ? Math.abs(a) : Math.abs(b) * 0.55;
  };
  const [col, cc] = pixels(S, S, (u, v) => {
    const w = weave(u, v);
    let c: RGB = mix([70, 65, 56], [122, 115, 100], w * 0.6 + fbm(u, v, 40, 4, 3) * 0.6);
    const soot = fbm(u + 0.5, v, 4, 4, 5);
    c = mix(c, [40, 35, 28], (soot - 0.5) * 3);
    return c;
  });
  scratches(cc, S, S, 500, "rgba(160,152,132,0.3)", 20, 0.35);
  const [bump] = pixels(S, S, (u, v) => {
    const g = weave(u, v) * 200 + noise(u, v, 128, 128) * 50;
    return [g, g, g];
  });
  return { map: tex(col, true), bump: tex(bump) };
}

export function makeSoft(a: RGB, b: RGB, tarnish: RGB, amount = 1) {
  const S = 512;
  const [col, cc] = pixels(S, S, (u, v) => {
    let c = mix(a, b, (fbm(u, v, 6, 6, 5) - 0.35) * 2.5);
    c = mix(c, tarnish, (fbm(u + 0.3, v + 0.7, 5, 5, 5) - 0.55) * 4 * amount);
    const k = (noise(u, v, 200, 200) - 0.5) * 14;
    return [c[0] + k, c[1] + k, c[2] + k];
  });
  scratches(cc, S, S, 300, "rgba(255,245,215,0.18)", 20, 0.3);
  return tex(col, true);
}

/* ---------- decals (stamps / engravings) ---------- */

function decal(c: HTMLCanvasElement) {
  const t = tex(c, true);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function broadArrow(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x, y + s);
  ctx.moveTo(x - s * 0.7, y + s * 0.7);
  ctx.lineTo(x, y - s);
  ctx.lineTo(x + s * 0.7, y + s * 0.7);
  ctx.stroke();
}

function crown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.rect(x - s, y + s * 0.35, s * 2, s * 0.25);
  ctx.moveTo(x - s, y + s * 0.35);
  ctx.bezierCurveTo(x - s * 1.4, y - s * 0.7, x - s * 0.2, y - s * 0.6, x, y - s * 0.2);
  ctx.bezierCurveTo(x + s * 0.2, y - s * 0.6, x + s * 1.4, y - s * 0.7, x + s, y + s * 0.35);
  ctx.moveTo(x - s * 0.5, y + s * 0.35);
  ctx.quadraticCurveTo(x - s * 0.55, y - s * 0.75, x, y - s * 0.65);
  ctx.quadraticCurveTo(x + s * 0.55, y - s * 0.75, x + s * 0.5, y + s * 0.35);
  ctx.moveTo(x, y - s * 0.65);
  ctx.lineTo(x, y - s);
  ctx.moveTo(x - s * 0.15, y - s * 0.88);
  ctx.lineTo(x + s * 0.15, y - s * 0.88);
  ctx.stroke();
}

export function makeReceiverStamp() {
  const [c, ctx] = canvas(512, 640);
  ctx.strokeStyle = ctx.fillStyle = "#e4e1d8";
  ctx.lineWidth = 7;
  ctx.textAlign = "center";
  crown(ctx, 256, 80, 70);
  const line = (t: string, y: number, px: number) => {
    ctx.font = `bold ${px}px 'Times New Roman', Georgia, serif`;
    ctx.fillText(t, 256, y);
  };
  line("V.R.", 185, 70);
  line("ENFIELD.", 268, 80);
  line("1888.", 350, 72);
  broadArrow(ctx, 256, 400, 30);
  line("IV.", 505, 72);
  line("1.", 585, 66);
  ctx.lineWidth = 4;
  broadArrow(ctx, 110, 500, 24);
  return decal(c);
}

export function makeStockStamp() {
  const [c, ctx] = canvas(768, 640);
  ctx.strokeStyle = ctx.fillStyle = "rgba(20,8,2,1)";
  ctx.textAlign = "center";
  ctx.lineWidth = 8;
  ctx.font = "bold 46px 'Times New Roman', Georgia, serif";
  ctx.fillText("20465  47.", 480, 70);
  ctx.beginPath();
  ctx.arc(480, 210, 100, 0, 7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(480, 210, 62, 0, 7);
  ctx.stroke();
  crown(ctx, 480, 215, 34);
  ctx.font = "bold 30px Georgia, serif";
  "★ ENFIELD ★ .577-.450 ".split("").forEach((ch, i, a) => {
    const an = (i / a.length) * Math.PI * 2 - Math.PI;
    ctx.save();
    ctx.translate(480 + Math.cos(an) * 81, 210 + Math.sin(an) * 81);
    ctx.rotate(an + Math.PI / 2);
    ctx.fillText(ch, 0, 9);
    ctx.restore();
  });
  ctx.font = "bold 74px 'Times New Roman', Georgia, serif";
  ctx.fillText("IV.", 480, 400);
  ctx.fillRect(420, 418, 120, 5);
  ctx.fillText("1.", 480, 490);
  broadArrow(ctx, 640, 410, 30);
  // soldier's tally marks: groups of five
  ctx.strokeStyle = "rgba(34,14,4,0.8)";
  const tally = (x: number, y: number) => {
    ctx.lineWidth = 7;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * 28 + rnd() * 6 + 20, y + rnd() * 10);
      ctx.lineTo(x + i * 28 + rnd() * 6, y + 130 + rnd() * 16);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x - 20, y + 105);
    ctx.lineTo(x + 135, y + 30);
    ctx.stroke();
  };
  tally(50, 230);
  tally(70, 420);
  tally(230, 450);
  return decal(c);
}

export function makeDisc() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = "#b59553";
  ctx.fillRect(0, 0, 256, 256);
  scratches(ctx, 256, 256, 160, "rgba(80,56,20,0.35)", 30, 3);
  ctx.strokeStyle = ctx.fillStyle = "#3b2a0e";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, 7);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.font = "bold 40px Georgia, serif";
  ctx.fillText("2·24", 128, 90);
  ctx.fillText("B  487", 128, 145);
  ctx.font = "bold 28px Georgia, serif";
  ctx.fillText("XXIV REG", 128, 195);
  return decal(c);
}

export function makeGraduations() {
  const [c, ctx] = canvas(1024, 96);
  ctx.strokeStyle = ctx.fillStyle = "#f0ece0";
  ctx.textAlign = "center";
  ctx.font = "bold 40px Georgia, serif";
  // 1 (100 yd) near the hinge (right of canvas) → 10 (1000 yd) at the leaf tip
  for (let n = 1; n <= 10; n++) {
    const x = 1024 - 50 - (n - 1) * 100;
    ctx.fillText(String(n), x, 78);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x, 4);
    ctx.lineTo(x, 38);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 50, 4);
    ctx.lineTo(x - 50, 22);
    ctx.stroke();
  }
  return decal(c);
}

export function makeGuardStamp() {
  const [c, ctx] = canvas(256, 128);
  ctx.fillStyle = "rgba(25,22,18,0.9)";
  ctx.textAlign = "center";
  ctx.font = "bold 44px Georgia, serif";
  ctx.fillText("24 · B", 128, 52);
  ctx.fillText("487", 128, 104);
  return decal(c);
}
