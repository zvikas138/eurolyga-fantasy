import { useEffect, useMemo, useState } from "react";
import { Court } from "../components/Court";
import { Card, InjuryBadge, Segmented } from "../components/ui";
import type { AppData } from "../data";
import { bankOf, injuryStatus, priceOf, projFor, squadCost, toLPH } from "../lib/effective";
import { ago, countdown, fmtDateTime, shortName } from "../lib/fmt";
import { bestLineup, type Lineup } from "../lib/lineup";
import { recommendPlan, suggestTransfers, type Plan } from "../lib/transfers";
import { actions, saveRoundRecord, useUser } from "../store";
import { roundPlayed, scoreRecord } from "../lib/history";
import type { Player } from "../types";

export function ThisRound({ data, openPlayer, goTeam }: { data: AppData; openPlayer: (id: string) => void; goTeam: () => void }) {
  const user = useUser();
  const sch = data.schedule;
  const nextR = sch.next_round;
  const round = sch.rounds.find((r) => r.round === nextR);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  // Mainų horizontas: 1–3 turai; tolimesni turai sveriami mažiau (optimizer.horizon_weights).
  const allRounds = (data.model?.rounds ?? (nextR ? [nextR] : [])).filter((r) => r >= (nextR ?? 0));
  const [horizon, setHorizon] = useState<"1" | "2" | "3">(() => (localStorage.getItem("elf-horizon") as "1" | "2" | "3") || "2");
  const setH = (h: "1" | "2" | "3") => { setHorizon(h); localStorage.setItem("elf-horizon", h); };
  const hRounds = allRounds.slice(0, +horizon);
  const weights = (data.optimizer?.horizon_weights ?? [1, 0.85, 0.7]).slice(0, hRounds.length);

  const squadPlayers = user.squad.map((id) => data.byId.get(id)).filter(Boolean) as Player[];
  const complete = squadPlayers.length === 11;
  const proj = (id: string) => { const p = data.byId.get(id); return p && nextR ? projFor(p, nextR, user, data) : 0; };

  const lineup: Lineup | null = useMemo(() => {
    if (!nextR || squadPlayers.length < 6) return null;
    return bestLineup(squadPlayers.map((p) => toLPH(p, [nextR], user, data)), data.rules);
  }, [user, data, nextR]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mainų paieška – po atvaizdavimo, kad sąsaja nesustingtų.
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [busy, setBusy] = useState(false);
  const maxT = Math.min(user.transfersLeft, data.rules.transfers_per_round);
  useEffect(() => {
    setPlans(null);
    if (!complete || !hRounds.length || maxT <= 0) return;
    setBusy(true);
    const t = setTimeout(() => {
      const lph = (p: Player) => toLPH(p, hRounds, user, data);
      const squad = squadPlayers.map(lph);
      const inSquad = new Set(user.squad);
      const all = data.players.filter((p) => !inSquad.has(p.id) && priceOf(p, user) != null && !p.inactive).map(lph);
      const total = (x: { projR: number[] }) => x.projR.reduce((a, b, i) => a + b * (weights[i] ?? 1), 0);
      const pool: typeof all = [];
      for (const pos of ["G", "F", "C", "HC"] as const) {
        const ofPos = all.filter((p) => p.pos.includes(pos));
        const byPts = [...ofPos].sort((a, b) => total(b) - total(a)).slice(0, 22);
        const byVal = [...ofPos].sort((a, b) => total(b) / b.price - total(a) / a.price).slice(0, 10);
        for (const p of [...byPts, ...byVal]) if (!pool.includes(p)) pool.push(p);
      }
      setPlans(suggestTransfers({ squad, pool, bank: bankOf(user, data), maxTransfers: maxT, rules: data.rules,
                                  weights, beam: hRounds.length > 1 ? 8 : 10 }));
      setBusy(false);
    }, 30);
    return () => clearTimeout(t);
  }, [user, data, horizon, maxT, complete]); // eslint-disable-line react-hooks/exhaustive-deps

  const rec = plans ? recommendPlan(plans) : null;

  // Iki termino išsaugome rekomenduotą sudėtį – po turo palyginsime su realiais taškais.
  useEffect(() => {
    if (!complete || !lineup || !nextR || !sch.deadline || Date.now() >= new Date(sch.deadline).getTime()) return;
    saveRoundRecord({ round: nextR, savedAt: new Date().toISOString(), squad: [...user.squad],
      starters: lineup.starters, sixth: lineup.sixth, captain: lineup.captain, coach: lineup.coach,
      projected: lineup.points });
  }, [lineup, complete, nextR]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastRec = Object.values(user.history ?? {}).filter((r) => roundPlayed(data, r.round))
    .sort((a, b) => b.round - a.round)[0];
  const lastScore = lastRec ? scoreRecord(lastRec, data) : null;
  const nextGame = round?.games.find((g) => new Date(g.utc).getTime() > now);
  const stale = data.meta.any_stale;

  return (
    <div className="screen">
      <div className="hero">
        <div>
          <div className="hero-title">{nextR ? `${nextR} turas` : "Sezonas baigėsi"}</div>
          <div className="muted">Terminas: {fmtDateTime(sch.deadline)}</div>
        </div>
        <div className="hero-right">
          <div className="countdown">{countdown(sch.deadline, now)}</div>
          {round?.double_week && <span className="badge dbl">Dviguba savaitė</span>}
        </div>
      </div>
      {sch.live_round && <div className="note">Vyksta {sch.live_round} turas. Rekomendacijos – kitam ({nextR}) turui.</div>}
      <div className={`updated ${stale ? "warn" : ""}`}>
        Duomenys atnaujinti {ago(data.meta.generated_at)}{stale ? " · ⚠ dalis šaltinių nepasiekiami – rodomi ankstesni duomenys" : ""}
        {nextGame && <> · Artimiausios rungtynės: {nextGame.home} – {nextGame.away}, {fmtDateTime(nextGame.utc)}</>}
      </div>

      {lastRec && lastScore && (
        <div className="note">
          {lastRec.round} turas: jūsų komanda (su rekomenduotu penketu ir kapitonu) surinko <b>{lastScore.total.toFixed(1)}</b> tšk.,
          prognozė buvo {lastRec.projected.toFixed(1)}. Daugiau – „Tvarkaraštis“ → Rezultatai.
        </div>
      )}

      {!complete && (
        <Card title="Įveskite savo komandą">
          <p className="muted">Turite {squadPlayers.length}/11 (10 žaidėjų + treneris). Kol komanda nepilna, rodoma ideali komanda.</p>
          <button className="btn primary wide" onClick={goTeam}>Eiti į „Mano komanda“</button>
        </Card>
      )}

      {lineup && lineup.starters.length === 5 ? (
        <MyLineup lineup={lineup} data={data} proj={proj} openPlayer={openPlayer} />
      ) : (
        <IdealTeam data={data} openPlayer={openPlayer} />
      )}

      {complete && (
        <Card title="Siūlomi mainai" right={allRounds.length > 1 && (
          <Segmented value={horizon} onChange={setH}
            options={(["1", "2", "3"] as const).slice(0, allRounds.length).map((v) => ({ v, label: v === "1" ? "1 turas" : `${v} turai` }))} />
        )}>
          <div className="muted small">
            {hRounds.length > 1
              ? `Vertinama ${hRounds.join(", ")} turams (svoriai ${weights.join(" / ")}): renkami žaidėjai, kurie bus naudingi ne tik šį turą.`
              : "Vertinamas tik artimiausias turas."}
          </div>
          <div className="muted small">Liko mainų: {user.transfersLeft} · Bankas: {bankOf(user, data).toFixed(1)} kr. · Sudėties vertė: {squadCost(user.squad, user, data).toFixed(1)}</div>
          {maxT <= 0 && <div className="muted">Mainų neliko.</div>}
          {busy && <div className="muted">Skaičiuojama…</div>}
          {plans && !plans.length && <div className="muted">Naudingų mainų nerasta – sudėtis jau gera.</div>}
          {plans?.map((pl, i) => (
            <div key={i} className={`plan ${pl === rec ? "rec" : ""}`}>
              <div className="plan-head">
                <b>{pl.moves.length} {pl.moves.length === 1 ? "mainas" : "mainai"}</b>
                <span className="gain">+{pl.gain.toFixed(1)} tšk.</span>
                {pl === rec && <span className="badge good">Rekomenduojama</span>}
              </div>
              {pl.moves.map((m, j) => {
                const o = data.byId.get(m.out)!, n = data.byId.get(m.in)!;
                return (
                  <div key={j} className="move">
                    <button className="link out" onClick={() => openPlayer(o.id)}>{shortName(o.name)} <small>{o.team}</small></button>
                    <span>→</span>
                    <button className="link in" onClick={() => openPlayer(n.id)}>{shortName(n.name)} <small>{n.team} · {priceOf(n, user)?.toFixed(1)}</small></button>
                  </div>
                );
              })}
              {pl.moves.map((m) => data.byId.get(m.in)!).map((n) => (
                <div key={n.id} className="muted small why-line">{shortName(n.name)}: {n.why.slice(0, 2).join("; ")}
                  {hRounds.length > 1 && <> · {hRounds.map((r) => `${r} t.: ${projFor(n, r, user, data).toFixed(1)}`).join(", ")}</>}
                </div>
              ))}
              <div className="row between">
                <span className="muted small">Bankas po mainų: {pl.bankAfter.toFixed(1)}</span>
                <button className="btn small" onClick={() => {
                  if (confirm(`Pritaikyti ${pl.moves.length} mainus mano komandoje?`)) actions.applyMoves(pl.moves, pl.bankAfter);
                }}>Pritaikyti</button>
              </div>
            </div>
          ))}
        </Card>
      )}

      {lineup && lineup.starters.length === 5 && <IdealTeam data={data} openPlayer={openPlayer} collapsed />}
      <ModelAccuracy data={data} />
    </div>
  );
}

function MyLineup({ lineup, data, proj, openPlayer }: { lineup: Lineup; data: AppData; proj: (id: string) => number; openPlayer: (id: string) => void }) {
  const user = useUser();
  const cap = lineup.captain ? data.byId.get(lineup.captain) : null;
  const safe = lineup.safeCaptain ? data.byId.get(lineup.safeCaptain) : null;
  const row = (id: string | null, label: string, mult: string) => {
    if (!id) return null;
    const p = data.byId.get(id)!;
    return (
      <button className="list-row" key={id} onClick={() => openPlayer(id)}>
        <span className="tag">{label}</span>
        <span className="grow">{shortName(p.name)} <small className="muted">{p.team} · {p.pos.join("/")}</small> <InjuryBadge status={injuryStatus(p, user)} /></span>
        <span className="pts">{proj(id).toFixed(1)} <small className="muted">{mult}</small></span>
      </button>
    );
  };
  return (
    <>
      <Card title="Rekomenduojamas penketas" right={<span className="total">{lineup.points.toFixed(1)} tšk.</span>}>
        <Court lineup={lineup} data={data} proj={proj} onPick={openPlayer} />
        <div className="muted small center">Formacija {lineup.formation ? `${lineup.formation.G}-${lineup.formation.F}-${lineup.formation.C}` : "—"} (G-F-C)</div>
        {row(lineup.sixth, "6-asis", "×1")}
        {row(lineup.coach, "Treneris", "×1")}
        {lineup.bench.map((id) => row(id, "Suolas", "×0.5"))}
      </Card>
      <Card title="Kapitonas">
        {cap && (
          <button className="list-row" onClick={() => openPlayer(cap.id)}>
            <span className="tag cap-tag">K</span>
            <span className="grow"><b>{shortName(cap.name)}</b> <small className="muted">{cap.team}</small><br />
              <small className="muted">{cap.why.slice(0, 2).join("; ")}</small></span>
            <span className="pts">{(proj(cap.id) * 2).toFixed(1)}</span>
          </button>
        )}
        {safe && (
          <button className="list-row" onClick={() => openPlayer(safe.id)}>
            <span className="tag">Saugiau</span>
            <span className="grow">{shortName(safe.name)} <small className="muted">{safe.team} · stabilesnis (±{safe.std.toFixed(0)})</small></span>
            <span className="pts">{(proj(safe.id) * 2).toFixed(1)}</span>
          </button>
        )}
      </Card>
    </>
  );
}

function IdealTeam({ data, openPlayer, collapsed = false }: { data: AppData; openPlayer: (id: string) => void; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed);
  const [which, setWhich] = useState<"round" | "h">("round");
  const user = useUser();
  const sol = which === "h" && data.optimizer?.ideal_h?.players ? data.optimizer.ideal_h : data.optimizer?.ideal;
  if (!sol) return null;
  const lineup: Lineup = {
    starters: sol.players.filter((p) => p.role === "starter" || p.role === "captain").map((p) => p.id),
    slots: Object.fromEntries(sol.players.map((p) => [p.id, p.slot])),
    sixth: sol.players.find((p) => p.role === "sixth")?.id ?? null,
    captain: sol.captain, safeCaptain: null,
    bench: sol.players.filter((p) => p.role === "bench").map((p) => p.id),
    coach: sol.coach, formation: sol.formation as Lineup["formation"], points: sol.points,
  };
  const r = data.optimizer?.round;
  const proj = (id: string) => { const p = data.byId.get(id); return p && r ? projFor(p, r, user, data) : 0; };
  return (
    <Card title="Ideali komanda (100 kr.)" right={<button className="btn small" onClick={() => setOpen(!open)}>{open ? "Slėpti" : "Rodyti"}</button>}>
      {open && (
        <>
          {data.optimizer?.ideal_h?.players && (
            <Segmented value={which} onChange={setWhich} options={[{ v: "round", label: "Šis turas" },
              { v: "h", label: `${data.optimizer.ideal_h.rounds?.length ?? 3} turai` }]} />
          )}
          <div className="muted small">Kaina {sol.cost.toFixed(1)} · {which === "h" && data.optimizer?.ideal_h
            ? `svertiniai ${sol.points.toFixed(1)} tšk. per ${data.optimizer.ideal_h.rounds?.join(", ")} turus`
            : `tikėtina ${sol.points.toFixed(1)} tšk.`} (apskaičiuota serveryje, be jūsų rankinių pataisymų)</div>
          <Court lineup={lineup} data={data} proj={proj} onPick={openPlayer} />
          {[lineup.sixth, lineup.coach, ...lineup.bench].filter(Boolean).map((id) => {
            const p = data.byId.get(id!)!;
            return (
              <button className="list-row" key={id} onClick={() => openPlayer(p.id)}>
                <span className="tag">{id === lineup.sixth ? "6-asis" : id === lineup.coach ? "Treneris" : "Suolas"}</span>
                <span className="grow">{shortName(p.name)} <small className="muted">{p.team} · {p.price?.toFixed(1)}</small></span>
                <span className="pts">{proj(p.id).toFixed(1)}</span>
              </button>
            );
          })}
          <button className="btn wide" onClick={() => {
            if (confirm("Pakeisti mano komandą idealia komanda?")) {
              actions.setSquad([...sol.players.map((p) => p.id), sol.coach]);
              actions.setBank(Math.round((data.rules.budget - sol.cost) * 10) / 10);
            }
          }}>Kopijuoti į mano komandą</button>
        </>
      )}
    </Card>
  );
}

function ModelAccuracy({ data }: { data: AppData }) {
  const b = data.backtest?.season;
  if (!b) return null;
  return (
    <div className="muted small center">
      Modelio tikslumas šį sezoną: vid. paklaida {b.model.mae} tšk. (paprastas vidurkis – {b.baseline_season_avg.mae}),
      koreliacija {b.model.corr}. Žr. „Tvarkaraštis“ → Modelis.
    </div>
  );
}
