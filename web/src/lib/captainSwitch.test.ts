import { describe, expect, it } from "vitest";
import type { AppData } from "../data";
import type { MyRoundRecord, Player } from "../types";
import { captainAdvice, phi } from "./captainSwitch";

const later = "2030-01-01T18:00:00Z";
const P = (id: string, played: number | null, live?: number): Player => ({
  id, name: id, team: "T" + id, pos: ["G"], log: played == null ? [] : [{ r: 19, opp: "X", h: true, w: true, min: 30, pir: played, fp: played }],
  live: live == null ? undefined : { round: 19, proj: live, std: 7, utc: later, opp: "Y", home: true },
} as unknown as Player);
const mk = (ps: Player[]) => ({ byId: new Map(ps.map((p) => [p.id, p])) } as unknown as AppData);
const rec = (captain: string, starters: string[]) => ({ round: 19, captain, starters } as unknown as MyRoundRecord);
const now = new Date("2029-12-31T00:00:00Z").getTime();

describe("captainAdvice", () => {
  it("palikti kapitoną, jei jis jau surinko daug", () => {
    const a = captainAdvice(mk([P("mal", 20), P("tub", null, 18.9), P("car", null, 13)]), rec("mal", ["mal", "tub", "car"]), 19, now)!;
    expect(a.capPts).toBe(20);
    expect(a.options.map((o) => o.id)).toEqual(["tub", "car"]);
    expect(a.options[0].prob).toBeGreaterThan(0.4);
    expect(a.options[0].prob).toBeLessThan(0.5);
    expect(a.best).toBeNull();
  });
  it("perkelti, jei kapitonas surinko mažai", () => {
    const a = captainAdvice(mk([P("mal", 4), P("tub", null, 18.9)]), rec("mal", ["mal", "tub"]), 19, now)!;
    expect(a.best?.id).toBe("tub");
    expect(a.best?.ev).toBeCloseTo(14.9, 5);
  });
  it("jau prasidėjusių rungtynių žaidėjui kapitono perkelti negalima", () => {
    const a = captainAdvice(mk([P("mal", 4), P("tub", null, 18.9)]), rec("mal", ["mal", "tub"]), 19, new Date("2030-01-02").getTime())!;
    expect(a.options).toHaveLength(0);
  });
  it("phi", () => { expect(phi(0)).toBeCloseTo(0.5, 6); expect(phi(1.96)).toBeCloseTo(0.975, 3); });
});
