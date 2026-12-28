import { useEffect, useRef, useState } from "react";
import { CAR_CONFIGS, getConfig } from "./cars/configs";
import { PAINTS, getPaint } from "./cars/paints";
import type { CarId } from "./cars/types";
import { Showroom, type ShowroomState, type ViewName } from "./scene/Showroom";
import { cn } from "./utils/cn";

const VIEW_LABELS: [ViewName, string][] = [["hero", "3/4"], ["front", "Front"], ["side", "Side"], ["rear", "Rear"], ["top", "Top"]];

const initialState = (): ShowroomState => {
  // deep link: ?car=x5&paint=silver
  const query = new URLSearchParams(window.location.search);
  const car = (CAR_CONFIGS.find((c) => c.id === query.get("car"))?.id ?? "camry") as CarId;
  const paints = Object.fromEntries(CAR_CONFIGS.map((c) => [c.id, c.defaultPaint]));
  const paint = query.get("paint");
  if (paint) paints[car] = getPaint(paint).id;
  return { car, paints, lights: true, rotate: false, lineup: false };
};

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const showroom = useRef<Showroom | null>(null);
  const [state, setState] = useState(initialState);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    try {
      showroom.current = new Showroom(host.current!);
    } catch (e) {
      console.error(e);
      setError("WebGL 2 is required to display the showroom.");
    }
    return () => {
      showroom.current?.dispose();
      showroom.current = null;
    };
  }, []);

  useEffect(() => {
    // yield a frame so the loading indicator paints before geometry is generated
    const timer = window.setTimeout(() => {
      showroom.current?.update(state);
      setBusy(false);
    }, 30);
    return () => window.clearTimeout(timer);
  }, [state]);

  const config = getConfig(state.car);
  const paint = getPaint(state.paints[state.car]);
  const dim = config.dimensions;
  const patch = (p: Partial<ShowroomState>) => setState((s) => ({ ...s, ...p }));
  const select = (car: CarId) => {
    if (car === state.car && !state.lineup) return;
    setBusy(true);
    patch({ car, lineup: false });
  };

  const button = (active: boolean) =>
    cn(
      "rounded-lg border px-3 py-1.5 text-xs font-medium transition",
      active ? "border-blue-400/60 bg-blue-500/20 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10",
    );
  const panel = "rounded-2xl border border-white/10 bg-slate-950/70 backdrop-blur-md";

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[#0b0d11] text-slate-100 lg:block">
      <div ref={host} className="relative order-2 min-h-0 flex-1 touch-none lg:absolute lg:inset-0" />

      <header className="pointer-events-none order-1 px-5 pb-2 pt-4 lg:absolute lg:left-[17.5rem] lg:top-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-blue-400">Procedural Motor Atelier</p>
        <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">
          {state.lineup ? "The full line-up" : `${config.brand} ${config.model}`}
        </h1>
        <p className="text-sm text-slate-400">
          {state.lineup ? "10 vehicles at common scale" : `${config.category} · ${config.generation}`}
        </p>
      </header>

      {(busy || error) && (
        <div className="pointer-events-none fixed inset-0 z-20 grid place-items-center">
          <div className={cn(panel, "px-5 py-3 text-sm")}>{error ?? "Building geometry…"}</div>
        </div>
      )}

      <nav className={cn(panel, "order-3 flex shrink-0 gap-1 overflow-x-auto p-2 lg:absolute lg:bottom-4 lg:left-4 lg:top-4 lg:w-64 lg:flex-col lg:overflow-y-auto")} aria-label="Models">
        {CAR_CONFIGS.map((c, i) => (
          <button
            key={c.id}
            onClick={() => select(c.id)}
            aria-pressed={!state.lineup && state.car === c.id}
            className={cn(
              "flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-left transition",
              !state.lineup && state.car === c.id ? "bg-blue-500/20 ring-1 ring-blue-400/50" : "hover:bg-white/5",
            )}
          >
            <span className="font-mono text-[10px] text-slate-500">{String(i + 1).padStart(2, "0")}</span>
            <span className="min-w-0 flex-1">
              <span className="block whitespace-nowrap text-sm font-medium lg:truncate">{c.brand} {c.model}</span>
              <span className="hidden truncate text-[11px] text-slate-400 lg:block">{c.category}</span>
            </span>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: getPaint(state.paints[c.id]).color }} />
          </button>
        ))}
      </nav>

      {!state.lineup && (
        <aside className={cn(panel, "absolute right-4 top-4 hidden w-64 p-4 xl:block")}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-slate-400">Specification</h2>
          <dl className="divide-y divide-white/5 text-sm">
            {[
              ["Length", `${Math.round(dim.length * 1000)} mm`],
              ["Width", `${Math.round(dim.width * 1000)} mm`],
              ["Height", `${Math.round(dim.height * 1000)} mm`],
              ["Wheelbase", `${Math.round(dim.wheelbase * 1000)} mm`],
              ["Clearance", `${Math.round(dim.groundClearance * 1000)} mm`],
              ["Tyres", config.wheels.tyre],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1.5">
                <dt className="text-slate-400">{k}</dt>
                <dd className="font-mono text-slate-100">{v}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-3 space-y-1 text-xs text-slate-300">
            {config.cues.map((cue) => (
              <li key={cue} className="flex gap-2"><span className="text-blue-400">▸</span>{cue}</li>
            ))}
          </ul>
        </aside>
      )}

      <section className={cn(panel, "order-4 m-2 flex shrink-0 flex-col items-center gap-3 p-3 lg:absolute lg:bottom-4 lg:left-[17.5rem] lg:right-4 lg:m-0 lg:mx-auto lg:w-fit")}>
        {!state.lineup && (
          <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Paint colour">
            {PAINTS.map((p) => (
              <button
                key={p.id}
                title={p.name}
                aria-label={p.name}
                aria-pressed={paint.id === p.id}
                onClick={() => patch({ paints: { ...state.paints, [state.car]: p.id } })}
                className={cn("h-7 w-7 rounded-full border border-white/20 transition hover:scale-110", paint.id === p.id && "ring-2 ring-blue-400 ring-offset-2 ring-offset-slate-950")}
                style={{ background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,.55), transparent 42%), ${p.color}` }}
              />
            ))}
            <span className="w-full text-center text-xs text-slate-400">{paint.name} · {paint.finish}</span>
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-1.5">
          {VIEW_LABELS.map(([id, label]) => (
            <button key={id} className={button(false)} onClick={() => showroom.current?.setView(id)}>{label}</button>
          ))}
          <span className="mx-1 w-px bg-white/10" />
          <button className={button(state.lights)} aria-pressed={state.lights} onClick={() => patch({ lights: !state.lights })}>Lights</button>
          <button className={button(state.rotate)} aria-pressed={state.rotate} onClick={() => patch({ rotate: !state.rotate })}>Turntable</button>
          <button
            className={button(state.lineup)}
            aria-pressed={state.lineup}
            onClick={() => {
              setBusy(true);
              patch({ lineup: !state.lineup });
            }}
          >
            Line-up
          </button>
        </div>
      </section>
    </main>
  );
}
