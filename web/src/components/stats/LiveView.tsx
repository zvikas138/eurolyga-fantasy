import { useEffect, useMemo, useState } from "react";
import type { AppData } from "../../data";
import { FORM_ICON, gameVerdict } from "../../lib/advanced";
import { fmtDateTime, shortName } from "../../lib/fmt";
import { POLL_MS, useLive, type LiveHeader, type LivePlayer } from "../../lib/live";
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
            {isOpen && <GameBox players={boxes[g.code]} head={h} home={g.home} away={g.away} byId={byId}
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

function GameBox({ players, head, home, away, byId, mine, openPlayer }: {
  players?: LivePlayer[]; head?: LiveHeader; home: string; away: string; byId: Map<string, AdvPlayer>;
  mine: Set<string>; openPlayer: (id: string) => void;
}) {
  if (!players) return <div className="muted small pad">Kraunama…</div>;
  if (!players.length) return <div className="muted small pad">Statistikos dar nėra – rungtynės neprasidėjo.</div>;
  return (
    <div className="pad">
      {head && head.quarters.length > 0 && (
        <div className="muted small">Kėliniai: {head.quarters.map((q) => `${q[0]}:${q[1]}`).join(", ")}</div>
      )}
      {[home, away].map((t) => {
        const ps = players.filter((p) => p.team === t && p.min > 0).sort((a, b) => b.pir - a.pir);
        return (
          <div key={t}>
            <h3>{t}</h3>
            <div className="adv-wrap">
              <table className="adv live-box">
                <thead><tr><th className="stick">Žaidėjas</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>2P</th><th>3P</th><th>FT</th><th>PIR</th><th title="PIR prieš sezono vidurkį (pagal minutes)">Vid.</th></tr></thead>
                <tbody>
                  {ps.map((p) => {
                    const a = byId.get(p.id);
                    const v = gameVerdict(p.pir, p.min, a?.pir, a?.min);
                    return (
                      <tr key={p.id} className={`${mine.has(p.id) ? "mine" : ""} ${v}`} onClick={() => openPlayer(p.id)}>
                        <td className="stick">{p.playing && head?.live ? "● " : ""}{shortName(p.name)} {FORM_ICON[v]}</td>
                        <td>{p.min.toFixed(0)}</td><td>{p.pts}</td><td>{p.reb}</td><td>{p.ast}</td>
                        <td>{p.fgm2}/{p.fga2}</td><td>{p.fgm3}/{p.fga3}</td><td>{p.ftm}/{p.fta}</td>
                        <td><b>{p.pir}</b></td><td className="muted">{a?.pir != null ? a.pir.toFixed(1) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      <div className="muted small">🔥 – žaidžia gerokai geriau nei įprastai (PIR ≥ 6 virš vidurkio, perskaičiuoto pagal minutes), 🧊 – gerokai prasčiau.
        ● – šiuo metu aikštėje. Jūsų žaidėjai paryškinti.</div>
    </div>
  );
}
