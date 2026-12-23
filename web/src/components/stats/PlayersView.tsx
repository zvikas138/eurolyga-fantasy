import { useMemo, useState } from "react";
import type { AppData } from "../../data";
import { shortName } from "../../lib/fmt";
import { FORM_ICON, FORM_LT } from "../../lib/advanced";
import { useUser } from "../../store";
import type { AdvPlayer, Advanced, OnOff } from "../../types";
import { Segmented } from "../ui";
import { SortTable, f1, f2, type Col } from "./SortTable";

type Mode = "off" | "def" | "onoff" | "form";
const c = (key: keyof AdvPlayer, label: string, title: string, low = false, fmt = f1): Col<AdvPlayer> => ({
  key, label, title, low, fmt, get: (r) => r[key] as number | null,
});
const GM = c("gp", "R", "Sužaistos rungtynės", false, (v) => String(v));
const MIN = c("min", "MIN", "Minutės per rungtynes");
const OFF: Col<AdvPlayer>[] = [GM, MIN, c("pts", "PTS", "Taškai"), c("pir", "PIR", "Naudingumas"),
  c("ts_pct", "TS%", "Tikrasis taiklumas"), c("efg_pct", "eFG%", "Efektyvus taiklumas"), c("fg3_pct", "3P%", "Tritaškiai"),
  c("fg2_pct", "2P%", "Dvitaškiai"), c("ft_pct", "FT%", "Baudos"), c("fga3", "3PA", "Tritaškių bandymai"),
  c("fg3_rate", "3PAr", "Tritaškių dalis metimų"), c("fta", "FTA", "Baudų metimai"),
  c("usg_pct", "USG%", "Kiek komandos valdymų „panaudoja“ būdamas aikštėje"),
  c("ast", "AST", "Rez. perdavimai"), c("ast_pct", "AST%", "Rez. perdavimų dalis"), c("tov", "TOV", "Klaidos", true),
  c("tov_pct", "TOV%", "Klaidos per 100 panaudotų valdymų", true), c("ast_tov", "AST/TO", "Perdavimai / klaidos", false, f2),
  c("oreb", "OREB", "Atkovoti puolime"), c("orb_pct", "ORB%", "Atkovota puolime iš galimų"), c("fd", "FD", "Išprovokuotos pražangos")];
const DEF: Col<AdvPlayer>[] = [GM, MIN, c("dreb", "DREB", "Atkovoti gynyboje"), c("drb_pct", "DRB%", "Atkovota gynyboje iš galimų"),
  c("reb", "REB", "Visi atkovoti"), c("stl", "STL", "Perimti"), c("stl_pct", "STL%", "Perimti per 100 varžovų valdymų"),
  c("blk", "BLK", "Blokai"), c("blk_pct", "BLK%", "Blokai per 100 varžovų valdymų"), c("pf", "PF", "Pražangos", true),
  c("pm", "+/-", "Rezultato pokytis jam esant aikštėje")];

