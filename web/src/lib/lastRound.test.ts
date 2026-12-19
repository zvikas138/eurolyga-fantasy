import { describe, expect, it } from "vitest";
import rulesJson from "../../../data/rules.json";
import type { AppData } from "../data";
import type { Player, Pos, Rules, UserState } from "../types";
import { lastRound } from "./lastRound";

const rules = rulesJson as unknown as Rules;
const pos: Pos[] = ["G", "G", "G", "G", "F", "F", "F", "F", "C", "C", "HC"];
const players = pos.map((p, i) => ({
  id: "p" + i, name: "P" + i, team: "T" + (i % 5), pos: [p], price: 8,
  log: i === 3 ? [] : [{ r: 18, opp: "X", h: true, w: true, min: 20, pir: 10, fp: 10 + i }],
})) as unknown as Player[];
const data = {
  players, byId: new Map(players.map((p) => [p.id, p])), rules,
  schedule: { rounds: [{ round: 18, started: true, played: true, games: [] }, { round: 19, started: false, played: false, games: [] }] },
} as unknown as AppData;
const ids = players.map((p) => p.id);

describe("lastRound", () => {
  it("su išsaugota sudėtimi skaičiuoja koeficientus", () => {
    const user = { squad: ids, history: { "18": { round: 18, savedAt: "", squad: ids, starters: ["p0", "p1", "p4", "p5", "p8"],
      sixth: "p2", captain: "p8", coach: "p10", projected: 70 } } } as unknown as UserState;
    const lr = lastRound(data, user)!;
    expect(lr.round).toBe(18);
    // penketas 10+11+14+15+18, kapitonas p8 dar kartą 18, 6-as 12, suolas (13+0+16+17+19)*0.5, treneris 20
    expect(lr.total).toBeCloseTo(10 + 11 + 14 + 15 + 18 + 18 + 12 + (16 + 17 + 19) * 0.5 + 20, 5);
    expect(lr.rows[0].id).toBe("p8");
    expect(lr.rows.find((r) => r.id === "p3")!.played).toBe(false);
    expect(lr.best).toBeGreaterThanOrEqual(lr.total!);
  });
  it("be išsaugotos sudėties – suma be koeficientų", () => {
    const user = { squad: ids, history: {} } as unknown as UserState;
    const lr = lastRound(data, user)!;
    expect(lr.total).toBeNull();
    expect(lr.raw).toBe(players.reduce((s, p, i) => s + (i === 3 ? 0 : 10 + i), 0));
  });
});
