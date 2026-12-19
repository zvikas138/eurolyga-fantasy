import type { AppData } from "../data";
import type { MyRoundRecord, UserState } from "../types";
import { actualPts, scoreRecord } from "./history";
import { bestLineup, type LP } from "./lineup";

export type Role = "captain" | "starter" | "sixth" | "bench" | "coach";

export interface LastRound {
  round: number;
  live: boolean;                    // turas dar vyksta
  rec: MyRoundRecord | null;        // prieš terminą išsaugota sudėtis (jei buvo)
  total: number | null;             // su išsaugotu penketu ir kapitonu
  raw: number;                      // visų žaidėjų taškų suma be koeficientų
  best: number;                     // geriausias įmanomas penketas + kapitonas iš tos sudėties
  bestCaptain: string | null;
  rows: { id: string; role: Role | null; pts: number; mult: number; played: boolean }[];
}

/** Paskutinio prasidėjusio turo rezultatas mano komandai. */
export function lastRound(data: AppData, user: UserState): LastRound | null {
  const rd = [...data.schedule.rounds].reverse().find((r) => r.started);
  if (!rd) return null;
  const rec = user.history?.[String(rd.round)] ?? null;
  const squad = rec?.squad ?? user.squad;
  if (!squad.length) return null;
  const m = data.rules.multipliers;
  const multOf: Record<Role, number> = { captain: m.captain, starter: m.starter, sixth: m.sixth_man, bench: m.bench, coach: m.coach };
  const scored = rec ? scoreRecord(rec, data) : null;
  const roleOf = new Map<string, Role>((scored?.rows ?? []).map((r) => [r.id, r.role as Role]));
  const rows = squad.map((id) => {
    const p = data.byId.get(id);
    const role = roleOf.get(id) ?? (p?.pos.includes("HC") ? "coach" : null);
    return { id, role, pts: actualPts(data, id, rd.round) ?? 0, mult: role ? multOf[role] : 1,
             played: !!p?.log.some((x) => x.r === rd.round) };
  });
  const lp: LP[] = squad.map((id) => data.byId.get(id)).filter(Boolean).map((p) => ({
    id: p!.id, team: p!.team, pos: p!.pos, proj: actualPts(data, p!.id, rd.round) ?? 0, std: 0, price: p!.price ?? 0 }));
  const best = bestLineup(lp, data.rules);
  const order: Record<string, number> = { captain: 0, starter: 1, sixth: 2, bench: 3, coach: 4 };
  rows.sort((a, b) => (order[a.role ?? "bench"] - order[b.role ?? "bench"]) || b.pts - a.pts);
  return {
    round: rd.round, live: !rd.played, rec, total: scored ? scored.total : null,
    raw: Math.round(rows.reduce((s, r) => s + r.pts, 0) * 10) / 10,
    best: Math.round(best.points * 10) / 10, bestCaptain: best.captain, rows,
  };
}
