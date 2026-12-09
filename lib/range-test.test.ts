import { describe, expect, it } from "vitest";

import { parseRangeQuery, pieceLevels, RANGE_TEST_HORIZON_HOURS, testRange, type RangeQuery } from "./range-test";

const START = 1_790_000_000 - (1_790_000_000 % 3600);
const buy = (fromPct: number, toPct: number, pieces = 2): RangeQuery => ({ side: "buy", fromPct, toPct, pieces });

describe("parseRangeQuery", () => {
  it("reads a link and defaults pieces to 4 (auto)", () => {
    expect(parseRangeQuery({ side: "buy", from: "5", to: "15", pieces: "auto" })).toEqual({ query: { side: "buy", fromPct: 5, toPct: 15, pieces: 4 } });
    expect(parseRangeQuery({ side: "SELL", from: "3" })).toEqual({ query: { side: "sell", fromPct: 3, toPct: 3, pieces: 4 } });
  });

  it("explains a bad link in plain words", () => {
    expect(parseRangeQuery({ side: "short" })).toEqual({ error: "side must be buy or sell." });
    expect("error" in parseRangeQuery({ from: "15", to: "5" })).toBe(true);
    expect("error" in parseRangeQuery({ from: "5", to: "95" })).toBe(true);
    expect("error" in parseRangeQuery({ from: "5", to: "10", pieces: "0" })).toBe(true);
  });
});

describe("pieceLevels", () => {
  it("spaces pieces evenly from the near edge to the far edge", () => {
    expect(pieceLevels(100, buy(10, 20, 3))).toEqual([90, 85, 80]);
    pieceLevels(100, { side: "sell", fromPct: 10, toPct: 20, pieces: 2 }).forEach((level, i) => expect(level).toBeCloseTo([110, 120][i], 10));
    expect(pieceLevels(100, buy(10, 20, 1))).toEqual([85]);
  });
});

describe("testRange", () => {
  it("needs a full horizon after a placement", () => {
    expect(testRange(new Array(RANGE_TEST_HORIZON_HOURS).fill(100), START, buy(5, 10))).toBeNull();
  });

  it("never fills on a flat price, and then matches holding", () => {
    const result = testRange(new Array(RANGE_TEST_HORIZON_HOURS + 10).fill(100), START, buy(5, 10), 10)!;
    expect(result.placements).toBe(10);
    expect(result.filledAny).toBe(0);
    expect(result.medianHoursToFill).toBeNull();
    expect(result.outcome).toEqual({ rangePct: 0, holdPct: 0, rangeBetter: 0 });
  });

  it("places the order at the newest hours that still have a full horizon", () => {
    const closes = new Array(RANGE_TEST_HORIZON_HOURS + 5).fill(100);
    const result = testRange(closes, START, buy(5, 10), 3)!;
    expect(result.placements).toBe(3);
    expect(result.lastPlacement).toBe(START + 4 * 3600);
    expect(result.firstPlacement).toBe(START + 2 * 3600);
  });

  it("buys half at each level and compares with buying at once", () => {
    // One placement at index 0: price 100, then 85 (fills both 95 and 90), then 110 to the horizon.
    const closes = [100, 85, ...new Array(RANGE_TEST_HORIZON_HOURS - 1).fill(110)];
    const result = testRange(closes, START, buy(5, 10), 1)!;
    expect(result.placements).toBe(1);
    expect(result.filledAll).toBe(1);
    expect(result.medianHoursToFill).toBe(1);
    // Half the money bought at 95, half at 90, worth 110 at the end.
    const expected = (0.5 / 95 + 0.5 / 90) * 110 * 100 - 100;
    expect(result.outcome.rangePct).toBeCloseTo(expected, 10);
    expect(result.outcome.holdPct).toBeCloseTo(10, 10);
    expect(result.outcome.rangeBetter).toBe(1);
    // 24 hours after the first fill the close (110) is back above the first level (95): a bounce.
    expect(result.after).toMatchObject({ judged: 1, bounced: 1, kept: 0 });
  });

  it("keeps unfilled money as cash, and a sell keeps unfilled tokens", () => {
    const closes = [100, 96, ...new Array(RANGE_TEST_HORIZON_HOURS - 1).fill(80)];
    const result = testRange(closes, START, buy(5, 10), 1)!;
    // The close of 80 reaches both levels at hour 2: everything fills.
    expect(result.filledAll).toBe(1);
    const sell = testRange([100, 112, ...new Array(RANGE_TEST_HORIZON_HOURS - 1).fill(90)], START, { side: "sell", fromPct: 10, toPct: 20, pieces: 2 }, 1)!;
    // Half sold at 110, half still held at 90.
    expect(sell.filledAny).toBe(1);
    expect(sell.filledAll).toBe(0);
    expect(sell.outcome.rangePct).toBeCloseTo((0.5 * 110 + 0.5 * 90) - 100, 10);
    expect(sell.outcome.holdPct).toBeCloseTo(-10, 10);
    expect(sell.after).toMatchObject({ judged: 1, bounced: 1 });
  });
});
