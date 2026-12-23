import { useState } from "react";
import { Card, Segmented } from "../components/ui";
import { LiveView } from "../components/stats/LiveView";
import { PlayersView } from "../components/stats/PlayersView";
import { TeamsView } from "../components/stats/TeamsView";
import { VerifyView } from "../components/stats/VerifyView";
import type { AppData } from "../data";
import { useAdvanced } from "../lib/advanced";
import { ago } from "../lib/fmt";

type Sub = "live" | "teams" | "players" | "verify";

export function Stats({ data, openPlayer }: { data: AppData; openPlayer: (id: string) => void }) {
  const [sub, setSub] = useState<Sub>(() => (localStorage.getItem("elf-stats-tab") as Sub) || "live");
  const pick = (s: Sub) => { setSub(s); localStorage.setItem("elf-stats-tab", s); };
  const { adv, err } = useAdvanced();
  const need = sub !== "live";
  return (
    <div className="screen">
      <Segmented value={sub} onChange={pick} options={[{ v: "live", label: "Gyvai" }, { v: "teams", label: "Komandos" },
        { v: "players", label: "Žaidėjai" }, { v: "verify", label: "Patikra" }]} />
      {need && !adv && <div className="muted pad">{err ? `Nepavyko įkelti: ${err}` : "Kraunama…"}</div>}
      {need && adv && sub !== "verify" && (
        <div className="muted small">Išplėstinė statistika · {adv.games} rungt. · atnaujinta {ago(adv.updated)}
          {adv.verify?.agree_pct != null && <> · su basketnews sutampa {adv.verify.agree_pct}%</>}</div>
      )}
      {sub === "live" && <Card><LiveView data={data} adv={adv} openPlayer={openPlayer} /></Card>}
      {sub === "teams" && adv && <Card><TeamsView adv={adv} /></Card>}
      {sub === "players" && adv && <Card><PlayersView adv={adv} data={data} openPlayer={openPlayer} /></Card>}
      {sub === "verify" && adv && <VerifyView adv={adv} />}
    </div>
  );
}
