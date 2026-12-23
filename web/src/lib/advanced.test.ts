import { describe, expect, it } from "vitest";
import { gameVerdict } from "./advanced";
import { parseHeader, shouldPoll } from "./live";

describe("gameVerdict", () => {
  it("lygina su vidurkiu pagal minutes", () => {
    expect(gameVerdict(25, 25, 10, 25)).toBe("hot");
    expect(gameVerdict(0, 25, 12, 25)).toBe("cold");
    expect(gameVerdict(11, 25, 10, 25)).toBe("steady");
    expect(gameVerdict(4, 5, 15, 30)).toBe("steady"); // mažai minučių – mažas lūkestis
    expect(gameVerdict(10, 20, null, null)).toBe("steady");
  });
});

describe("live", () => {
  it("parseHeader – kėliniai iš kaupiamų rezultatų", () => {
    const h = parseHeader({ Live: false, ScoreA: "91", ScoreB: "103", Quarter: "", GameTime: "40:00", RemainingPartialTime: "00:00",
      ScoreQuarter1A: 26, ScoreQuarter2A: 50, ScoreQuarter3A: 71, ScoreQuarter4A: 91,
      ScoreQuarter1B: 20, ScoreQuarter2B: 49, ScoreQuarter3B: 76, ScoreQuarter4B: 103 })!;
    expect(h.final).toBe(true);
    expect(h.quarters).toEqual([[26, 20], [24, 29], [21, 27], [20, 27]]);
    expect(parseHeader(null)).toBeNull();
  });
  it("shouldPoll", () => {
    const t = new Date("2026-12-23T18:00:00Z").getTime();
    expect(shouldPoll("2026-12-23T18:00:00Z", false, t - 3600_000)).toBe(false);
    expect(shouldPoll("2026-12-23T18:00:00Z", false, t + 60_000)).toBe(true);
    expect(shouldPoll("2026-12-23T18:00:00Z", true, t + 60_000)).toBe(false);
  });
});

import { parseBoxFull } from "./live";
describe("parseBoxFull", () => {
  it("žaidėjai ir komandų sumos", () => {
    const b = parseBoxFull({ Stats: [{ PlayersStats: [{ Player_ID: "P007975   ", Team: "PAN", Player: "X", Minutes: "28:04", Points: 16,
      OffensiveRebounds: 1, DefensiveRebounds: 2, TotalRebounds: 3, FoulsReceived: 7, BlocksAgainst: 1, Plusminus: -2 }],
      totr: { Minutes: "200:00", Points: 91, TotalRebounds: 25 } }] });
    expect(b.players[0]).toMatchObject({ id: "007975", team: "PAN", min: 28.1, pts: 16, oreb: 1, dreb: 2, fd: 7, blka: 1, pm: -2 });
    expect(b.totals.PAN.pts).toBe(91);
  });
});

import { liveWinProb, minutesLeft, pbpTrail } from "./live";
describe("liveWinProb", () => {
  it("prieš rungtynes ~ prognozė, pabaigoje – rezultatas", () => {
    expect(liveWinProb(0, 0, 0, 0)).toBeCloseTo(0.5, 5);
    expect(liveWinProb(0, 0, 0, 5)).toBeGreaterThan(0.6);
    expect(liveWinProb(80, 70, 39.5, -5)).toBeGreaterThan(0.97);
    expect(liveWinProb(70, 80, 40, 5)).toBe(0);
    expect(liveWinProb(49, 57, 20, 0)).toBeLessThan(0.2);
    expect(liveWinProb(49, 57, 20, 0)).toBeGreaterThan(0.1);
  });
  it("pratęsimai", () => {
    expect(minutesLeft(40, true)).toBe(5);
    expect(minutesLeft(42, false)).toBeCloseTo(3, 5);
    expect(minutesLeft(45, false)).toBe(0);
  });
  it("pbpTrail", () => {
    const t = pbpTrail({ FirstQuarter: [{ MARKERTIME: "09:30", POINTS_A: 2, POINTS_B: 0 }], SecondQuarter: [{ MARKERTIME: "05:00", POINTS_A: 20, POINTS_B: 22 }] });
    expect(t).toEqual([{ t: 0, h: 0, a: 0 }, { t: 0.5, h: 2, a: 0 }, { t: 15, h: 20, a: 22 }]);
  });
});

describe("parseHeader pertraukoje", () => {
  it("nežaistas kėlinys neįtraukiamas", () => {
    const h = parseHeader({ Live: true, ScoreA: "49", ScoreB: "57", Quarter: "", GameTime: "20:00",
      ScoreQuarter1A: 23, ScoreQuarter2A: 49, ScoreQuarter3A: 0, ScoreQuarter4A: 0,
      ScoreQuarter1B: 25, ScoreQuarter2B: 57, ScoreQuarter3B: 0, ScoreQuarter4B: 0 })!;
    expect(h.quarters).toEqual([[23, 25], [26, 32]]);
    expect(h.elapsed).toBe(20);
  });
});
