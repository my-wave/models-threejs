import { useEffect, useRef, useState } from "react";
import { FPS } from "./character/bake";
import { CATEGORIES, CLIPS, HEADINGS } from "./character/clips";
import { Viewer, type Status, type ViewName } from "./character/Viewer";
import { ExportPanel, LookPanel, RigPanel } from "./ui/Panels";
import { Btn } from "./ui/controls";

const VIEWS: [ViewName, string][] = [["ref", "Reference"], ["front", "Front"], ["threeq", "3/4"], ["left", "Left"], ["back", "Back"], ["face", "Face"]];
const COMPASS = ["NW", "N", "NE", "W", "", "E", "SW", "S", "SE"];
const TABS = ["Look", "Rig", "Export"] as const;

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Status>({ time: 0, duration: 3, playing: true, clip: "idle", heading: 0 });
  const [tab, setTab] = useState<(typeof TABS)[number]>("Look");
  const [query, setQuery] = useState("");
  const [speed, setSpeed] = useState(1);
  const [rootMotion, setRootMotion] = useState(false);
  const [autoReturn, setAutoReturn] = useState(true);
  const [pick, setPick] = useState(0);

  useEffect(() => {
    let v: Viewer;
    try {
      v = new Viewer(host.current!);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    let last = 0;
    v.onStatus = (s) => {
      const now = performance.now();
      if (now - last > 60) {
        last = now;
        setStatus(s);
      }
    };
    setViewer(v);
    return () => v.dispose();
  }, []);

  const play = (name: string) => {
    viewer?.play(name);
    setPick((n) => n + 1);
  };
  const current = CLIPS.find((c) => c.name === status.clip);
  const frame = Math.round(status.time * FPS);
  const total = Math.round(status.duration * FPS);
  const shown = CLIPS.filter((c) => c.name.includes(query.trim().toLowerCase().replace(/ /g, "_")));

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!viewer || e.target instanceof HTMLInputElement) return;
      if (e.code === "Space" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        viewer.setPlaying(!viewer.playing);
      } else if (e.key === ",") viewer.step(-1);
      else if (e.key === ".") viewer.step(1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [viewer]);

  return (
    <div className="flex min-h-full flex-col lg:h-full lg:overflow-hidden">
      <header className="flex flex-wrap items-baseline gap-x-4 border-b-2 border-[#241c22] bg-[#f6f3ee] px-4 py-2">
        <h1 className="font-serif text-xl font-black italic text-[#a8292f]">Crimson Blade</h1>
        <p className="text-xs text-[#6d6268]">Cel-shaded warrior · {CLIPS.length} clips at {FPS} fps · {viewer ? viewer.stats.total.toLocaleString() : "…"} triangles</p>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="order-1 flex min-w-0 flex-1 flex-col lg:order-2">
          <div className="stage relative h-[68vh] min-h-[380px] lg:h-auto lg:min-h-0 lg:flex-1">
            <div ref={host} className="absolute inset-0" />
            {error && <p className="absolute inset-0 grid place-items-center p-8 text-center text-sm">The 3D view needs WebGL, which failed to start: {error}</p>}
            <div className="absolute top-2 left-2 flex max-w-[70%] flex-wrap gap-1">
              {VIEWS.map(([k, label]) => <Btn key={k} onClick={() => viewer?.setView(k)}>{label}</Btn>)}
            </div>
            <div className="absolute top-2 right-2 flex flex-col items-center gap-1">
              <div className="grid grid-cols-3 gap-0.5" aria-label="8-way facing">
                {COMPASS.map((d, i) => d ? (
                  <Btn key={d} title={`turn_${d}`} className="w-9" on={((status.heading - HEADINGS.find((h) => h[0] === d)![1]) % 360 + 360) % 360 < 1} onClick={() => play(`turn_${d}`)}>{d}</Btn>
                ) : <Btn key={i} title="Reset position and facing" onClick={() => { viewer?.recentre(); setPick((n) => n + 1); }}>⌂</Btn>)}
              </div>
              <span className="text-[10px] text-[#6d6268]">Facing (N = start)</span>
            </div>
            <div className="pointer-events-none absolute bottom-2 left-3">
              <div className="font-mono text-base font-bold">{status.clip}</div>
              <div className="text-xs text-[#6d6268]">{current?.note}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t-2 border-[#241c22] bg-[#f6f3ee] px-3 py-2">
            <Btn title="Previous frame ( , )" onClick={() => viewer?.step(-1)}>◀</Btn>
            <Btn className="w-14" onClick={() => viewer?.setPlaying(!status.playing)}>{status.playing ? "Pause" : "Play"}</Btn>
            <Btn title="Next frame ( . )" onClick={() => viewer?.step(1)}>▶</Btn>
            <input aria-label="Timeline" className="min-w-32 flex-1" type="range" min={0} max={total} value={Math.min(frame, total)} onChange={(e) => viewer?.seek(Number(e.target.value) / FPS)} />
            <span className="w-20 font-mono text-xs tabular-nums">{frame}/{total} f</span>
            <div className="flex gap-1">
              {[0.25, 0.5, 1, 1.5].map((s) => <Btn key={s} on={speed === s} onClick={() => { setSpeed(s); if (viewer) viewer.speed = s; }}>{s}×</Btn>)}
            </div>
            <div className="flex gap-1">
              <Btn on={!rootMotion} onClick={() => { setRootMotion(false); viewer?.setRootMotion(false); }}>In place</Btn>
              <Btn on={rootMotion} onClick={() => { setRootMotion(true); viewer?.setRootMotion(true); }}>Root motion</Btn>
            </div>
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={autoReturn} onChange={(e) => { setAutoReturn(e.target.checked); if (viewer) viewer.autoReturn = e.target.checked; }} />
              Return to idle
            </label>
          </div>
        </main>

        <nav className="thin-scroll order-2 border-t border-[#c5bcb1] bg-[#f6f3ee] p-3 lg:order-1 lg:w-60 lg:overflow-y-auto lg:border-t-0 lg:border-r" aria-label="Animation clips">
          <input type="search" placeholder="Find a clip" value={query} onChange={(e) => setQuery(e.target.value)} className="mb-2 w-full rounded border border-[#c5bcb1] bg-white px-2 py-1 text-sm" />
          {CATEGORIES.map((cat) => {
            const list = shown.filter((c) => c.cat === cat);
            if (!list.length) return null;
            return (
              <section key={cat} className="mb-3">
                <h2 className="mb-1 flex justify-between text-xs font-bold text-[#a8292f]"><span>{cat}</span><span className="text-[#9a8f94]">{list.length}</span></h2>
                <div className="grid grid-cols-2 gap-x-1 sm:grid-cols-3 lg:grid-cols-1">
                  {list.map((c) => (
                    <button key={c.name} type="button" title={c.note} onClick={() => play(c.name)} className={`truncate rounded px-2 py-0.5 text-left font-mono text-xs ${status.clip === c.name ? "bg-[#a8292f] text-white" : "hover:bg-[#e6ded3]"}`}>
                      {c.name}
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
          {!shown.length && <p className="text-xs">No clip matches “{query}”.</p>}
        </nav>

        <aside className="thin-scroll order-3 border-t border-[#c5bcb1] bg-[#f6f3ee] p-3 lg:w-72 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <div className="mb-3 flex gap-1">
            {TABS.map((t) => <Btn key={t} className="flex-1" on={tab === t} onClick={() => setTab(t)}>{t}</Btn>)}
          </div>
          {viewer && (
            <>
              <div hidden={tab !== "Look"}><LookPanel viewer={viewer} /></div>
              <div hidden={tab !== "Rig"}><RigPanel viewer={viewer} manualSignal={`${pick}`} /></div>
              <div hidden={tab !== "Export"}><ExportPanel viewer={viewer} /></div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
