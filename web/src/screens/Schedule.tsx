import { Card } from "../components/ui";
import type { AppData } from "../data";
import { fmtDay, fmtTime, ago } from "../lib/fmt";
import { useUser } from "../store";

export function Schedule({ data }: { data: AppData }) {
  const user = useUser();
  const myTeams = new Set(user.squad.map((id) => data.byId.get(id)?.team).filter(Boolean));
  const nxt = data.schedule.next_round ?? 0;
  const rounds = data.schedule.rounds.filter((r) => r.round >= nxt - 1).slice(0, 5);
  const bt = data.backtest;
  return (
    <div className="screen">
      {rounds.map((r) => {
        const days = new Map<string, typeof r.games>();
        r.games.forEach((g) => {
          const d = fmtDay(g.utc);
          days.set(d, [...(days.get(d) ?? []), g]);
        });
        return (
          <Card key={r.round} title={<>{r.round} turas {r.round === nxt && <span className="badge good">kitas</span>}</>}
            right={r.double_week ? <span className="badge dbl">Dviguba savaitė ({r.week_rounds.join("+")})</span> : null}>
            {[...days.entries()].map(([d, gs]) => (
              <div key={d}>
                <div className="day">{d}</div>
                {gs.map((g) => (
                  <div key={g.code} className={`game ${myTeams.has(g.home) || myTeams.has(g.away) ? "mine" : ""}`}>
                    <span className="time">{fmtTime(g.utc)}</span>
                    <span className="grow">{g.home_name} – {g.away_name}</span>
                    {g.played && <b>{g.home_score}:{g.away_score}</b>}
                  </div>
                ))}
              </div>
            ))}
          </Card>
        );
      })}
      <Card title="Modelio tikslumas (backtest)">
        {!bt?.season ? <div className="muted">Dar neapskaičiuota.</div> : (
          <>
            <table className="tbl">
              <thead><tr><th></th><th>Vid. paklaida</th><th>Koreliacija</th><th>Top-20</th></tr></thead>
              <tbody>
                <tr><td>Modelis (šis sez.)</td><td>{bt.season.model.mae}</td><td>{bt.season.model.corr}</td><td>{Math.round((bt.season.model.top20_hit ?? 0) * 100)} %</td></tr>
                <tr><td>Sezono vidurkis</td><td>{bt.season.baseline_season_avg.mae}</td><td>{bt.season.baseline_season_avg.corr}</td><td>{Math.round((bt.season.baseline_season_avg.top20_hit ?? 0) * 100)} %</td></tr>
                {bt.prev_season && <tr><td>Modelis (praeitas sez.)</td><td>{bt.prev_season.model.mae}</td><td>{bt.prev_season.model.corr}</td><td>{Math.round((bt.prev_season.model.top20_hit ?? 0) * 100)} %</td></tr>}
                {bt.prev_season && <tr><td>Vidurkis (praeitas sez.)</td><td>{bt.prev_season.baseline_season_avg.mae}</td><td>{bt.prev_season.baseline_season_avg.corr}</td><td>{Math.round((bt.prev_season.baseline_season_avg.top20_hit ?? 0) * 100)} %</td></tr>}
              </tbody>
            </table>
            <div className="muted small">Kiekvienas turas prognozuotas tik iš ankstesnių duomenų. {bt.season.model.n} prognozių. {bt.note} Atnaujinta {ago(bt.updated)}.</div>
          </>
        )}
      </Card>
      <Card title="Šaltinių būsena">
        {Object.entries(data.meta.sources).map(([k, s]) => (
          <div key={k} className="row between small">
            <span>{k}</span>
            <span className={s.stale ? "bad" : "good"}>{s.stale ? `pasenę (${s.error ?? ""})` : `ok · ${ago(s.last_success)}`}</span>
          </div>
        ))}
      </Card>
    </div>
  );
}
