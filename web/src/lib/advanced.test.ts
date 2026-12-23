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
