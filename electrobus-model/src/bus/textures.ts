import * as THREE from "three";

const FONT = '"PT Sans", "Segoe UI", "Helvetica Neue", Arial, sans-serif';

export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  draw(ctx);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Transparent decal material (vinyl film). */
export function decalMat(map: THREE.Texture) {
  return new THREE.MeshPhysicalMaterial({
    map,
    transparent: true,
    alphaTest: 0.02,
    roughness: 0.35,
    metalness: 0,
    clearcoat: 0.6,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}

/** A flat decal plane on a side of the bus, reading correctly from outside. */
export function sideDecal(map: THREE.Texture, w: number, h: number, x: number, y: number, s: 1 | -1, off = 0.012) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), decalMat(map));
  m.position.set(x, y, s * (1.275 + off));
  if (s < 0) m.rotation.y = Math.PI;
  m.renderOrder = 3;
  return m;
}

export function textTex(
  lines: string[],
  w: number,
  h: number,
  opts: { size?: number; weight?: number; color?: string; align?: CanvasTextAlign; fit?: boolean } = {},
) {
  const { size = h / lines.length / 1.25, weight = 400, color = "#fff", align = "center" } = opts;
  return canvasTex(w, h, (c) => {
    c.fillStyle = color;
    c.textBaseline = "middle";
    c.textAlign = align;
    c.font = `${weight} ${size}px ${FONT}`;
    const lh = h / lines.length;
    const x = align === "center" ? w / 2 : align === "left" ? 4 : w - 4;
    lines.forEach((l, i) => c.fillText(l, x, lh * (i + 0.5), w - 8));
  });
}

/** "Это электробус." – large white slogan stretched to fill the decal. */
export function sloganTex() {
  return canvasTex(2048, 320, (c) => {
    c.font = `400 250px ${FONT}`;
    c.fillStyle = "#ffffff";
    c.textBaseline = "alphabetic";
    const text = "Это электробус.";
    const tw = c.measureText(text).width;
    c.setTransform(2020 / tw, 0, 0, 1, 12, 0);
    c.fillText(text, 0, 240);
  });
}

/** Moscow transport wavy ornament on the roof fairings. */
export function waveTex() {
  return canvasTex(4096, 128, (c) => {
    c.strokeStyle = "#f4f8ff";
    c.lineCap = "round";
    c.lineJoin = "round";
    c.lineWidth = 15;
    const n = 27;
    const step = 4096 / n;
    for (const off of [-17, 19]) {
      c.beginPath();
      for (let x = 20; x <= 4076; x += 3) {
        const p = (x / step) * Math.PI * 2;
        const y = 62 + off + Math.sin(p) * 27;
        const xx = x + Math.sin(p * 2) * 17;
        if (x === 20) c.moveTo(xx, y);
        else c.lineTo(xx, y);
      }
      c.stroke();
    }
  });
}

/** Amber dot-matrix LED destination sign. */
export function ledSignTex(w: number, h: number, route: string, lines: string[], bg = true) {
  const src = document.createElement("canvas");
  const sw = Math.round(w / 5);
  const sh = Math.round(h / 5);
  src.width = sw;
  src.height = sh;
  const s = src.getContext("2d")!;
  s.fillStyle = "#fff";
  s.textBaseline = "middle";
  s.font = `700 ${sh * 0.72}px ${FONT}`;
  s.fillText(route, sw * 0.03, sh * 0.53);
  s.textAlign = "center";
  s.font = `700 ${sh * (lines.length > 1 ? 0.4 : 0.55)}px ${FONT}`;
  lines.forEach((l, i) => s.fillText(l, sw * 0.6, (sh / lines.length) * (i + 0.52), sw * 0.74));
  const data = s.getImageData(0, 0, sw, sh).data;
  return canvasTex(w, h, (c) => {
    if (bg) {
      c.fillStyle = "#030303";
      c.fillRect(0, 0, w, h);
    }
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        const on = data[(y * sw + x) * 4 + 3] > 100;
        if (!on && !bg) continue;
        c.fillStyle = on ? "#ffc53d" : "#141008";
        c.beginPath();
        c.arc(x * 5 + 2.5, y * 5 + 2.5, on ? 2.6 : 1.4, 0, Math.PI * 2);
        c.fill();
      }
  });
}

export function ledMat(map: THREE.Texture, intensity = 1.8) {
  return new THREE.MeshPhysicalMaterial({
    color: 0x000000,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: intensity,
    roughness: 0.15,
  });
}

export function plateTex(main: string, region: string) {
  return canvasTex(520, 112, (c) => {
    c.fillStyle = "#f7c600";
    c.beginPath();
    c.roundRect(0, 0, 520, 112, 14);
    c.fill();
    c.strokeStyle = "#111";
    c.lineWidth = 6;
    c.strokeRect(8, 8, 504, 96);
    c.beginPath();
    c.moveTo(385, 8);
    c.lineTo(385, 104);
    c.stroke();
    c.fillStyle = "#111";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `700 74px ${FONT}`;
    c.fillText(main, 196, 60, 360);
    c.font = `700 56px ${FONT}`;
    c.fillText(region, 450, 46);
    c.font = `700 22px ${FONT}`;
    c.fillText("RUS", 450, 86);
  });
}

