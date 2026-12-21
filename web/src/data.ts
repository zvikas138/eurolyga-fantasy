import { useEffect, useState } from "react";
import type { Backtest, Matchups, Meta, ModelInfo, OptimizerData, Player, Rules, Schedule, Standings, Tracking } from "./types";

export interface AppData {
  players: Player[];
  byId: Map<string, Player>;
  rules: Rules;
  schedule: Schedule;
  meta: Meta;
  optimizer: OptimizerData | null;
  model: ModelInfo | null;
  backtest: Backtest | null;
  standings: Standings | null;
  matchups: Matchups | null;
  tracking: Tracking | null;
  injuries: { updated: string; items: { name: string; team: string | null; team_name: string; label: string;
              status: string; note: string; until: string; player_id: string | null }[] } | null;
  updated: string;
}

const base = import.meta.env.BASE_URL;

async function get<T>(name: string, optional = false): Promise<T | null> {
  try {
    const r = await fetch(`${base}data/${name}.json`, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
    return (await r.json()) as T;
  } catch (e) {
    if (optional) return null;
    throw e;
  }
}

export async function loadAll(): Promise<AppData> {
  const [p, rules, schedule, meta, optimizer, model, backtest, injuries, tracking, standings, matchups] = await Promise.all([
    get<{ updated: string; players: Player[] }>("players"),
    get<Rules>("rules"),
    get<Schedule>("schedule"),
    get<Meta>("meta"),
    get<OptimizerData>("optimizer", true),
    get<ModelInfo>("model", true),
    get<Backtest>("backtest", true),
    get<AppData["injuries"]>("injuries", true),
    get<Tracking>("tracking", true),
    get<Standings>("standings", true),
    get<Matchups>("matchups", true),
  ]);
  const players = p!.players;
  return {
    players, byId: new Map(players.map((x) => [x.id, x])), rules: rules!, schedule: schedule!, meta: meta!,
    optimizer, model, backtest, injuries, tracking, standings, matchups, updated: p!.updated,
  };
}

export function useData() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = () => {
    setLoading(true);
    loadAll().then((d) => { setData(d); setError(null); })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  };
  useEffect(reload, []);
  return { data, error, loading, reload };
}
