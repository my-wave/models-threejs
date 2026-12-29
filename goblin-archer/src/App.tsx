import { useEffect, useRef, useState, type ReactNode } from "react";
import { createViewer, type Viewer } from "./scene/createViewer";
import type { BodyPart, GoblinArcher, WeaponName } from "./goblin/GoblinArcher.js";
import { cn } from "./utils/cn";

type Status = { weapon: WeaponName; clip: string; state: string };

const HITS: [BodyPart, string][] = [
  ["head", "Head"], ["chest", "Chest"], ["abdomen", "Abdomen"], ["arm_left", "L Arm"],
  ["arm_right", "R Arm"], ["leg_left", "L Leg"], ["leg_right", "R Leg"],
];
const ATTACK = { bow: "attack_shoot", dagger: "attack_dagger", unarmed: "attack_punch" } as const;

function Btn({ children, onClick, active, disabled, hint }: {
  children: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean; hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition",
        active
          ? "border-[#59663a] bg-[#59663a] text-white"
          : "border-stone-300 bg-white/80 text-stone-800 hover:border-[#7a4428] hover:bg-white",
        disabled && "pointer-events-none opacity-35",
      )}
    >
      <span>{children}</span>
      {hint && <kbd className="font-mono text-[10px] opacity-50">{hint}</kbd>}
    </button>
  );
}

function Group({ title, children, cols = 2 }: { title: string; children: ReactNode; cols?: 2 | 3 }) {
  return (
    <section>
      <h2 className="mb-1.5 text-[11px] font-semibold tracking-wide text-[#7a4428]">{title}</h2>
      <div className={cn("grid gap-1.5", cols === 3 ? "grid-cols-3" : "grid-cols-2")}>{children}</div>
    </section>
  );
}

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [status, setStatus] = useState<Status>({ weapon: "bow", clip: "idle", state: "alive" });
  const [speed, setSpeed] = useState(1);
  const [bones, setBones] = useState(false);

  useEffect(() => {
    const v = createViewer(mount.current!);
    viewer.current = v;
    (window as unknown as { goblinViewer: Viewer }).goblinViewer = v;
    const sync = () =>
      setStatus({ weapon: v.goblin.currentWeapon, clip: v.goblin.currentName, state: v.goblin.state });
    v.goblin.onStateChange = sync;
    sync();

    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const g = v.goblin;
      const k = e.key.toLowerCase();
      if (k === "1") g.equipWeapon("bow");
      else if (k === "2") g.equipWeapon("dagger");
      else if (k === "3") g.equipWeapon("unarmed");
      else if (k === "f") g.attack();
      else if (k === "w") g.currentName === "walk" ? g.idle() : g.walk();
      else if (k === "q") g.parry();
      else if (k === "g") g.dropWeapon();
      else if (k === "k") g.knockback();
      else if (k === "u") g.getUp();
      else if (k === "x") g.die();
      else if (k === "r") g.reset();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      v.dispose();
    };
  }, []);

  const act = (fn: (g: GoblinArcher) => void) => () => {
    if (viewer.current) fn(viewer.current.goblin);
  };
  const alive = status.state === "alive";

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[#efe9dd] text-stone-900 md:flex-row">
      <div className="relative min-h-0 flex-1 bg-[radial-gradient(ellipse_at_50%_40%,#ffffff_0%,#f4efe4_45%,#d9cfbb_100%)]">
        <div ref={mount} className="absolute inset-0 touch-none" />
        <header className="pointer-events-none absolute top-4 left-5">
          <h1 className="font-serif text-2xl font-bold md:text-3xl">Goblin Archer</h1>
          <p className="mt-0.5 text-xs text-stone-600" aria-live="polite">
            Holding: <b>{status.weapon}</b> · Playing: <code className="font-semibold">{status.clip}</code>
            {status.state !== "alive" && <> · <b className="text-red-800">{status.state}</b></>}
          </p>
        </header>
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
          {["hero", "front", "side", "back", "face"].map((n) => (
            <Btn key={n} onClick={() => viewer.current?.setView(n)}>
              <span className="capitalize">{n}</span>
            </Btn>
          ))}
        </div>
      </div>

      <aside className="flex h-[46dvh] shrink-0 flex-col gap-3.5 overflow-y-auto border-t border-stone-300 bg-[#f8f5ee] p-4 md:h-full md:w-72 md:border-t-0 md:border-l">
        <Group title="Weapon" cols={3}>
          {(["bow", "dagger", "unarmed"] as WeaponName[]).map((w, i) => (
            <Btn key={w} hint={String(i + 1)} active={status.weapon === w} disabled={!alive} onClick={act((g) => g.equipWeapon(w))}>
              <span className="capitalize">{w === "unarmed" ? "Fists" : w}</span>
            </Btn>
          ))}
        </Group>

        <Group title="Actions">
          <Btn hint="F" disabled={!alive} active={status.clip === ATTACK[status.weapon]} onClick={act((g) => g.attack())}>
            {{ bow: "Shoot arrow", dagger: "Dagger combo", unarmed: "Jab and hook" }[status.weapon]}
          </Btn>
          <Btn hint="Q" disabled={!alive} active={status.clip === "parry"} onClick={act((g) => g.parry())}>Parry</Btn>
          <Btn disabled={!alive} active={status.clip === "idle"} onClick={act((g) => g.idle())}>Idle stance</Btn>
          <Btn hint="W" disabled={!alive} active={status.clip === "walk"} onClick={act((g) => g.walk())}>Stalking walk</Btn>
          <Btn hint="G" disabled={!alive || status.weapon === "unarmed"} onClick={act((g) => g.dropWeapon())}>Drop weapon</Btn>
        </Group>

        <Group title="Hit reactions" cols={3}>
          {HITS.map(([part, label]) => (
            <Btn key={part} disabled={!alive} active={status.clip === `hit_${part}`} onClick={act((g) => g.playHitReaction(part))}>
              {label}
            </Btn>
          ))}
        </Group>

        <Group title="Knockdown">
          <Btn hint="K" disabled={!alive} active={status.clip === "knockback"} onClick={act((g) => g.knockback())}>Knockback</Btn>
          <Btn hint="U" disabled={status.state !== "down"} active={status.clip === "get_up"} onClick={act((g) => g.getUp())}>Get up</Btn>
          <Btn hint="X" disabled={status.state === "dead"} active={status.clip === "death"} onClick={act((g) => g.die())}>Death</Btn>
          <Btn hint="R" onClick={act((g) => g.reset())}>Revive / reset</Btn>
        </Group>

        <section className="space-y-2 border-t border-stone-300 pt-3 text-xs">
          <label className="flex items-center gap-2">
            <span className="w-20">Speed {speed.toFixed(2)}×</span>
            <input
              type="range" min={0.1} max={1.5} step={0.05} value={speed}
              className="flex-1 accent-[#59663a]"
              onChange={(e) => {
                const v = Number(e.target.value);
                setSpeed(v);
                viewer.current?.setSpeed(v);
              }}
            />
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox" checked={bones} className="accent-[#59663a]"
              onChange={(e) => {
                setBones(e.target.checked);
                viewer.current?.setSkeleton(e.target.checked);
              }}
            />
            Show skeleton
          </label>
          <p className="text-stone-500">Drag to orbit, scroll to zoom.</p>
        </section>
      </aside>
    </main>
  );
}
