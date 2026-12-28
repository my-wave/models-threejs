import type { ReactNode } from "react";
import type { Telemetry, VirtualControl } from "../sim/ParagliderController";

interface HudProps {
  t: Telemetry;
  onPause: () => void;
  onMute: () => void;
  onControl: (control: VirtualControl, active: boolean) => void;
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const deg = (rad: number) => ((Math.round((rad * 180) / Math.PI) % 360) + 360) % 360;
const cardinal = (rad: number) => COMPASS[Math.round(deg(rad) / 45) % 8];

function Stat({ label, value, unit, className = "" }: { label: string; value: string; unit?: string; className?: string }) {
  return (
    <div className="min-w-16 rounded-lg bg-slate-950/50 px-2.5 py-1 backdrop-blur-sm">
      <div className="text-[10px] uppercase tracking-widest text-white/55">{label}</div>
      <div className={`font-mono text-lg font-semibold leading-tight tabular-nums ${className}`}>
        {value}
        {unit && <span className="ml-1 text-[10px] font-normal text-white/55">{unit}</span>}
      </div>
    </div>
  );
}

function Travel({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative h-20 w-2.5 overflow-hidden rounded-full bg-slate-950/55">
        <div
          className={`absolute inset-x-0 top-0 ${value > 0.75 ? "bg-red-500" : "bg-amber-300"}`}
          style={{ height: `${value * 100}%` }}
        />
      </div>
      <span className="text-[10px] font-semibold">{label}</span>
    </div>
  );
}

function Hold({
  control,
  onControl,
  children,
}: {
  control: VirtualControl;
  onControl: HudProps["onControl"];
  children: ReactNode;
}) {
  const release = () => onControl(control, false);
  return (
    <button
      className="pointer-events-auto touch-none rounded-xl border border-white/20 bg-slate-950/55 px-4 py-3 text-xs font-semibold active:bg-orange-500"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onControl(control, true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

export function Hud({ t, onPause, onMute, onControl }: HudProps) {
  const varioColor = t.vario > 0.1 ? "text-emerald-300" : t.vario < -2.5 ? "text-red-300" : "";
  const warning =
    t.stall > 0.35
      ? "STALL: release the brakes"
      : Math.min(t.brakeLeft, t.brakeRight) > 0.75 && t.agl > 12
        ? "Deep brake: stall imminent"
        : t.agl < 40 && t.phase === "flying"
          ? "Final: flare at 2 m"
          : null;

  return (
    <div className="pointer-events-none absolute inset-0 text-white">
      <div className="absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <Stat label="Alt" value={t.altitude.toFixed(0)} unit="m" />
          <Stat label="AGL" value={t.agl.toFixed(0)} unit="m" />
          <Stat label="Vario" value={`${t.vario >= 0 ? "+" : ""}${t.vario.toFixed(1)}`} unit="m/s" className={varioColor} />
          <Stat label="Air" value={(t.airspeed * 3.6).toFixed(0)} unit="km/h" />
          <Stat label="Ground" value={(t.groundSpeed * 3.6).toFixed(0)} unit="km/h" />
          <Stat label="Glide" value={Number.isFinite(t.glideRatio) ? t.glideRatio.toFixed(1) : "∞"} />
          <Stat label="G" value={t.gLoad.toFixed(1)} />
        </div>
        <div className="flex gap-1.5">
          <Stat label="Heading" value={`${cardinal(t.heading)} ${deg(t.heading)}°`} />
          <Stat label="Wind from" value={`${cardinal(t.windFrom)} ${(t.windSpeed * 3.6).toFixed(0)}`} unit="km/h" />
          <div className="min-w-20 rounded-lg bg-slate-950/50 px-2.5 py-1 text-center backdrop-blur-sm">
            <div className="text-[10px] uppercase tracking-widest text-white/55">Target</div>
            <div className="flex items-center justify-center gap-1.5 font-mono text-lg font-semibold leading-tight">
              <span className="inline-block text-orange-300" style={{ transform: `rotate(${t.lzBearing}rad)` }}>
                ↑
              </span>
              {t.lzDistance.toFixed(0)}
              <span className="text-[10px] font-normal text-white/55">m</span>
            </div>
          </div>
          <button className="pointer-events-auto rounded-lg bg-slate-950/50 px-3 text-sm" onClick={onMute} aria-label="Toggle sound">
            {t.muted ? "🔇" : "🔊"}
          </button>
          <button className="pointer-events-auto rounded-lg bg-slate-950/50 px-3 text-sm" onClick={onPause} aria-label="Pause">
            ❚❚
          </button>
        </div>
      </div>

      {warning && (
        <div
          className={`absolute left-1/2 top-28 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-bold ${t.stall > 0.35 ? "animate-pulse bg-red-600" : "bg-amber-600/90"}`}
        >
          {warning}
        </div>
      )}

      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 lg:left-3 lg:translate-x-0">
        <div className="flex gap-2 [@media(pointer:fine)]:hidden">
          <Hold control="left" onControl={onControl}>L BRAKE</Hold>
          <Hold control="bar" onControl={onControl}>BAR</Hold>
          <Hold control="wing" onControl={onControl}>WING</Hold>
          <Hold control="right" onControl={onControl}>R BRAKE</Hold>
        </div>
        <div className="flex items-end gap-4 rounded-xl bg-slate-950/35 px-4 py-2 backdrop-blur-sm">
          <Travel label="L" value={t.brakeLeft} />
          <div className="flex w-32 flex-col items-center gap-1 text-[10px]">
            <span className="uppercase tracking-widest text-white/60">SPEEDBAR {(t.speedbar * 100).toFixed(0)}%</span>
            <span className={`font-mono text-sm ${t.lift > 0.3 ? "text-emerald-300" : "text-white/70"}`}>
              air {t.lift >= 0 ? "+" : ""}
              {t.lift.toFixed(1)} m/s
            </span>
            <div className="relative h-1.5 w-full rounded-full bg-slate-950/60">
              <div
                className="absolute top-1/2 h-3 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded bg-white"
                style={{ left: `${50 + t.weightShift * 45}%` }}
              />
            </div>
            <span className="text-white/60">Bank {Math.abs((t.bank * 180) / Math.PI).toFixed(0)}°</span>
          </div>
          <Travel label="R" value={t.brakeRight} />
        </div>
      </div>
    </div>
  );
}
