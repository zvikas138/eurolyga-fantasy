import { useEffect, useRef, useState } from "react";

/** Eurolygos oficialus „live“ API (leidžia užklausas iš naršyklės). Užklausos – tik kol ekranas atidarytas ir matomas. */
const LIVE = "https://live.euroleague.net/api";
export const POLL_MS = 30_000;

export interface LiveHeader {
  live: boolean; final: boolean; started: boolean;
  home: number; away: number; quarter: string; clock: string; gameTime: string;
  quarters: [number, number][];
  elapsed: number; // sužaistos minutės (iš GameTime)
}

export interface LivePlayer {
  id: string; name: string; team: string; no: string; starter: boolean; playing: boolean; min: number;
  pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; pir: number;
  fgm2: number; fga2: number; fgm3: number; fga3: number; ftm: number; fta: number; pf: number; pm: number;
  oreb: number; dreb: number; blka: number; fd: number;
}
export interface LiveBox { players: LivePlayer[]; totals: Record<string, LivePlayer> }

const n = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").trim()) || 0);
const mins = (v: unknown) => {
  const s = String(v ?? "");
  if (!s.includes(":")) return 0;
  const [m, sec] = s.split(":").map((x) => parseInt(x, 10) || 0);
  return Math.round((m + sec / 60) * 10) / 10;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseHeader(h: any): LiveHeader | null {
  if (!h || typeof h !== "object" || h.ScoreA === undefined) return null;
  const home = n(h.ScoreA), away = n(h.ScoreB);
  const live = !!h.Live;
  const gameTime = String(h.GameTime ?? "").trim();
  const started = live || home + away > 0;
  const quarters: [number, number][] = [];
  let prevA = 0, prevB = 0;
  for (let q = 1; q <= 8; q++) {
    const a = h[`ScoreQuarter${q}A`], b = h[`ScoreQuarter${q}B`];
    if (a == null || b == null || (n(a) === 0 && n(b) === 0 && q > 4)) break;
    // dar nežaistas kėlinys (šaltinyje 0) – sustojame
    if (n(a) < prevA || n(b) < prevB) break;
    // šaltinyje kėliniai kaupiami (26, 50, 71, …) – paverčiame kiekvieno kėlinio taškais
    quarters.push([n(a) - prevA, n(b) - prevB]);
    prevA = n(a); prevB = n(b);
  }
  const [gm, gs] = gameTime.includes(":") ? gameTime.split(":").map((x) => parseInt(x, 10) || 0) : [0, 0];
  return { live, final: started && !live, started, home, away, quarter: String(h.Quarter ?? "").trim(),
           clock: String(h.RemainingPartialTime ?? "").trim(), gameTime, quarters: quarters.filter((q) => q[0] || q[1]),
           elapsed: gm + gs / 60 };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function row(p: any, id: string, name: string, team: string): LivePlayer {
  return {
    id, name, team, no: String(p.Dorsal ?? ""), starter: !!p.IsStarter, playing: !!p.IsPlaying, min: mins(p.Minutes),
    pts: n(p.Points), reb: n(p.TotalRebounds), ast: n(p.Assistances), stl: n(p.Steals), blk: n(p.BlocksFavour),
    tov: n(p.Turnovers), pir: n(p.Valuation), fgm2: n(p.FieldGoalsMade2), fga2: n(p.FieldGoalsAttempted2),
    fgm3: n(p.FieldGoalsMade3), fga3: n(p.FieldGoalsAttempted3), ftm: n(p.FreeThrowsMade),
    fta: n(p.FreeThrowsAttempted), pf: n(p.FoulsCommited), pm: n(p.Plusminus),
    oreb: n(p.OffensiveRebounds), dreb: n(p.DefensiveRebounds), blka: n(p.BlocksAgainst), fd: n(p.FoulsReceived),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseBoxFull(b: any): LiveBox {
  const players: LivePlayer[] = [];
  const totals: Record<string, LivePlayer> = {};
  for (const t of b?.Stats ?? []) {
    const ps = t.PlayersStats ?? [];
    const team = String(ps[0]?.Team ?? "").trim();
    for (const p of ps) players.push(row(p, String(p.Player_ID ?? "").trim().replace(/^P/, ""), p.Player, String(p.Team ?? "").trim()));
    if (team && t.totr) totals[team] = row(t.totr, "", "Iš viso", team);
  }
  return { players, totals };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseBox(b: any): LivePlayer[] {
  return parseBoxFull(b).players;
}

async function getJson(path: string, params: Record<string, string | number>) {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const r = await fetch(`${LIVE}/${path}?${q}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const txt = await r.text();
  return txt ? JSON.parse(txt) : null;
}

export const fetchHeader = async (season: string, code: number) => parseHeader(await getJson("Header", { gamecode: code, seasoncode: season }));
/** Rezultato eiga iš rungtynių eigos: (sužaistos minutės, šeimininkų, svečių taškai). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function pbpTrail(pbp: any): { t: number; h: number; a: number }[] {
  const out = [{ t: 0, h: 0, a: 0 }];
  const qs = ["FirstQuarter", "SecondQuarter", "ThirdQuarter", "ForthQuarter", "ExtraTime"];
  let ot = 0;
  qs.forEach((q, qi) => {
    for (const e of pbp?.[q] ?? []) {
      const pa = e.POINTS_A, pb = e.POINTS_B;
      const mt = String(e.MARKERTIME ?? "").trim();
      if (qi === 4 && String(e.PLAYTYPE ?? "").trim() === "BP") ot++;
      if (pa == null || pb == null || !mt.includes(":")) continue;
      const [m, sec] = mt.split(":").map((x) => parseInt(x, 10) || 0);
      const len = qi < 4 ? 10 : 5;
      const start = qi < 4 ? qi * 10 : 40 + 5 * Math.max(0, ot - 1);
      out.push({ t: start + (len - (m + sec / 60)), h: Number(pa), a: Number(pb) });
    }
  });
  return out;
}
export const fetchTrail = async (season: string, code: number) => pbpTrail(await getJson("PlayByPlay", { gamecode: code, seasoncode: season }));

export const fetchBox = async (season: string, code: number) => parseBoxFull(await getJson("Boxscore", { gamecode: code, seasoncode: season }));

/** Kurias rungtynes verta tikrinti: prasidėjusios (pagal laiką) ir dar nebaigtos. */
export function shouldPoll(utc: string, final: boolean, now: number): boolean {
  const t = new Date(utc).getTime();
  return !final && t - 10 * 60_000 <= now && now <= t + 4 * 3600_000;
}

function useVisible(): boolean {
  const [v, setV] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const f = () => setV(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  return v;
}

/** Gyvi rezultatai: kas 30 s atnaujina vykstančių rungtynių rezultatą (ir išskleistų – žaidėjų statistiką). */
export function useLive(season: string, games: { code: number; utc: string; played: boolean }[], open: number | null) {
  const [heads, setHeads] = useState<Record<number, LiveHeader>>({});
  const [boxes, setBoxes] = useState<Record<number, LiveBox>>({});
  const [last, setLast] = useState<number | null>(null);
  const [trail, setTrail] = useState<Record<number, { t: number; h: number; a: number }[]>>({});
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const visible = useVisible();
  const headsRef = useRef(heads);
  headsRef.current = heads;
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;
  const key = games.map((g) => g.code).join(",");

  useEffect(() => {
    if (!visible) return;
    let stop = false;
    const run = async () => {
      const now = Date.now();
      const hs = headsRef.current;
      const todo = games.filter((g) => !g.played && shouldPoll(g.utc, !!hs[g.code]?.final, now) || (g.code === open && !hs[g.code]));
      if (!todo.length && open == null) return;
      try {
        const res = await Promise.all(todo.map(async (g) => [g.code, await fetchHeader(season, g.code)] as const));
        if (stop) return;
        setHeads((h) => {
          const nh = { ...h };
          for (const [c, v] of res) if (v) nh[c] = v;
          return nh;
        });

        if (open != null) {
          const g = games.find((x) => x.code === open);
          const done = g?.played || hs[open]?.final;
          if (!done || !boxesRef.current[open]) {
            const [b, tr] = await Promise.all([fetchBox(season, open), fetchTrail(season, open).catch(() => null)]);
            if (!stop) {
              setBoxes((x) => ({ ...x, [open]: b }));
              if (tr) setTrail((x) => ({ ...x, [open]: tr }));
            }
          }
        }
        setLast(Date.now()); setErr(null);
      } catch (e) {
        if (!stop) setErr(String(e instanceof Error ? e.message : e));
      }
    };
    run();
    const id = setInterval(() => { setTick((t) => t + 1); run(); }, POLL_MS);
    return () => { stop = true; clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season, key, open, visible]);
  return { heads, boxes, last, err, tick, visible, trail };
}

/** Normaliojo skirstinio pasiskirstymo funkcija. */
function phi(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Likęs laikas minutėmis (40 min + pratęsimai po 5). */
export function minutesLeft(elapsed: number, tied: boolean): number {
  if (elapsed < 40) return 40 - elapsed;
  const ot = Math.ceil((elapsed - 40) / 5 - 1e-9);
  const end = 40 + 5 * Math.max(ot, 0);
  const left = end - elapsed;
  return left > 1e-6 ? left : tied ? 5 : 0;
}

/**
 * Gyva šeimininkų pergalės tikimybė. Galutinis skirtumas ~ N(dabartinis skirtumas + prognozuotas skirtumas · likusi dalis,
 * σ · √likusi dalis), σ = 12.5 tšk. (kaip prieš rungtynes skaičiuojančiame modelyje).
 */
export function liveWinProb(home: number, away: number, elapsed: number, preMargin: number, sd = 12.5): number {
  const diff = home - away;
  const left = minutesLeft(elapsed, diff === 0);
  if (left <= 0) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
  const frac = Math.min(1, left / 40);
  const mu = diff + preMargin * frac;
  const sigma = sd * Math.sqrt(frac);
  return Math.min(0.999, Math.max(0.001, phi(mu / sigma)));
}
