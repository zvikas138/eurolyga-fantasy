import { useEffect, useState } from "react";
import { actions } from "./store";
import { PlayerCard } from "./components/PlayerCard";
import { Sheet } from "./components/ui";
import { useData } from "./data";
import { fullName } from "./lib/fmt";
import { Injuries } from "./screens/Injuries";
import { MyTeam } from "./screens/MyTeam";
import { Players } from "./screens/Players";
import { Schedule } from "./screens/Schedule";
import { Stats } from "./screens/Stats";
import { ThisRound } from "./screens/ThisRound";

type Tab = "round" | "team" | "players" | "stats" | "injuries" | "schedule";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "round", label: "Šis turas", icon: "🏀" },
  { id: "team", label: "Komanda", icon: "👕" },
  { id: "players", label: "Žaidėjai", icon: "🔎" },
  { id: "stats", label: "Statistika", icon: "📊" },
  { id: "injuries", label: "Traumos", icon: "🩹" },
  { id: "schedule", label: "Tvarkaraštis", icon: "📅" },
];

export default function App() {
  const { data, error, loading, reload } = useData();
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem("elf-tab") as Tab) || "round");
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (data) actions.syncRound(data.schedule.next_round, data.rules.transfers_per_round);
  }, [data]);
  const go = (t: Tab) => { setTab(t); localStorage.setItem("elf-tab", t); window.scrollTo(0, 0); };

  if (!data) {
    return (
      <div className="screen center loading">
        {loading ? "Kraunama…" : <>
          <p>Nepavyko įkelti duomenų{navigator.onLine ? "" : " (nėra ryšio)"}.</p>
          <p className="muted small">{error}</p>
          <button className="btn primary" onClick={reload}>Bandyti dar kartą</button>
        </>}
      </div>
    );
  }
  const p = picked ? data.byId.get(picked) : null;

  return (
    <>
      <header className="top">
        <span className="brand">EL Fantasy</span>
        <span className="muted small">{data.meta.season}</span>
        <button className="icon-btn" onClick={reload} aria-label="Atnaujinti">{loading ? "…" : "↻"}</button>
      </header>
      <main>
        {tab === "round" && <ThisRound data={data} openPlayer={setPicked} goTeam={() => go("team")} />}
        {tab === "team" && <MyTeam data={data} openPlayer={setPicked} />}
        {tab === "players" && <Players data={data} openPlayer={setPicked} />}
        {tab === "stats" && <Stats data={data} openPlayer={setPicked} />}
        {tab === "injuries" && <Injuries data={data} openPlayer={setPicked} />}
        {tab === "schedule" && <Schedule data={data} />}
      </main>
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => go(t.id)}>
            <span className="ti">{t.icon}</span><span className="tl">{t.label}</span>
          </button>
        ))}
      </nav>
      <Sheet open={!!p} onClose={() => setPicked(null)} title={p ? fullName(p.name) : ""}>
        {p && <PlayerCard p={p} data={data} />}
      </Sheet>
    </>
  );
}
