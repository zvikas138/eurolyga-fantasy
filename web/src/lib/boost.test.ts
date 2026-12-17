import { describe, expect, it } from "vitest";
import rulesJson from "../../../data/rules.json";
import type { Rules } from "../types";
import { absenceBoosts } from "./boost";
import { squadPoints, suggestTransfers, type LPH } from "./transfers";

const rules = rulesJson as unknown as Rules;
const T = (id: string, pos: string, base: number, rot = 1, absent = 0) => ({ id, pos, base, rot, absent });
const tot = (m: Map<string, [string, number][]>, id: string) => (m.get(id) ?? []).reduce((s, [, v]) => s + v, 0);

describe("absenceBoosts (tas pats kaip Python)", () => {
  it("paskirsto alpha dalį, tos pačios pozicijos – daugiau", () => {
    const b = absenceBoosts([T("star", "G", 20, 1, 1), T("g2", "G", 10), T("f1", "F", 10), T("c1", "C", 10)], 0.5, 3);
    expect(b.has("star")).toBe(false);
    expect(tot(b, "g2") + tot(b, "f1") + tot(b, "c1")).toBeCloseTo(10, 6);
    expect(tot(b, "g2")).toBeCloseTo(6, 6);
  });
  it("seniai nežaidžiantis (rot=0) neskaičiuojamas", () => {
    expect(absenceBoosts([T("x", "G", 20, 0, 1), T("g2", "G", 10)], 0.5, 3).size).toBe(0);
  });
});

describe("horizonto svoriai", () => {
  let n = 0;
  const P = (pos: string, r: number[], price = 8): LPH => ({
    id: "p" + ++n, pos: [pos as "G"], proj: r[0], projR: r, price, team: "T" + (n % 5), std: 5,
  });
  const squad = () => {
    n = 0;
    return [P("G", [20, 20]), P("G", [15, 15]), P("G", [10, 10]), P("G", [5, 5]),
            P("F", [18, 18]), P("F", [12, 12]), P("F", [8, 8]), P("F", [4, 4]),
            P("C", [16, 16]), P("C", [6, 6]), P("HC", [10, 10])];
  };
  it("svoriai taikomi turams", () => {
    const sq = squad();
    const one = squadPoints(sq.map((p) => ({ ...p, projR: [p.projR[0]] })), rules);
    expect(Math.abs(squadPoints(sq, rules, [1, 0.5]) - one * 1.5)).toBeLessThanOrEqual(0.1);
  });
  it("su ilgesniu horizontu renkasi ilgiau naudingą žaidėją", () => {
    const sq = squad();
    const shortTerm = { ...P("G", [30, 0]), id: "short" };   // vienas geras turas
    const longTerm = { ...P("G", [25, 25]), id: "long" };    // stabiliai geras
    const pool = [shortTerm, longTerm];
    const r1 = suggestTransfers({ squad: sq, pool, bank: 5, maxTransfers: 1, rules, weights: [1, 0] });
    const r2 = suggestTransfers({ squad: sq, pool, bank: 5, maxTransfers: 1, rules, weights: [1, 0.85] });
    expect(r1[0].moves[0].in).toBe("short");
    expect(r2[0].moves[0].in).toBe("long");
  });
});
