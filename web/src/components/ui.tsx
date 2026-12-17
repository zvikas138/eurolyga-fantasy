import { useEffect, type ReactNode } from "react";
import type { InjuryStatus } from "../types";
import { INJ_LT } from "../lib/fmt";

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  if (!open) return null;
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="sheet-head">
          <div className="sheet-title">{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Uždaryti">✕</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function InjuryBadge({ status, manual }: { status: InjuryStatus; manual?: boolean }) {
  if (status === "healthy" && !manual) return null;
  return <span className={`badge inj-${status}`}>{INJ_LT[status]}{manual ? " ✎" : ""}</span>;
}

export function Card({ title, right, children, className = "" }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || right) && <div className="card-head"><h2>{title}</h2>{right}</div>}
      {children}
    </section>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.v} className={o.v === value ? "on" : ""} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Paskutinių rungtynių stulpelinė diagrama (fantasy taškai). */
export function Bars({ values, labels }: { values: number[]; labels: string[] }) {
  if (!values.length) return <div className="muted">Rungtynių dar nėra</div>;
  const max = Math.max(10, ...values.map((v) => Math.abs(v)));
  const w = 300, h = 120, bw = w / values.length;
  const zero = h - 18 - (Math.max(0, -Math.min(0, ...values)) / max) * (h - 30);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="bars" role="img" aria-label="Paskutinių rungtynių taškai">
      <line x1="0" x2={w} y1={zero} y2={zero} stroke="var(--line)" />
      {values.map((v, i) => {
        const bh = (Math.abs(v) / max) * (h - 30);
        const y = v >= 0 ? zero - bh : zero;
        return (
          <g key={i}>
            <rect x={i * bw + 3} y={y} width={bw - 6} height={Math.max(1, bh)} rx="2"
                  fill={v >= 15 ? "var(--good)" : v >= 8 ? "var(--accent)" : v >= 0 ? "var(--mid)" : "var(--bad)"} />
            <text x={i * bw + bw / 2} y={v >= 0 ? y - 3 : y + bh + 10} textAnchor="middle" className="bar-v">{Math.round(v)}</text>
            <text x={i * bw + bw / 2} y={h - 4} textAnchor="middle" className="bar-l">{labels[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}
