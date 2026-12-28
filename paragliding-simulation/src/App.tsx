import { useEffect, useRef, useState, type ReactNode } from "react";
import { Hud } from "./ui/Hud";
import { ParagliderController, type Telemetry } from "./sim/ParagliderController";

const CONTROLS: [string, string][] = [
  ["A / ←", "Left brake"],
  ["D / →", "Right brake"],
  ["Space / ↓", "Both brakes (flare)"],
  ["Shift + brake", "Gentle pull, 35%"],
  ["W / ↑", "Speed bar"],
  ["S", "Lean back, bar off"],
  ["Q / E", "Weight shift"],
  ["Mouse drag", "Look around"],
  ["V (hold)", "Check the wing"],
  ["F (hold)", "Look at feet / landing"],
  ["C", "Centre view"],
  ["P · M · R", "Pause · Mute · Restart"],
];

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-auto max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/75 p-6 text-white shadow-2xl backdrop-blur-md">
      {children}
    </div>
  );
}

const button =
  "rounded-lg bg-orange-500 px-5 py-2.5 font-semibold text-white transition hover:bg-orange-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white";

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const sim = useRef<ParagliderController | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mount.current) return;
    try {
      sim.current = new ParagliderController(mount.current, setTelemetry);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    return () => {
      sim.current?.dispose();
      sim.current = null;
    };
  }, []);

  // drop button focus so Space brakes and does not re-press the button
  const act = (fn: (s: ParagliderController) => void) => () => {
    (document.activeElement as HTMLElement | null)?.blur();
    if (sim.current) fn(sim.current);
  };

  const phase = telemetry?.phase;
  const landing = telemetry?.landing;

  return (
    <main className="fixed inset-0 select-none overflow-hidden bg-slate-900 font-sans">
      <div ref={mount} className="absolute inset-0" />

      {telemetry && phase !== "ready" && (
        <Hud
          t={telemetry}
          onPause={act((s) => s.togglePause())}
          onMute={act((s) => s.toggleMute())}
          onControl={(control, active) => sim.current?.setVirtualControl(control, active)}
        />
      )}

      {(error || (phase && phase !== "flying")) && (
        <div className="pointer-events-none absolute inset-0 flex items-end justify-center p-4 sm:items-center sm:justify-start sm:p-8">
          {error && (
            <Panel>
              <h1 className="text-xl font-bold">WebGL could not start</h1>
              <p className="mt-2 text-sm text-white/70">{error}</p>
            </Panel>
          )}

          {phase === "ready" && (
            <Panel>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-orange-300">First-person flight simulator</p>
              <h1 className="mt-1 text-3xl font-black tracking-tight">Thermal Ridge Paragliding</h1>
              <p className="mt-2 text-sm text-white/75">
                Your wing is inflated overhead. A thermal sits just ahead and to the right: follow the beeping vario,
                circle under the birds, then land on the red target facing into wind.
              </p>
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {CONTROLS.map(([key, label]) => (
                  <div key={key} className="contents">
                    <dt className="font-mono text-orange-200">{key}</dt>
                    <dd className="text-white/70">{label}</dd>
                  </div>
                ))}
              </dl>
              <button className={`${button} mt-5 w-full`} onClick={act((s) => s.launch())}>
                Launch
              </button>
            </Panel>
          )}

          {phase === "paused" && (
            <Panel>
              <h2 className="text-2xl font-bold">Paused</h2>
              <div className="mt-4 flex gap-3">
                <button className={button} onClick={act((s) => s.togglePause())}>Resume</button>
                <button className={`${button} bg-slate-600 hover:bg-slate-500`} onClick={act((s) => s.restart())}>Restart</button>
              </div>
            </Panel>
          )}

          {phase === "landed" && landing && (
            <Panel>
              <h2 className="text-2xl font-bold">
                {landing.quality === "perfect" && "Beautiful flare, soft touchdown"}
                {landing.quality === "firm" && "Firm but safe landing"}
                {landing.quality === "crash" && "Hard impact"}
              </h2>
              <p className="mt-2 text-sm text-white/75">
                {landing.quality === "crash"
                  ? "Land with level wings, into wind, and pull both brakes fully at about 2 m above ground."
                  : telemetry!.lzDistance < 30
                    ? "Right on the target!"
                    : `${Math.round(telemetry!.lzDistance)} m from the target.`}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2 font-mono text-sm">
                <span>Sink {landing.sinkRate.toFixed(1)} m/s</span>
                <span>Ground {(landing.groundSpeed * 3.6).toFixed(0)} km/h</span>
                <span>Airtime {Math.floor(landing.flightTime / 60)}m {Math.floor(landing.flightTime % 60)}s</span>
                <span>Flown {(landing.distance / 1000).toFixed(2)} km</span>
              </div>
              <button className={`${button} mt-5`} onClick={act((s) => s.restart())}>Fly again</button>
            </Panel>
          )}
        </div>
      )}
    </main>
  );
}