const mmss = (m: number) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, "0")}`;
const sg = (v: number, d = 1) => `${v > 0 ? "+" : ""}${v.toFixed(d)}`;
const oc = (key: keyof OnOff, label: string, title: string, opt: { low?: boolean; diff?: boolean; fmt?: (v: number) => string; good?: "pos" | "neg" } = {}): Col<AdvPlayer> => ({
  key: `on_${key}`, label, title, low: opt.low, get: (r) => (r.onoff?.[key] as number | null | undefined) ?? null,
  fmt: opt.fmt ?? f1,
  render: opt.good ? (r) => {
    const v = r.onoff?.[key] as number | null | undefined;
    if (v == null) return <span className="muted">—</span>;
    const good = opt.good === "pos" ? v > 0 : v < 0;
    return <span className={Math.abs(v) < 0.05 ? "" : good ? "good" : "bad"}>{(opt.fmt ?? ((x: number) => sg(x)))(v)}</span>;
  } : undefined,
});
const POS: Col<AdvPlayer> = { key: "fpos", label: "Poz", title: "Pozicija (fantasy)", get: (r) => (r.fpos ?? []).join(", ") || null };
const ONOFF: Col<AdvPlayer>[] = [POS, GM, { key: "on_min", label: "MIN", title: "Minutės per rungtynes", get: (r) => r.onoff?.min ?? null, fmt: mmss },
  oc("ortg", "ORTG", "Komandos puolimo reitingas, kai žaidėjas aikštėje (taškai / 100 valdymų)"),
  oc("ortg_diff", "ORTG (DIFF)", "ORTG aikštėje − ORTG, kai ant suolo", { good: "pos" }),
  oc("drtg", "DRTG", "Komandos gynybos reitingas, kai žaidėjas aikštėje (praleista / 100 valdymų)", { low: true }),
  oc("drtg_diff", "DRTG (DIFF)", "DRTG aikštėje − DRTG, kai ant suolo (minusas – gerai)", { low: true, good: "neg" }),
  oc("nrtg", "NRTG", "ORTG − DRTG, kai žaidėjas aikštėje", { good: "pos", fmt: (v) => v.toFixed(1) }),
  oc("nrtg_diff", "NRTG (DIFF)", "NRTG aikštėje − NRTG, kai ant suolo", { good: "pos" }),
  oc("poss", "POSS", "Komandos valdymai, kai žaidėjas aikštėje (sezono suma)", { fmt: (v) => String(v) }),
  oc("poss_pct", "POSS%", "Kiek komandos valdymų žaidėjas sužaidė", { fmt: (v) => `${v.toFixed(0)}%` }),
  oc("pts", "PTS", "Komandos taškai, kai žaidėjas aikštėje (suma)", { fmt: (v) => String(v) }),
  oc("pts_a", "PTSA", "Praleisti taškai, kai žaidėjas aikštėje (suma)", { low: true, fmt: (v) => String(v) }),
  oc("pm", "+/-", "PTS − PTSA", { good: "pos", fmt: (v) => sg(v, 0) }),
  oc("reb_pct", "REB%", "Komandos atkovotų dalis, kai žaidėjas aikštėje", { fmt: (v) => `${v.toFixed(1)}%` }),
  oc("reb_diff", "REB% (DIFF)", "REB% aikštėje − kai ant suolo", { good: "pos", fmt: (v) => `${sg(v)}%` })];

export function PlayersView({ adv, data, openPlayer }: { adv: Advanced; data: AppData; openPlayer: (id: string) => void }) {
  const user = useUser();
  const mine = new Set(user.squad);
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem("elf-adv-pmode") as Mode) || "off");
  const [team, setTeam] = useState<string>(() => localStorage.getItem("elf-adv-team") || "");
  const [minGp, setMinGp] = useState(3);
  const [q, setQ] = useState("");
  const [form, setForm] = useState<"" | "hot" | "cold">("");
  const pick = (m: Mode) => { setMode(m); localStorage.setItem("elf-adv-pmode", m); };
  const pickTeam = (t: string) => { setTeam(t); localStorage.setItem("elf-adv-team", t); };
  const teams = Object.keys(adv.teams).sort();
  const rows = useMemo(() => adv.players.filter((p) =>
    (!team || (team === "MINE" ? mine.has(p.id) : p.team === team)) && p.gp >= minGp
    && (!q || p.name.toLowerCase().includes(q.toLowerCase()))
    && (!form || p.form?.state === form)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [adv, team, minGp, q, form, user.squad]);

  const FORM: Col<AdvPlayer>[] = [GM, MIN,
    { key: "form", label: "Forma", title: "Paskutinių 3 rungtynių PIR prieš ankstesnį vidurkį (standartinėmis paklaidomis)",
      get: (r) => r.form?.z ?? null, render: (r) => r.form ? <span className={r.form.state === "hot" ? "good" : r.form.state === "cold" ? "bad" : "muted"}>
        {FORM_ICON[r.form.state]} {r.form.z > 0 ? "+" : ""}{r.form.z.toFixed(1)}</span> : <span className="muted">—</span> },
    { key: "last", label: "Pask. 3", title: "Paskutinių 3 rungtynių PIR vidurkis", get: (r) => r.form?.last ?? null, fmt: f1 },
    { key: "season", label: "Anksčiau", title: "Ankstesnių rungtynių PIR vidurkis", get: (r) => r.form?.season ?? null, fmt: f1 },
    { key: "lp", label: "PIR (3)", title: "Paskutinių 3 rungtynių PIR", get: (r) => r.form?.last_pirs.join(" ") ?? null },
    { key: "mind", label: "Δ MIN", title: "Minučių pokytis paskutinėse 3", get: (r) => r.form?.min_delta ?? null, fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}` },
    c("pir", "PIR", "Sezono PIR vidurkis"), c("pir_per40", "PIR/40", "PIR per 40 min"),
    { key: "price", label: "Kaina", title: "Fantasy kaina", get: (r) => r.price ?? null, fmt: f1 }];

  const hot = adv.players.filter((p) => p.form?.state === "hot" && (!team || p.team === team || (team === "MINE" && mine.has(p.id)))).length;
  const cold = adv.players.filter((p) => p.form?.state === "cold" && (!team || p.team === team || (team === "MINE" && mine.has(p.id)))).length;

  return (
    <>
      <Segmented value={mode} onChange={pick} options={[{ v: "off", label: "Puolimas" }, { v: "def", label: "Gynyba" }, { v: "onoff", label: "On/Off" }, { v: "form", label: "Forma 🔥🧊" }]} />
      <div className="row wrap gap8 adv-filters">
        <select className="input" value={team} onChange={(e) => pickTeam(e.target.value)}>
          <option value="">Visos komandos</option>
          {user.squad.length > 0 && <option value="MINE">Mano komanda</option>}
          {teams.map((t) => <option key={t} value={t}>{adv.teams[t].name}</option>)}
        </select>
        <input className="input" placeholder="Paieška" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={minGp} onChange={(e) => setMinGp(Number(e.target.value))}>
          {[1, 3, 5, 10].map((n) => <option key={n} value={n}>≥ {n} rungt.</option>)}
        </select>
        <select className="input" value={form} onChange={(e) => setForm(e.target.value as "" | "hot" | "cold")}>
          <option value="">Visa forma</option>
          <option value="hot">🔥 Užsidegę ({hot})</option>
          <option value="cold">🧊 Atšalę ({cold})</option>
        </select>
      </div>
      {mode === "onoff" && <div className="muted small">On/Off – kaip komandai sekasi, kai žaidėjas aikštėje, ir skirtumas (DIFF) nuo
        to, kai jis ant suolo. Skaičiuojama iš rungtynių eigos (keitimų). Žalia – komandai geriau su juo.</div>}
      <div className="muted small">{rows.length} žaid. · 🔥 užsidegęs / 🧊 atšalęs – paskutinių 3 rungtynių PIR gerokai virš / po ankstesnio vidurkio.
        Paspauskite žaidėją – kortelė.</div>
      <SortTable key={mode} rows={rows} cols={mode === "off" ? OFF : mode === "def" ? DEF : mode === "onoff" ? ONOFF : FORM}
        initial={mode === "off" ? "pir" : mode === "def" ? "reb" : mode === "onoff" ? "on_ortg_diff" : "form"} rowKey={(r) => r.id}
        rowClass={(r) => (mine.has(r.id) ? "mine" : "")}
        onRow={(r) => data.byId.has(r.id) && openPlayer(r.id)}
        first={{ label: "Žaidėjas", render: (r) => <span title={FORM_LT[r.form?.state ?? "steady"]}>
          {shortName(r.name)} <small className="muted">{r.team}</small> {r.form && FORM_ICON[r.form.state]}</span> }} />
    </>
  );
}
