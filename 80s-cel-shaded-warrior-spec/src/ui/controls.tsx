import type { ReactNode } from "react";

export function Btn({ on, children, onClick, title, className = "", disabled }: { on?: boolean; children: ReactNode; onClick: () => void; title?: string; className?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      aria-pressed={on}
      onClick={onClick}
      className={`rounded border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${on ? "border-[#241c22] bg-[#241c22] text-white" : "border-[#c5bcb1] bg-white/80 hover:border-[#241c22]"} ${className}`}
    >
      {children}
    </button>
  );
}

export function Slider({ label, value, min, max, step = 0.01, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="w-20 shrink-0 text-[#6d6268]">{label}</span>
      <input className="min-w-0 flex-1" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="w-10 text-right tabular-nums">{Number(value.toFixed(step < 0.01 ? 4 : step < 1 ? 2 : 0))}</span>
    </label>
  );
}

export function Head({ children }: { children: ReactNode }) {
  return <h3 className="mt-4 mb-1.5 text-xs font-bold text-[#a8292f] first:mt-0">{children}</h3>;
}
