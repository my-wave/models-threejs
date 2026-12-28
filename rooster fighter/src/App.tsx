import { useEffect, useRef, useState } from "react";
import { createEngine, type AttackName, type CameraName, type EngineState, type LoopName } from "./scene/engine";

const ATTACKS: [AttackName, string, string][] = [
  ["punch", "Punch", "1 · J"],
  ["kick", "Kick", "2 · K"],
  ["spin", "Spin Kick", "3 · L"],
];
const LOOPS: [LoopName, string, string][] = [
  ["idle", "Idle", ""],
  ["walk", "Strut", "W · ↑"],
  ["talk", "Talk", "Space"],
];
const VIEWS: [CameraName, string][] = [
  ["full", "Full body"],
  ["close", "Close-up"],
  ["action", "Action angle"],
];

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof createEngine> | null>(null);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<EngineState>({ loop: "idle", attack: null });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      engine.current = createEngine(mount.current!, {
        onProgress: setProgress,
        onReady: () => setReady(true),
        onState: setState,
        onMessage: setMessage,
      });
    } catch (e) {
      console.error(e);
      setError("This scene needs WebGL 2. Try enabling hardware acceleration or using another browser.");
    }
    return () => engine.current?.dispose();
  }, []);

  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => setMessage(""), 5000);
    return () => window.clearTimeout(id);
  }, [message]);

  const button =
    "rounded-lg border px-3 py-2 text-sm font-semibold transition cursor-pointer disabled:cursor-default disabled:opacity-40";
  const quiet = "border-white/15 bg-white/5 hover:bg-white/15";

  return (
    <main className="relative h-dvh w-full select-none overflow-hidden bg-[#111a35] text-amber-50">
      <div ref={mount} className="absolute inset-0" />

      <header className="pointer-events-none absolute left-4 top-4 sm:left-6 sm:top-5">
        <h1 className="font-serif text-2xl font-bold tracking-tight sm:text-4xl">Master Brasstalon</h1>
        <p className="mt-1 text-xs text-amber-100/70 sm:text-sm">Rooster of the Copper Dojo</p>
      </header>

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3 sm:p-5">
        <p aria-live="polite" className="h-5 text-sm text-amber-200">
          {message || (state.attack ? "Strike in progress…" : "")}
        </p>
        <div className="flex gap-2">
          {ATTACKS.map(([id, label, keys]) => (
            <button
              key={id}
              disabled={!!state.attack}
              onClick={() => engine.current?.attack(id)}
              className={`${button} min-w-24 border-amber-300/60 ${
                state.attack === id ? "bg-amber-400 text-slate-900 disabled:opacity-100" : "bg-rose-900/80 hover:bg-rose-700"
              }`}
            >
              {label}
              <span className="block text-[10px] font-normal opacity-70">{keys}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-2 rounded-xl bg-slate-950/60 p-2 backdrop-blur">
          {LOOPS.map(([id, label, keys]) => (
            <button
              key={id}
              disabled={!!state.attack}
              aria-pressed={state.loop === id && !state.attack}
              onClick={() => engine.current?.setLoop(id)}
              className={`${button} ${state.loop === id && !state.attack ? "border-teal-300 bg-teal-700" : quiet}`}
            >
              {label}
              {keys && <kbd className="ml-2 hidden text-[10px] opacity-60 sm:inline">{keys}</kbd>}
            </button>
          ))}
          <span className="mx-1 hidden w-px bg-white/15 sm:block" />
          {VIEWS.map(([id, label]) => (
            <button key={id} onClick={() => engine.current?.setCamera(id)} className={`${button} ${quiet}`}>
              {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-amber-100/60">Drag to orbit · scroll or pinch to zoom</p>
      </div>

      <div
        className={`absolute inset-0 z-[2000] flex flex-col items-center justify-center gap-4 bg-[#111a35] px-6 text-center transition-opacity duration-500 ${
          ready ? "pointer-events-none opacity-0" : ""
        }`}
        aria-hidden={ready}
      >
        <p className="font-serif text-2xl">{error || "Preparing the dojo…"}</p>
        {!error && (
          <div className="h-2 w-64 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-amber-400 transition-all" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
      </div>
    </main>
  );
}
