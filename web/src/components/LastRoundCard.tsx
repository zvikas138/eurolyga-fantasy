import type { AppData } from "../data";
import { lastRound } from "../lib/lastRound";
import { captainAdvice, type CaptainAdvice } from "../lib/captainSwitch";
import { fmtDateTime } from "../lib/fmt";
import { shortName } from "../lib/fmt";
import { actions, saveRoundRecord, useUser } from "../store";
import { bestLineup } from "../lib/lineup";
import { Card } from "./ui";

const ROLE_LT: Record<string, string> = { captain: "Kapitonas ×2", starter: "Penketas", sixth: "6-as", bench: "Suolas ×0.5", coach: "Treneris" };

export function LastRoundCard({ data, openPlayer, compact = false }: { data: AppData; openPlayer?: (id: string) => void; compact?: boolean }) {
  const user = useUser();
  const lr = lastRound(data, user);
  if (!lr) return null;
  const head = lr.total ?? null;
  const title = <>{lr.round} turas – mano komanda {lr.live && <span className="badge dbl">vyksta</span>}</>;
  const adv = lr.live ? captainAdvice(data, lr.rec, lr.round) : null;
  if (compact) {
    return (
      <>
      {adv && adv.options.length > 0 && <CaptainLine adv={adv} data={data} />}
      <div className="note">
        {lr.round} turas{lr.live ? " (dar vyksta)" : ""}: jūsų komanda surinko{" "}
        <b>{head != null ? head.toFixed(1) : `${lr.raw.toFixed(1)} (be koeficientų)`}</b> tšk.
        {lr.rec && <> Prognozė buvo {lr.rec.projected.toFixed(1)}.</>} Daugiau – „Komanda“.
      </div>
      </>
    );
  }
  const players = lr.rows.filter((r) => r.role !== "coach").map((r) => data.byId.get(r.id)).filter(Boolean);
  return (
    <Card title={title} right={<span className="total">{head != null ? head.toFixed(1) : lr.raw.toFixed(1)} tšk.</span>}>
      {lr.rec ? (
        <div className="muted small">
          Su prieš terminą rekomenduotu penketu ir kapitonu. Prognozė buvo {lr.rec.projected.toFixed(1)} tšk.
          {" "}Geriausias įmanomas iš šios sudėties: {lr.best.toFixed(1)}
          {lr.bestCaptain && ` (kapitonas ${shortName(data.byId.get(lr.bestCaptain)?.name ?? "")})`}.
        </div>
      ) : (
        <div className="muted small">
          Penketas prieš terminą nebuvo išsaugotas (programėlė jį įsimena, kai atidarote ją iki termino), todėl rodoma
          visų žaidėjų taškų suma be koeficientų. Su geriausiu penketu ir kapitonu būtų {lr.best.toFixed(1)} tšk.
        </div>
      )}
      <table className="tbl">
        <tbody>
          {lr.rows.map((r) => {
            const p = data.byId.get(r.id);
            return (
              <tr key={r.id} onClick={() => openPlayer?.(r.id)}>
                <td>{shortName(p?.name ?? r.id)} <span className="muted small">{p?.team}</span></td>
                <td className="muted small">{r.role ? ROLE_LT[r.role] : ""}</td>
                <td>{r.played || r.role === "coach" ? <b>{(r.pts * (lr.rec ? r.mult : 1)).toFixed(1)}</b> : <span className="muted">—</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {lr.rec && (
        <label className="lbl small">Žaidime pasirinkote kitą kapitoną?
          <select className="input small" style={{ minWidth: 170 }} value={lr.rec.captain ?? ""}
            onChange={(e) => actions.setRecordCaptain(lr.round, e.target.value)}>
            {players.map((p) => <option key={p!.id} value={p!.id}>{shortName(p!.name)}</option>)}
          </select>
        </label>
      )}
      {lr.live && <div className="muted small">Turas dar vyksta – „—“ reiškia, kad žaidėjas dar nežaidė.</div>}
      {lr.live && !lr.rec && (
        <div className="matchup">
          <b>Kapitono perkėlimas</b>
          <div className="small">Patarimui reikia žinoti jūsų penketą ir kapitoną (programėlė juos įsimena, kai atidarote ją prieš
            terminą). Galite sukurti iš dabartinės sudėties ir pataisyti kapitoną.</div>
          <button className="btn small" onClick={() => {
            const squad = user.squad;
            const lp = squad.map((id) => data.byId.get(id)).filter(Boolean).map((p) => ({
              id: p!.id, team: p!.team, pos: p!.pos, proj: p!.fp, std: 0, price: p!.price ?? 0 }));
            const lu = bestLineup(lp, data.rules);
            saveRoundRecord({ round: lr.round, savedAt: new Date().toISOString(), squad: [...squad], starters: lu.starters,
              sixth: lu.sixth, captain: lu.captain, coach: lu.coach, projected: 0 });
          }}>Sukurti iš mano sudėties</button>
        </div>
      )}
      {adv && <CaptainBox adv={adv} data={data} />}
    </Card>
  );
}

const nm = (data: AppData, id: string) => shortName(data.byId.get(id)?.name ?? id);

/** Trumpa eilutė „Šis turas“ ekrane. */
function CaptainLine({ adv, data }: { adv: CaptainAdvice; data: AppData }) {
  return (
    <div className={`note ${adv.best ? "warn" : ""}`}>
      Kapitonas ({adv.round} t.):{" "}
      {adv.best
        ? <>verta perkelti <b>{nm(data, adv.best.id)}</b> – vidutiniškai +{adv.best.ev.toFixed(1)} tšk. (iki {fmtDateTime(adv.best.utc)}).</>
        : <>palikite <b>{nm(data, adv.captain)}</b> – perkelti dar nežaidusiems neapsimoka.</>}
      {" "}Daugiau – „Komanda“.
    </div>
  );
}

/** Vykstant turui: ar perkelti kapitoną dar nežaidusiam penketo žaidėjui. */
function CaptainBox({ adv, data }: { adv: CaptainAdvice; data: AppData }) {
  const cap = nm(data, adv.captain);
  return (
    <div className="matchup">
      <b>Kapitono perkėlimas</b>
      <div className="small">
        {adv.capPlayed
          ? <>Kapitonas {cap} jau surinko <b>{adv.capPts.toFixed(1)}</b> (×2 = {(adv.capPts * 2).toFixed(1)}).
            Perkėlus kapitoną, jam liktų {adv.capPts.toFixed(1)}, o naujas kapitonas gautų ×2 – apsimoka, jei jis surinks daugiau nei {adv.capPts.toFixed(1)}.</>
          : <>Kapitonas {cap} dar nežaidė (prognozė {adv.capPts.toFixed(1)}).</>}
      </div>
      {adv.options.length === 0 ? (
        <div className="muted small">Visi penketo žaidėjai jau žaidė arba jų rungtynės prasidėjo – kapitono perkelti nebegalima.</div>
      ) : (
        <table className="tbl small-tbl">
          <thead><tr><th>Dar nežaidę</th><th>Progn.</th><th>Viršys {adv.capPts.toFixed(0)}</th><th>Vid. pokytis</th></tr></thead>
          <tbody>
            {adv.options.map((o) => (
              <tr key={o.id}>
                <td>{nm(data, o.id)} <span className="muted">{o.opp} · {fmtDateTime(o.utc)}</span></td>
                <td>{o.proj.toFixed(1)}</td>
                <td>{Math.round(o.prob * 100)} %</td>
                <td className={o.ev > 0 ? "good" : "bad"}>{o.ev > 0 ? "+" : ""}{o.ev.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {adv.options.length > 0 && (
        <div className={adv.best ? "good" : ""}>
          {adv.best
            ? <>Patarimas: perkelkite kapitoną <b>{nm(data, adv.best.id)}</b> (vidutiniškai +{adv.best.ev.toFixed(1)} tšk.). Pakeitę žaidime, pažymėkite tai žemiau.</>
            : <>Patarimas: palikite <b>{cap}</b> – nė vienam nežaidusiam perkelti neapsimoka (riba +1 tšk.).</>}
        </div>
      )}
      <div className="muted small">Kapitoną galima perkelti tik žaidėjui, kurio rungtynės dar neprasidėjo. Tikimybė – pagal prognozę ir
        to žaidėjo taškų svyravimą.</div>
    </div>
  );
}
