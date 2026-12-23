import { useState } from "react";
import type { AdvTeam, AdvTeamLine, Advanced } from "../../types";
import { Segmented } from "../ui";
import { SortTable, f1, type Col } from "./SortTable";

type Mode = "off" | "def";
type Loc = "all" | "home" | "away" | "last5";
interface Row { code: string; t: AdvTeam; l: AdvTeamLine }

const c = (key: keyof AdvTeamLine, label: string, title: string, low = false): Col<Row> => ({
  key, label, title, low, get: (r) => r.l[key] as number | null, fmt: f1, rank: (r) => r.l.rank?.[key],
});

const OFF: Col<Row>[] = [
  { key: "gp", label: "R", title: "Rungtynės", get: (r) => r.l.gp },
  { key: "w", label: "W", title: "Pergalės", get: (r) => r.l.w },
  c("ortg", "ORtg", "Puolimo reitingas: taškai per 100 valdymų"),
  c("net", "NET", "ORtg − DRtg"),
  c("pts", "PTS", "Taškai per rungtynes"),
  { ...c("poss", "POSS", "Valdymai per rungtynes (tempas)"), rank: undefined },
  c("ts_pct", "TS%", "Tikrasis taiklumas: PTS / (2·(FGA + 0.44·FTA))"),
  c("efg_pct", "eFG%", "Efektyvus taiklumas (tritaškis ×1.5)"),
  c("fg3_pct", "3P%", "Tritaškių taiklumas"),
  c("fg2_pct", "2P%", "Dvitaškių taiklumas"),
  c("ft_pct", "FT%", "Baudų taiklumas"),
  c("fga3", "3PA", "Tritaškių bandymai"),
  c("fg3_rate", "3PAr", "Tritaškių dalis visų metimų"),
  c("fta", "FTA", "Baudų metimai"),
  c("ast_pct", "AST%", "Rezultatyvūs perdavimai per 100 valdymų"),
  c("tov_pct", "TOV%", "Klaidos per 100 „panaudotų“ valdymų", true),
  c("orb_pct", "ORB%", "Atkovota puolime iš galimų"),
];
const DEF: Col<Row>[] = [
  { key: "gp", label: "R", title: "Rungtynės", get: (r) => r.l.gp },
  c("drtg", "DRtg", "Gynybos reitingas: praleista per 100 valdymų", true),
  c("opp_pts", "Prl. PTS", "Praleista taškų", true),
  c("opp_ts_pct", "Varž. TS%", "Varžovų tikrasis taiklumas", true),
  c("opp_fg3_pct", "Varž. 3P%", "Varžovų tritaškių taiklumas", true),
  c("opp_fg2_pct", "Varž. 2P%", "Varžovų dvitaškių taiklumas", true),
  c("opp_tov_pct", "Varž. TOV%", "Priverstos varžovų klaidos"),
  c("opp_ast_pct", "Varž. AST%", "Varžovų perdavimai per 100 valdymų", true),
  c("opp_fta", "Varž. FTA", "Varžovų baudų metimai", true),
  c("drb_pct", "DRB%", "Atkovota gynyboje iš galimų"),
  c("stl", "STL", "Perimti kamuoliai"),
  c("blk", "BLK", "Blokai"),
  c("pf", "PF", "Pražangos", true),
];

export function TeamsView({ adv }: { adv: Advanced }) {
  const [mode, setMode] = useState<Mode>("off");
  const [loc, setLoc] = useState<Loc>("all");
  const rows: Row[] = Object.entries(adv.teams).map(([code, t]) => ({ code, t, l: (t[loc] ?? t.all) as AdvTeamLine }))
    .filter((r) => r.l && r.l.gp > 0);
  return (
    <>
      <div className="row wrap gap8">
        <Segmented value={mode} onChange={setMode} options={[{ v: "off", label: "Puolimas" }, { v: "def", label: "Gynyba" }]} />
        <Segmented value={loc} onChange={setLoc} options={[{ v: "all", label: "Visos" }, { v: "home", label: "Namie" },
          { v: "away", label: "Svečiuose" }, { v: "last5", label: "Pask. 5" }]} />
      </div>
      <div className="muted small">Paspauskite stulpelį – rūšiuos. Mažas skaičius šalia – vieta lygoje{loc === "last5" ? " (tik visam sezonui)" : ""}.</div>
      <SortTable rows={rows} cols={mode === "off" ? OFF : DEF} initial={mode === "off" ? "ortg" : "drtg"}
        rowKey={(r) => r.code} first={{ label: "Komanda", render: (r) => <b>{r.code}</b> }} key={mode + loc} />
    </>
  );
}
