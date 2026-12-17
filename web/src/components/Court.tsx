import type { AppData } from "../data";
import { injuryStatus } from "../lib/effective";
import { shortName } from "../lib/fmt";
import type { Lineup } from "../lib/lineup";
import { useUser } from "../store";

/** Krepšinio aikštelės vaizdas: centrai viršuje, puolėjai viduryje, gynėjai apačioje. */
export function Court({ lineup, data, proj, onPick }: {
  lineup: Lineup; data: AppData; proj: (id: string) => number; onPick: (id: string) => void;
}) {
  const user = useUser();
  const rows: ("C" | "F" | "G")[] = ["C", "F", "G"];
  return (
    <div className="court">
      <svg className="court-lines" viewBox="0 0 300 260" preserveAspectRatio="none" aria-hidden>
        <rect x="2" y="2" width="296" height="256" rx="6" />
        <path d="M100 2 v110 h100 v-110" />
        <path d="M100 112 a50 50 0 0 0 100 0" />
        <path d="M30 2 v60 a120 120 0 0 0 240 0 v-60" />
        <circle cx="150" cy="22" r="7" />
        <path d="M110 258 a40 40 0 0 1 80 0" />
      </svg>
      <div className="court-rows">
        {rows.map((r) => (
          <div className="court-row" key={r}>
            {lineup.starters.filter((id) => lineup.slots[id] === r).map((id) => {
              const p = data.byId.get(id);
              if (!p) return null;
              const st = injuryStatus(p, user);
              return (
                <button key={id} className="chip" onClick={() => onPick(id)}>
                  {id === lineup.captain && <span className="cap">K</span>}
                  {st !== "healthy" && <span className={`dot inj-${st}`} />}
                  <span className="chip-name">{shortName(p.name)}</span>
                  <span className="chip-sub">{p.team} · {r}</span>
                  <span className="chip-pts">{proj(id).toFixed(1)}{id === lineup.captain ? " ×2" : ""}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
