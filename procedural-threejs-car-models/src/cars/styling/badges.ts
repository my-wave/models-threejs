type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

const chrome = (g: CanvasRenderingContext2D, h: number) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, "#ffffff");
  gr.addColorStop(0.5, "#aab2bd");
  gr.addColorStop(1, "#eef2f6");
  return gr;
};

const ellipse = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
};

const disc = (g: CanvasRenderingContext2D, w: number, h: number, fill: string) => {
  ellipse(g, w / 2, h / 2, w / 2 - 6, h / 2 - 6);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 11;
  g.strokeStyle = chrome(g, h);
  g.stroke();
};

const text = (g: CanvasRenderingContext2D, value: string, w: number, h: number, size: number, style: string | CanvasGradient, font = "Arial, sans-serif") => {
  g.fillStyle = style;
  g.font = `900 ${size}px ${font}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(value, w / 2, h / 2 + size * 0.05, w * 0.94);
};

export const badges = {
  toyota: ((g, w, h) => {
    g.strokeStyle = chrome(g, h);
    g.lineWidth = 13;
    ellipse(g, w / 2, h / 2, w / 2 - 10, h / 2 - 9); g.stroke();
    ellipse(g, w / 2, h * 0.37, w * 0.36, h * 0.18); g.stroke();
    ellipse(g, w / 2, h / 2, w * 0.15, h * 0.42); g.stroke();
  }) as Draw,
  bmw: ((g, w, h) => {
    disc(g, w, h, "#0a0a0c");
    const r = w * 0.3;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(w / 2, h / 2);
      g.arc(w / 2, h / 2, r, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2);
      g.fillStyle = i % 2 ? "#1c78d0" : "#f4f6f8";
      g.fill();
    }
  }) as Draw,
  skoda: ((g, w, h) => {
    disc(g, w, h, "#0d3b2a");
    g.strokeStyle = chrome(g, h);
    g.lineWidth = 16;
    g.beginPath();
    g.moveTo(w * 0.24, h * 0.68);
    g.lineTo(w * 0.72, h * 0.34);
    g.moveTo(w * 0.42, h * 0.26);
    g.lineTo(w * 0.76, h * 0.35);
    g.lineTo(w * 0.6, h * 0.64);
    g.stroke();
  }) as Draw,
  hyundai: ((g, w, h) => {
    disc(g, w, h, "#0c1c44");
    text(g, "H", w, h, h * 0.62, chrome(g, h), "italic Arial");
  }) as Draw,
  kia: ((g, w, h) => text(g, "KIΛ", w, h, h * 0.92, chrome(g, h))) as Draw,
  ford: ((g, w, h) => {
    disc(g, w, h, "#0a3d91");
    text(g, "Ford", w, h, h * 0.62, "#f4f6fa", "'Brush Script MT', cursive");
  }) as Draw,
  mini: ((g, w, h) => {
    g.fillStyle = chrome(g, h);
    g.fillRect(2, h * 0.42, w - 4, h * 0.16);
    g.fillRect(w * 0.1, h * 0.24, w * 0.8, h * 0.1);
    g.fillRect(w * 0.1, h * 0.66, w * 0.8, h * 0.1);
    ellipse(g, w / 2, h / 2, h * 0.46, h * 0.46);
    g.fillStyle = "#08080a";
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = chrome(g, h);
    g.stroke();
    text(g, "MINI", w, h, h * 0.24, "#ffffff");
  }) as Draw,
  jeep: ((g, w, h) => text(g, "Jeep", w, h, h * 0.95, chrome(g, h))) as Draw,
  gp: ((g, w, h) => {
    text(g, "GP", w, h, h * 0.95, "#d31224", "italic Arial");
  }) as Draw,
  rubicon: ((g, w, h) => text(g, "RUBICON", w, h, h * 0.8, "#f2f2f2")) as Draw,
};
