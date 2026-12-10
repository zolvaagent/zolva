import { describe, expect, it } from "vitest";

import { parseRangeQuery, pieceLevels, pieceWeights, RANGE_TEST_HORIZON_HOURS, testRange, type RangeQuery } from "./range-test";

const START = 1_790_000_000 - (1_790_000_000 % 3600);
const buy = (fromPct: number, toPct: number, pieces = 2, shape: RangeQuery["shape"] = "even"): RangeQuery => ({ side: "buy", fromPct, toPct, pieces, shape });

describe("parseRangeQuery", () => {
  it("reads a link and defaults pieces to 4 (auto)", () => {
    expect(parseRangeQuery({ side: "buy", from: "5", to: "15", pieces: "auto" })).toEqual({ query: { side: "buy", fromPct: 5, toPct: 15, pieces: 4, shape: "even" } });
    expect(parseRangeQuery({ side: "SELL", from: "3", to: "8", shape: "FAR" })).toEqual({ query: { side: "sell", fromPct: 3, toPct: 8, pieces: 4, shape: "far" } });
  });

  it("starts the range at the current price when a Tidewell link leaves out from", () => {
    expect(parseRangeQuery({ side: "buy", to: "10", pieces: "5", shape: "fast" })).toEqual({ query: { side: "buy", fromPct: 0, toPct: 10, pieces: 5, shape: "fast" } });
  });

  it("explains a bad link in plain words", () => {
    expect(parseRangeQuery({ side: "short" })).toEqual({ error: "side must be buy or sell." });
    expect("error" in parseRangeQuery({ from: "15", to: "5" })).toBe(true);
    expect("error" in parseRangeQuery({ from: "5", to: "95" })).toBe(true);
    expect("error" in parseRangeQuery({ from: "5", to: "10", pieces: "0" })).toBe(true);
    expect(parseRangeQuery({ to: "10", shape: "spiral" })).toEqual({ error: "shape must be even, fast or far." });
  });
});

describe("pieceLevels", () => {
  it("spaces pieces evenly from the near edge to the far edge", () => {
    expect(pieceLevels(100, buy(10, 20, 3))).toEqual([90, 85, 80]);
    pieceLevels(100, { side: "sell", fromPct: 10, toPct: 20, pieces: 2, shape: "even" }).forEach((level, i) => expect(level).toBeCloseTo([110, 120][i], 10));
    expect(pieceLevels(100, buy(10, 20, 1))).toEqual([85]);
  });
});

describe("pieceWeights", () => {
  it("splits the money evenly, most near the price (fast) or most at the far edge (far)", () => {
    expect(pieceWeights(buy(0, 10, 4))).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(pieceWeights(buy(0, 10, 4, "fast"))).toEqual([0.4, 0.3, 0.2, 0.1]);
    expect(pieceWeights(buy(0, 10, 4, "far"))).toEqual([0.1, 0.2, 0.3, 0.4]);
    expect(pieceWeights(buy(0, 10, 1, "far"))).toEqual([1]);
  });
});

describe("testRange", () => {
  it("weights the outcome by the shape", () => {
    // Placed at 100: only the near piece (95) fills, then 110 to the horizon. Far piece (90) never fills.
    const closes = [100, 94, ...new Array(RANGE_TEST_HORIZON_HOURS - 1).fill(110)];
    const near = (shape: RangeQuery["shape"]) => testRange(closes, START, buy(5, 10, 2, shape), 1)!.outcome.rangePct;
    // fast: 2/3 bought at 95, 1/3 kept as cash; far: 1/3 bought, 2/3 cash.
    expect(near("fast")).toBeCloseTo(((2 / 3 / 95) * 110 + 1 / 3) * 100 - 100, 10);
    expect(near("far")).toBeCloseTo(((1 / 3 / 95) * 110 + 2 / 3) * 100 - 100, 10);
    expect(near("fast")).toBeGreaterThan(near("even"));
  });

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
    const sell = testRange([100, 112, ...new Array(RANGE_TEST_HORIZON_HOURS - 1).fill(90)], START, { side: "sell", fromPct: 10, toPct: 20, pieces: 2, shape: "even" }, 1)!;
    // Half sold at 110, half still held at 90.
    expect(sell.filledAny).toBe(1);
    expect(sell.filledAll).toBe(0);
    expect(sell.outcome.rangePct).toBeCloseTo((0.5 * 110 + 0.5 * 90) - 100, 10);
    expect(sell.outcome.holdPct).toBeCloseTo(-10, 10);
    expect(sell.after).toMatchObject({ judged: 1, bounced: 1 });
  });
});
