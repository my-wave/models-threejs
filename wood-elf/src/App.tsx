import { useEffect, useRef, useState } from "react";
import { Engine, FACE_KEYS, type Options, type Stage, type View } from "./viewer/engine";
import { GROUPS, equipFor, isLoop } from "./viewer/clips";
import stats from "./assets/stats.json";

const DEFAULTS: Options = {
  fx: true, weapons: true, skeleton: false, sockets: false, wireframe: false,
  rootMotion: false, speed: 1, stage: "studio", autoFace: true,
};

const pretty = (n: string) => n.replace(/_/g, " ");
const mb = (b: number) => `${(b / 1048576).toFixed(0)} MB`;
const files = stats.files as Record<string, number>;

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const timeLabel = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState("Starting renderer…");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [clip, setClip] = useState("reference_pose");
  const [playing, setPlaying] = useState(true);
  const [opts, setOpts] = useState(DEFAULTS);
  const [face, setFace] = useState<Record<string, number>>({});
  const [panel, setPanel] = useState<"clips" | "inspect" | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let e: Engine;
    try {
      e = new Engine(host.current!, DEFAULTS);
    } catch {
      setError("WebGL is not available in this browser.");
      return;
    }
    engine.current = e;
    e.onFrame = (t, d) => {
      if (scrub.current) {
        scrub.current.max = String(d);
        scrub.current.value = String(t);
      }
      if (timeLabel.current) timeLabel.current.textContent = `${t.toFixed(2)} / ${d.toFixed(2)}s · f${Math.round(t * 30) + 1}`;
    };
    e.load(setStatus).then(() => setReady(true)).catch((err) => setError(String(err?.message ?? err)));
    return () => e.dispose();
  }, []);

  const update = (patch: Partial<Options>) => {
    const next = { ...opts, ...patch };
    setOpts(next);
    engine.current?.apply(next);
    if (patch.rootMotion !== undefined) setPlaying(true);
  };

  const select = (name: string) => {
    setClip(name);
    setPlaying(true);
    engine.current?.play(name);
  };

  const toggle = () => {
    const e = engine.current;
    if (!e) return;
    e.playing = !e.playing;
    setPlaying(e.playing);
  };

  useEffect(() => {
    const all = GROUPS.flatMap((g) => g.clips);
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).tagName === "INPUT") return;
      if (ev.code === "Space") {
        ev.preventDefault();
        toggle();
      }
      if (ev.key === "[" || ev.key === "]") {
        const i = all.indexOf(clip);
        select(all[(i + (ev.key === "]" ? 1 : all.length - 1)) % all.length]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const Toggle = ({ label, k }: { label: string; k: "fx" | "weapons" | "skeleton" | "sockets" | "wireframe" | "rootMotion" | "autoFace" }) => (
    <label className="flex cursor-pointer items-center justify-between py-1 text-[13px] text-stone-300 hover:text-white">
      <span>{label}</span>
      <input type="checkbox" checked={opts[k]} onChange={(e) => update({ [k]: e.target.checked })} className="peer sr-only" />
      <span className="relative h-4 w-7 rounded-full bg-stone-700 transition peer-checked:bg-lime-600 peer-focus-visible:ring-2 peer-focus-visible:ring-amber-400 after:absolute after:left-0.5 after:top-0.5 after:h-3 after:w-3 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-3" />
    </label>
  );

  const heading = "mb-1.5 mt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-200/70";
  const chip = "rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-stone-200 transition hover:border-amber-300/50 hover:bg-white/10";
  const dock = "absolute bottom-24 top-16 z-20 w-60 overflow-y-auto rounded-xl border border-white/10 bg-stone-950/80 p-3 backdrop-blur-md lg:block";

  return (
    <main
      className="relative h-dvh w-full select-none overflow-hidden font-sans text-stone-100"
      style={{ background: "repeating-conic-gradient(#3a3a3a 0 25%, #2c2c2c 0 50%) 0 0 / 22px 22px" }}
    >
      <div ref={host} className="absolute inset-0 touch-none" />

      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 p-3">
        <div className="rounded-lg bg-stone-950/70 px-3 py-1.5 backdrop-blur">
          <h1 className="font-serif text-base leading-tight tracking-wide text-lime-200">Sylvan Warrior-Mage</h1>
          <p className="text-[10px] text-stone-400">
            {Math.round(stats.tris / 1000)}k tris · {stats.bones} bones · {stats.clips.length} clips · 9 blendshapes
          </p>
        </div>
        <div className="pointer-events-auto flex flex-wrap justify-end gap-1">
          {(["reference", "front", "back", "face", "hands", "feet"] as View[]).map((v) => (
            <button key={v} onClick={() => engine.current?.setView(v)} className={`${chip} hidden bg-stone-950/70 capitalize sm:block`}>
              {v}
            </button>
          ))}
          <button onClick={() => setPanel(panel === "clips" ? null : "clips")} className={`${chip} bg-stone-950/70 lg:hidden`}>Clips</button>
          <button onClick={() => setPanel(panel === "inspect" ? null : "inspect")} className={`${chip} bg-stone-950/70 lg:hidden`}>Options</button>
        </div>
      </header>

      <aside className={`${dock} left-3 ${panel === "clips" ? "block" : "hidden"}`} aria-label="Animation clips">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter clips…"
          className="w-full rounded-md border border-white/10 bg-black/40 px-2 py-1 text-xs outline-none focus:border-amber-300/60"
        />
        {GROUPS.map((g) => {
          const list = g.clips.filter((c) => c.includes(filter.trim().toLowerCase().replace(/ /g, "_")));
          if (!list.length) return null;
          return (
            <div key={g.title}>
              <h2 className={heading}>{g.title}</h2>
              {list.map((c) => (
                <button
                  key={c}
                  onClick={() => select(c)}
                  className={`block w-full rounded px-2 py-[3px] text-left text-[13px] capitalize ${clip === c ? "bg-lime-700/70 text-white" : "text-stone-300 hover:bg-white/10"}`}
                >
                  {pretty(c)}
                </button>
              ))}
            </div>
          );
        })}
      </aside>

      <aside className={`${dock} right-3 ${panel === "inspect" ? "block" : "hidden"}`} aria-label="Inspector">
        <h2 className={`${heading} !mt-0`}>Display</h2>
        <Toggle label="Energy tendrils FX" k="fx" />
        <Toggle label="Auto-equip weapons" k="weapons" />
        <Toggle label="Root motion" k="rootMotion" />
        <Toggle label="Skeleton" k="skeleton" />
        <Toggle label="Attachment sockets" k="sockets" />
        <Toggle label="Wireframe" k="wireframe" />
        <h2 className={heading}>Stage</h2>
        <div className="grid grid-cols-3 gap-1">
          {([["studio", "Studio"], ["mat", "Mat"], ["clear", "Clear"]] as [Stage, string][]).map(([s, l]) => (
            <button key={s} onClick={() => update({ stage: s })} className={`${chip} ${opts.stage === s ? "!border-lime-400 !bg-lime-800/60" : ""}`}>
              {l}
            </button>
          ))}
        </div>
        <h2 className={heading}>Camera</h2>
        <div className="grid grid-cols-3 gap-1">
          {(["reference", "front", "back", "face", "hands", "feet"] as View[]).map((v) => (
            <button key={v} onClick={() => engine.current?.setView(v)} className={`${chip} !px-1 capitalize`}>{v === "reference" ? "Ref" : v}</button>
          ))}
        </div>
        <h2 className={heading}>Facial blendshapes</h2>
        <Toggle label="Auto expression" k="autoFace" />
        {FACE_KEYS.map((k) => (
          <label key={k} className="block text-[11px] text-stone-400">
            {k}
            <input
              type="range" min={0} max={1} step={0.01} value={face[k] ?? 0}
              onChange={(e) => {
                const next = { ...face, [k]: Number(e.target.value) };
                setFace(next);
                if (engine.current) engine.current.face = next;
              }}
              className="block w-full accent-lime-500"
            />
          </label>
        ))}
        <h2 className={heading}>Export</h2>
        <div className="space-y-1">
          <a className={`${chip} block`} href="models/wood_elf.blend" download>Blender .blend (4K) · {mb(files["wood_elf.blend"])}</a>
          <a className={`${chip} block`} href="models/wood_elf.glb" download>Game .glb (2K) · {mb(files["wood_elf.glb"])}</a>
          <a className={`${chip} block`} href="models/modular_props.glb" download>Weapons .glb · {mb(files["modular_props.glb"])}</a>
          <button className={`${chip} w-full text-left`} onClick={() => engine.current?.downloadGlb()}>Compact web .glb</button>
          <button className={`${chip} w-full text-left`} onClick={() => engine.current?.snapshot()}>Save PNG (transparent in Clear)</button>
        </div>
      </aside>

      <footer className="absolute inset-x-3 bottom-3 z-30 mx-auto max-w-2xl rounded-xl border border-white/10 bg-stone-950/80 px-3 py-2 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="h-9 w-9 shrink-0 rounded-full bg-lime-700 text-sm hover:bg-lime-600">
            {playing ? "❚❚" : "▶"}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2 text-xs">
              <span className="truncate font-medium capitalize text-lime-100">
                {pretty(clip)} <span className="text-stone-500">· {isLoop(clip) ? "loop" : "one-shot"}</span>
                {opts.weapons && equipFor(clip).length > 0 && <span className="text-amber-300/70"> · {equipFor(clip).map(pretty).join(" + ")}</span>}
              </span>
              <span ref={timeLabel} className="shrink-0 tabular-nums text-stone-400" />
            </div>
            <input
              ref={scrub} type="range" min={0} step={0.001} defaultValue={0} aria-label="Timeline"
              onChange={(e) => {
                engine.current?.seek(Number(e.target.value));
                setPlaying(false);
              }}
              className="w-full accent-lime-500"
            />
          </div>
          <select
            value={opts.speed}
            onChange={(e) => update({ speed: Number(e.target.value) })}
            aria-label="Playback speed"
            className="rounded-md border border-white/10 bg-stone-900 px-1 py-1 text-xs"
          >
            {[0.25, 0.5, 1, 1.5].map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </div>
      </footer>

      {(!ready || error) && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-stone-950">
          <div className="text-center">
            {!error && <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-lime-900 border-t-lime-300" />}
            <p className="px-6 text-sm text-stone-300">{error || status}</p>
          </div>
        </div>
      )}
    </main>
  );
}
