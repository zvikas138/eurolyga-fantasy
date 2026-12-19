import { describe, expect, it } from "vitest";
import rulesJson from "../../../data/rules.json";
import type { Pos, Rules } from "../types";
import { assignSlots, bestLineup, type LP } from "./lineup";
import { recommendPlan, squadPoints, squadValid, suggestTransfers, type LPH } from "./transfers";

const rules = rulesJson as unknown as Rules;
let n = 0;
const P = (pos: Pos[], proj: number, price = 8, team = "T" + (n % 5), std = 5): LPH => ({
  id: "p" + ++n, pos, proj, projR: [proj], price, team, std,
});

function squad(): LPH[] {
  n = 0;
  return [
    P(["G"], 20), P(["G"], 15), P(["G"], 10), P(["G"], 5),
    P(["F"], 18), P(["F"], 12), P(["F"], 8), P(["F"], 4),
    P(["C"], 16), P(["C"], 6),
    P(["HC"], 10),
  ];
}

describe("assignSlots", () => {
  it("palaiko kelias pozicijas", () => {
    const pl = [{ id: "a", pos: ["G", "F"] as Pos[] }, { id: "b", pos: ["G"] as Pos[] }];
    expect(assignSlots(pl, { G: 1, F: 1, C: 0 })).toEqual({ b: "G", a: "F" });
    expect(assignSlots(pl, { G: 0, F: 0, C: 2 })).toBeNull();
  });
});

describe("bestLineup", () => {
  it("parenka leistiną formaciją, kapitoną ir 6-ąjį", () => {
    const sq = squad();
    const lu = bestLineup(sq, rules);
    expect(lu.starters).toHaveLength(5);
    expect(rules.formations).toContainEqual(lu.formation);
    // 6 geriausi (G20, F18, C16, G15, F12, G10) – penketas + 6-asis (6-asis gauna 100 %,
    // todėl kuris iš G10/F12 yra 6-asis – nesvarbu). Kapitonas G20 (p1).
    expect(new Set([...lu.starters, lu.sixth])).toEqual(new Set(["p1", "p5", "p9", "p2", "p6", "p3"]));
    expect(lu.captain).toBe("p1");
    // Taškai: 20*2 + 18+16+15+12 + 10 (6-asis) + 0.5*(8+5+4+6) + 10 (treneris)
    expect(lu.points).toBeCloseTo(40 + 61 + 10 + 11.5 + 10, 1);
  });

  it("siūlo kitą, saugesnį kapitoną", () => {
    const sq = squad();
    sq[0].std = 30; // labai nepastovus
    const lu = bestLineup(sq, rules);
    expect(lu.captain).toBe("p1");
    expect(lu.safeCaptain).not.toBe("p1");
  });

  it("nežaidžiantis žaidėjas (0 tšk.) nepatenka į penketą", () => {
    const sq = squad();
    sq[0].proj = 0;
    const lu = bestLineup(sq, rules);
    expect(lu.starters).not.toContain("p1");
  });

  it("formacija 1-3-1 su trimis puolėjais, kai jie geriausi", () => {
    n = 0;
    const sq: LP[] = [
      P(["G"], 30), P(["G"], 1), P(["G"], 1), P(["G"], 1),
      P(["F"], 25), P(["F"], 24), P(["F"], 23), P(["F"], 22),
      P(["C"], 20), P(["C"], 1), P(["HC"], 5),
    ];
    const lu = bestLineup(sq, rules);
    expect(lu.formation).toEqual({ G: 1, F: 3, C: 1 });
  });
});

describe("transfers", () => {
  it("randa akivaizdų mainą pagal biudžetą", () => {
    const sq = squad();
    const star = { ...P(["G"], 40, 12, "X"), id: "star" };
    const tooExpensive = { ...P(["G"], 60, 50, "Y"), id: "rich" };
    const plans = suggestTransfers({ squad: sq, pool: [star, tooExpensive], bank: 4, maxTransfers: 2, rules });
    expect(plans[0].moves[0].in).toBe("star");
    expect(plans[0].moves[0].out).toBe("p4"); // pigiausiai prarandama
    expect(plans[0].gain).toBeGreaterThan(0);
    expect(plans.flatMap((p) => p.moves.map((m) => m.in))).not.toContain("rich");
  });

  it("neviršija klubo ribos", () => {
    const sq = squad().map((p) => ({ ...p, team: p.pos.includes("HC") ? "Z" : "A" }));
    // 10 žaidėjų iš A – neteisinga sudėtis; mainai turi grąžinti tik teisingas sudėtis
    const pool = [P(["G"], 50, 1, "A"), P(["G"], 45, 1, "B")];
    const plans = suggestTransfers({ squad: sq, pool, bank: 10, maxTransfers: 1, rules });
    expect(plans).toHaveLength(0); // bet kuris 1 mainas palieka 9 iš A
  });

  it("squadValid ir horizontas", () => {
    const sq = squad();
    expect(squadValid(sq, rules)).toBe(true);
    expect(squadValid(sq.slice(1), rules)).toBe(false);
    const two = sq.map((p) => ({ ...p, projR: [p.proj, p.proj] }));
    expect(squadPoints(two, rules)).toBeCloseTo(2 * squadPoints(sq, rules), 1);
  });

  it("recommendPlan ima tik vertingus papildomus mainus", () => {
    const plans = [
      { moves: [], points: 0, gain: 5, bankAfter: 0 },
      { moves: [], points: 0, gain: 5.5, bankAfter: 0 },
    ];
    expect(recommendPlan(plans)?.gain).toBe(5);
  });
});

describe("daug mainų", () => {
  it("su 11 mainų pasiekia visiškai naują (idealią) sudėtį", () => {
    const sq = squad();
    // Nauja sudėtis: visi geresni, tie patys kainos, skirtingi klubai.
    let k = 0;
    const Q = (pos: Pos[], proj: number): LPH => ({ id: "n" + ++k, pos, proj, projR: [proj], price: 8, team: "N" + (k % 5), std: 5 });
    const target = [Q(["G"], 30), Q(["G"], 29), Q(["G"], 28), Q(["G"], 27), Q(["F"], 30), Q(["F"], 29), Q(["F"], 28),
                    Q(["F"], 27), Q(["C"], 30), Q(["C"], 29), Q(["HC"], 25)];
    const plans = suggestTransfers({ squad: sq, pool: target, bank: 0, maxTransfers: 11, rules, beam: 3,
                                     seeds: [target.map((p) => p.id)] });
    const last = plans[plans.length - 1];
    expect(last.moves).toHaveLength(11);
    expect(new Set(last.moves.map((m) => m.in))).toEqual(new Set(target.map((p) => p.id)));
    // treneris keičiamas į trenerį
    expect(last.moves.find((m) => m.in === "n11")!.out).toBe("p11");
    expect(last.bankAfter).toBe(0);
    // planai didėja: daugiau mainų – daugiau taškų
    for (let i = 1; i < plans.length; i++) expect(plans[i].points).toBeGreaterThan(plans[i - 1].points);
  });

  it("su 4 mainais tikslinė sudėtis (11 skirtumų) nenaudojama", () => {
    const sq = squad();
    const tgt = squad().map((p) => ({ ...p, id: "t" + p.id }));
    const plans = suggestTransfers({ squad: sq, pool: tgt, bank: 0, maxTransfers: 4, rules, seeds: [tgt.map((p) => p.id)] });
    expect(plans.every((p) => p.moves.length <= 4)).toBe(true);
  });
});
