import { useEffect, useRef, useState } from "react";
import { Viewer, type Backdrop, type ViewName } from "./scene/Viewer";
import type { Equipment, WeaponId } from "./troll";
import { ITEMS } from "./troll/weapons/WeaponFactory";

const GROUPS: [string, [string, string][]][] = [
  ["Locomotion", [["idle", "Idle"], ["walk", "Walk"], ["run", "Run"], ["crouch/sneak", "Sneak"], ["taunt", "Taunt"]]],
  [
    "Attacks",
    [
      ["hit_right_weapon", "Right smash"], ["hit_left_weapon", "Left cleave"], ["hit_two_handed", "Two-handed"], ["impale", "Impale"],
      ["hit_shield", "Shield strike"], ["shield_bash", "Shield bash"], ["disarm", "Disarm"], ["trip", "Trip"],
      ["shoot_bow", "Shoot bow"], ["reload_bow", "Reload bow"], ["shoot_crossbow", "Shoot xbow"], ["reload_crossbow", "Reload xbow"],
      ["throw_axe", "Throw axe"], ["throw_javelin", "Javelin"], ["blind_sand", "Blind sand"], ["drop_left", "Drop left"], ["drop_right", "Drop right"],
    ],
  ],
  [
    "Targeted strikes",
    [
      ["attack_head", "Head"], ["attack_chest", "Chest"], ["attack_abdomen", "Abdomen"], ["attack_left_arm", "Left arm"],
      ["attack_right_arm", "Right arm"], ["attack_left_leg", "Left leg"], ["attack_right_leg", "Right leg"],
    ],
  ],
  [
    "Defense",
    [
      ["parry_left", "Parry left"], ["parry_right", "Parry right"], ["parry_shield", "Shield block"], ["parry_bow", "Deflect arrow"],
      ["parry_prone_left", "Prone left"], ["parry_prone_right", "Prone right"], ["parry_prone_twohanded", "Prone brace"],
    ],
  ],
  [
    "Reactions",
    [
      ["hit_react_head", "Hit: head"], ["hit_react_chest", "Hit: chest"], ["hit_react_abdomen", "Hit: gut"],
      ["hit_react_left_arm", "Hit: L arm"], ["hit_react_right_arm", "Hit: R arm"], ["hit_react_left_leg", "Hit: L leg"],
      ["hit_react_right_leg", "Hit: R leg"], ["knockback_fall", "Knockback"], ["arise", "Arise"],
    ],
  ],
];

const COMPASS = ["NW", "N", "NE", "W", "", "E", "SW", "S", "SE"];
const VIEWS: [ViewName, string][] = [["hero", "Hero"], ["front", "Front"], ["side", "Side"], ["back", "Back"], ["face", "Face"]];
const HAND_OPTIONS: [string, string][] = [["", "Empty"], ["club", "Gnarled club"], ...ITEMS.filter((i) => i.cls !== "shield").map((i) => [i.id, i.label] as [string, string])];

