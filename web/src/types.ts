export type Pos = "G" | "F" | "C" | "HC";
export type InjuryStatus = "out" | "doubtful" | "probable" | "healthy";

export interface GameLog {
  r: number; opp: string; h: boolean; w: boolean; min: number; pir: number; fp: number;
}

export interface NextGame {
  opp: string; home: boolean; utc: string; opp_f?: number; p_win: number; proj: number;
}

export interface Player {
  id: string;
  name: string;
  team: string;
  pos: Pos[];
  price: number | null;
  price_change: number | null;
  price_src: string | null;
  injury: { status: InjuryStatus; label: string; note: string; until: string } | null;
  img: string | null;
  inactive: boolean;
  gp: number; min: number; pts: number; reb: number; ast: number; pir: number; fp: number;
  log: GameLog[];
  proj: number;
  proj_fit: Record<string, number>;
  std: number;
  next: NextGame[];
  form?: number | null;
  min_recent?: number | null;
  value: number | null;
  why: string[];
}

export interface Rules {
  budget: number;
  squad: Record<Pos, number>;
  max_per_club: number;
  starters: number;
  formations: Record<"G" | "F" | "C", number>[];
  multipliers: { starter: number; sixth_man: number; coach: number; bench: number; captain: number };
  transfers_per_round: number;
}

export interface Round {
  round: number; start: string; end: string; played: boolean; started: boolean; week: string;
  double_week: boolean; week_rounds: number[];
  games: { code: number; utc: string; home: string; away: string; home_name: string; away_name: string;
           played: boolean; home_score: number | null; away_score: number | null }[];
}

export interface Schedule {
  season: string; updated: string; next_round: number | null; deadline: string | null;
  live_round: number | null; rounds: Round[];
}

export interface SourceMeta {
  ok: boolean; stale: boolean; last_success?: string; last_attempt?: string; error?: string | null;
}

export interface Meta { generated_at: string; season: string; any_stale: boolean; sources: Record<string, SourceMeta> }

export interface OptimizerSolution {
  players: { id: string; slot: "G" | "F" | "C"; role: "captain" | "starter" | "sixth" | "bench" }[];
  coach: string; formation: Record<string, number>; captain: string; cost: number; points: number;
  rounds?: number[];
}

export interface OptimizerData {
  updated: string; round: number | null; ideal: OptimizerSolution | null;
  ideal_week: OptimizerSolution | null; candidates: Record<Pos, string[]>;
}

export interface Backtest {
  updated: string; note: string;
  season?: { model: Metrics; baseline_season_avg: Metrics; per_round: ({ round: number; base_mae: number } & Metrics)[] };
  prev_season?: { model: Metrics; baseline_season_avg: Metrics };
}
export interface Metrics { n: number; mae: number; rmse: number; bias: number; corr: number; top20_hit?: number }

export interface ModelInfo { next_round: number; rounds: number[]; injury_factor: Record<InjuryStatus, number> }

/** Telefone saugoma būsena. */
export interface UserState {
  version: 1;
  squad: string[];               // 10 žaidėjų + treneris (id)
  bank: number | null;           // likę kreditai (jei null – skaičiuojama 100 − sudėties kaina)
  transfersLeft: number;
  injuryOverrides: Record<string, InjuryStatus>;
  priceOverrides: Record<string, number>;
  updatedAt: string;
}
