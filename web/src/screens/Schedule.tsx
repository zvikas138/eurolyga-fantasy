import { useState } from "react";
import { Card, Segmented } from "../components/ui";
import { StandingsView } from "../components/StandingsView";
import type { Round } from "../types";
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
  const [tab, setTab] = useState<"rounds" | "table">(() => (localStorage.getItem("elf-sched-tab") as "rounds" | "table") || "rounds");
  const pick = (v: "rounds" | "table") => { setTab(v); localStorage.setItem("elf-sched-tab", v); };
  return (
    <div className="screen">
      <Segmented value={tab} onChange={pick} options={[{ v: "rounds", label: "Turai" }, { v: "table", label: "Lentelė" }]} />
      {tab === "table" && <StandingsView data={data} myTeams={myTeams} />}
      {tab === "rounds" && rounds.map((r) => {
        const days = new Map<string, typeof r.games>();
        r.games.forEach((g) => {
          const d = fmtDay(g.utc);
          days.set(d, [...(days.get(d) ?? []), g]);
        });
        const judged = r.games.filter((g) => g.played && g.pred && g.home_score != null);
        const hits = judged.filter((g) => hit(g)).length;
        return (
          <Card key={r.round} title={<>{r.round} turas {r.round === nxt && <span className="badge good">kitas</span>}</>}
            right={<>
              {r.double_week && <span className="badge dbl">Dviguba savaitė ({r.week_rounds.join("+")})</span>}
              {judged.length > 0 && <span className={`badge ${hits * 2 >= judged.length ? "up" : "down"}`}>atspėta {hits}/{judged.length}</span>}
            </>}>
            {[...days.entries()].map(([d, gs]) => (
              <div key={d}>
                <div className="day">{d}</div>
                {gs.map((g) => {
                  const favHome = g.pred ? g.pred.p_home >= 0.5 : null;
                  return (
                    <div key={g.code} className={`game ${myTeams.has(g.home) || myTeams.has(g.away) ? "mine" : ""}`}>
                      <span className="time">{fmtTime(g.utc)}</span>
                      <span className="grow">
                        <span className={favHome === true ? "fav" : ""}>{g.home_name}</span> –{" "}
                        <span className={favHome === false ? "fav" : ""}>{g.away_name}</span>
                        {g.pred && !g.played && <span className="wp">{winText(g.pred)}</span>}
                      </span>
                      {g.played && <b>{g.home_score}:{g.away_score}</b>}
                      {g.played && g.pred && <span className={hit(g) ? "good" : "bad"} title="ar prognozė prieš terminą pasitvirtino">{hit(g) ? "✓" : "✗"}</span>}
                    </div>
                  );
                })}
              </div>
            ))}
          </Card>
        );
      })}
      {tab === "rounds" && <div className="muted small legend">Paryškinta – favoritas; po pavadinimais – jo pergalės tikimybė ir tikėtinas taškų skirtumas.
        ✓/✗ – ar pasitvirtino prieš terminą užšaldyta prognozė.</div>}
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
                (vidurkis – {Math.round((data.tracking.summary.top20_baseline ?? 0) * 100)} %). „Geriausia“ – maksimumas, žinant rezultatus.
                {data.tracking.summary.win_n ? <> Rungtynių laimėtojai: atspėta {data.tracking.summary.win_correct}/{data.tracking.summary.win_n}
                  ({Math.round((data.tracking.summary.win_correct ?? 0) / data.tracking.summary.win_n * 100)} %).</> : null}</div>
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
            {bt.win?.season?.model && (
              <table className="tbl">
                <thead><tr><th>Laimėtojai</th><th>Atspėta</th><th>Skirtumo paklaida</th></tr></thead>
                <tbody>
                  <tr><td>Modelis (šis sez.)</td><td>{pct(bt.win.season.model.accuracy)}</td><td>{bt.win.season.model.margin_mae}</td></tr>
                  {bt.win.season.old_model && <tr><td>Senas modelis</td><td>{pct(bt.win.season.old_model.accuracy)}</td><td>{bt.win.season.old_model.margin_mae}</td></tr>}
                  {bt.win.season.home_always && <tr><td>Visada šeimininkai</td><td>{pct(bt.win.season.home_always.accuracy)}</td><td>—</td></tr>}
                  {bt.win.prev_season?.model && <tr><td>Modelis (praeitas sez.)</td><td>{pct(bt.win.prev_season.model.accuracy)}</td><td>{bt.win.prev_season.model.margin_mae}</td></tr>}
                </tbody>
              </table>
            )}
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

type Game = Round["games"][number];

function hit(g: Game): boolean {
  return !!g.pred && g.home_score != null && g.away_score != null && (g.pred.p_home >= 0.5) === (g.home_score > g.away_score);
}

function winText(p: NonNullable<Game["pred"]>): string {
  const pr = Math.max(p.p_home, 1 - p.p_home);
  const m = Math.abs(p.margin);
  return `${Math.round(pr * 100)} %${m >= 1 ? ` · ~${m.toFixed(0)} tšk.` : ""}`;
}

function pct(x: number): string {
  return `${(x * 100).toFixed(1)} %`;
}
