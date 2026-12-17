import type { Pos, Rules } from "../types";

/** Žaidėjas optimizavimui: prognozė jau su traumos koeficientu. */
export interface LP {
  id: string;
  team: string;
  pos: Pos[];
  proj: number;
  std: number;
  price: number;
  risky?: boolean; // abejotinas / nežais
}

type Slot = "G" | "F" | "C";
const SLOTS: Slot[] = ["G", "F", "C"];

export interface Lineup {
  starters: string[];
  slots: Record<string, Slot>;
  sixth: string | null;
  captain: string | null;
  safeCaptain: string | null;
  bench: string[];
  coach: string | null;
  formation: Record<Slot, number> | null;
  points: number;
}

/** Ar žaidėjus galima išdėstyti pagal reikiamus pozicijų kiekius? Grąžina priskyrimą arba null. */
export function assignSlots(players: { id: string; pos: Pos[] }[], need: Record<Slot, number>): Record<string, Slot> | null {
  const left: Record<Slot, number> = { ...need };
  const out: Record<string, Slot> = {};
  // Pirmiausia vienos pozicijos žaidėjai – mažina perrinkimą.
  const order = [...players].sort((a, b) => a.pos.length - b.pos.length);
  const rec = (i: number): boolean => {
    if (i === order.length) return SLOTS.every((s) => left[s] === 0);
    const p = order[i];
    for (const s of p.pos) {
      if (s === "HC" || left[s as Slot] <= 0) continue;
      left[s as Slot]--;
      out[p.id] = s as Slot;
      if (rec(i + 1)) return true;
      left[s as Slot]++;
    }
    return false;
  };
  return rec(0) ? out : null;
}

function combinations<T>(arr: T[], k: number): T[][] {
  const res: T[][] = [];
  const cur: T[] = [];
  const go = (start: number) => {
    if (cur.length === k) { res.push([...cur]); return; }
    for (let i = start; i <= arr.length - (k - cur.length); i++) {
      cur.push(arr[i]); go(i + 1); cur.pop();
    }
  };
  go(0);
  return res;
}

/** Saugesnis kapitonas: mažesnė rizika (prognozė − 0.5·nuokrypis), ne abejotinas. */
export function pickSafeCaptain(starters: LP[], captain: string | null): string | null {
  const score = (p: LP) => p.proj - 0.5 * p.std - (p.risky ? 1000 : 0);
  const sorted = [...starters].sort((a, b) => score(b) - score(a));
  const alt = sorted.find((p) => p.id !== captain);
  return alt ? alt.id : null;
}

/** Geriausias penketas + 6-asis + kapitonas iš sudėties (perrinkimas, ≤252 variantai). */
export function bestLineup(squad: LP[], rules: Rules): Lineup {
  const m = rules.multipliers;
  const coach = squad.find((p) => p.pos.includes("HC")) ?? null;
  const players = squad.filter((p) => !p.pos.includes("HC"));
  const k = Math.min(rules.starters, players.length);
  let best: { starters: LP[]; slots: Record<string, Slot>; formation: Record<Slot, number> | null; score: number } | null = null;

  for (const st of combinations(players, k)) {
    let slots: Record<string, Slot> | null = null;
    let formation: Record<Slot, number> | null = null;
    if (k === rules.starters) {
      for (const f of rules.formations) {
        slots = assignSlots(st, f);
        if (slots) { formation = f; break; }
      }
      if (!slots) continue;
    } else {
      slots = Object.fromEntries(st.map((p) => [p.id, (p.pos[0] as Slot)]));
    }
    const ids = new Set(st.map((p) => p.id));
    const rest = players.filter((p) => !ids.has(p.id));
    const cap = st.reduce((a, b) => (b.proj > a.proj ? b : a));
    const six = rest.length ? rest.reduce((a, b) => (b.proj > a.proj ? b : a)) : null;
    let score = st.reduce((s, p) => s + p.proj * m.starter, 0) + cap.proj * (m.captain - m.starter);
    if (six) score += six.proj * m.sixth_man;
    score += rest.filter((p) => p !== six).reduce((s, p) => s + p.proj * m.bench, 0);
    if (!best || score > best.score + 1e-9) best = { starters: st, slots, formation, score };
  }

  if (!best) {
    // Neįmanoma sudaryti leistino penketo (pvz. nepilna sudėtis) – grąžiname tuščią.
    return { starters: [], slots: {}, sixth: null, captain: null, safeCaptain: null,
             bench: players.map((p) => p.id), coach: coach?.id ?? null, formation: null,
             points: (coach?.proj ?? 0) * m.coach };
  }
  const ids = new Set(best.starters.map((p) => p.id));
  const rest = players.filter((p) => !ids.has(p.id)).sort((a, b) => b.proj - a.proj);
  const captain = best.starters.reduce((a, b) => (b.proj > a.proj ? b : a)).id;
  return {
    starters: [...best.starters].sort((a, b) => b.proj - a.proj).map((p) => p.id),
    slots: best.slots,
    sixth: rest[0]?.id ?? null,
    captain,
    safeCaptain: pickSafeCaptain(best.starters, captain),
    bench: rest.slice(1).map((p) => p.id),
    coach: coach?.id ?? null,
    formation: best.formation,
    points: Math.round((best.score + (coach?.proj ?? 0) * m.coach) * 10) / 10,
  };
}
