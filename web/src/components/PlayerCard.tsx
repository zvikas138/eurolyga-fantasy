import { useState } from "react";
import type { AppData } from "../data";
import { effective, injuryStatus, priceOf, projFor } from "../lib/effective";
import { fmtDateTime, fullName, INJ_LT, num, POS_LT, shortName } from "../lib/fmt";
import { actions, useUser } from "../store";
import type { InjuryStatus, Player } from "../types";
import { Bars, InjuryBadge } from "./ui";

export function PlayerCard({ p, data }: { p: Player; data: AppData }) {
  const user = useUser();
  const st = injuryStatus(p, user);
  const manual = p.id in user.injuryOverrides;
  const price = priceOf(p, user);
  const [editPrice, setEditPrice] = useState(false);
  const [priceText, setPriceText] = useState(String(price ?? ""));
  const inSquad = user.squad.includes(p.id);
  const nextRound = data.schedule.next_round;
  const isCoach = p.pos.includes("HC");
  const rounds = data.model?.rounds ?? [];

  const setInj = (s: InjuryStatus | null) => actions.setInjury(p.id, s);

  return (
    <div className="pcard">
      <div className="pcard-top">
        {p.img ? <img src={p.img} alt="" className="avatar" loading="lazy" /> : <div className="avatar ph">{p.team}</div>}
        <div>
          <div className="pname">{fullName(p.name)}</div>
          <div className="muted">{p.team} · {p.pos.map((x) => POS_LT[x]).join(" / ")}</div>
          <div className="row gap">
            <InjuryBadge status={st} manual={manual} />
            {p.price_change ? <span className={`badge ${p.price_change > 0 ? "up" : "down"}`}>{p.price_change > 0 ? "▲" : "▼"} {Math.abs(p.price_change).toFixed(1)}</span> : null}
          </div>
        </div>
      </div>

      <div className="stats4">
        <div><b>{num(nextRound ? projFor(p, nextRound, user, data) : p.proj)}</b><span>Prognozė</span></div>
        <div><b>{num(price)}</b><span>Kaina{p.id in user.priceOverrides ? " ✎" : ""}</span></div>
        <div><b>{num(p.fp)}</b><span>Vid. tšk.</span></div>
        <div><b>{isCoach ? p.gp : num(p.min, 0)}</b><span>{isCoach ? "Rungt." : "Min."}</span></div>
      </div>

      {rounds.length > 1 && (
        <div className="muted small">
          Prognozė turams: {rounds.map((r) => `${r} t. – ${num(projFor(p, r, user, data))}`).join(" · ")}
        </div>
      )}

      <h3>Kitas turas</h3>
      {p.next.length ? p.next.map((g, i) => (
        <div key={i} className="next-game">
          <span>{g.home ? "vs" : "@"} <b>{g.opp}</b></span>
          <span className="muted">{fmtDateTime(g.utc)}</span>
          <span>Pergalė {Math.round(g.p_win * 100)} %</span>
        </div>
      )) : <div className="muted">Komanda šiame ture nežaidžia</div>}

      <h3>Kodėl?</h3>
      <ul className="why">
        {(nextRound ? effective(data, user).boostFrom.get(p.id)?.[String(nextRound)] ?? [] : [])
          .filter(([, v]) => v >= 0.3).map(([src, v]) => (
            <li key={"b" + src}>Komandos draugas {shortName(data.byId.get(src)?.name ?? src)} nežais/abejotinas: +{v.toFixed(1)} tšk.</li>
          ))}
        {p.why.filter((w) => !w.startsWith("Komandos draugas")).map((w, i) => <li key={i}>{w}</li>)}
      </ul>

      <h3>Paskutinės rungtynės ({isCoach ? "trenerio taškai" : "fantasy taškai"})</h3>
      <Bars values={p.log.slice(-10).map((g) => g.fp)} labels={p.log.slice(-10).map((g) => g.opp)} />
      {!isCoach && <div className="muted small">Sezonas: {p.gp} rungt. · {num(p.pts)} tšk. · {num(p.reb)} atk. · {num(p.ast)} rez. · PIR {num(p.pir)}</div>}

      <h3>Traumos statusas {manual && <span className="muted small">(rankinis)</span>}</h3>
      {p.injury && <div className="muted small">Šaltinis: {p.injury.label}{p.injury.note ? ` – ${p.injury.note}` : ""}</div>}
      <div className="btn-row">
        {(["out", "doubtful", "healthy"] as InjuryStatus[]).map((s) => (
          <button key={s} className={`btn ${manual && st === s ? `on inj-${s}` : ""}`} onClick={() => setInj(s)}>{INJ_LT[s]}</button>
        ))}
        <button className={`btn ${!manual ? "on" : ""}`} onClick={() => setInj(null)}>Auto</button>
      </div>

      <h3>Kaina</h3>
      {p.price_src === "įvertinta" && !(p.id in user.priceOverrides) && (
        <div className="note warn">Trenerio kaina įvertinta (tikros kainos nėra šaltinyje). Pataisykite ją pagal žaidimą.</div>
      )}
      {editPrice ? (
        <div className="row gap">
          <input className="input" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} />
          <button className="btn on" onClick={() => { actions.setPrice(p.id, parseFloat(priceText.replace(",", "."))); setEditPrice(false); }}>Išsaugoti</button>
          <button className="btn" onClick={() => { actions.setPrice(p.id, null); setEditPrice(false); }}>Atstatyti</button>
        </div>
      ) : (
        <button className="btn" onClick={() => { setPriceText(String(price ?? "")); setEditPrice(true); }}>
          Pataisyti kainą ({num(price)}{p.price_src ? `, šaltinis: ${p.price_src}` : ""})
        </button>
      )}

      <div className="spacer" />
      {inSquad
        ? <button className="btn wide danger" onClick={() => actions.removeFromSquad(p.id)}>Pašalinti iš mano komandos</button>
        : <button className="btn wide primary" onClick={() => actions.addToSquad(p.id)} disabled={price == null}>Pridėti į mano komandą</button>}
    </div>
  );
}
