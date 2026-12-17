import { Card } from "../components/ui";
import type { AppData } from "../data";
import { fmtDay, fmtTime, ago, shortName } from "../lib/fmt";
import { roundPlayed, scoreRecord } from "../lib/history";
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
      <MyResults data={data} />
      <Card title="Tikras tikslumas (užšaldytos prognozės)">
        {!data.tracking?.rounds.length ? (
          <div className="muted small">Prognozės užšaldomos prieš kiekvieno turo terminą ir po turo palyginamos su realiais taškais.
            Pirmi rezultatai atsiras, kai baigsis pirmas sekamas turas.</div>
        ) : (
          <>
            <table className="tbl">
              <thead><tr><th>Turas</th><th>Paklaida</th><th>Vidurkio</th><th>Top-20</th><th>Ideali: prog./real.</th><th>Geriausia</th></tr></thead>
              <tbody>
                {[...data.tracking.rounds].reverse().map((r) => (
                  <tr key={r.round}>
                    <td>{r.round}</td>
                    <td className={r.model.mae <= r.baseline.mae ? "good" : "bad"}>{r.model.mae}</td>
                    <td>{r.baseline.mae}</td>
                    <td>{Math.round(r.top20_model * 100)} %</td>
                    <td>{r.ideal_pred?.toFixed(0) ?? "—"} / {r.ideal_actual?.toFixed(0) ?? "—"}</td>
                    <td>{r.hindsight_best?.toFixed(0) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.tracking.summary.rounds ? (
              <div className="muted small">Vidutiniškai per {data.tracking.summary.rounds} t.: modelio paklaida {data.tracking.summary.model_mae},
                paprasto vidurkio – {data.tracking.summary.baseline_mae}; top-20 atspėta {Math.round((data.tracking.summary.top20_model ?? 0) * 100)} %
                (vidurkis – {Math.round((data.tracking.summary.top20_baseline ?? 0) * 100)} %). „Geriausia“ – maksimumas, žinant rezultatus.</div>
            ) : null}
          </>
        )}
      </Card>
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

function MyResults({ data }: { data: AppData }) {
  const user = useUser();
  const recs = Object.values(user.history ?? {}).filter((r) => roundPlayed(data, r.round)).sort((a, b) => b.round - a.round);
  if (!recs.length) {
    return (
      <Card title="Mano rezultatai">
        <div className="muted small">Kai įvesite komandą, prieš kiekvieno turo terminą programėlė įsimins rekomenduotą penketą ir kapitoną,
          o po turo parodys, kiek jie surinko.</div>
      </Card>
    );
  }
  return (
    <Card title="Mano rezultatai">
      <table className="tbl">
        <thead><tr><th>Turas</th><th>Prognozė</th><th>Realiai</th><th>Kapitonas</th></tr></thead>
        <tbody>
          {recs.map((r) => {
            const s = scoreRecord(r, data);
            const cap = r.captain ? data.byId.get(r.captain) : null;
            const capPts = s.rows.find((x) => x.id === r.captain)?.pts ?? 0;
            return (
              <tr key={r.round}>
                <td>{r.round}</td>
                <td>{r.projected.toFixed(1)}</td>
                <td className={s.total >= r.projected ? "good" : "bad"}>{s.total.toFixed(1)}</td>
                <td>{cap ? `${shortName(cap.name)} ${capPts.toFixed(0)}×2` : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="muted small">Skaičiuojama su programėlės rekomenduotu penketu ir kapitonu (jei žaidime pasirinkote kitaip – realus rezultatas gali skirtis).</div>
    </Card>
  );
}
