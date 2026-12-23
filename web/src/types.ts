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
  proj_h?: Record<string, number>;
  /** Vykstantis turas: prognozė dar nesužaistoms rungtynėms. */
  live?: { round: number; proj: number; std: number; utc: string | null; opp: string | null; home: boolean | null };
  rot?: number;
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
           played: boolean; home_score: number | null; away_score: number | null; pred?: GamePred }[];
}

/** Rungtynių baigties prognozė: šeimininkų pergalės tikimybė ir tikėtinas skirtumas (frozen – užšaldyta prieš terminą). */
export interface GamePred { p_home: number; margin: number; frozen?: boolean }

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
  ideal_h?: OptimizerSolution | null; horizon_weights?: number[]; candidates: Record<Pos, string[]>;
}

export interface Backtest {
  updated: string; note: string;
  season?: { model: Metrics; baseline_season_avg: Metrics; per_round: ({ round: number; base_mae: number } & Metrics)[] };
  prev_season?: { model: Metrics; baseline_season_avg: Metrics };
  win?: { season?: WinBacktest; prev_season?: WinBacktest };
}
export interface WinMetrics { n: number; accuracy: number; brier?: number; log_loss?: number; margin_mae?: number }
export interface WinBacktest { model: WinMetrics | null; old_model: WinMetrics | null; home_always: WinMetrics | null }
export interface Metrics { n: number; mae: number; rmse: number; bias: number; corr: number; top20_hit?: number }

export interface ModelInfo {
  next_round: number; rounds: number[]; injury_factor: Record<InjuryStatus, number>;
  absence?: { alpha: number; same_pos_w: number; prob: Record<InjuryStatus, number> };
}

export interface TrackRound {
  round: number; saved_at: string; model: Metrics; baseline: Metrics; top20_model: number; top20_baseline: number;
  ideal_pred?: number; ideal_actual?: number; hindsight_best?: number | null;
  win?: { n: number; correct: number } | null;
}
export interface Tracking { updated: string; summary: { rounds?: number; model_mae?: number; baseline_mae?: number;
  top20_model?: number; top20_baseline?: number; win_n?: number; win_correct?: number }; rounds: TrackRound[] }

/** Mano komandos įrašas turui (išsaugomas prieš terminą, įvertinamas po turo). */
export interface MyRoundRecord {
  round: number; savedAt: string; squad: string[]; starters: string[]; sixth: string | null;
  captain: string | null; coach: string | null; projected: number;
}

/** Telefone saugoma būsena. */
export interface UserState {
  version: 1;
  squad: string[];               // 10 žaidėjų + treneris (id)
  bank: number | null;           // likę kreditai (jei null – skaičiuojama 100 − sudėties kaina)
  transfersLeft: number;
  transfersRound?: number | null; // kuriam turui galioja transfersLeft
  injuryOverrides: Record<string, InjuryStatus>;
  priceOverrides: Record<string, number>;
  history?: Record<string, MyRoundRecord>;
  updatedAt: string;
}

export interface StandingRow {
  pos: number; team: string; name: string; short: string; gp: number; w: number; l: number;
  pf: number; pa: number; diff: number; home: string; away: string; last5: ("W" | "L")[]; streak: string;
  rating: number; coach?: string; coach_since?: string; coach_record?: [number, number]; proj_w?: number; p_top4?: number; p_top6?: number; p_top10?: number; p_first?: number;
}
export interface Standings {
  updated: string; games_played: number; games_left: number; sims: number;
  zones: { playoffs: number; playin: number }; teams: StandingRow[];
}

export interface Defender { id: string; name: string; min: number; reb: number; stl: number; blk: number; pir: number; inj: InjuryStatus | null }
export interface PosMatchup { factor: number; rank: number; teams: number; allowed: number | null; league: number; defenders: Defender[] }
export interface Matchups { updated: string; teams: Record<string, Partial<Record<"G" | "F" | "C", PosMatchup>>> }
