import type { PaintConfig } from "./types";

export const PAINTS: PaintConfig[] = [
  { id: "soul-red", name: "Soul Red", color: "#9b0a18", finish: "metallic" },
  { id: "nardo-grey", name: "Nardo Grey", color: "#80848a", finish: "solid" },
  { id: "alpine-white", name: "Alpine White", color: "#eef0f2", finish: "solid" },
  { id: "racing-green", name: "British Racing Green", color: "#0b4a30", finish: "metallic" },
  { id: "obsidian", name: "Obsidian Black", color: "#0b0c0f", finish: "metallic" },
  { id: "silver", name: "Sterling Silver", color: "#b9bec6", finish: "metallic" },
  { id: "deep-blue", name: "Deep Sea Blue", color: "#0f2f6b", finish: "metallic" },
  { id: "sunset", name: "Sunset Orange", color: "#c4480c", finish: "metallic" },
  { id: "bronze", name: "Desert Bronze", color: "#7a5c3a", finish: "metallic" },
  { id: "racing-yellow", name: "Racing Yellow", color: "#e6b000", finish: "solid" },
];

export const getPaint = (id: string): PaintConfig => PAINTS.find((p) => p.id === id) ?? PAINTS[0];
