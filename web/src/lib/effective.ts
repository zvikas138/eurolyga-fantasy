import type { AppData } from "../data";
import type { InjuryStatus, Player, UserState } from "../types";
import type { LPH } from "./transfers";

export const DEFAULT_INJ_FACTOR: Record<InjuryStatus, number> = { out: 0, doubtful: 0.5, probable: 0.9, healthy: 1 };

/** Galutinis traumos statusas: rankinis įrašas turi pirmenybę. */
export function injuryStatus(p: Player, user: UserState): InjuryStatus {
  return user.injuryOverrides[p.id] ?? p.injury?.status ?? "healthy";
}

export function priceOf(p: Player, user: UserState): number | null {
  return user.priceOverrides[p.id] ?? p.price;
}

/** Prognozė konkrečiam turui su (rankiniu) traumos koeficientu. */
export function projFor(p: Player, round: number | string, user: UserState, data: AppData): number {
  const f = (data.model?.injury_factor ?? DEFAULT_INJ_FACTOR)[injuryStatus(p, user)] ?? 1;
  return Math.round((p.proj_fit?.[String(round)] ?? 0) * f * 10) / 10;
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
