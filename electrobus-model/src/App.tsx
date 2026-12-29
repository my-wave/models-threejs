import { useEffect, useRef, useState } from "react";
import { Viewer, type CameraPreset, type ViewerState } from "./scene/Viewer";
import { SPEC } from "./bus/spec";

const INITIAL: ViewerState = {
  variant: "classic",
  night: false,
  scene: "street",
  doors: false,
  lights: true,
  pantograph: false,
  drive: false,
  autoRotate: false,
  dimensions: false,
  bloom: true,
};

const VIEWS: [CameraPreset, string][] = [
  ["hero", "3/4"],
  ["front", "Спереди"],
  ["doors", "Правый борт"],
  ["driver", "Левый борт"],
  ["rear", "Сзади"],
  ["roof", "Крыша"],
  ["wheel", "Колесо"],
];

const SPECS: [string, string][] = [
  ["Длина", "12 400 мм"],
  ["Ширина", "2 550 мм"],
  ["Высота", "3 260 мм"],
  ["Колёсная база", `${SPEC.wheelbase * 1000} мм`.replace("6170", "6 170")],
  ["Клиренс (низкий пол)", "340 мм"],
  ["Свесы перед / зад", "2 750 / 3 480 мм"],
  ["Шины", "275/70 R22.5"],
  ["Двери", "3 (1-2-3 по правому борту)"],
];

function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${
        active ? "bg-[#0a74e0] text-white" : "bg-white/8 text-slate-200 hover:bg-white/16"
      }`}
    >
      {children}
    </button>
  );
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [state, setState] = useState<ViewerState>(INITIAL);
  const [specs, setSpecs] = useState(() => window.innerWidth > 900);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let v: Viewer | null = null;
    const id = window.setTimeout(() => {
      try {
        v = new Viewer(host.current!, INITIAL);
        viewer.current = v;
        setReady(true);
      } catch (e) {
        console.error(e);
        setError(true);
      }
    }, 30);
    return () => {
      window.clearTimeout(id);
      v?.dispose();
      viewer.current = null;
    };
  }, []);

  useEffect(() => {
    viewer.current?.setState(state);
  }, [state, ready]);

  const set = (p: Partial<ViewerState>) => setState((s) => ({ ...s, ...p }));

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#0d1117] text-white">
      <div ref={host} className="absolute inset-0 touch-none" />

      {!ready && !error && <div className="absolute inset-0 grid place-items-center text-slate-300">Строим электробус…</div>}
      {error && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-slate-300">
          Не удалось запустить WebGL 2. Включите аппаратное ускорение или откройте страницу в другом браузере.
        </div>
      )}

      <header className="pointer-events-none absolute left-3 right-3 top-3 flex items-start justify-between gap-3">
        <div className="pointer-events-auto rounded-2xl border border-white/10 bg-[#0d1117]/80 px-4 py-3 backdrop-blur-md">
          <h1 className="text-lg font-semibold leading-tight">
            КАМАЗ-6282 <span className="text-[#4aa8ff]">электробус</span>
          </h1>
          <p className="text-xs text-slate-400">Процедурная модель · Three.js · без внешних 3D-файлов</p>
        </div>
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="rounded-xl border border-white/10 bg-[#0d1117]/80 p-1 backdrop-blur-md">
            <Chip active={specs} onClick={() => setSpecs(!specs)}>
              Характеристики
            </Chip>
          </div>
          {specs && (
            <dl className="w-72 rounded-2xl border border-white/10 bg-[#0d1117]/85 px-4 py-2 text-xs backdrop-blur-md">
              {SPECS.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-white/5 py-1.5 last:border-0">
                  <dt className="text-slate-400">{k}</dt>
                  <dd className="text-right font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </header>

      <div className="absolute inset-x-3 bottom-3 mx-auto flex max-w-5xl flex-col gap-2 rounded-2xl border border-white/10 bg-[#0d1117]/85 p-2.5 backdrop-blur-md">
        <div className="flex gap-1.5 overflow-x-auto lg:justify-center">
          {VIEWS.map(([id, label]) => (
            <Chip key={id} onClick={() => viewer.current?.goTo(id)}>
              {label}
            </Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-white/15" />
          <Chip active={state.variant === "classic"} onClick={() => set({ variant: "classic" })}>
            Серия 430
          </Chip>
          <Chip active={state.variant === "new"} onClick={() => set({ variant: "new" })}>
            Серия 431
          </Chip>
        </div>
        <div className="flex gap-1.5 overflow-x-auto lg:justify-center">
          <Chip active={state.doors} onClick={() => set({ doors: !state.doors, drive: false })}>
            Двери
          </Chip>
          <Chip active={state.pantograph} onClick={() => set({ pantograph: !state.pantograph, drive: false })}>
            Зарядка
          </Chip>
          <Chip active={state.drive} onClick={() => set({ drive: !state.drive, doors: false, pantograph: false })}>
            Движение
          </Chip>
          <Chip active={state.lights} onClick={() => set({ lights: !state.lights })}>
            Фары
          </Chip>
          <Chip active={state.night} onClick={() => set({ night: !state.night })}>
            Ночь
          </Chip>
          <Chip active={state.bloom} onClick={() => set({ bloom: !state.bloom })}>
            Bloom
          </Chip>
          <Chip active={state.scene === "studio"} onClick={() => set({ scene: state.scene === "studio" ? "street" : "studio" })}>
            Студия
          </Chip>
          <Chip active={state.autoRotate} onClick={() => set({ autoRotate: !state.autoRotate })}>
            Вращение
          </Chip>
          <Chip active={state.dimensions} onClick={() => set({ dimensions: !state.dimensions })}>
            Размеры
          </Chip>
        </div>
      </div>
    </div>
  );
}
