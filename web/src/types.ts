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

/* ---------- Išplėstinė statistika (data/advanced.json) ---------- */
export type FormState = "hot" | "cold" | "steady";
export interface PlayerForm { state: FormState; z: number; last: number; season: number; last_pirs: number[]; min_delta: number }
export interface AdvTeamLine {
  gp: number; w: number; poss: number | null; ortg: number | null; drtg: number | null; net: number | null;
  pts: number | null; opp_pts: number | null; fg2_pct: number | null; fg3_pct: number | null; ft_pct: number | null;
  fga2: number | null; fga3: number | null; fta: number | null; ts_pct: number | null; efg_pct: number | null;
  fg3_rate: number | null; ft_rate: number | null; ast: number | null; ast_pct: number | null; tov: number | null;
  tov_pct: number | null; oreb: number | null; dreb: number | null; orb_pct: number | null; drb_pct: number | null;
  stl: number | null; blk: number | null; pf: number | null; fd: number | null; opp_ts_pct: number | null;
  opp_fg3_pct: number | null; opp_fg2_pct: number | null; opp_tov_pct: number | null; opp_ast_pct: number | null;
  opp_fta: number | null; rank?: Record<string, number>;
}
export interface AdvTeam { name: string; all: AdvTeamLine; home: AdvTeamLine; away: AdvTeamLine; last5?: AdvTeamLine }
export interface AdvPlayer {
  id: string; name: string; team: string; gp: number; min: number | null; pts: number | null; pir: number | null;
  reb: number | null; oreb: number | null; dreb: number | null; ast: number | null; stl: number | null; blk: number | null;
  tov: number | null; pf: number | null; fd: number | null; fga2: number | null; fga3: number | null; fta: number | null;
  fg2_pct: number | null; fg3_pct: number | null; ft_pct: number | null; fg_pct: number | null; ts_pct: number | null;
  efg_pct: number | null; fg3_rate: number | null; usg_pct: number | null; ast_pct: number | null; tov_pct: number | null;
  ast_tov: number | null; orb_pct: number | null; drb_pct: number | null; stl_pct: number | null; blk_pct: number | null;
  pir_per40: number | null; pm: number | null; form: PlayerForm | null; price?: number | null; fpos?: string[];
  onoff?: OnOff;
  log: { r: number; opp: string; h: boolean; w: boolean; min: number; pts: number; pir: number; reb: number; ast: number }[];
}
export interface VerifyMetric { key: string; label: string; n: number; ok: number; mae: number }
export interface VerifyIssue { kind: "team" | "player"; who: string; id?: string; team?: string; stat: string; ours?: number | null; bn?: number | null; msg?: string }
export interface StatsVerify {
  bn_games?: number; our_games?: number; in_sync?: boolean; teams?: VerifyMetric[]; players?: VerifyMetric[];
  players_compared?: number; players_gp_diff?: number; teams_gp_diff?: string[]; unmatched?: string[];
  onoff?: VerifyMetric[];
  checks?: number; ok?: number; agree_pct?: number | null; issues?: VerifyIssue[]; checked_at?: string;
  error?: string; error_at?: string;
}
/** Kaip komandai sekasi, kai žaidėjas aikštėje (on) ir skirtumas nuo to, kai jis ant suolo (diff). */
export interface OnOff {
  gp: number; min: number; ortg: number | null; ortg_diff: number | null; drtg: number | null; drtg_diff: number | null;
  nrtg: number | null; nrtg_diff: number | null; poss: number; poss_pct: number | null; pts: number; pts_a: number; pm: number;
  reb_pct: number | null; reb_diff: number | null; orb_pct: number | null; drb_pct: number | null; ts_pct: number | null;
  opp_ts_pct: number | null; tov_pct: number | null; opp_tov_pct: number | null; fg3_pct: number | null; opp_fg3_pct: number | null;
}
export interface Advanced { updated: string; games: number; teams: Record<string, AdvTeam>; players: AdvPlayer[]; verify: StatsVerify }
