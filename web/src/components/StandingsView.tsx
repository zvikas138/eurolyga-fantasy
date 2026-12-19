import { useState } from "react";
import type { AppData } from "../data";
import type { StandingRow } from "../types";
import { ago } from "../lib/fmt";
import { Card, Segmented } from "./ui";

function pct(x: number | undefined): string {
  if (x == null) return "—";
  if (x >= 0.995) return ">99";
  if (x > 0 && x < 0.005) return "<1";
  return String(Math.round(x * 100));
}

function zone(pos: number, z: { playoffs: number; playin: number }): string {
  return pos <= z.playoffs ? "z-po" : pos <= z.playin ? "z-pi" : "";
}

export function StandingsView({ data, myTeams }: { data: AppData; myTeams: Set<string | undefined> }) {
  const st = data.standings;
  const [view, setView] = useState<"table" | "proj">("table");
  const [open, setOpen] = useState<string | null>(null);
  if (!st) return <Card title="Turnyrinė lentelė"><div className="muted">Lentelė atsiras po kito duomenų atnaujinimo.</div></Card>;
  const canProj = st.games_left > 0 && st.teams.some((t) => t.proj_w != null);
  const proj = view === "proj" && canProj;
  return (
    <Card title="Turnyrinė lentelė" right={canProj ? (
      <Segmented value={view} onChange={setView} options={[{ v: "table", label: "Dabar" }, { v: "proj", label: "Prognozė" }]} />
    ) : null}>
      <table className="tbl standings">
        <thead>
          {proj ? (
            <tr><th>#</th><th>Komanda</th><th>Perg.</th><th>Top 4</th><th>Top 6</th><th>Top 10</th></tr>
          ) : (
            <tr><th>#</th><th>Komanda</th><th>P–L</th><th>+/−</th><th>Forma</th></tr>
          )}
        </thead>
        <tbody>
          {st.teams.map((t) => (
            <Row key={t.team} t={t} proj={proj} cls={`${zone(t.pos, st.zones)} ${myTeams.has(t.team) ? "mine" : ""}`}
              open={open === t.team} onClick={() => setOpen(open === t.team ? null : t.team)} />
          ))}
        </tbody>
      </table>
      <div className="muted small">
        <span className="zone-dot z-po" /> 1–{st.zones.playoffs} – atkrintamosios, <span className="zone-dot z-pi" /> {st.zones.playoffs + 1}–{st.zones.playin} – play-in.
        {" "}Paspaudus komandą – daugiau informacijos.
        {proj && <> „Perg.“ – tikėtinas pergalių skaičius sezono pabaigoje; Top – tikimybė (%) baigti tose vietose.
          Likusios {st.games_left} rungt. sumodeliuotos {st.sims.toLocaleString("lt-LT")} kartų pagal komandų jėgą.</>}
        {" "}Atnaujinta {ago(st.updated)}.
      </div>
    </Card>
  );
}

function Row({ t, proj, cls, open, onClick }: { t: StandingRow; proj: boolean; cls: string; open: boolean; onClick: () => void }) {
  return (
    <>
      <tr className={cls} onClick={onClick}>
        <td>{t.pos}</td>
        <td className="team">{t.short}{t.coach_since && <span className="badge" style={{ marginLeft: 6 }} title="naujas treneris">naujas tr.</span>}</td>
        {proj ? (
          <>
            <td>{t.proj_w?.toFixed(1)}</td>
            <td>{pct(t.p_top4)}</td>
            <td>{pct(t.p_top6)}</td>
            <td>{pct(t.p_top10)}</td>
          </>
        ) : (
          <>
            <td>{t.w}–{t.l}</td>
            <td className={t.diff > 0 ? "good" : t.diff < 0 ? "bad" : ""}>{t.diff > 0 ? "+" : ""}{t.diff}</td>
            <td><span className="form">{t.last5.map((r, i) => <i key={i} className={r === "W" ? "w" : "l"} />)}</span></td>
          </>
        )}
      </tr>
      {open && (
        <tr className="detail">
          <td colSpan={proj ? 6 : 5}>
            <b>{t.name}</b><br />
            Namie {t.home}, išvykoje {t.away} · įmesta {t.pf}, praleista {t.pa}
            {t.streak && <> · serija: {t.streak.slice(1)} {t.streak[0] === "W" ? "perg." : "pral."} iš eilės</>}<br />
            Jėga {t.rating > 0 ? "+" : ""}{t.rating} tšk. prieš vidutinę komandą
            {t.p_first != null && <> · 1-os vietos tikimybė {pct(t.p_first)} %</>}
            {t.coach && <><br />Treneris {t.coach}
              {t.coach_since && <> – naujas nuo {t.coach_since.slice(5, 10).replace("-", ".")}
                {t.coach_record && <>, su juo {t.coach_record[0]}–{t.coach_record[1]}</>}
                {" "}(senesnės rungtynės jėgai sveria mažiau)</>}</>}
          </td>
        </tr>
      )}
    </>
  );
}
