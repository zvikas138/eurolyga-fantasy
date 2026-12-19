import { useSyncExternalStore } from "react";
import type { InjuryStatus, UserState } from "./types";

const KEY = "elf-user-v1";

const empty = (): UserState => ({
  version: 1, squad: [], bank: null, transfersLeft: 4, injuryOverrides: {}, priceOverrides: {},
  updatedAt: new Date().toISOString(),
});

function load(): UserState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...empty(), ...JSON.parse(raw) };
  } catch { /* sugadinti duomenys – pradedame iš naujo */ }
  return empty();
}

let state: UserState = load();
const listeners = new Set<() => void>();

function set(next: Partial<UserState>) {
  state = { ...state, ...next, updatedAt: new Date().toISOString() };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* pilna atmintis */ }
  listeners.forEach((l) => l());
}

export function useUser(): UserState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

export const actions = {
  addToSquad(id: string) { if (!state.squad.includes(id)) set({ squad: [...state.squad, id] }); },
  removeFromSquad(id: string) { set({ squad: state.squad.filter((x) => x !== id) }); },
  setSquad(ids: string[]) { set({ squad: ids }); },
  setBank(bank: number | null) { set({ bank }); },
  /** Prasidėjus naujam turui mainų skaičius atstatomas į taisyklėse nurodytą (pvz. 4). */
  syncRound(round: number | null, perRound: number) {
    if (round == null || state.transfersRound === round) return;
    set({ transfersRound: round, transfersLeft: state.transfersRound == null ? state.transfersLeft : perRound });
  },
  setTransfersLeft(n: number) { set({ transfersLeft: Math.max(0, Math.min(11, n)) }); },
  /** Atlikti mainus: pakeičia sudėtį, koreguoja banką ir likusius mainus. */
  applyMoves(moves: { out: string; in: string }[], bankAfter: number) {
    let squad = [...state.squad];
    for (const m of moves) squad = squad.map((id) => (id === m.out ? m.in : id));
    set({ squad, bank: bankAfter, transfersLeft: Math.max(0, state.transfersLeft - moves.length) });
  },
  setInjury(id: string, status: InjuryStatus | null) {
    const o = { ...state.injuryOverrides };
    if (status === null) delete o[id]; else o[id] = status;
    set({ injuryOverrides: o });
  },
  setPrice(id: string, price: number | null) {
    const o = { ...state.priceOverrides };
    if (price === null || Number.isNaN(price)) delete o[id]; else o[id] = price;
    set({ priceOverrides: o });
  },
  exportJson(): string { return JSON.stringify(state, null, 1); },
  importJson(text: string) {
    const obj = JSON.parse(text);
    if (!obj || obj.version !== 1 || !Array.isArray(obj.squad)) throw new Error("Netinkamas failas");
    set({ ...empty(), ...obj });
  },
  reset() { set(empty()); },
  /** Pataiso išsaugoto turo kapitoną (jei žaidime buvo pasirinktas kitas). */
  setRecordCaptain(round: number, id: string) {
    const rec = state.history?.[String(round)];
    if (!rec) return;
    // Jei naujas kapitonas buvo ne penkete – sukeičiame jį su buvusiu kapitonu.
    let starters = rec.starters, sixth = rec.sixth;
    if (!starters.includes(id) && rec.captain) {
      starters = starters.map((x) => (x === rec.captain ? id : x));
      if (sixth === id) sixth = rec.captain;
    }
    set({ history: { ...state.history, [String(round)]: { ...rec, starters, sixth, captain: id } } });
  },
};

/** Išsaugo (perrašo) mano komandos įrašą turui, jei jis pasikeitė. Kviečiama tik iki termino. */
export function saveRoundRecord(rec: import("./types").MyRoundRecord) {
  const prev = state.history?.[String(rec.round)];
  const same = prev && JSON.stringify({ ...prev, savedAt: "" }) === JSON.stringify({ ...rec, savedAt: "" });
  if (same) return;
  // Laikome paskutinius 40 turų.
  const hist = { ...(state.history ?? {}), [String(rec.round)]: rec };
  const keys = Object.keys(hist).sort((a, b) => +a - +b);
  for (const k of keys.slice(0, Math.max(0, keys.length - 40))) delete hist[k];
  set({ history: hist });
}
