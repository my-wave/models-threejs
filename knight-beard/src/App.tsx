import { useEffect, useRef, useState, type ReactNode } from "react";
import { Stage, type ViewName } from "./Stage";
import { CLIP_DEFS, COMPASS, WEAPON_LABELS, type ClipGroup, type WeaponId } from "./dwarf";

const GROUPS: ClipGroup[] = ["Locomotion", "8-Way Turns", "Combat Actions", "Targeted Attacks", "Defense", "Damage Reactions"];
const RIGHT: WeaponId[] = [
  "halberd",
  "sword_long",
  "sword_short",
  "axe_battle",
  "mace",
  "hammer_great",
  "axe_great",
  "glaive",
  "shortspear",
  "javelin",
  "axe_hand",
  "hatchet",
  "dagger",
  "crossbow",
];
const LEFT: WeaponId[] = ["shield_heater", "bow_short", "mace", "axe_battle", "sword_short", "hatchet", "dagger"];
const TURN_GRID: (string | null)[] = ["NW", "N", "NE", "W", null, "E", "SW", "S", "SE"];

const label = (name: string) => name.replace(/_/g, " ").replace("hit react ", "react ");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-white/10 px-4 py-3">
      <h2 className="mb-2 font-serif text-[13px] tracking-wide text-amber-200/90">{title}</h2>
      {children}
    </section>
  );
}

