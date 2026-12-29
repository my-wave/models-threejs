import { useEffect, useRef, useState } from "react";
import { Env, Options, Selection, Showroom, View } from "./three/scene";
import { CAMRY, COOLRAY, CarSpec } from "./three/spec";

const VIEWS: [View, string][] = [["photo", "Photo angle"], ["side", "Side"], ["front", "Front"], ["rear", "Rear"], ["quarter", "Rear ¾"], ["top", "Top"]];
const CARS: [Selection, string][] = [["camry", "Camry XV55"], ["coolray", "Coolray SX11"], ["both", "Taxi rank"]];

function Chip({ on, onClick, children }: { on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition ${on ? "bg-amber-400 text-zinc-950 shadow shadow-amber-400/30" : "text-zinc-300 hover:bg-white/10"}`}
    >
      {children}
    </button>
  );
}

const bar = "pointer-events-auto flex max-w-full gap-1 overflow-x-auto rounded-full border border-white/10 bg-zinc-950/70 p-1 backdrop-blur-md";

function SpecCard({ s }: { s: CarSpec }) {
  const mm = (v: number) => `${Math.round(v * 1000)} mm`;
  const rows = [
    ["Length", mm(s.length)], ["Width", mm(s.width)], ["Height", mm(s.height)],
    ["Wheelbase", mm(s.wheelbase)], ["Clearance", mm(s.clearance)], ["Tyres", s.tire],
  ];
  return (
    <div className="w-56 rounded-2xl border border-white/10 bg-zinc-950/70 p-4 backdrop-blur-md">
      <h2 className="text-sm font-semibold text-white">{s.name}</h2>
      <p className="mb-2 text-[11px] text-zinc-400">{s.generation}</p>
      <dl className="space-y-1 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between border-t border-white/5 pt-1">
            <dt className="text-zinc-400">{k}</dt>
            <dd className="font-mono text-zinc-100">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const room = useRef<Showroom | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("photo");
  const [specs, setSpecs] = useState(() => window.innerWidth > 800);
  const [opts, setOpts] = useState<Options>({
    selection: "camry", env: "day", lights: true, hazards: false, drive: false, turntable: false, dimensions: false,
  });
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    // defer one frame so the loading screen paints before geometry is generated
    const id = setTimeout(() => {
      try {
        const s = new Showroom(host.current!);
        s.setOptions(optsRef.current);
        s.start();
        room.current = s;
        setReady(true);
      } catch (e) {
        console.error(e);
        setError("WebGL 2 could not be started in this browser.");
      }
    }, 30);
    return () => {
      clearTimeout(id);
      room.current?.dispose();
      room.current = null;
    };
  }, []);

  useEffect(() => room.current?.setOptions(opts), [opts]);

  const set = (p: Partial<Options>) => setOpts((o) => ({ ...o, ...p }));
  const go = (v: View) => {
    setView(v);
    set({ turntable: false });
    room.current?.setView(v);
  };
  const select = (selection: Selection) => set({ selection });
  const save = () => {
    const a = document.createElement("a");
    a.href = room.current!.snapshot();
    a.download = `taxi-${opts.selection}.png`;
    a.click();
  };

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#141a29] font-sans text-zinc-100">
      <div ref={host} className="absolute inset-0 touch-none" />
      {!ready && (
        <div className="absolute inset-0 grid place-items-center text-sm text-zinc-400">
          {error || "Generating procedural geometry…"}
        </div>
      )}

      <header className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-3 sm:p-5">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-white drop-shadow sm:text-2xl">
            <span className="text-red-500">Я</span>ндекс Такси · 3D
          </h1>
          <p className="text-xs text-zinc-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">Two taxis built entirely in code with Three.js</p>
        </div>
        <nav className={bar} aria-label="Car">
          {CARS.map(([id, label]) => (
            <Chip key={id} on={opts.selection === id} onClick={() => select(id)}>{label}</Chip>
          ))}
        </nav>
      </header>

      {specs && (
        <aside className="absolute right-3 top-28 flex max-h-[55%] flex-col gap-2 overflow-y-auto sm:right-5 sm:top-24">
          {opts.selection !== "coolray" && <SpecCard s={CAMRY} />}
          {opts.selection !== "camry" && <SpecCard s={COOLRAY} />}
        </aside>
      )}

      <footer className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3 sm:p-5">
        <nav className={bar} aria-label="Camera">
          {VIEWS.map(([id, label]) => (
            <Chip key={id} on={view === id} onClick={() => go(id)}>{label}</Chip>
          ))}
        </nav>
        <div className={bar}>
          {(["day", "evening", "studio"] as Env[]).map((e) => (
            <Chip key={e} on={opts.env === e} onClick={() => set({ env: e })}>{e === "day" ? "Winter day" : e === "evening" ? "Evening" : "Studio"}</Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-white/15" />
          <Chip on={opts.lights} onClick={() => set({ lights: !opts.lights })}>Lights</Chip>
          <Chip on={opts.hazards} onClick={() => set({ hazards: !opts.hazards })}>Hazards</Chip>
          <Chip on={opts.drive} onClick={() => set({ drive: !opts.drive })}>Spin wheels</Chip>
          <Chip on={opts.turntable} onClick={() => set({ turntable: !opts.turntable })}>Turntable</Chip>
          <Chip on={opts.dimensions} onClick={() => set({ dimensions: !opts.dimensions })}>Dimensions</Chip>
          <Chip on={specs} onClick={() => setSpecs(!specs)}>Specs</Chip>
          <Chip onClick={save}>Save PNG</Chip>
        </div>
      </footer>
    </main>
  );
}