const chip = (active: boolean) =>
  `rounded-md border px-2 py-1.5 text-xs font-medium transition cursor-pointer ${
    active ? "border-amber-400 bg-amber-400 text-stone-950" : "border-white/10 bg-white/5 text-stone-200 hover:bg-white/15"
  }`;

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState("idle");
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [turntable, setTurntable] = useState(false);
  const [debug, setDebug] = useState({ skeleton: false, sockets: false, wireframe: false });
  const [backdrop, setBackdrop] = useState<Backdrop>("studio");
  const [gear, setGear] = useState<Equipment>({ R: "club", L: null, shield: false });
  const [open, setOpen] = useState(() => window.innerWidth >= 768);

  useEffect(() => {
    let v: Viewer | null = null;
    // let the loading message paint before the (synchronous) sculpting pass
    const id = window.setTimeout(() => {
      try {
        v = new Viewer(host.current!);
        viewer.current = v;
        v.troll.onChange = setCurrent;
        v.onFrame = (t, d) => {
          if (bar.current) bar.current.style.width = `${d ? (t / d) * 100 : 0}%`;
        };
        (window as unknown as { trollViewer: Viewer }).trollViewer = v;
        setReady(true);
      } catch (e) {
        console.error(e);
        setError(e instanceof Error ? e.message : String(e));
      }
    }, 60);
    return () => {
      window.clearTimeout(id);
      v?.dispose();
      viewer.current = null;
    };
  }, []);

  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    v.speed = speed;
    v.paused = paused;
    v.turntable = turntable;
    v.setDebug(debug);
    v.setBackdrop(backdrop);
  }, [speed, paused, turntable, debug, backdrop, ready]);

  const play = (name: string) => {
    setPaused(false);
    if (viewer.current) viewer.current.paused = false;
    viewer.current?.troll.playAnimation(name);
  };

  const equip = (change: Partial<Equipment>) => {
    const troll = viewer.current?.troll;
    if (!troll) return;
    troll.equip(change);
    setGear({ ...troll.loadout });
  };

  const title = current.replace("turn_", "face ").replace(/[_/]/g, " ");

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-stone-950 text-stone-100 md:flex-row">
      <main className="relative min-h-0 flex-1">
        <div ref={host} className="absolute inset-0 touch-none" />
        {!ready && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stone-900">
            {error ? (
              <p className="max-w-sm text-center text-sm text-red-300">Could not start the 3D view: {error}</p>
            ) : (
              <>
                <div className="h-10 w-10 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
                <p className="text-sm text-stone-300">Sculpting the troll…</p>
              </>
            )}
          </div>
        )}
        <header className="pointer-events-none absolute left-3 top-3 rounded-xl bg-stone-950/75 px-4 py-2.5 backdrop-blur">
          <h1 className="font-serif text-lg leading-tight text-amber-200">Forest Troll</h1>
          <p className="text-[11px] capitalize text-stone-300">{title}</p>
          <div className="mt-1.5 h-0.5 w-32 overflow-hidden rounded bg-white/10">
            <div ref={bar} className="h-full bg-amber-400" />
          </div>
        </header>
        <button className={`absolute right-3 top-3 !bg-stone-950/75 ${chip(false)}`} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide panel" : "Show panel"}
        </button>
        <div className="absolute inset-x-3 bottom-3 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-xl bg-stone-950/75 p-2 backdrop-blur [&>*]:shrink-0 md:inset-x-auto md:left-3 md:max-w-[calc(100%-1.5rem)]">
          <button className={chip(paused)} onClick={() => setPaused((p) => !p)}>
            {paused ? "Play" : "Pause"}
          </button>
          <label className="flex items-center gap-2 px-1 text-xs text-stone-300">
            <input type="range" min={0.1} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="w-20 accent-amber-400" />
            <span className="w-9 tabular-nums">{speed.toFixed(2)}×</span>
          </label>
          <span className="mx-1 h-4 w-px bg-white/15" />
          {VIEWS.map(([id, label]) => (
            <button key={id} className={chip(false)} onClick={() => viewer.current?.setView(id)}>
              {label}
            </button>
          ))}
          <button className={chip(turntable)} onClick={() => setTurntable((t) => !t)}>
            Turntable
          </button>
        </div>
      </main>

      {open && (
        <aside className="h-[46dvh] w-full shrink-0 space-y-4 overflow-y-auto border-t border-white/10 bg-stone-900 p-3 md:h-full md:w-80 md:border-l md:border-t-0">
          {GROUPS.map(([name, items]) => (
            <section key={name}>
              <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-stone-400">{name}</h2>
              <div className="grid grid-cols-3 gap-1.5">
                {items.map(([id, label]) => (
                  <button key={id} title={id} className={chip(current === id)} onClick={() => play(id)}>
                    {label}
                  </button>
                ))}
              </div>
            </section>
          ))}

          <section>
            <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-stone-400">Facing (8-way)</h2>
            <div className="mx-auto grid w-36 grid-cols-3 gap-1.5">
              {COMPASS.map((d, i) =>
                d ? (
                  <button key={d} className={chip(current === `turn_${d}`)} onClick={() => play(`turn_${d}`)}>
                    {d}
                  </button>
                ) : (
                  <span key={i} />
                ),
              )}
            </div>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-widest text-stone-400">Equipment sockets</h2>
            {(["R", "L"] as const).map((slot) => (
              <label key={slot} className="flex items-center justify-between gap-2 text-xs text-stone-300">
                {slot === "R" ? "Right hand" : "Left hand"}
                <select
                  value={gear[slot] ?? ""}
                  onChange={(e) => equip({ [slot]: (e.target.value || null) as WeaponId | null })}
                  className="w-44 rounded-md border border-white/10 bg-stone-800 px-2 py-1"
                >
                  {HAND_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <button className={chip(gear.shield)} onClick={() => equip({ shield: !gear.shield })}>
              Heater shield on left arm
            </button>
            <p className="text-[11px] leading-snug text-stone-500">Ranged, thrown, shield and polearm actions equip their own weapon and sling the club on the back.</p>
          </section>

          <section>
            <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-stone-400">Inspect</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {(["skeleton", "sockets", "wireframe"] as const).map((k) => (
                <button key={k} className={`capitalize ${chip(debug[k])}`} onClick={() => setDebug((d) => ({ ...d, [k]: !d[k] }))}>
                  {k}
                </button>
              ))}
              <button className={chip(backdrop === "dusk")} onClick={() => setBackdrop((b) => (b === "studio" ? "dusk" : "studio"))}>
                Dark backdrop
              </button>
            </div>
          </section>
        </aside>
      )}
    </div>
  );
}
