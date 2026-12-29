import { useEffect, useRef, useState, type ReactNode } from "react";
import { CLIP_GROUPS, DIRECTIONS, type Direction } from "./game/AnimationBuilder";
import type { ControllerState } from "./game/CharacterController";
import { HIT_REGIONS, type HitRegion } from "./game/CharacterShaders";
import { Stage, type CameraView } from "./game/Stage";
import { ITEMS, type ItemId } from "./game/WeaponFactory";

declare global {
  interface Window {
    stage?: Stage;
  }
}

const pretty = (s: string) => s.replace(/^(attack_|hit_react_|turn_)/, "").replace(/_/g, " ");
const TOUR = CLIP_GROUPS.flatMap((g) => g.clips);
const COMPASS: (Direction | null)[] = ["NW", "N", "NE", "W", null, "E", "SW", "S", "SE"];

function Chip({ active, disabled, onClick, children, title }: {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-md border px-2 py-1.5 text-xs capitalize transition disabled:cursor-not-allowed disabled:opacity-35 ${
        active
          ? "border-sky-800 bg-sky-800 text-white shadow"
          : "border-stone-300 bg-white/80 text-stone-700 hover:border-sky-700 hover:text-sky-900"
      }`}
    >
      {children}
    </button>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">{children}</h2>;
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const [state, setState] = useState<ControllerState | null>(null);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<"moves" | "kit" | null>(null);
  const [view, setView] = useState<CameraView>("front");
  const [wind, setWind] = useState(0.45);
  const [speed, setSpeed] = useState(1);
  const [skeleton, setSkeleton] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [tour, setTour] = useState(false);

  useEffect(() => {
    let off = () => {};
    try {
      const s = new Stage(host.current!);
      stage.current = s;
      window.stage = s;
      off = s.controller.subscribe(setState);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    return () => {
      off();
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    if (!tour) return;
    let i = 0;
    let timer = 0;
    const next = () => {
      const c = stage.current?.controller;
      if (!c) return;
      if (i >= TOUR.length) {
        c.play("idle");
        setTour(false);
        return;
      }
      const name = TOUR[i++];
      c.play(name);
      const wait = name === "idle" || name === "walk" || name === "run" ? 2600 : c.state.duration * 1000 + 450;
      timer = window.setTimeout(next, wait / (stage.current?.timeScale || 1));
    };
    stage.current?.controller.reset();
    next();
    return () => window.clearTimeout(timer);
  }, [tour]);

  const ctl = () => stage.current!.controller;
  const play = (name: string) => {
    setTour(false);
    ctl().play(name);
  };
  const equip = (slot: "right" | "left", id: string) => {
    setTour(false);
    ctl().setEquipment(slot, (id || null) as ItemId | null);
  };
  const changeView = (v: CameraView) => {
    setView(v);
    stage.current?.setView(v);
  };
  const isActive = (name: string) => state?.clip === name;

  const moves = (
    <div className="space-y-4">
      {CLIP_GROUPS.map((group) => (
        <section key={group.title}>
          <Heading>{group.title}</Heading>
          {group.title.startsWith("Facing") ? (
            <div className="mx-auto grid w-40 grid-cols-3 gap-1">
              {COMPASS.map((d, i) =>
                d ? (
                  <Chip key={d} title={`turn_${d}`} disabled={state?.fallen} active={state?.heading === d} onClick={() => play(`turn_${d}`)}>
                    <span className="uppercase">{d}</span>
                  </Chip>
                ) : (
                  <span key={i} className="self-center text-center text-[10px] text-stone-400">
                    {DIRECTIONS.length}-way
                  </span>
                ),
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1">
              {group.clips.map((name) => (
                <Chip
                  key={name}
                  title={name}
                  active={isActive(name)}
                  disabled={state?.fallen && name !== "arise"}
                  onClick={() => play(name)}
                >
                  {group.title.startsWith("Targeted") || name.startsWith("hit_react_") ? pretty(name) : name.replace(/_/g, " ")}
                </Chip>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );

  const select = (slot: "right" | "left", label: string) => (
    <label className="block text-xs text-stone-600">
      {label}
      <select
        value={state?.[slot] ?? ""}
        onChange={(e) => equip(slot, e.target.value)}
        className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm text-stone-800"
      >
        <option value="">Empty hand</option>
        {ITEMS.filter((i) => i.hand === "either" || i.hand === slot).map((i) => (
          <option key={i.id} value={i.id}>
            {i.label}
          </option>
        ))}
      </select>
    </label>
  );

  const slider = (label: string, value: number, max: number, onChange: (v: number) => void) => (
    <label className="block text-xs text-stone-600">
      <span className="flex justify-between">
        {label}
        <span className="tabular-nums">{value.toFixed(2)}</span>
      </span>
      <input type="range" min={0} max={max} step={0.05} value={value} onChange={(e) => onChange(+e.target.value)} className="w-full accent-sky-800" />
    </label>
  );

  const kit = (
    <div className="space-y-4">
      <section className="space-y-2">
        <Heading>Equipment</Heading>
        {select("right", "Right hand")}
        {select("left", "Left hand")}
        <div className="grid grid-cols-2 gap-1">
          <Chip active={state?.cloak} onClick={() => ctl().setEquipment("cloak", !state?.cloak)}>
            Cloak {state?.cloak ? "on" : "off"}
          </Chip>
          <Chip
            onClick={() => {
              setTour(false);
              setWind(0.45);
              ctl().setWind(0.45);
              ctl().reset();
              changeView("front");
            }}
          >
            Reset figure
          </Chip>
        </div>
        {state?.hasDropped && <p className="text-[11px] text-amber-700">Item dropped. Pick a hand item or reset to recover.</p>}
      </section>

      <section>
        <Heading>Hit flash & injury</Heading>
        <div className="grid grid-cols-2 gap-1">
          {HIT_REGIONS.map((r: HitRegion) => (
            <Chip key={r} onClick={() => ctl().triggerHit(r)}>
              {r.replace(/([a-z])([A-Z])/, "$1 $2")}
            </Chip>
          ))}
        </div>
        <div className="mt-1 grid">
          <Chip onClick={() => ctl().heal()}>Heal injuries</Chip>
        </div>
      </section>

      <section className="space-y-2">
        <Heading>Simulation</Heading>
        {slider("Cloak wind", wind, 1.5, (v) => {
          setWind(v);
          ctl().setWind(v);
        })}
        {slider("Playback speed", speed, 2, (v) => {
          setSpeed(v);
          if (stage.current) stage.current.timeScale = v;
        })}
        <div className="grid grid-cols-2 gap-1">
          <Chip
            active={skeleton}
            onClick={() => {
              stage.current?.setSkeletonVisible(!skeleton);
              setSkeleton(!skeleton);
            }}
          >
            Skeleton
          </Chip>
          <Chip
            active={wireframe}
            onClick={() => {
              stage.current?.setWireframe(!wireframe);
              setWireframe(!wireframe);
            }}
          >
            Wireframe
          </Chip>
        </div>
      </section>
    </div>
  );

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#d9d9d7] font-sans text-stone-800">
      <div ref={host} className="absolute inset-x-0 top-0 bottom-0 lg:inset-x-64" />

      <aside className="absolute inset-y-0 left-0 hidden w-64 overflow-y-auto border-r border-stone-300 bg-stone-100 p-3 lg:block">
        {moves}
      </aside>
      <aside className="absolute inset-y-0 right-0 hidden w-64 overflow-y-auto border-l border-stone-300 bg-stone-100 p-3 lg:block">
        <h1 className="font-serif text-xl leading-tight text-sky-950">The Copper-Haired Squire</h1>
        <p className="mb-4 text-xs text-stone-500">Procedural rig, shaders, arms and animation</p>
        {kit}
      </aside>

      <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-col items-center gap-2 lg:inset-x-64">
        <div className="pointer-events-auto flex flex-wrap justify-center gap-1 px-2">
          {(["front", "three_quarter", "side", "back", "portrait"] as CameraView[]).map((v) => (
            <Chip key={v} active={view === v} onClick={() => changeView(v)}>
              {v.replace("_", " ")}
            </Chip>
          ))}
          <Chip active={tour} onClick={() => setTour(!tour)}>
            {tour ? "Stop tour" : "Play all"}
          </Chip>
        </div>
        {state && (
          <div className="rounded-full bg-stone-900/75 px-3 py-1 text-[11px] text-stone-100">
            <span className="font-mono">{state.clip}</span>
            {state.mirrored && " · left-handed"} · facing {state.heading}
          </div>
        )}
        {state?.fallen && (
          <button
            type="button"
            onClick={() => play("arise")}
            className="pointer-events-auto rounded-full bg-amber-600 px-5 py-2 text-sm font-semibold text-white shadow-lg hover:bg-amber-700"
          >
            Arise
          </button>
        )}
      </div>

      {error && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm">
          The 3D view could not start: {error}
        </div>
      )}

      {/* small screens: drawer */}
      <div className="absolute inset-x-0 bottom-0 lg:hidden">
        {panel && <div className="max-h-[42dvh] overflow-y-auto border-t border-stone-300 bg-stone-100/95 p-3">{panel === "moves" ? moves : kit}</div>}
        <div className="grid grid-cols-2 gap-1 bg-stone-200 p-1">
          <Chip active={panel === "moves"} onClick={() => setPanel(panel === "moves" ? null : "moves")}>
            Animations
          </Chip>
          <Chip active={panel === "kit"} onClick={() => setPanel(panel === "kit" ? null : "kit")}>
            Equipment & effects
          </Chip>
        </div>
      </div>
    </div>
  );
}
