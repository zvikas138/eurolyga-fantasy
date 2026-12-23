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
  const [team, setTeamS] = useState<string>(() => localStorage.getItem("elf-inj-team") || "");
  const setTeam = (t: string) => { setTeamS(t); localStorage.setItem("elf-inj-team", t); if (t) setScope("all"); };
  const all = data.injuries?.items ?? [];
  const groups = injuryGroups(data, all);
  const myTeams = new Set(user.squad.map((id) => data.byId.get(id)?.team).filter(Boolean) as string[]);
  const shown = groups
    .filter((g) => !team || g.key === team)
    .map((g) => ({ ...g, items: g.items.filter((i) => scope === "all" || (i.player_id && mine.has(i.player_id))) }))
    .filter((g) => team || g.items.length);
  const count = shown.reduce((n, g) => n + g.items.length, 0);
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

      <Card title={`Traumų sąrašas (${count})`} right={<Segmented value={scope} onChange={setScope} options={[{ v: "mine", label: "Mano" }, { v: "all", label: "Visi" }]} />}>
        <div className="muted small">Šaltinis: basketnews.com (oficialios EL ataskaitos), komandų tvarka kaip šaltinyje · atnaujinta {ago(data.injuries?.updated)}</div>
        <label className="row inj-filter">
          <span className="muted small">Komanda</span>
          <select className="input" value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">Visos komandos</option>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>{g.name}{myTeams.has(g.key) ? " ★" : ""} ({g.items.length})</option>
            ))}
          </select>
        </label>
        {!shown.length && <div className="muted">{scope === "mine" ? "Jūsų žaidėjų traumų sąraše nėra." : "Sąrašas tuščias."}</div>}
        {shown.map((g) => (
          <div key={g.key} className="inj-team">
            <div className="inj-team-h row between">
              <b>{g.name}</b>
              <span className="muted small">{g.items.length ? `${g.items.length} žaid.` : ""}</span>
            </div>
            {!g.items.length && <div className="muted small">{scope === "mine" ? "Jūsų žaidėjų šiame sąraše nėra." : "Traumuotų žaidėjų nėra."}</div>}
            {g.items.map((i, k) => {
              const p = i.player_id ? data.byId.get(i.player_id) : null;
              return (
                <div className="inj-row" key={k} onClick={() => p && openPlayer(p.id)}>
                  <div className="row between">
                    <span><b>{p ? shortName(p.name) : i.name}</b>{p && mine.has(p.id) && <small className="good"> · mano</small>}</span>
                    {p ? <InjuryBadge status={injuryStatus(p, user)} manual={p.id in user.injuryOverrides} /> : <span className="badge">{i.label}</span>}
                  </div>
                  <div className="muted small">{i.label}{i.until ? ` · ${i.until}` : ""}{i.note ? ` · ${i.note}` : ""}</div>
                  {p && <div className="btn-row">{quick(p.id, "out")}{quick(p.id, "doubtful")}{quick(p.id, "healthy")}</div>}
                </div>
              );
            })}
          </div>
        ))}
      </Card>
    </div>
  );
}

type Item = NonNullable<AppData["injuries"]>["items"][number];
interface Group { key: string; name: string; items: Item[] }

/** Grupuoja traumas pagal komandas basketnews tvarka; komandos be traumų – gale pagal pavadinimą. */
export function injuryGroups(data: AppData, items: Item[]): Group[] {
  const out = new Map<string, Group>();
  for (const i of items) {
    const key = i.team ?? i.team_name ?? "?";
    if (!out.has(key)) out.set(key, { key, name: i.team_name ?? i.team ?? "?", items: [] });
    out.get(key)!.items.push(i);
  }
  const rest = (data.standings?.teams ?? []).filter((t) => !out.has(t.team))
    .map((t) => ({ key: t.team, name: t.name, items: [] as Item[] }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...out.values(), ...rest];
}
