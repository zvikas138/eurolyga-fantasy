import type { AppData } from "../data";
import type { InjuryStatus, Player, UserState } from "../types";
import { absenceBoosts } from "./boost";
import type { LPH } from "./transfers";

export const DEFAULT_INJ_FACTOR: Record<InjuryStatus, number> = { out: 0, doubtful: 0.5, probable: 0.9, healthy: 1 };
const DEFAULT_ABSENCE = { alpha: 0.5, same_pos_w: 3, prob: { out: 1, doubtful: 0.5, probable: 0.1, healthy: 0 } as Record<InjuryStatus, number> };

/** Galutinis traumos statusas: rankinis įrašas turi pirmenybę. */
export function injuryStatus(p: Player, user: UserState): InjuryStatus {
  return user.injuryOverrides[p.id] ?? p.injury?.status ?? "healthy";
}

export function priceOf(p: Player, user: UserState): number | null {
  return user.priceOverrides[p.id] ?? p.price;
}

interface Eff {
  proj: Map<string, Record<string, number>>;          // id -> {turas: prognozė}
  boostFrom: Map<string, Record<string, [string, number][]>>; // id -> {turas: [(nežaidžiantis, tšk.)]}
}

let cache: { user: UserState; data: AppData; eff: Eff } | null = null;

/** Visų žaidėjų prognozės su traumų koeficientu ir komandos draugų traumų įtaka (pagal galutinius statusus). */
export function effective(data: AppData, user: UserState): Eff {
  if (cache && cache.user === user && cache.data === data) return cache.eff;
  const inj = data.model?.injury_factor ?? DEFAULT_INJ_FACTOR;
  const ab = data.model?.absence ?? DEFAULT_ABSENCE;
  const rounds = (data.model?.rounds ?? (data.schedule.next_round ? [data.schedule.next_round] : [])).map(String);
  const proj = new Map<string, Record<string, number>>();
  const boostFrom = new Map<string, Record<string, [string, number][]>>();
  const byTeam = new Map<string, Player[]>();
  for (const p of data.players) {
    if (p.pos.includes("HC")) continue;
    byTeam.set(p.team, [...(byTeam.get(p.team) ?? []), p]);
  }
  for (const [, tps] of byTeam) {
    for (const r of rounds) {
      const tp = tps.map((p) => ({ id: p.id, pos: p.pos[0], base: p.proj_fit?.[r] ?? 0, rot: p.rot ?? 0,
                                   absent: ab.prob[injuryStatus(p, user)] ?? 0 }));
      for (const [id, lst] of absenceBoosts(tp, ab.alpha, ab.same_pos_w)) {
        boostFrom.set(id, { ...(boostFrom.get(id) ?? {}), [r]: lst });
      }
    }
  }
  for (const p of data.players) {
    const f = inj[injuryStatus(p, user)] ?? 1;
    const rec: Record<string, number> = {};
    for (const r of rounds) {
      const b = (boostFrom.get(p.id)?.[r] ?? []).reduce((s, [, v]) => s + v, 0);
      rec[r] = Math.round(((p.proj_fit?.[r] ?? 0) + b) * f * 10) / 10;
    }
    proj.set(p.id, rec);
  }
  const eff = { proj, boostFrom };
  cache = { user, data, eff };
  return eff;
}

/** Prognozė konkrečiam turui (su traumomis ir jų įtaka draugams). */
export function projFor(p: Player, round: number | string, user: UserState, data: AppData): number {
  return effective(data, user).proj.get(p.id)?.[String(round)] ?? 0;
}

export function toLPH(p: Player, rounds: number[], user: UserState, data: AppData): LPH {
  const projR = rounds.map((r) => projFor(p, r, user, data));
  const st = injuryStatus(p, user);
  return { id: p.id, team: p.team, pos: p.pos, price: priceOf(p, user) ?? 99, std: p.std ?? 6,
           proj: projR[0] ?? 0, projR, risky: st === "out" || st === "doubtful" };
}

export function squadCost(ids: string[], user: UserState, data: AppData): number {
  return Math.round(ids.reduce((s, id) => {
    const p = data.byId.get(id);
    return s + (p ? priceOf(p, user) ?? 0 : 0);
  }, 0) * 10) / 10;
}

export function bankOf(user: UserState, data: AppData): number {
  return user.bank ?? Math.round((data.rules.budget - squadCost(user.squad, user, data)) * 10) / 10;
}
