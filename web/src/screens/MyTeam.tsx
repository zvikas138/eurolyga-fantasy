import { LastRoundCard } from "../components/LastRoundCard";
import { useRef, useState } from "react";
import { Card, InjuryBadge, Sheet } from "../components/ui";
import type { AppData } from "../data";
import { bankOf, injuryStatus, priceOf, projFor, squadCost } from "../lib/effective";
import { POS_LT, shortName } from "../lib/fmt";
import { actions, useUser } from "../store";
import type { Player, Pos } from "../types";
import { PlayerList } from "./Players";

export function MyTeam({ data, openPlayer }: { data: AppData; openPlayer: (id: string) => void }) {
  const user = useUser();
  const [adding, setAdding] = useState<Pos | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nextR = data.schedule.next_round;
  const squad = user.squad.map((id) => data.byId.get(id)).filter(Boolean) as Player[];
  const missing = user.squad.filter((id) => !data.byId.has(id));
  const cost = squadCost(user.squad, user, data);
  const bank = bankOf(user, data);
  const clubs = new Map<string, number>();
  squad.filter((p) => !p.pos.includes("HC")).forEach((p) => clubs.set(p.team, (clubs.get(p.team) ?? 0) + 1));
  const overClub = [...clubs.entries()].filter(([, n]) => n > data.rules.max_per_club);

  // Kiekvienai pozicijai – kiek vietų; kelių pozicijų žaidėjas užima pirmąją laisvą.
  const slots: { pos: Pos; p: Player | null }[] = [];
  const left = [...squad];
  for (const pos of ["G", "F", "C", "HC"] as Pos[]) {
    for (let i = 0; i < data.rules.squad[pos]; i++) {
      const idx = left.findIndex((p) => p.pos[0] === pos) >= 0 ? left.findIndex((p) => p.pos[0] === pos) : left.findIndex((p) => p.pos.includes(pos));
      slots.push({ pos, p: idx >= 0 ? left.splice(idx, 1)[0] : null });
    }
  }

  const download = () => {
    const blob = new Blob([actions.exportJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `el-fantasy-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const share = async () => {
    const text = actions.exportJson();
    try {
      const file = new File([text], "el-fantasy.json", { type: "application/json" });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "EL Fantasy" }); return; }
    } catch { /* atšaukta */ }
    download();
  };
  const onImport = async (f: File | undefined) => {
    if (!f) return;
    try { actions.importJson(await f.text()); alert("Duomenys importuoti"); }
    catch (e) { alert("Nepavyko importuoti: " + e); }
  };

  return (
    <div className="screen">
      <LastRoundCard data={data} openPlayer={openPlayer} />
      <Card title="Biudžetas">
        <div className="stats4">
          <div><b>{cost.toFixed(1)}</b><span>Sudėties vertė</span></div>
          <div><b className={bank < 0 ? "bad" : ""}>{bank.toFixed(1)}</b><span>Bankas</span></div>
          <div><b>{squad.length}/11</b><span>Žaidėjai</span></div>
          <div><b>{user.transfersLeft}</b><span>Liko mainų</span></div>
        </div>
        <div className="row gap wrap">
          <label className="lbl">Bankas (kaip žaidime):
            <input className="input small" inputMode="decimal" placeholder={(data.rules.budget - cost).toFixed(1)}
              value={user.bank ?? ""} onChange={(e) => actions.setBank(e.target.value === "" ? null : parseFloat(e.target.value.replace(",", ".")))} />
          </label>
          <label className="lbl">Liko mainų:
            <span className="stepper">
              <button className="btn small" onClick={() => actions.setTransfersLeft(user.transfersLeft - 1)}>−</button>
              <b>{user.transfersLeft}</b>
              <button className="btn small" onClick={() => actions.setTransfersLeft(user.transfersLeft + 1)}>+</button>
            </span>
          </label>
        </div>
        <div className="muted small">Banką įveskite tokį, kokį rodo žaidimas (pardavimo kainos gali skirtis). Tuščias – skaičiuojama 100 − vertė.</div>
        {overClub.length > 0 && <div className="note warn">Per daug žaidėjų iš {overClub.map(([t]) => t).join(", ")} (daugiausia {data.rules.max_per_club}).</div>}
        {missing.length > 0 && <div className="note warn">{missing.length} žaidėjų nebėra duomenyse – pašalinkite juos.
          <button className="btn small" onClick={() => missing.forEach((id) => actions.removeFromSquad(id))}>Pašalinti</button></div>}
      </Card>

      <Card title="Sudėtis">
        {slots.map((s, i) => s.p ? (
          <div className="list-row" key={s.p.id}>
            <span className="tag">{s.pos}</span>
            <button className="grow link-plain" onClick={() => openPlayer(s.p!.id)}>
              {shortName(s.p.name)} <small className="muted">{s.p.team} · {priceOf(s.p, user)?.toFixed(1)}</small> <InjuryBadge status={injuryStatus(s.p, user)} manual={s.p.id in user.injuryOverrides} />
            </button>
            <span className="pts">{nextR ? projFor(s.p, nextR, user, data).toFixed(1) : ""}</span>
            <button className="icon-btn" aria-label="Pašalinti" onClick={() => actions.removeFromSquad(s.p!.id)}>✕</button>
          </div>
        ) : (
          <button className="list-row empty" key={"e" + i} onClick={() => setAdding(s.pos)}>
            <span className="tag">{s.pos}</span><span className="grow muted">+ Pridėti: {POS_LT[s.pos].toLowerCase()}</span>
          </button>
        ))}
      </Card>

      <Card title="Atsarginė kopija">
        <div className="muted small">Komanda ir pataisymai saugomi tik šiame telefone. Reguliariai eksportuokite.</div>
        <div className="btn-row">
          <button className="btn" onClick={share}>Eksportuoti</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Importuoti</button>
          <button className="btn danger" onClick={() => { if (confirm("Ištrinti visą komandą ir pataisymus?")) actions.reset(); }}>Išvalyti</button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
        {Object.keys(user.priceOverrides).length > 0 && (
          <details>
            <summary>Rankiniai kainų pataisymai ({Object.keys(user.priceOverrides).length}) – CSV eilutės</summary>
            <pre className="csv">{"id,name,team,position,price,note\n" + Object.entries(user.priceOverrides).map(([id, pr]) => {
              const p = data.byId.get(id);
              return `${id},"${p?.name ?? ""}",${p?.team ?? ""},${p?.pos.join("/") ?? ""},${pr},`;
            }).join("\n")}</pre>
            <div className="muted small">Šias eilutes galite įklijuoti į data/prices.csv repozitorijoje.</div>
          </details>
        )}
      </Card>

      <Sheet open={!!adding} onClose={() => setAdding(null)} title={adding ? `Pridėti: ${POS_LT[adding].toLowerCase()}` : ""}>
        {adding && <PlayerList data={data} fixedPos={adding} compact excludeIds={new Set(user.squad)}
          onPick={(id) => { actions.addToSquad(id); setAdding(null); }} />}
      </Sheet>
    </div>
  );
}
