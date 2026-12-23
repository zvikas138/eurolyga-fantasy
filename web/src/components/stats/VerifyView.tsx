import { ago, fmtDateTime, shortName } from "../../lib/fmt";
import type { Advanced, VerifyMetric } from "../../types";
import { Card } from "../ui";

function Metrics({ title, rows }: { title: string; rows?: VerifyMetric[] }) {
  if (!rows?.length) return null;
  return (
    <>
      <h3>{title}</h3>
      <table className="tbl small-tbl">
        <thead><tr><th>Rodiklis</th><th>Sutampa</th><th>Vid. skirtumas</th></tr></thead>
        <tbody>
          {rows.map((m) => {
            const p = m.n ? (100 * m.ok) / m.n : 0;
            return (
              <tr key={m.key}>
                <td>{m.label}</td>
                <td className={p >= 95 ? "good" : p >= 85 ? "" : "bad"}>{m.ok}/{m.n} ({p.toFixed(0)}%)</td>
                <td>{m.mae.toFixed(2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

export function VerifyView({ adv }: { adv: Advanced }) {
  const v = adv.verify ?? {};
  return (
    <>
      <Card title="Patikra su basketnews">
        {v.checks ? (
          <>
            <div className="big-num">{v.agree_pct?.toFixed(1)}% <small className="muted">sutampa</small></div>
            <div className="small">
              Patikrinta {v.checks} reikšmių ({v.ok} sutampa): 20 komandų ir {v.players_compared} žaidėjų.
              Paskutinė patikra {fmtDateTime(v.checked_at)} ({ago(v.checked_at)}), mūsų duomenyse {v.our_games} rungtynių.
            </div>
            <div className={`small ${v.in_sync ? "good" : "warn-text"}`}>
              {v.in_sync ? "✓ basketnews duomenys atnaujinti – visų komandų rungtynių skaičius sutampa."
                : `⏳ basketnews dar neatnaujino: ${v.teams_gp_diff?.join(", ")} – patikra bus pakartota kito atnaujinimo metu.`}
            </div>
            {!!v.players_gp_diff && <div className="muted small">{v.players_gp_diff} žaidėjų nelyginta, nes skiriasi sužaistų rungtynių skaičius
              (pvz., basketnews neįskaito 0 min. pasirodymų).</div>}
          </>
        ) : <div className="muted">Patikra dar neatlikta.</div>}
        {v.error && <div className="bad small">Paskutinis bandymas nepavyko ({ago(v.error_at)}): {v.error}</div>}
      </Card>
      <Card title="Kaip tikrinama">
        <div className="small">
          Visą statistiką programėlė skaičiuoja <b>pati</b> iš oficialių Eurolygos rungtynių protokolų (kiekvieno žaidėjo metimai,
          atkovoti kamuoliai, klaidos, minutės). Po kiekvienų naujų rungtynių (atnaujinama kas valandą rungtynių vakarais) rezultatas
          automatiškai palyginamas su basketnews.com išplėstine statistika. Reikšmė „sutampa“, jei skirtumas ne didesnis už leistiną
          (basketnews procentus apvalina iki sveikų, todėl leidžiama ±0,5).
        </div>
        <div className="muted small">
          Kodėl ne 100%: basketnews dalį rodiklių (USG%, DRB%, AST%) skaičiuoja pagal tikrus valdymus, kai žaidėjas buvo aikštėje
          (iš rungtynių eigos), o mes – pagal žaidėjo minučių dalį. Skirtumai dažniausiai 1–3 procentiniai punktai.
          On/Off skaičiuojamas iš rungtynių eigos (kas kada įėjo ir išėjo); nedideli skirtumai atsiranda dėl to, kaip priskiriamos
          baudos po keitimų ir kaip skaičiuojami valdymai. Penketų reitingai ir „stops“ neskaičiuojami.
        </div>
      </Card>
      <Card title="Rodikliai">
        <Metrics title="Komandos" rows={v.teams} />
        <Metrics title="Žaidėjai" rows={v.players} />
        <Metrics title="Žaidėjai – On/Off" rows={v.onoff} />
      </Card>
      {!!v.issues?.length && (
        <Card title={`Didžiausi neatitikimai (${v.issues.length})`}>
          <table className="tbl small-tbl">
            <thead><tr><th>Kas</th><th>Rodiklis</th><th>Mūsų</th><th>basketnews</th></tr></thead>
            <tbody>
              {v.issues.map((i, k) => (
                <tr key={k}>
                  <td>{i.kind === "player" ? shortName(i.who) : i.who} <small className="muted">{i.team ?? ""}</small></td>
                  <td>{i.stat}</td><td>{i.ours ?? "—"}</td><td>{i.bn ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
