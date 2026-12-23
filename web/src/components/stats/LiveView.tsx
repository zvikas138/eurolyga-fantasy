import { useEffect, useMemo, useState } from "react";
import type { AppData } from "../../data";
import { FORM_ICON, gameVerdict } from "../../lib/advanced";
import { fmtDateTime, shortName } from "../../lib/fmt";
import { POLL_MS, useLive, type LiveBox, type LiveHeader, type LivePlayer } from "../../lib/live";
import { useUser } from "../../store";
import type { AdvPlayer, Advanced, Round } from "../../types";

function defaultRound(rounds: Round[], live: number | null, now: number): number {
  const near = rounds.find((r) => r.games.some((g) => Math.abs(new Date(g.utc).getTime() - now) < 14 * 3600_000));
  if (near) return near.round;
  if (live) return live;
  const played = rounds.filter((r) => r.games.some((g) => g.played));
  return (played[played.length - 1] ?? rounds[0]).round;
}

export function LiveView({ data, adv, openPlayer }: { data: AppData; adv: Advanced | null; openPlayer: (id: string) => void }) {
  const rounds = data.schedule.rounds;
  const user = useUser();
  const mine = useMemo(() => new Set(user.squad), [user.squad]);
  const [rnd, setRnd] = useState(() => defaultRound(rounds, data.schedule.live_round, Date.now()));
  const [open, setOpen] = useState<number | null>(null);
  const [, force] = useState(0);
  useEffect(() => { const id = setInterval(() => force((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  const round = rounds.find((r) => r.round === rnd) ?? rounds[0];
  const games = useMemo(() => [...round.games].sort((a, b) => a.utc.localeCompare(b.utc)), [round]);
  const { heads, boxes, last, err, visible } = useLive(data.schedule.season, games, open);
  const byId = useMemo(() => new Map((adv?.players ?? []).map((p) => [p.id, p])), [adv]);
  const idx = rounds.findIndex((r) => r.round === rnd);
  const anyLive = games.some((g) => heads[g.code]?.live);
  const secs = last ? Math.round((Date.now() - last) / 1000) : null;

  return (
    <>
      <div className="row between">
        <button className="btn small" disabled={idx <= 0} onClick={() => { setRnd(rounds[idx - 1].round); setOpen(null); }}>‹</button>
        <b>{rnd} turas</b>
        <button className="btn small" disabled={idx >= rounds.length - 1} onClick={() => { setRnd(rounds[idx + 1].round); setOpen(null); }}>›</button>
      </div>
      <div className="muted small live-status">
        {anyLive && <span className="live-dot" />} {anyLive ? "Vyksta rungtynės – " : ""}rezultatai atnaujinami kas {POLL_MS / 1000} s
        {secs != null && <> · prieš {secs} s</>}{!visible && " · sustabdyta (programėlė fone)"}{err && <span className="bad"> · klaida: {err}</span>}
      </div>
      {games.map((g) => {
        const h = heads[g.code];
        const final = g.played || h?.final;
        const hs = h?.started ? h.home : g.home_score;
        const as = h?.started ? h.away : g.away_score;
        const isOpen = open === g.code;
        return (
          <div key={g.code} className={`live-game ${h?.live ? "is-live" : ""}`}>
            <button className="live-head" onClick={() => setOpen(isOpen ? null : g.code)}>
              <span className="lt">
                <span className={hs != null && as != null && final && hs > as ? "win" : ""}>{g.home}</span>
                <span className="muted"> – </span>
                <span className={hs != null && as != null && final && as > hs ? "win" : ""}>{g.away}</span>
              </span>
              <span className="ls">{hs != null && (h?.started || g.played) ? `${hs} : ${as}` : ""}</span>
              <span className="lstate small">{status(h, g.played, g.utc, g.pred?.p_home)}</span>
              <span className="muted">{isOpen ? "▴" : "▾"}</span>
            </button>
            {isOpen && <GameBox box={boxes[g.code]} head={h} home={g.home} away={g.away} byId={byId}
              mine={mine} openPlayer={(id) => data.byId.has(id) && openPlayer(id)} />}
          </div>
        );
      })}
    </>
  );
}

function status(h: LiveHeader | undefined, played: boolean, utc: string, pHome?: number): string {
  if (h?.live) return h.quarter ? `${h.quarter}${/^\d+$/.test(h.quarter) ? " k." : ""} · ${h.clock}` : "Vyksta";
  if (played || h?.final) return "Baigta";
  const fav = pHome != null ? ` · ${Math.round(Math.max(pHome, 1 - pHome) * 100)}% ${pHome >= 0.5 ? "šeim." : "svečiai"}` : "";
  return `${fmtDateTime(utc)}${fav}`;
}

const pct = (m: number, a: number) => (a ? `${Math.round((100 * m) / a)}%` : "");
const shot = (m: number, a: number) => <>{m}/{a}<small className="muted"> {pct(m, a)}</small></>;

function Line({ p, v, cls, onClick, live, avg }: { p: LivePlayer; v?: string; cls?: string; onClick?: () => void; live?: boolean;
  avg?: number | null }) {
  const fgm = p.fgm2 + p.fgm3, fga = p.fga2 + p.fga3;
  return (
    <tr className={cls} onClick={onClick}>
      <td className="stick">{p.no && <small className="muted">{p.no} </small>}{live && p.playing ? "● " : ""}{p.id ? shortName(p.name) : <b>{p.name}</b>}
        {p.starter && p.id ? <small className="muted">*</small> : null} {v}</td>
      <td>{p.min ? `${Math.floor(p.min)}:${String(Math.round((p.min % 1) * 60)).padStart(2, "0")}` : p.id ? "DNP" : ""}</td>
      <td><b>{p.pts}</b></td>
      <td>{shot(fgm, fga)}</td><td>{shot(p.fgm2, p.fga2)}</td><td>{shot(p.fgm3, p.fga3)}</td><td>{shot(p.ftm, p.fta)}</td>
      <td>{p.oreb}</td><td>{p.dreb}</td><td>{p.reb}</td><td>{p.ast}</td><td>{p.stl}</td><td>{p.tov}</td>
      <td>{p.blk}</td><td>{p.blka}</td><td>{p.pf}</td><td>{p.fd}</td>
      <td className={p.pm > 0 ? "good" : p.pm < 0 ? "bad" : ""}>{p.id ? (p.pm > 0 ? `+${p.pm}` : p.pm) : ""}</td>
      <td><b>{p.pir}</b></td>
      <td className="muted">{avg != null ? avg.toFixed(1) : ""}</td>
    </tr>
  );
}

function GameBox({ box, head, home, away, byId, mine, openPlayer }: {
  box?: LiveBox; head?: LiveHeader; home: string; away: string; byId: Map<string, AdvPlayer>;
  mine: Set<string>; openPlayer: (id: string) => void;
}) {
  if (!box) return <div className="muted small pad">Kraunama…</div>;
  if (!box.players.length) return <div className="muted small pad">Statistikos dar nėra – rungtynės neprasidėjo.</div>;
  const live = !!head?.live;
  return (
    <div className="pad">
      {head && head.quarters.length > 0 && (
        <table className="tbl small-tbl q-tbl">
          <thead><tr><th></th>{head.quarters.map((_, i) => <th key={i}>{i < 4 ? `${i + 1} k.` : `PRL${i - 3}`}</th>)}<th>Iš viso</th></tr></thead>
          <tbody>
            <tr><td><b>{home}</b></td>{head.quarters.map((q, i) => <td key={i}>{q[0]}</td>)}<td><b>{head.home}</b></td></tr>
            <tr><td><b>{away}</b></td>{head.quarters.map((q, i) => <td key={i}>{q[1]}</td>)}<td><b>{head.away}</b></td></tr>
          </tbody>
        </table>
      )}
      {[home, away].map((t) => {
        const ps = box.players.filter((p) => p.team === t)
          .sort((a, b) => Number(b.min > 0) - Number(a.min > 0) || Number(b.starter) - Number(a.starter) || b.pir - a.pir);
        const tot = box.totals[t];
        return (
          <div key={t}>
            <h3>{t}</h3>
            <div className="adv-wrap">
              <table className="adv live-box">
                <thead><tr>
                  <th className="stick">Žaidėjas</th><th>MIN</th><th>PTS</th><th title="Visi metimai iš žaidimo">FG</th><th>2P</th><th>3P</th>
                  <th>FT</th><th title="Atkovoti puolime">OR</th><th title="Atkovoti gynyboje">DR</th><th title="Visi atkovoti">REB</th>
                  <th>AST</th><th>STL</th><th>TOV</th><th title="Blokuoti metimai">BLK</th><th title="Gauti blokai">BLKA</th>
                  <th title="Pražangos">PF</th><th title="Išprovokuotos pražangos">FD</th><th>+/-</th><th>PIR</th>
                  <th title="Sezono PIR vidurkis">Vid.</th>
                </tr></thead>
                <tbody>
                  {ps.map((p) => {
                    const a = byId.get(p.id);
                    const v = p.min > 0 ? gameVerdict(p.pir, p.min, a?.pir, a?.min) : "steady";
                    return <Line key={p.id} p={p} v={FORM_ICON[v]} live={live} avg={a?.pir}
                      cls={`${mine.has(p.id) ? "mine" : ""} ${v} ${p.min > 0 ? "" : "dnp"}`} onClick={() => openPlayer(p.id)} />;
                  })}
                  {tot && <Line p={tot} cls="tot" />}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      <div className="muted small">* – pradėjo rungtynes, ● – šiuo metu aikštėje, DNP – nežaidė. 🔥 – žaidžia gerokai geriau nei įprastai
        (PIR ≥ 6 virš sezono vidurkio, perskaičiuoto pagal minutes), 🧊 – gerokai prasčiau. Jūsų žaidėjai paryškinti.</div>
    </div>
  );
}
