import type { AppData } from "../data";
import type { MyRoundRecord } from "../types";

/** Realūs fantasy taškai žaidėjui (arba treneriui) konkrečiame ture – iš žaidimų žurnalo. */
export function actualPts(data: AppData, id: string, round: number): number | null {
  const p = data.byId.get(id);
  if (!p) return null;
  const g = p.log.filter((x) => x.r === round);
  return g.length ? g.reduce((s, x) => s + x.fp, 0) : 0;
}

export function roundPlayed(data: AppData, round: number): boolean {
  return data.schedule.rounds.find((r) => r.round === round)?.played ?? false;
}

/** Kiek surinko išsaugota (rekomenduota) sudėtis ture. */
export function scoreRecord(rec: MyRoundRecord, data: AppData) {
  const m = data.rules.multipliers;
  let total = 0;
  const rows: { id: string; role: string; pts: number }[] = [];
  for (const id of rec.squad) {
    const pts = actualPts(data, id, rec.round) ?? 0;
    const role = id === rec.coach ? "coach" : id === rec.captain ? "captain" : rec.starters.includes(id) ? "starter"
      : id === rec.sixth ? "sixth" : "bench";
    const mult = { coach: m.coach, captain: m.captain, starter: m.starter, sixth: m.sixth_man, bench: m.bench }[role]!;
    total += pts * mult;
    rows.push({ id, role, pts });
  }
  return { total: Math.round(total * 10) / 10, rows };
}
