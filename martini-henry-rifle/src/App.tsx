import { useEffect, useRef, useState } from "react";
import { Viewer, type Options, type ViewName } from "./rifle/viewer";
import type { Pose } from "./rifle/rig";
import { HIERARCHY, INFO, type Node } from "./rifle/info";
import rigScript from "./rifle/blender_rig.py?raw";

const VIEWS: [ViewName, string][] = [
  ["hero", "Hero"], ["right", "Right"], ["left", "Left"], ["action", "Action"], ["under", "Underside"],
  ["stock", "Stock marks"], ["sights", "Sights"], ["fps", "First person"], ["ads", "Aim"], ["ammo", "Ammo"],
];

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const btn = "rounded border border-stone-700 bg-stone-900/80 px-2.5 py-1.5 text-xs text-stone-200 transition hover:border-amber-500/70 hover:text-amber-200 disabled:opacity-40";
const on = "!border-amber-500 !bg-amber-500/15 !text-amber-200";

function Tree({ node, depth, selected, pick }: { node: Node; depth: number; selected: string | null; pick: (n: string) => void }) {
  return (
    <li>
      <button
        onClick={() => pick(node[0])}
        style={{ paddingLeft: 8 + depth * 12 }}
        className={`block w-full truncate rounded py-[3px] pr-2 text-left font-mono text-[11px] hover:bg-stone-800 ${selected === node[0] ? "bg-amber-500/20 text-amber-200" : "text-stone-300"}`}
      >
        {depth > 0 && <span className="text-stone-600">└ </span>}
        {node[0]}
      </button>
      {node[1] && (
        <ul>
          {node[1].map((c) => (
            <Tree key={c[0]} node={c} depth={depth + 1} selected={selected} pick={pick} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Slider(p: { label: string; value: number; min: number; max: number; step?: number; show: string; disabled?: boolean; set: (v: number) => void }) {
  return (
    <label className="block text-xs text-stone-400">
      <span className="flex justify-between">
        {p.label}
        <span className="font-mono text-amber-200">{p.show}</span>
      </span>
      <input
        type="range" min={p.min} max={p.max} step={p.step ?? 1} value={p.value} disabled={p.disabled}
        onChange={(e) => p.set(Number(e.target.value))}
        className="w-full accent-amber-500"
      />
    </label>
  );
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [pose, setPose] = useState<Pose>({ lever: 0, trigger: 0, cocked: 1, ladder: 0, range: 300 });
  const [cycling, setCycling] = useState(false);
  const [opts, setOpts] = useState<Options | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<ViewName>("hero");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"parts" | "controls" | null>(() => (window.innerWidth >= 1024 ? "controls" : null));
  const [showTree, setShowTree] = useState(false);

  useEffect(() => {
    // let the loading message paint before the textures are generated
    const id = setTimeout(() => {
      try {
        const v = new Viewer(host.current!);
        v.onPose = (p, c) => {
          setPose(p);
          setCycling(c);
        };
        v.onSelect = setSelected;
        viewer.current = v;
        (window as unknown as { viewer: Viewer }).viewer = v;
        setOpts({ ...v.options });
        setReady(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }, 60);
    return () => {
      clearTimeout(id);
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, []);

  useEffect(() => {
    viewer.current?.setInsets(showTree ? 270 : 0, panel ? 270 : 0);
  }, [ready, showTree, panel]);

  const option = (o: Partial<Options>) => {
    viewer.current?.setOptions(o);
    setOpts({ ...viewer.current!.options });
  };
  const move = (p: Partial<Pose>) => viewer.current?.setPose(p);
  const go = (v: ViewName) => {
    setView(v);
    viewer.current?.setView(v);
    if (v === "ads") move({ ladder: 0, lever: 0 });
  };

  const toggle = (key: "wraps" | "ammo" | "cutaway" | "pivots" | "dims" | "blued", label: string) => (
    <button className={`${btn} ${opts?.[key] ? on : ""}`} aria-pressed={!!opts?.[key]} onClick={() => option({ [key]: !opts?.[key] })}>
      {label}
    </button>
  );

  const info = selected ? INFO[selected] : null;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-black text-stone-200">
      <div ref={host} className="absolute inset-0 touch-none" />

      {!ready && (
        <div className="absolute inset-0 grid place-items-center text-sm text-stone-400">
          {error ? `3D view could not start: ${error}` : "Forging parts and painting textures…"}
        </div>
      )}

      <header className={`pointer-events-none absolute left-4 top-3 ${opts?.backdrop === "studio" ? "text-stone-900" : "text-stone-100"}`}>
        <h1 className="font-serif text-xl tracking-wide sm:text-2xl">Martini-Henry Mk IV</h1>
        <p className="text-[11px] uppercase tracking-[0.2em] opacity-60">Enfield 1888 · .577/450 Boxer-Henry</p>
      </header>

      {ready && opts && (
        <>
          <div className="absolute right-3 top-16 flex gap-2 sm:top-3">
            <button className={`${btn} ${showTree ? on : ""}`} onClick={() => { setShowTree(!showTree); if (window.innerWidth < 1024) setPanel(null); }}>Parts</button>
            <button className={`${btn} ${panel === "controls" ? on : ""}`} onClick={() => { setPanel(panel ? null : "controls"); if (window.innerWidth < 1024) setShowTree(false); }}>Controls</button>
          </div>

          {showTree && (
            <aside className="absolute bottom-24 left-3 top-28 w-64 sm:top-20 overflow-y-auto rounded-lg border border-stone-800 bg-stone-950/85 p-2 backdrop-blur">
              <ul>
                <Tree node={HIERARCHY} depth={0} selected={selected} pick={(n) => viewer.current?.select(n === selected ? null : n)} />
              </ul>
            </aside>
          )}

          {panel && (
            <aside className="absolute bottom-24 right-3 top-28 w-64 sm:top-14 space-y-4 overflow-y-auto rounded-lg border border-stone-800 bg-stone-950/85 p-3 backdrop-blur">
              <section className="space-y-2">
                <h2 className="font-serif text-sm text-amber-100">Action</h2>
                <button className={`${btn} w-full !py-2 font-semibold`} disabled={cycling} onClick={() => viewer.current?.fire()}>
                  {cycling ? "Cycling…" : "Fire · eject · reload"}
                </button>
                <Slider label="Under-lever" min={0} max={35} value={pose.lever} show={`${pose.lever.toFixed(0)}°`} disabled={cycling} set={(lever) => move({ lever })} />
                <div className="flex gap-2">
                  <button className={`${btn} flex-1`} disabled={cycling || pose.lever > 1} onClick={() => { move({ trigger: 1 }); setTimeout(() => move({ trigger: 0 }), 220); }}>Dry-fire trigger</button>
                  <button className={`${btn} flex-1`} disabled={cycling} onClick={() => move({ cocked: 1 })}>Re-cock</button>
                </div>
                <dl className="grid grid-cols-2 gap-x-2 font-mono text-[10px] text-stone-400">
                  <dt>Breech block</dt><dd className="text-right">{(-(pose.lever / 35) * 15 || 0).toFixed(1)}°</dd>
                  <dt>Extractor</dt><dd className="text-right">{(Math.max(0, (pose.lever - 30) / 5) * 10).toFixed(1)}°</dd>
                  <dt>Indicator</dt><dd className="text-right">{pose.cocked > 0.5 ? "cocked" : "fired"}</dd>
                </dl>
              </section>

              <section className="space-y-2">
                <h2 className="font-serif text-sm text-amber-100">Rear sight</h2>
                <Slider label="Ladder" min={0} max={90} value={pose.ladder} show={`${pose.ladder}°`} set={(ladder) => move({ ladder })} />
                <Slider label="Slider range" min={100} max={1000} step={50} value={pose.range} show={`${pose.range} yd`} set={(range) => move({ range })} />
              </section>

              <section className="space-y-2">
                <h2 className="font-serif text-sm text-amber-100">Inspect</h2>
                <Slider label="Exploded view" min={0} max={1} step={0.01} value={opts.explode} show={`${Math.round(opts.explode * 100)}%`} set={(explode) => option({ explode })} />
                <div className="flex flex-wrap gap-1.5">
                  {toggle("cutaway", "Cutaway")}
                  {toggle("pivots", "Pivots")}
                  {toggle("dims", "Dimensions")}
                  {toggle("wraps", "Field wraps")}
                  {toggle("ammo", "Loose ammo")}
                </div>
                <div className="flex gap-1.5">
                  {(["pbr", "clay", "wire"] as const).map((s) => (
                    <button key={s} className={`${btn} flex-1 ${opts.shading === s ? on : ""}`} onClick={() => option({ shading: s })}>
                      {s === "pbr" ? "PBR" : s === "clay" ? "Clay" : "Wire"}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {toggle("blued", "Blued steel")}
                  <button className={btn} onClick={() => option({ backdrop: opts.backdrop === "black" ? "studio" : "black" })}>
                    {opts.backdrop === "black" ? "Light backdrop" : "Black backdrop"}
                  </button>
                </div>
              </section>

              <section className="space-y-2">
                <h2 className="font-serif text-sm text-amber-100">Export</h2>
                <button
                  className={`${btn} w-full`} disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      download(await viewer.current!.exportGLB(), "martini_henry_mk4.glb");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy ? "Packing GLB…" : "Download model (.glb)"}
                </button>
                <button className={`${btn} w-full`} onClick={() => download(new Blob([rigScript], { type: "text/x-python" }), "rig_martini_henry.py")}>
                  Blender rig script (.py)
                </button>
                <button
                  className={`${btn} w-full`}
                  onClick={async () => download(await (await fetch(viewer.current!.screenshot())).blob(), "martini_henry_render.png")}
                >
                  Save view (.png)
                </button>
                <p className="text-[10px] leading-snug text-stone-500">In Blender: File → Import → glTF, then run the script in the Text Editor to add the armature.</p>
              </section>
            </aside>
          )}

          {info && selected && (
            <div className={`pointer-events-none absolute bottom-16 left-1/2 w-[min(92vw,30rem)] -translate-x-1/2 rounded-lg border border-amber-700/50 bg-stone-950/90 px-4 py-2 text-center`}>
              <div className="font-mono text-xs text-amber-300">{selected}</div>
              <div className="text-xs text-stone-300">{info}</div>
            </div>
          )}

          <nav className="absolute bottom-3 left-1/2 flex w-max max-w-[96vw] -translate-x-1/2 gap-1.5 overflow-x-auto rounded-lg border border-stone-800 bg-stone-950/85 p-1.5">
            {VIEWS.map(([id, label]) => (
              <button key={id} className={`${btn} whitespace-nowrap ${view === id ? on : ""}`} onClick={() => go(id)}>
                {label}
              </button>
            ))}
          </nav>
        </>
      )}
    </div>
  );
}
