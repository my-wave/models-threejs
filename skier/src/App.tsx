import { useEffect, useRef, useState } from 'react';
import { createSkierDemo, type InputState, type SkierTelemetry } from './CrossCountrySkierController';

type HoldKey = 'forward' | 'backward' | 'left' | 'right' | 'skate';

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const demo = useRef<ReturnType<typeof createSkierDemo> | null>(null);
  const [hud, setHud] = useState<SkierTelemetry & { input: Partial<InputState> }>({
    mode: 'Idle', camera: 'third', speedKmh: 0, distance: 0, input: {},
  });
  const [error, setError] = useState('');

  useEffect(() => {
    let lastPush = 0;
    try {
      demo.current = createSkierDemo(mount.current!, (t) => {
        const now = performance.now();
        if (now - lastPush < 80) return;
        lastPush = now;
        setHud({ ...t, input: { ...demo.current?.controller.input } });
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    return () => {
      demo.current?.dispose();
      demo.current = null;
    };
  }, []);

  const hold = (key: HoldKey) => {
    const set = (v: boolean) => {
      const input = demo.current?.controller.input;
      if (input) input[key] = v;
    };
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
      },
      onPointerUp: () => set(false),
      onPointerCancel: () => set(false),
      onLostPointerCapture: () => set(false),
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  };

  const keyClass = (active?: boolean) =>
    `pointer-events-auto touch-none select-none rounded-lg border px-3 py-2 text-xs font-bold backdrop-blur transition ${
      active ? 'border-amber-300 bg-amber-400 text-slate-900' : 'border-white/20 bg-slate-900/55 text-white hover:bg-slate-900/75'
    }`;

  const toggleCamera = () => {
    const input = demo.current?.controller.input;
    if (input) input.toggleCamera = true;
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-900">
      <div ref={mount} className="absolute inset-0" />
      {error && (
        <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-white">
          WebGL could not start: {error}
        </div>
      )}

      <div className="pointer-events-none absolute left-3 top-3 rounded-xl bg-slate-900/55 px-4 py-3 text-white backdrop-blur">
        <h1 className="text-[10px] font-semibold uppercase tracking-[0.25em] text-amber-300">Nordic Trail</h1>
        <p className="text-lg font-bold leading-tight">{hud.mode}</p>
        <p className="text-xs tabular-nums text-slate-300">
          {hud.speedKmh.toFixed(1)} km/h · {Math.floor(hud.distance)} m
        </p>
      </div>

      <button onClick={toggleCamera} onMouseDown={(e) => e.preventDefault()} className={`absolute right-3 top-3 ${keyClass()}`}>
        {hud.camera === 'pov' ? 'First person' : 'Third person'} · V
      </button>

      <p className="pointer-events-none absolute left-1/2 top-3 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900/55 px-3 py-2 text-[11px] text-slate-200 backdrop-blur lg:block">
        W stride · Shift + W skate · S snowplough · A/D steer · V / C camera · drag to look · scroll to zoom
      </p>

      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-3">
        <div className="grid grid-cols-3 gap-1">
          <span />
          <button className={keyClass(hud.input.forward)} {...hold('forward')}>W</button>
          <span />
          <button className={keyClass(hud.input.left)} {...hold('left')}>A</button>
          <button className={keyClass(hud.input.backward)} {...hold('backward')}>S</button>
          <button className={keyClass(hud.input.right)} {...hold('right')}>D</button>
        </div>
        <button className={keyClass(hud.input.skate)} {...hold('skate')}>SHIFT · Skate</button>
      </div>
    </div>
  );
}
