import { useEffect, useRef, useState } from 'react';
import { createStage, type Stage } from './viewer/createStage';

type Clip = { id: string; label: string; key: string };

const MOVES: Clip[] = [
  { id: 'idle', label: 'Ready stance', key: '1' },
  { id: 'walk', label: 'Stalk walk', key: '2' },
  { id: 'attack_slash', label: 'Slash', key: '3' },
  { id: 'parry', label: 'Parry', key: '4' },
  { id: 'knockback', label: 'Knockback', key: '5' },
  { id: 'get_up', label: 'Get up', key: '6' },
  { id: 'death', label: 'Death', key: '7' },
];

const HITS: Clip[] = [
  { id: 'head', label: 'Head', key: 'Q' },
  { id: 'chest', label: 'Chest', key: 'W' },
  { id: 'abdomen', label: 'Abdomen', key: 'E' },
  { id: 'arm_left', label: 'Left arm', key: 'A' },
  { id: 'arm_right', label: 'Right arm', key: 'S' },
  { id: 'leg_left', label: 'Left leg', key: 'Z' },
  { id: 'leg_right', label: 'Right leg', key: 'X' },
];

function Button({ active, disabled, hint, onClick, children }: {
  active?: boolean; disabled?: boolean; hint?: string; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`flex min-h-9 items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-[13px] font-medium transition disabled:cursor-not-allowed disabled:opacity-35 ${
        active ? 'bg-[#3f6b39] text-white shadow-sm' : 'bg-stone-900/[0.05] text-stone-800 hover:bg-stone-900/10'
      }`}
    >
      <span>{children}</span>
      {hint && <kbd className={`hidden font-mono text-[10px] md:inline ${active ? 'text-white/70' : 'text-stone-400'}`}>{hint}</kbd>}
    </button>
  );
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const [current, setCurrent] = useState('idle');
  const [speed, setSpeed] = useState(1);
  const [flags, setFlags] = useState({ paused: false, turntable: false, skeleton: false, wireframe: false, autoRecover: false });
  const [stats, setStats] = useState({ tris: 0, calls: 0 });

  useEffect(() => {
    const s = createStage(host.current!, () => {});
    stage.current = s;
    s.goblin.onStateChange = setCurrent;
    const id = window.setInterval(() => setStats(s.stats()), 800);
    return () => {
      window.clearInterval(id);
      s.dispose();
      stage.current = null;
    };
  }, []);

  const play = (id: string) => {
    const g = stage.current?.goblin;
    if (!g) return;
    g.play(id, id === 'get_up' ? 0.15 : 0.2);
  };
  const hit = (part: string) => stage.current?.goblin.playHitReaction(part);

  const toggle = (k: keyof typeof flags) => {
    const v = !flags[k];
    setFlags({ ...flags, [k]: v });
    const s = stage.current;
    if (!s) return;
    if (k === 'paused') s.setPaused(v);
    if (k === 'turntable') s.setTurntable(v);
    if (k === 'skeleton') s.setSkeleton(v);
    if (k === 'wireframe') s.setWireframe(v);
    if (k === 'autoRecover') {
      s.goblin.autoRecover = v;
      if (v && s.goblin.currentName === 'knockback' && !s.goblin.currentAction?.isRunning()) s.goblin.play('get_up', 0.15);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const k = e.key.toUpperCase();
      const move = MOVES.find((m) => m.key === k);
      const part = HITS.find((m) => m.key === k);
      if (move) play(move.id);
      else if (part) hit(part.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const down = current === 'death' || current === 'knockback';

  return (
    <main className="relative h-dvh w-full select-none overflow-hidden bg-[#e9e8e6] text-stone-900">
      <div ref={host} className="absolute inset-0" />

      <header className="pointer-events-none absolute left-4 top-4 md:left-7 md:top-6">
        <h1 className="text-xl font-semibold tracking-tight md:text-3xl">Clay Goblin</h1>
        <p className="mt-1 max-w-56 text-xs leading-relaxed text-stone-500 md:max-w-72 md:text-sm">
          Procedural Three.js rig. Drag to orbit, scroll to zoom, click a body part to strike it.
        </p>
        <p className="mt-2 font-mono text-[11px] text-stone-500">
          ▶ {current} · {(stats.tris / 1000).toFixed(1)}k tris · {stats.calls} draws
        </p>
      </header>

      <aside className="absolute inset-x-2 bottom-2 max-h-[40dvh] overflow-y-auto rounded-2xl border border-white/70 bg-white/75 p-3 shadow-xl shadow-stone-900/10 backdrop-blur-md md:inset-x-auto md:bottom-4 md:right-4 md:top-4 md:max-h-none md:w-72 md:p-4">
        <h2 className="mb-2 text-xs font-semibold text-stone-500">Moves</h2>
        <div className="grid grid-cols-3 gap-1.5 md:grid-cols-2">
          {MOVES.map((m) => (
            <Button key={m.id} hint={m.key} active={current === m.id} onClick={() => play(m.id)}>{m.label}</Button>
          ))}
        </div>

        <h2 className="mb-2 mt-4 text-xs font-semibold text-stone-500">Hit reactions</h2>
        <div className="grid grid-cols-3 gap-1.5 md:grid-cols-2">
          {HITS.map((m) => (
            <Button key={m.id} hint={m.key} disabled={down} active={current === `hit_${m.id}`} onClick={() => hit(m.id)}>{m.label}</Button>
          ))}
        </div>
        {down && <p className="mt-2 text-xs text-stone-500">He’s down. Use Get up or Ready stance to hit him again.</p>}

        <h2 className="mb-2 mt-4 text-xs font-semibold text-stone-500">Playback</h2>
        <label className="flex items-center gap-3 text-[13px]">
          Speed
          <input
            type="range" min={0.1} max={2} step={0.05} value={speed}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSpeed(v);
              stage.current?.setSpeed(v);
            }}
            className="flex-1 accent-[#3f6b39]"
          />
          <span className="w-10 text-right font-mono text-xs">{speed.toFixed(2)}×</span>
        </label>
        <div className="mt-2 grid grid-cols-3 gap-1.5 md:grid-cols-2">
          <Button active={flags.paused} onClick={() => toggle('paused')}>Pause</Button>
          <Button active={flags.turntable} onClick={() => toggle('turntable')}>Turntable</Button>
          <Button active={flags.skeleton} onClick={() => toggle('skeleton')}>Skeleton</Button>
          <Button active={flags.wireframe} onClick={() => toggle('wireframe')}>Wireframe</Button>
          <Button active={flags.autoRecover} onClick={() => toggle('autoRecover')}>Auto get-up</Button>
          <Button onClick={() => stage.current?.resetView()}>Reset view</Button>
        </div>
      </aside>
    </main>
  );
}