function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded px-2 py-1.5 text-left text-xs capitalize transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 ${
        active ? "bg-amber-300 font-semibold text-stone-950" : "bg-white/7 text-stone-200 hover:bg-white/15"
      }`}
    >
      {children}
    </button>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between py-1 text-xs text-stone-200">
      {label}
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-amber-300" />
    </label>
  );
}

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const bar = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState("idle");
  const [right, setRight] = useState<string | null>("halberd");
  const [left, setLeft] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [blend, setBlend] = useState(0.25);
  const [paused, setPaused] = useState(false);
  const [tour, setTour] = useState(false);
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<"anims" | "rig" | null>(null);
  const [flags, setFlags] = useState({
    autoLoadout: true,
    showBase: true,
    cloak: true,
    rotate: false,
    skeleton: false,
    wire: false,
  });

  useEffect(() => {
    let stage: Stage | null = null;
    // let the loading note paint before the synchronous procedural build
    const id = window.setTimeout(() => {
      try {
        stage = new Stage(host.current!);
      } catch (e) {
        console.error(e);
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
      stageRef.current = stage;
      const c = stage.character;
      c.onAnimationChange = setCurrent;
      c.onEquipmentChange = () => {
        setRight(c.equipped("rightHand"));
        setLeft(c.equipped("leftHand"));
      };
      stage.onFrame = (p) => {
        if (bar.current && document.activeElement !== bar.current) bar.current.value = String(p);
      };
      (window as unknown as { stage: Stage }).stage = stage;
      setReady(true);
    }, 30);
    return () => {
      window.clearTimeout(id);
      stage?.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    const s = stageRef.current;
    if (!s) return;
    s.speed = speed;
    s.paused = paused;
    s.showBase = flags.showBase;
    s.autoRotate = flags.rotate;
    s.character.autoLoadout = flags.autoLoadout;
    s.character.cloakPhysics = flags.cloak;
    s.character.materials.setWireframe(flags.wire);
    s.setSkeletonVisible(flags.skeleton);
  }, [speed, paused, flags, ready]);

  const play = (name: string) => {
    setPaused(false);
    stageRef.current?.character.playAnimation(name, blend);
  };

  useEffect(() => {
    if (!tour || !ready) return;
    let i = 0;
    let timer = 0;
    const next = () => {
      const def = CLIP_DEFS[i++ % CLIP_DEFS.length];
      stageRef.current?.character.playAnimation(def.name, 0.25);
      const seconds = def.loop ? Math.max(3, def.duration * 2) : def.duration + 0.5;
      timer = window.setTimeout(next, (seconds / (stageRef.current?.speed || 1)) * 1000);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [tour, ready]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target as HTMLElement).closest("input,select,button")) {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const flag = (k: keyof typeof flags) => (v: boolean) => setFlags((f) => ({ ...f, [k]: v }));
  const stop = () => setTour(false);
  const q = query.trim().toLowerCase().replace(/ /g, "_");

  const select = (slot: "rightHand" | "leftHand", value: string) => {
    stop();
    // a hand-picked weapon should stick, so stop automatic swapping
    setFlags((f) => ({ ...f, autoLoadout: false }));
    stageRef.current!.character.autoLoadout = false;
    stageRef.current!.character.setWeapon(slot, (value || null) as WeaponId | null);
  };

  const panelClass = (which: "anims" | "rig", side: string) =>
    `absolute z-20 flex flex-col overflow-hidden rounded-lg border border-white/10 bg-stone-950/88 text-stone-100 shadow-2xl backdrop-blur-md ${
      panel === which ? "inset-x-2 bottom-28 top-16 flex" : "hidden"
    } md:flex md:bottom-3 md:top-3 md:w-64 md:inset-x-auto ${side}`;

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#d6d6d4] font-sans">
      <div ref={host} className="absolute inset-0" />

      {!ready && (
        <div className="absolute inset-0 grid place-items-center px-6 text-center text-stone-700">
          <p className="font-serif text-lg">{error ? `The forge failed to start: ${error}` : "Forging the Ironclad Vanguard…"}</p>
        </div>
      )}

      <header className="pointer-events-none absolute left-3 top-3 z-10 md:left-72 md:top-4">
        <h1 className="font-serif text-xl font-bold leading-tight text-stone-900 md:text-3xl">Ironclad Vanguard</h1>
        <p className="text-xs text-stone-600">
          {CLIP_DEFS.length} animations, built entirely from code. Drag to orbit.
        </p>
      </header>

      {/* ------------------------------ animations ------------------------------ */}
      <aside className={panelClass("anims", "md:left-3")}>
        <div className="space-y-2 p-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find an animation"
            aria-label="Find an animation"
            className="w-full rounded bg-white/10 px-3 py-1.5 text-xs outline-none placeholder:text-stone-400 focus:ring-2 focus:ring-amber-300"
          />
          <button
            onClick={() => setTour((t) => !t)}
            className={`w-full rounded px-3 py-1.5 text-xs font-semibold ${tour ? "bg-amber-300 text-stone-950" : "bg-white/10 hover:bg-white/20"}`}
          >
            {tour ? "Stop showcase" : "Play all in sequence"}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {GROUPS.map((group) => {
            const defs = CLIP_DEFS.filter((d) => d.group === group && d.name.toLowerCase().includes(q));
            if (!defs.length) return null;
            return (
              <Section key={group} title={group}>
                {group === "8-Way Turns" && !q ? (
                  <div className="mx-auto grid w-36 grid-cols-3 gap-1">
                    {TURN_GRID.map((c, i) =>
                      c && (COMPASS as readonly string[]).includes(c) ? (
                        <button
                          key={c}
                          title={`turn_${c}`}
                          onClick={() => {
                            stop();
                            play(`turn_${c}`);
                          }}
                          className={`h-9 rounded text-xs ${current === `turn_${c}` ? "bg-amber-300 text-stone-950" : "bg-white/10 hover:bg-white/20"}`}
                        >
                          {c}
                        </button>
                      ) : (
                        <span key={i} className="grid place-items-center text-stone-500">✦</span>
                      ),
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1">
                    {defs.map((d) => (
                      <Chip
                        key={d.name}
                        active={current === d.name}
                        onClick={() => {
                          stop();
                          play(d.name);
                          setPanel(null);
                        }}
                      >
                        {label(d.name)}
                      </Chip>
                    ))}
                  </div>
                )}
              </Section>
            );
          })}
        </div>
      </aside>

      {/* --------------------------------- rig ---------------------------------- */}
      <aside className={panelClass("rig", "md:right-3")}>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Section title="Camera">
            <div className="grid grid-cols-3 gap-1">
              {(["reference", "front", "side", "back", "face", "top"] as ViewName[]).map((v) => (
                <Chip key={v} onClick={() => stageRef.current?.setView(v)}>
                  {v === "reference" ? "Photo" : v}
                </Chip>
              ))}
            </div>
          </Section>
          <Section title="Armoury">
            {(
              [
                ["rightHand", "Right hand", RIGHT, right],
                ["leftHand", "Left hand", LEFT, left],
              ] as const
            ).map(([slot, title, list, value]) => (
              <label key={slot} className="mb-2 block text-xs text-stone-300">
                {title}
                <select
                  value={value ?? ""}
                  onChange={(e) => select(slot, e.target.value)}
                  className="mt-1 w-full rounded bg-stone-800 px-2 py-1.5 text-stone-100"
                >
                  <option value="">Empty</option>
                  {list.map((id) => (
                    <option key={id} value={id}>
                      {WEAPON_LABELS[id]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <Toggle label="Swap weapons to suit moves" value={flags.autoLoadout} onChange={flag("autoLoadout")} />
          </Section>
          <Section title="Playback">
            <label className="block text-xs text-stone-300">
              Speed {speed.toFixed(2)}×
              <input type="range" min={0.1} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(+e.target.value)} className="w-full accent-amber-300" />
            </label>
            <label className="block text-xs text-stone-300">
              Crossfade {blend.toFixed(2)} s
              <input type="range" min={0} max={0.8} step={0.05} value={blend} onChange={(e) => setBlend(+e.target.value)} className="w-full accent-amber-300" />
            </label>
          </Section>
          <Section title="Display">
            <Toggle label="Collector's base" value={flags.showBase} onChange={flag("showBase")} />
            <Toggle label="Cloak physics" value={flags.cloak} onChange={flag("cloak")} />
            <Toggle label="Turntable" value={flags.rotate} onChange={flag("rotate")} />
            <Toggle label="Show skeleton" value={flags.skeleton} onChange={flag("skeleton")} />
            <Toggle label="Wireframe" value={flags.wire} onChange={flag("wire")} />
          </Section>
        </div>
      </aside>

      {/* -------------------------------- transport ----------------------------- */}
      <div className="absolute inset-x-2 bottom-2 z-30 rounded-lg bg-stone-950/85 px-3 py-2 text-stone-100 backdrop-blur-md md:inset-x-72 md:mx-auto md:max-w-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Play" : "Pause"}
            className="w-16 rounded bg-amber-300 py-1.5 text-xs font-bold text-stone-950"
          >
            {paused ? "Play" : "Pause"}
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-xs">{current}</div>
            <input
              ref={bar}
              type="range"
              min={0}
              max={1}
              step={0.001}
              defaultValue={0}
              aria-label="Scrub animation"
              onChange={(e) => {
                stop();
                setPaused(true);
                stageRef.current?.scrub(+e.target.value);
              }}
              onPointerUp={(e) => e.currentTarget.blur()}
              className="w-full accent-amber-300"
            />
          </div>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-2 md:hidden">
          <Chip active={panel === "anims"} onClick={() => setPanel((p) => (p === "anims" ? null : "anims"))}>
            Animations
          </Chip>
          <Chip active={panel === "rig"} onClick={() => setPanel((p) => (p === "rig" ? null : "rig"))}>
            Weapons and view
          </Chip>
        </div>
      </div>
    </main>
  );
}
