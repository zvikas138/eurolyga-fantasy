import { useState, type ReactNode } from "react";

export interface Col<T> {
  key: string; label: string; title?: string; get: (r: T) => number | string | null | undefined;
  fmt?: (v: number) => string; low?: boolean; rank?: (r: T) => number | undefined; render?: (r: T) => ReactNode;
}

/** Rūšiuojama lentelė su prilipusiu pirmu stulpeliu ir horizontaliu slinkimu (telefone). */
export function SortTable<T>({ rows, cols, first, rowKey, initial, onRow, rowClass }: {
  rows: T[]; cols: Col<T>[]; first: { label: string; render: (r: T, i: number) => ReactNode };
  rowKey: (r: T) => string; initial: string; onRow?: (r: T) => void; rowClass?: (r: T) => string;
}) {
  const [sort, setSort] = useState<{ key: string; desc: boolean }>(() => ({ key: initial, desc: !cols.find((c) => c.key === initial)?.low }));
  const col = cols.find((c) => c.key === sort.key) ?? cols[0];
  const sorted = [...rows].sort((a, b) => {
    const va = col.get(a), vb = col.get(b);
    if (va == null) return 1;
    if (vb == null) return -1;
    const d = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
    return sort.desc ? -d : d;
  });
  const click = (c: Col<T>) => setSort((s) => (s.key === c.key ? { key: c.key, desc: !s.desc } : { key: c.key, desc: !c.low }));
  return (
    <div className="adv-wrap">
      <table className="adv">
        <thead>
          <tr>
            <th className="stick">{first.label}</th>
            {cols.map((c) => (
              <th key={c.key} title={c.title} onClick={() => click(c)}
                className={c.key === sort.key ? `on ${sort.desc ? "desc" : "asc"}` : ""}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined} className={rowClass?.(r) ?? ""}>
              <td className="stick">{first.render(r, i)}</td>
              {cols.map((c) => {
                if (c.render) return <td key={c.key}>{c.render(r)}</td>;
                const v = c.get(r);
                const rk = c.rank?.(r);
                return (
                  <td key={c.key} className={c.key === sort.key ? "on" : ""}>
                    {v == null ? "—" : typeof v === "number" ? (c.fmt ? c.fmt(v) : String(v)) : v}
                    {rk != null && <small className={`rk ${rk <= 3 ? "good" : rk >= 18 ? "bad" : ""}`}>{rk}</small>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const f1 = (v: number) => v.toFixed(1);
export const f2 = (v: number) => v.toFixed(2);
export const pc = (v: number) => `${v.toFixed(1)}`;
