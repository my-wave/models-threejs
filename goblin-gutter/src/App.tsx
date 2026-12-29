import { useEffect, useRef, useState } from "react";
import { createStage, type Stage } from "./goblin/stage";
import type { HitPart } from "./goblin/GoblinCharacter.js";

const ACTIONS: [name: string, label: string, key: string][] = [
  ["idle", "Ready stance", "1"],
  ["walk", "Stalk walk", "2"],
  ["attack_slash", "Slash", "3"],
  ["parry", "Parry", "4"],
  ["knockback", "Knockback", "5"],
  ["get_up", "Get up", "6"],
  ["death", "Death", "7"],
];

const HITS: [HitPart, string, string][] = [
  ["head", "Head", "q"],
  ["chest", "Chest", "w"],
  ["abdomen", "Abdomen", "e"],
  ["arm_right", "Right arm", "a"],
  ["arm_left", "Left arm", "s"],
  ["leg_right", "Right leg", "z"],
  ["leg_left", "Left leg", "x"],
];

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const [current, setCurrent] = useState("idle");
  const [error, setError] = useState("");
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [skeleton, setSkeleton] = useState(false);
  const [turntable, setTurntable] = useState(false);
  const [dark, setDark] = useState(false);
  const [autoRecover, setAutoRecover] = useState(true);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    try {
      stage.current = createStage(host.current!, setCurrent);
    } catch (e) {
      console.error(e);
      setError("WebGL could not be started in this browser.");
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => stage.current?.setSpeed(speed) as void, [speed]);
  useEffect(() => stage.current?.setPaused(paused), [paused]);
  useEffect(() => stage.current?.setSkeleton(skeleton), [skeleton]);
  useEffect(() => stage.current?.setTurntable(turntable), [turntable]);
  useEffect(() => stage.current?.setDark(dark), [dark]);
  useEffect(() => {
    if (stage.current) stage.current.goblin.autoRecover = autoRecover;
  }, [autoRecover]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const k = e.key.toLowerCase();
      const action = ACTIONS.find((a) => a[2] === k);
      const hit = HITS.find((h) => h[2] === k);
      if (action) stage.current?.goblin.play(action[0]);
      else if (hit) stage.current?.goblin.playHitReaction(hit[0]);
      else if (k === "p") setPaused((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const downed = current === "knockback" || current === "get_up" || current === "death";
  const surface = dark ? "bg-zinc-900/85 text-zinc-100 ring-white/10" : "bg-white/85 text-zinc-900 ring-black/10";
  const idleBtn = dark ? "bg-white/5 hover:bg-white/10" : "bg-black/[0.045] hover:bg-black/10";
  const activeBtn = "bg-[#5c6130] text-white";
  const btn = "flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition disabled:opacity-35 disabled:pointer-events-none";
  const kbd = "text-[10px] font-mono uppercase opacity-45";
  const toggle = (label: string, value: boolean, set: (v: boolean) => void) => (
    <button className={`${btn} ${value ? activeBtn : idleBtn}`} onClick={() => set(!value)} aria-pressed={value}>
      {label}
    </button>
  );
  const heading = "mb-1.5 mt-4 text-xs font-semibold opacity-55";

  return (
    <main className={`relative h-dvh w-screen overflow-hidden select-none ${dark ? "bg-[#17181b]" : "bg-[#eeede9]"}`}>
      <div ref={host} className="absolute inset-0 touch-none" />

      <div className={`pointer-events-none absolute left-5 top-4 ${dark ? "text-zinc-100" : "text-zinc-900"}`}>
        <h1 className="font-serif text-3xl tracking-tight">Gutter Goblin</h1>
        <p className="mt-0.5 text-xs opacity-55">Click a body part to strike it. Drag to orbit.</p>
      </div>

      {error && <p className="absolute inset-0 grid place-items-center text-sm text-zinc-700">{error}</p>}

      <aside
        className={`absolute inset-x-2 bottom-2 overflow-y-auto rounded-2xl p-3 shadow-xl ring-1 backdrop-blur md:inset-x-auto md:bottom-auto md:right-4 md:top-4 md:w-[280px] md:max-h-[calc(100%-2rem)] ${open ? "max-h-[36%]" : ""} ${surface}`}
      >
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs">{current}{paused ? " (paused)" : ""}</span>
          <button className={`${btn} ${idleBtn}`} onClick={() => setOpen(!open)}>
            {open ? "Hide controls" : "Show controls"}
          </button>
        </div>
        {open && (
          <>
            <h2 className={heading}>Actions</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {ACTIONS.map(([name, label, key]) => (
                <button key={name} className={`${btn} ${current === name ? activeBtn : idleBtn}`} onClick={() => stage.current?.goblin.play(name)}>
                  {label}
                  <span className={kbd}>{key}</span>
                </button>
              ))}
            </div>

            <h2 className={heading}>Hit reactions (the goblin's own left and right)</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {HITS.map(([part, label, key]) => (
                <button
                  key={part}
                  disabled={downed}
                  className={`${btn} ${current === `hit_${part}` ? activeBtn : idleBtn} ${part === "head" ? "col-span-2" : ""}`}
                  onClick={() => stage.current?.goblin.playHitReaction(part)}
                >
                  {label}
                  <span className={kbd}>{key}</span>
                </button>
              ))}
            </div>

            <h2 className={heading}>Playback</h2>
            <label className="flex items-center gap-2 text-xs">
              <input type="range" min={0.1} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(+e.target.value)} className="flex-1 accent-[#5c6130]" aria-label="Playback speed" />
              <span className="w-10 text-right font-mono">{speed.toFixed(2)}×</span>
            </label>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {toggle("Pause (P)", paused, setPaused)}
              {toggle("Auto get up", autoRecover, setAutoRecover)}
              {toggle("Skeleton", skeleton, setSkeleton)}
              {toggle("Turntable", turntable, setTurntable)}
              {toggle("Dark stage", dark, setDark)}
              <button className={`${btn} ${idleBtn}`} onClick={() => stage.current?.resetView()}>
                Reset view
              </button>
            </div>
          </>
        )}
      </aside>
    </main>
  );
}