type Icon = "walk" | "wheelchair" | "stroller" | "bike";

function drawIcon(c: CanvasRenderingContext2D, kind: Icon, cx: number, cy: number, r: number) {
  c.save();
  c.translate(cx, cy);
  c.scale(r / 50, r / 50);
  c.strokeStyle = c.fillStyle = "#fff";
  c.lineWidth = 6;
  c.lineCap = "round";
  c.lineJoin = "round";
  const path = (p: number[]) => {
    c.beginPath();
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.stroke();
  };
  const dot = (x: number, y: number, rr: number) => {
    c.beginPath();
    c.arc(x, y, rr, 0, Math.PI * 2);
    c.fill();
  };
  const ring = (x: number, y: number, rr: number) => {
    c.beginPath();
    c.arc(x, y, rr, 0, Math.PI * 2);
    c.stroke();
  };
  if (kind === "walk") {
    dot(2, -28, 7);
    path([0, -16, -2, 6, -12, 30]);
    path([-2, 6, 9, 16, 12, 30]);
    path([-14, 0, 0, -14, 14, -2]);
  } else if (kind === "wheelchair") {
    dot(-6, -28, 7);
    path([-6, -16, -4, 6, 14, 6, 22, 26]);
    path([-4, -6, 12, -6]);
    ring(-4, 14, 18);
  } else if (kind === "stroller") {
    c.beginPath();
    c.arc(2, -4, 22, 0, Math.PI);
    c.fill();
    c.beginPath();
    c.moveTo(2, -4);
    c.arc(2, -4, 22, Math.PI, Math.PI * 1.5);
    c.fill();
    path([24, -4, 32, -22]);
    ring(-10, 27, 6);
    ring(14, 27, 6);
  } else {
    ring(-20, 12, 15);
    ring(20, 12, 15);
    path([-20, 12, -6, -10, 12, -10, 0, 12, -20, 12]);
    path([20, 12, 9, -20, 18, -22]);
    path([-12, -14, -2, -14]);
  }
  c.restore();
}

export function blueIconsTex(icons: Icon[]) {
  return canvasTex(icons.length * 128, 128, (c) => {
    icons.forEach((k, i) => {
      c.fillStyle = "#1565d8";
      c.beginPath();
      c.arc(64 + i * 128, 64, 58, 0, Math.PI * 2);
      c.fill();
      drawIcon(c, k, 64 + i * 128, 64, 50);
    });
  });
}

export function whiteIconsTex(icons: Icon[]) {
  return canvasTex(icons.length * 128, 128, (c) => {
    icons.forEach((k, i) => drawIcon(c, k, 64 + i * 128, 64, 60));
  });
}

/** Mosgortrans "location pin" logo. */
export function pinLogoTex() {
  return canvasTex(256, 256, (c) => {
    c.strokeStyle = "#e8eef5";
    c.lineWidth = 20;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(128, 236);
    c.bezierCurveTo(60, 170, 36, 140, 36, 104);
    c.arc(128, 104, 92, Math.PI, Math.PI * 2);
    c.bezierCurveTo(220, 140, 196, 170, 128, 236);
    c.stroke();
    c.lineWidth = 16;
    c.beginPath();
    c.arc(128, 104, 42, -0.3, Math.PI * 1.6);
    c.stroke();
    c.beginPath();
    c.moveTo(168, 92);
    c.quadraticCurveTo(170, 150, 122, 172);
    c.stroke();
  });
}

/** Simplified Moscow coat of arms (mounted St George on a shield). */
export function crestTex() {
  return canvasTex(200, 250, (c) => {
    c.strokeStyle = "#fff";
    c.fillStyle = "#fff";
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(12, 12);
    c.lineTo(188, 12);
    c.lineTo(188, 170);
    c.quadraticCurveTo(186, 210, 100, 240);
    c.quadraticCurveTo(14, 210, 12, 170);
    c.closePath();
    c.stroke();
    // horse
    c.beginPath();
    c.ellipse(102, 130, 45, 24, -0.35, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 13;
    c.lineCap = "round";
    const l = (p: number[]) => {
      c.beginPath();
      c.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
      c.stroke();
    };
    l([130, 118, 146, 80, 165, 92]);
    l([75, 140, 62, 175, 74, 196]);
    l([95, 148, 100, 180]);
    l([134, 130, 158, 150, 152, 172]);
    // rider and spear
    c.beginPath();
    c.arc(92, 58, 15, 0, Math.PI * 2);
    c.fill();
    l([92, 80, 100, 112]);
    c.lineWidth = 6;
    l([52, 52, 156, 206]);
  });
}

export function redStickerTex() {
  return canvasTex(128, 80, (c) => {
    c.fillStyle = "#d5202a";
    c.fillRect(0, 0, 128, 80);
    c.strokeStyle = c.fillStyle = "#fff";
    c.lineWidth = 6;
    c.strokeRect(14, 16, 44, 46);
    c.beginPath();
    c.moveTo(16, 18);
    c.lineTo(56, 60);
    c.stroke();
    c.fillRect(70, 24, 44, 7);
    c.fillRect(70, 42, 34, 7);
  });
}
