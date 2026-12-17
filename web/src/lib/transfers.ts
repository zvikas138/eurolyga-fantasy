import type { Rules } from "../types";
import { assignSlots, bestLineup, type LP } from "./lineup";

/** Žaidėjas su prognozėmis keliems turams (horizontui). */
export interface LPH extends LP {
  projR: number[];
}

export interface Move { out: string; in: string }
export interface Plan { moves: Move[]; points: number; gain: number; bankAfter: number }

const SQUAD_NEED = { G: 4, F: 4, C: 2 } as const;

export function squadValid(squad: LPH[], rules: Rules): boolean {
  const players = squad.filter((p) => !p.pos.includes("HC"));
  const coaches = squad.filter((p) => p.pos.includes("HC"));
  if (coaches.length !== rules.squad.HC) return false;
  if (players.length !== rules.squad.G + rules.squad.F + rules.squad.C) return false;
  const clubs = new Map<string, number>();
  for (const p of players) clubs.set(p.team, (clubs.get(p.team) ?? 0) + 1);
  if ([...clubs.values()].some((n) => n > rules.max_per_club)) return false;
  return assignSlots(players, { G: rules.squad.G ?? SQUAD_NEED.G, F: rules.squad.F ?? SQUAD_NEED.F, C: rules.squad.C ?? SQUAD_NEED.C }) !== null;
}

/**
 * Sudėties taškai per horizontą: kiekvienam turui atskirai parenkamas geriausias penketas.
 * weights – turų svoriai (tolimesni turai mažiau svarbūs; numatyta – visi po 1).
 */
export function squadPoints(squad: LPH[], rules: Rules, weights?: number[]): number {
  const n = squad[0]?.projR.length ?? 1;
  let total = 0;
  for (let r = 0; r < n; r++) {
    total += (weights?.[r] ?? 1) * bestLineup(squad.map((p) => ({ ...p, proj: p.projR[r] ?? 0 })), rules).points;
  }
  return Math.round(total * 10) / 10;
}


/**
 * Mainų paieška (beam search): kiekvienam mainų skaičiui k = 1..maxTransfers
 * randamas geriausias planas. Tikrinami biudžetas, pozicijos, ≤6 iš klubo.
 */
export function suggestTransfers(opts: {
  squad: LPH[]; pool: LPH[]; bank: number; maxTransfers: number; rules: Rules; beam?: number; weights?: number[];
}): Plan[] {
  const { squad, pool, bank, maxTransfers, rules, weights } = opts;
  const beamW = opts.beam ?? 10;
  const base = squadPoints(squad, rules, weights);
  const byId = new Map<string, LPH>([...pool, ...squad].map((p) => [p.id, p]));
  type State = { ids: string[]; bank: number; moves: Move[]; points: number };
  let beam: State[] = [{ ids: squad.map((p) => p.id), bank, moves: [], points: base }];
  const plans: Plan[] = [];

  for (let k = 1; k <= maxTransfers; k++) {
    const next = new Map<string, State>();
    for (const st of beam) {
      const cur = st.ids.map((id) => byId.get(id)!);
      const inSquad = new Set(st.ids);
      const boughtNow = new Set(st.moves.map((m) => m.in));
      for (const out of cur) {
        if (boughtNow.has(out.id)) continue; // ką tik nupirkto neparduodame
        const wsum = (x: LPH) => x.projR.reduce((a, v, i) => a + v * (weights?.[i] ?? 1), 0);
        const outSum = wsum(out);
        const budget = st.bank + out.price;
        for (const cand of pool) {
          if (inSquad.has(cand.id) || cand.price > budget + 1e-9) continue;
          const isCoach = out.pos.includes("HC");
          if (isCoach !== cand.pos.includes("HC")) continue;
          if (!isCoach && !cand.pos.some((q) => out.pos.includes(q)) && cand.pos.length === 1 && out.pos.length === 1) continue;
          if (wsum(cand) <= outSum + 0.05) continue; // prastesnis – nėra prasmės
          const ids = st.ids.map((id) => (id === out.id ? cand.id : id));
          const key = [...ids].sort().join(",");
          if (next.has(key)) continue;
          const sq = ids.map((id) => byId.get(id)!);
          if (!squadValid(sq, rules)) continue;
          const points = squadPoints(sq, rules, weights);
          next.set(key, { ids, bank: Math.round((budget - cand.price) * 10) / 10,
                          moves: [...st.moves, { out: out.id, in: cand.id }], points });
        }
      }
    }
    if (!next.size) break;
    beam = [...next.values()].sort((a, b) => b.points - a.points).slice(0, beamW);
    const top = beam[0];
    // Rodomi tik planai, kurie pagerina geriausią ankstesnį (daugiau mainų – ne visada geriau).
    if (plans.length && top.points <= plans[plans.length - 1].points + 0.05) continue;
    plans.push({ moves: top.moves, points: top.points, gain: Math.round((top.points - base) * 10) / 10, bankAfter: top.bank });
  }
  return plans;
}

/** Rekomenduojamas planas: imame papildomą mainą tik jei jis prideda bent `minGain` taškų. */
export function recommendPlan(plans: Plan[], minGain = 1.5): Plan | null {
  let best: Plan | null = null;
  for (const p of plans) {
    const prev = best?.gain ?? 0;
    if (p.gain - prev >= minGain) best = p;
    else break;
  }
  return best;
}
