import { useEffect, useRef, useState } from "react";
import { Game, type Hud } from "./game/game";

const KEYS: [string, string][] = [
  ["Mouse", "look"], ["W A S D", "move"], ["Shift", "sprint (interrupts reload)"],
  ["Left click", "fire"], ["Right click (hold)", "aim"], ["R", "reload / resume"],
  ["X", "interrupt reload"], ["T", "refill pouch"], ["B", "slow motion"],
  ["C", "collider wireframes"], ["H", "weapon state panel"], ["Esc", "pause"],
];

const HINT: Record<string, string> = {
  spent: "Press R to reload",
  "spent (empty)": "Chamber empty: press R (T refills the pouch)",
  open: "Breech open: press R to finish loading",
};

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let dead = false;
    Game.create(host.current!, setHud)
      .then((g) => {
        if (dead) return g.dispose();
        game.current = g;
        // hook for automated browser checks
        (window as unknown as { __mh: Game }).__mh = g;
        g.pushHud();
      })
      .catch((e) => setError(String(e)));
    return () => {
      dead = true;
      game.current?.dispose();
      game.current = null;
    };
  }, []);

  const toggle = (code: string) => game.current?.key(code);
  const Toggle = ({ on, code, label }: { on: boolean; code: string; label: string }) => (
    <button
      onClick={() => toggle(code)}
      className={`rounded border px-3 py-1 text-xs ${on ? "border-amber-400 bg-amber-400/20 text-amber-200" : "border-white/25 text-white/70"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 overflow-hidden bg-neutral-900 font-serif text-white select-none">
      <div ref={host} className="absolute inset-0" />

      {hud && (
        <>
          {hud.showState && (
            <div className="pointer-events-none absolute left-3 top-3 rounded bg-black/55 px-3 py-2 font-mono text-xs leading-5">
              <div>state <b className="text-amber-300">{hud.state}</b></div>
              <div>chamber {hud.chamber} · lever {(hud.lever * 35).toFixed(0)}°</div>
              <div>in hand {hud.inHand} · cases {hud.casings}</div>
              <div>{hud.fps} fps {hud.slow && "· SLOW"}</div>
            </div>
          )}
          <div className="pointer-events-none absolute bottom-4 right-5 text-right">
            <div className="text-4xl tabular-nums drop-shadow">
              {hud.chamber === "live" ? 1 : 0}
              <span className="text-xl text-white/70"> / {hud.reserve}</span>
            </div>
            <div className="text-xs tracking-widest text-white/60">MARTINI-HENRY · .577/450</div>
          </div>
          {HINT[hud.state] && hud.locked && (
            <div className="pointer-events-none absolute bottom-20 left-1/2 -translate-x-1/2 text-sm text-amber-100 drop-shadow">{HINT[hud.state]}</div>
          )}
          {hud.hit && (
            <div className="pointer-events-none absolute right-3 top-3 rounded bg-black/55 px-3 py-1 font-mono text-xs">{hud.hit}</div>
          )}
          {/* hip-fire dot only: nothing is drawn while aiming */}
          {!hud.aiming && hud.locked && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/60" />
          )}
        </>
      )}

      {!hud?.locked && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-4">
          <div className="max-h-full w-full max-w-md overflow-auto rounded-lg border border-white/15 bg-neutral-950/90 p-6">
            <h1 className="text-2xl tracking-wide">Martini-Henry Range</h1>
            <p className="mt-1 text-sm text-white/60">Single shot. Falling block. Black powder. Targets at 10, 25 and 50 m.</p>
            <dl className="my-4 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {KEYS.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="font-mono text-amber-200">{k}</dt>
                  <dd className="text-white/75">{v}</dd>
                </div>
              ))}
            </dl>
            {hud && (
              <div className="mb-4 flex flex-wrap gap-2">
                <Toggle on={hud.slow} code="KeyB" label="Slow motion" />
                <Toggle on={hud.colliders} code="KeyC" label="Colliders" />
                <Toggle on={hud.showState} code="KeyH" label="Weapon state" />
              </div>
            )}
            <button
              disabled={!hud}
              onClick={() => game.current?.lock()}
              className="w-full rounded bg-amber-600 py-2 text-lg hover:bg-amber-500 disabled:opacity-40"
            >
              {error ? "Failed to start" : hud ? "Click to play" : "Forging the rifle…"}
            </button>
            {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
