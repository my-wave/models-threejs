import { useEffect, useRef, useState } from 'react';
import { TILE_SIZE, ViewName, VIEWS, WALL_HEIGHT } from './dungeon/DungeonConfig';
import { createDungeonApp, DEFAULT_OPTIONS, DungeonApp, DungeonStats, SceneOptions } from './dungeon/main';

type ToggleKey = 'cutaway' | 'grid' | 'vaults' | 'shadows' | 'flicker';
const TOGGLES: [ToggleKey, string][] = [
  ['cutaway', 'Wall cutaway'],
  ['grid', '76 cm grid'],
  ['vaults', 'Vault arches'],
  ['shadows', 'Shadows'],
  ['flicker', 'Torch flicker'],
];

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const app = useRef<DungeonApp | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [view, setView] = useState<ViewName>('overview');
  const [options, setOptions] = useState<SceneOptions>(DEFAULT_OPTIONS);
  const [stats, setStats] = useState<DungeonStats | null>(null);
  const [panel, setPanel] = useState(() => window.innerWidth > 1100);

  useEffect(() => {
    // defer one tick so the loading screen paints before the procedural build
    const id = window.setTimeout(() => {
      try {
        app.current = createDungeonApp(mount.current!, setStats);
        setStatus('ready');
      } catch (e) {
        console.error(e);
        setError(e instanceof Error ? e.message : String(e));
        setStatus('error');
      }
    }, 60);
    return () => {
      window.clearTimeout(id);
      app.current?.dispose();
      app.current = null;
    };
  }, []);

  useEffect(() => {
    app.current?.setOptions(options);
  }, [options, status, view]);

  const go = (v: ViewName) => {
    setView(v);
    app.current?.setView(v);
  };
  const set = <K extends keyof SceneOptions>(k: K, v: SceneOptions[K]) => setOptions((o) => ({ ...o, [k]: v }));

  const slider = (label: string, k: 'kelvin' | 'fog' | 'exposure', min: number, max: number, step: number, shown: string) => (
    <label className="block">
      <span className="flex justify-between text-stone-400">
        <span>{label}</span>
        <span className="tabular-nums text-amber-200/90">{shown}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={options[k]} onChange={(e) => set(k, Number(e.target.value))} className="w-full accent-amber-500" />
    </label>
  );

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#252428] font-sans text-stone-200 select-none">
      <div ref={mount} className="absolute inset-0" />

      {status !== 'ready' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#252428] px-6 text-center">
          {status === 'loading' ? (
            <>
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-stone-600 border-t-amber-400" />
              <p className="font-serif text-lg text-amber-100">Carving stone and lighting torches…</p>
            </>
          ) : (
            <p className="max-w-md text-red-300">WebGL2 could not start: {error}</p>
          )}
        </div>
      )}

      <header className="pointer-events-none absolute left-4 top-3 z-10 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
        <h1 className="font-serif text-2xl tracking-wide text-amber-100">The Undercroft</h1>
        <p className="text-xs text-stone-400">
          Fully procedural · tile {TILE_SIZE} m · walls {WALL_HEIGHT.toFixed(2)} m
        </p>
      </header>

      <button
        onClick={() => setPanel((p) => !p)}
        className="absolute right-3 top-3 z-10 rounded-md border border-stone-600/60 bg-stone-950/80 px-3 py-1.5 text-xs hover:border-amber-500"
      >
        {panel ? 'Hide settings' : 'Settings'}
      </button>

      {panel && (
        <aside className="absolute right-3 top-14 z-10 max-h-[calc(100%-8.5rem)] w-56 space-y-3 overflow-y-auto rounded-lg border border-stone-600/50 bg-stone-950/80 p-3 text-xs backdrop-blur">
          <div className="space-y-1.5">
            {TOGGLES.map(([k, label]) => (
              <label key={k} className="flex cursor-pointer items-center justify-between">
                <span>{label}</span>
                <input type="checkbox" checked={options[k]} onChange={(e) => set(k, e.target.checked)} className="h-4 w-4 accent-amber-500" />
              </label>
            ))}
          </div>
          {slider('Flame temperature', 'kelvin', 1800, 2200, 10, `${options.kelvin} K`)}
          {slider('Fog density', 'fog', 0, 0.06, 0.002, options.fog.toFixed(3))}
          {slider('Exposure', 'exposure', 0.6, 2, 0.05, options.exposure.toFixed(2))}
          {stats && (
            <p className="border-t border-stone-700 pt-2 tabular-nums text-stone-500">
              {stats.fps} fps · {(stats.triangles / 1000).toFixed(0)}k tris · {stats.calls} draws
            </p>
          )}
        </aside>
      )}

      <footer className="absolute inset-x-0 bottom-3 z-10 flex flex-col items-center gap-2 px-2">
        <p className="pointer-events-none text-center text-[11px] text-stone-400 drop-shadow">
          Drag to orbit · right-drag to pan · scroll to zoom · click a door or cell gate to open it
        </p>
        <nav className="flex max-w-full flex-wrap justify-center gap-1 rounded-lg border border-stone-600/50 bg-stone-950/80 p-1 backdrop-blur">
          {(Object.keys(VIEWS) as ViewName[]).map((v) => (
            <button
              key={v}
              onClick={() => go(v)}
              className={`rounded-md px-3 py-1.5 text-xs transition ${view === v ? 'bg-amber-600 text-stone-950' : 'text-stone-300 hover:bg-stone-800'}`}
            >
              {VIEWS[v].label}
            </button>
          ))}
        </nav>
      </footer>
    </main>
  );
}
