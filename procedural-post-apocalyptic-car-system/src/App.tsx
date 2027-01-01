import { useEffect, useRef, useState } from 'react';
import type { PostSettings } from './core/PostProcessing';
import { World, type CarInfo } from './core/World';
import { DAMAGE_LABELS } from './damage/DamageSystem';
import { DamageState, Season } from './types';
import { cn } from './utils/cn';

const STATE_TONE: Record<DamageState, string> = {
  [DamageState.Pristine]: 'text-emerald-300',
  [DamageState.LightlyDamaged]: 'text-amber-200',
  [DamageState.HeavilyDamaged]: 'text-orange-400',
  [DamageState.Totaled]: 'text-red-400',
  [DamageState.Flipped]: 'text-sky-300',
  [DamageState.Burned]: 'text-stone-400',
};

const panel = 'border border-white/10 bg-stone-950/70 backdrop-blur-md';

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="flex justify-between text-[11px] text-stone-400">
        <span>{label}</span>
        <span className="tabular-nums text-stone-200">{Math.round(value * 100)}%</span>
      </div>
      <div className="mt-1 h-1 bg-white/10">
        <div className="h-full bg-amber-500" style={{ width: `${value * 100}%` }} />
      </div>
    </div>
  );
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const [cars, setCars] = useState<CarInfo[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [season, setSeason] = useState(Season.Summer);
  const [post, setPost] = useState<PostSettings>({ ssao: true, bloom: true, film: true });
  const [stats, setStats] = useState({ fps: 0, calls: 0, tris: 0 });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let instance: World | null = null;
    // Let the loading screen paint before the synchronous mesh build
    const timer = window.setTimeout(() => {
      try {
        instance = new World(host.current!, Season.Summer);
        instance.onStats = (fps, calls, tris) => setStats({ fps, calls, tris });
        instance.onPick = (i) => {
          setSelected(i);
          instance?.focus(i);
        };
        world.current = instance;
        setCars(instance.info());
      } catch (e) {
        console.error(e);
        setError(e instanceof Error ? e.message : String(e));
      }
      setBusy(false);
    }, 60);
    return () => {
      window.clearTimeout(timer);
      instance?.dispose();
      world.current = null;
    };
  }, []);

  useEffect(() => world.current?.setSeason(season), [season, cars]);
  useEffect(() => world.current?.configurePost(post), [post, cars]);

  const select = (i: number | null) => {
    setSelected(i);
    if (i === null) world.current?.overview();
    else world.current?.focus(i);
  };

  const rebuild = (work: (w: World) => void) => {
    setBusy(true);
    window.setTimeout(() => {
      const w = world.current;
      if (w) {
        work(w);
        setCars(w.info());
      }
      setBusy(false);
    }, 40);
  };

  const car = selected === null ? null : cars[selected];

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-stone-950 font-sans text-stone-100">
      <div ref={host} className="absolute inset-0 touch-none" />

      <header className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-3 sm:p-5">
        <div className="drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
          <h1 className="text-xl font-black uppercase tracking-[0.18em] sm:text-2xl">Dead Lot</h1>
          <p className="text-xs text-stone-200/80">Eight wrecks, every mesh and texture generated in code</p>
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className={cn('flex p-1', panel)}>
            {[Season.Summer, Season.Winter].map((s) => (
              <button
                key={s}
                onClick={() => setSeason(s)}
                aria-pressed={season === s}
                className={cn(
                  'px-3 py-1 text-xs font-semibold uppercase tracking-wider transition',
                  season === s ? (s === Season.Summer ? 'bg-amber-500 text-stone-950' : 'bg-sky-300 text-stone-950') : 'text-stone-300 hover:text-white',
                )}
              >
                {s}
              </button>
            ))}
          </div>
          <div className={cn('flex p-1', panel)}>
            {(['ssao', 'bloom', 'film'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setPost((p) => ({ ...p, [k]: !p[k] }))}
                aria-pressed={post[k]}
                className={cn('px-2.5 py-1 text-xs font-semibold uppercase tracking-wider', post[k] ? 'text-amber-300' : 'text-stone-500')}
              >
                {k}
              </button>
            ))}
          </div>
          <button
            onClick={() => rebuild((w) => w.reroll())}
            disabled={busy}
            className={cn('px-4 py-2 text-xs font-semibold uppercase tracking-wider transition hover:bg-stone-800 disabled:opacity-50', panel)}
          >
            Re-roll damage
          </button>
        </div>
      </header>

      {car && (
        <aside className={cn('absolute inset-x-3 bottom-28 space-y-2 p-3 sm:bottom-auto sm:left-auto sm:right-5 sm:top-24 sm:w-60 sm:space-y-3 sm:p-4', panel)}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-bold leading-tight">{car.label}</h2>
              <p className="text-xs text-stone-400">{car.colorName}</p>
              <p className="text-[11px] tabular-nums text-stone-500">{car.dimensions}</p>
            </div>
            <button onClick={() => select(null)} aria-label="Back to overview" className="text-lg leading-none text-stone-400 hover:text-white">
              ×
            </button>
          </div>
          <div className="hidden space-y-2 sm:block">
            <Meter label="Rust" value={car.rust} />
            <Meter label="Sun-bleach" value={car.fade} />
            <Meter label="Dents" value={car.dent} />
          </div>
          <p className="hidden text-[11px] leading-relaxed text-stone-400 sm:block">
            {car.wheelsMissing} wheels missing · {car.wheelsFlat} flat
            <br />
            {car.windowsBroken} windows smashed · {car.doorsMissing} doors gone
          </p>
          <div className="grid grid-cols-3 gap-1 sm:grid-cols-2">
            {Object.values(DamageState).map((s) => (
              <button
                key={s}
                disabled={busy}
                onClick={() => rebuild((w) => w.setDamage(car.index, s))}
                className={cn(
                  'border px-2 py-1 text-[11px] transition',
                  car.state === s ? 'border-amber-400 bg-amber-400/15 text-amber-200' : 'border-white/10 text-stone-300 hover:bg-white/10',
                )}
              >
                {DAMAGE_LABELS[s]}
              </button>
            ))}
          </div>
        </aside>
      )}

      <footer className="pointer-events-none absolute inset-x-0 bottom-0 p-3 sm:p-5">
        <div className="mb-2 flex justify-between text-[11px] tabular-nums text-stone-200/70 drop-shadow">
          <span>Drag to orbit · scroll to zoom · click a car</span>
          <span>
            {stats.fps} fps · {stats.calls} draws · {(stats.tris / 1000).toFixed(0)}k tris
          </span>
        </div>
        <nav className="pointer-events-auto flex gap-1.5 overflow-x-auto" aria-label="Cars">
          {cars.map((c) => (
            <button
              key={c.index}
              onClick={() => select(selected === c.index ? null : c.index)}
              className={cn(
                'min-w-36 flex-1 px-3 py-2 text-left transition hover:bg-stone-800/80',
                panel,
                selected === c.index && 'border-amber-400/80',
              )}
            >
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: c.color }} />
                <span className="truncate text-xs font-semibold">{c.label.replace('Toyota ', '')}</span>
              </span>
              <span className={cn('mt-0.5 block text-[11px]', STATE_TONE[c.state])}>
                {c.onSide ? 'On its side' : DAMAGE_LABELS[c.state]}
              </span>
            </button>
          ))}
        </nav>
      </footer>

      {(busy || error) && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className={cn('max-w-sm px-5 py-3 text-sm', panel)}>
            {error ? `WebGL failed to start: ${error}` : 'Welding the wrecks together…'}
          </div>
        </div>
      )}
    </main>
  );
}
