import { useState } from "react";
import { Card, InjuryBadge, Segmented } from "../components/ui";
import type { AppData } from "../data";
import { injuryStatus } from "../lib/effective";
import { ago, INJ_LT, shortName } from "../lib/fmt";
import { actions, useUser } from "../store";
import type { InjuryStatus } from "../types";

export function Injuries({ data, openPlayer }: { data: AppData; openPlayer: (id: string) => void }) {
  const user = useUser();
  const [scope, setScope] = useState<"mine" | "all">(user.squad.length ? "mine" : "all");
  const mine = new Set(user.squad);
  const overrides = Object.entries(user.injuryOverrides);
  const items = (data.injuries?.items ?? [])
    .filter((i) => scope === "all" || (i.player_id && mine.has(i.player_id)))
    .sort((a, b) => (a.team ?? "").localeCompare(b.team ?? ""));
  const quick = (id: string, s: InjuryStatus) => (
    <button className={`btn small ${user.injuryOverrides[id] === s ? `on inj-${s}` : ""}`}
      onClick={(e) => { e.stopPropagation(); actions.setInjury(id, user.injuryOverrides[id] === s ? null : s); }}>
      {INJ_LT[s]}
    </button>
  );
  const myHealthy = user.squad.map((id) => data.byId.get(id)).filter((p) => p && !p.injury && !(p.id in user.injuryOverrides));

  return (
    <div className="screen">
      <Card title={`Mano pataisymai (${overrides.length})`}>
        <div className="muted small">Rankinis statusas turi pirmenybę prieš šaltinį ir iškart perskaičiuoja rekomendacijas.</div>
        {overrides.map(([id, s]) => {
          const p = data.byId.get(id);
          if (!p) return null;
          return (
            <div className="list-row" key={id}>
              <button className="grow link-plain" onClick={() => openPlayer(id)}>{shortName(p.name)} <small className="muted">{p.team}</small> <InjuryBadge status={s} manual /></button>
              <button className="btn small" onClick={() => actions.setInjury(id, null)}>Auto</button>
            </div>
          );
        })}
        {scope === "mine" && myHealthy.length > 0 && (
          <details>
            <summary>Pažymėti mano žaidėją</summary>
            {myHealthy.map((p) => (
              <div className="list-row" key={p!.id}>
                <span className="grow">{shortName(p!.name)} <small className="muted">{p!.team}</small></span>
                {quick(p!.id, "out")}{quick(p!.id, "doubtful")}
              </div>
            ))}
          </details>
        )}
      </Card>

      <Card title="Traumų sąrašas" right={<Segmented value={scope} onChange={setScope} options={[{ v: "mine", label: "Mano" }, { v: "all", label: "Visi" }]} />}>
        <div className="muted small">Šaltinis: basketnews.com (oficialios EL ataskaitos) · atnaujinta {ago(data.injuries?.updated)}</div>
        {!items.length && <div className="muted">{scope === "mine" ? "Jūsų žaidėjų traumų sąraše nėra." : "Sąrašas tuščias."}</div>}
        {items.map((i, k) => {
          const p = i.player_id ? data.byId.get(i.player_id) : null;
          return (
            <div className="inj-row" key={k} onClick={() => p && openPlayer(p.id)}>
              <div className="row between">
                <span><b>{p ? shortName(p.name) : i.name}</b> <small className="muted">{i.team ?? i.team_name}</small></span>
                {p ? <InjuryBadge status={injuryStatus(p, user)} manual={p.id in user.injuryOverrides} /> : <span className="badge">{i.label}</span>}
              </div>
              <div className="muted small">{i.label}{i.until ? ` · ${i.until}` : ""}{i.note ? ` · ${i.note}` : ""}</div>
              {p && <div className="btn-row">{quick(p.id, "out")}{quick(p.id, "doubtful")}{quick(p.id, "healthy")}</div>}
            </div>
          );
        })}
      </Card>
    </div>
  );
}
