import { useMemo, useState } from "react";
import { InjuryBadge } from "../components/ui";
import type { AppData } from "../data";
import { injuryStatus, priceOf, projFor } from "../lib/effective";
import { fullName, num, shortName } from "../lib/fmt";
import { useUser } from "../store";
import type { Player, Pos } from "../types";

type Sort = "proj" | "proj3" | "value" | "form" | "price" | "fp" | "matchup";
const SORT_LT: Record<Sort, string> = { proj: "Prognozė", proj3: "3 turai", value: "Vertė", form: "Forma", price: "Kaina", fp: "Vidurkis", matchup: "Varžovas" };

/** Varžovo gynybos koeficientas kitame ture (>1 – leidžia daugiau tos pozicijos žaidėjams). */
function oppF(p: Player): number {
  if (!p.next.length) return 0;
  return p.next.reduce((a, g) => a + (g.opp_f ?? 1), 0) / p.next.length;
}

export function PlayerList({ data, onPick, fixedPos, compact = false, excludeIds }: {
  data: AppData; onPick: (id: string) => void; fixedPos?: Pos; compact?: boolean; excludeIds?: Set<string>;
}) {
  const user = useUser();
  const [q, setQ] = useState("");
  const [pos, setPos] = useState<Pos | "">(fixedPos ?? "");
  const [team, setTeam] = useState("");
  const [maxPrice, setMaxPrice] = useState(30);
  const [sort, setSort] = useState<Sort>("proj");
  const [hideOut, setHideOut] = useState(false);
  const nextR = data.schedule.next_round;
  const teams = useMemo(() => [...new Set(data.players.map((p) => p.team))].sort(), [data]);

  const rows = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const val = (p: Player) => {
      const pr = nextR ? projFor(p, nextR, user, data) : p.proj;
      const price = priceOf(p, user);
      switch (sort) {
        case "proj": return pr;
        case "proj3": return (data.model?.rounds ?? []).slice(0, 3).reduce((a, r) => a + projFor(p, r, user, data), 0);
        case "value": return price ? pr / price : -1;
        case "form": return p.form ?? p.fp;
        case "price": return price ?? -1;
        case "fp": return p.fp;
        // Palankiausi varžovai, bet tarp žaidėjų, kurie realiai renka taškus (lygiaverčiai – pagal prognozę).
        case "matchup": return p.fp >= 5 ? oppF(p) * 1000 + pr : -1;
      }
    };
    return data.players
      .filter((p) => !p.inactive || p.gp > 0)
      .filter((p) => !excludeIds?.has(p.id))
      .filter((p) => !pos || p.pos.includes(pos))
      .filter((p) => !team || p.team === team)
      .filter((p) => (priceOf(p, user) ?? 0) <= maxPrice)
      .filter((p) => !hideOut || injuryStatus(p, user) !== "out")
      .filter((p) => !qq || fullName(p.name).toLowerCase().includes(qq) || p.name.toLowerCase().includes(qq))
      .map((p) => ({ p, v: val(p), pr: nextR ? projFor(p, nextR, user, data) : p.proj }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 150);
  }, [data, user, q, pos, team, maxPrice, sort, hideOut, nextR, excludeIds]);

  return (
    <div>
      <input className="input search" placeholder="Ieškoti žaidėjo…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!fixedPos && (
        <div className="chips">
          {(["", "G", "F", "C", "HC"] as const).map((x) => (
            <button key={x} className={`fchip ${pos === x ? "on" : ""}`} onClick={() => setPos(x)}>{x || "Visi"}</button>
          ))}
        </div>
      )}
      {!compact && (
        <div className="filters">
          <select className="input" value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">Visos komandos</option>
            {teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {(Object.keys(SORT_LT) as Sort[]).map((s) => <option key={s} value={s}>Rūšiuoti: {SORT_LT[s]}</option>)}
          </select>
          <label className="range">Kaina iki {maxPrice}
            <input type="range" min={3} max={30} step={0.5} value={maxPrice} onChange={(e) => setMaxPrice(+e.target.value)} />
          </label>
          <label className="check"><input type="checkbox" checked={hideOut} onChange={(e) => setHideOut(e.target.checked)} /> Slėpti nežaidžiančius</label>
        </div>
      )}
      <div className="plist-head"><span className="grow">Žaidėjas</span><span>Kaina</span><span>Progn.</span><span>Vertė</span></div>
      {rows.map(({ p, pr }) => {
        const price = priceOf(p, user);
        const mine = user.squad.includes(p.id);
        return (
          <button key={p.id} className={`plist-row ${mine ? "mine" : ""}`} onClick={() => onPick(p.id)}>
            <span className="grow">
              <span className="pl-name">{shortName(p.name)}</span> <InjuryBadge status={injuryStatus(p, user)} manual={p.id in user.injuryOverrides} />
              <br /><small className="muted">{p.team} · {p.pos.join("/")} · {p.next.length ? p.next.map((g, i) => (
                <span key={i} className={(g.opp_f ?? 1) >= 1.04 ? "good" : (g.opp_f ?? 1) <= 0.96 ? "bad" : ""}>{i ? ", " : ""}{g.home ? "vs " : "@"}{g.opp}</span>
              )) : "nežaidžia"}</small>
            </span>
            <span>{p.price_src === "įvertinta" && !(p.id in user.priceOverrides) ? "~" : ""}{num(price)}</span>
            <span className="pts">{num(pr)}</span>
            <span>{price && pr ? (pr / price).toFixed(2) : "—"}</span>
          </button>
        );
      })}
      {!rows.length && <div className="muted center">Nieko nerasta</div>}
    </div>
  );
}

export function Players({ data, openPlayer }: { data: AppData; openPlayer: (id: string) => void }) {
  return <div className="screen"><PlayerList data={data} onPick={openPlayer} /></div>;
}
