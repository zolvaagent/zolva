import { describe, expect, it } from "vitest";

import { joinParts, marketFromRows, olderPart, RECENT_HOURS, splitPoint, type RawToken } from "./market-build";

const H = 3600;
const LATEST = 1_796_000_000 - (1_796_000_000 % H);
const HOURS = 1400;
const START = LATEST - (HOURS - 1) * H;
const FROM = START - 24 * H;
const LOAD_FROM = FROM - 2 * 86_400;

/** Two tokens with a wave, a spike (so the outlier filter has work), a gap, and perps funding. */
function fullRows(): RawToken[] {
  const candles = (base: number, perps: boolean) => {
    const out: RawToken["candles"] = [];
    for (let t = LOAD_FROM; t <= LATEST; t += H) {
      if ((t / H) % 97 === 0) continue; // a missing hour now and then
      const close = base * (1 + 0.05 * Math.sin(t / H / 30)) * ((t / H) % 501 === 0 ? 3 : 1); // an outlier spike
      out.push(perps ? [t, close, 0.00001 * Math.cos(t / H), 1000 + (t / H) % 7] : [t, close]);
    }
    return out;
  };
  return [
    { address: "0xbtc", symbol: "BTC-PERP", name: "Bitcoin", assetClass: "crypto", venue: "lighter", candles: candles(60_000, true) },
    { address: "0xnvda", symbol: "NVDA", name: "NVIDIA", assetClass: "stock", venue: "uniswap", candles: candles(150, false) },
  ];
}
const trim = (rows: RawToken[]) => rows.map((row) => ({ ...row, candles: row.candles.filter((candle) => candle[0] >= FROM) }));
const recentPart = (rows: RawToken[], cutoff: number) => rows.map((row) => ({ ...row, candles: row.candles.filter((candle) => candle[0] >= cutoff) }));

describe("splitPoint", () => {
  it("is a UTC midnight at least RECENT_HOURS before the newest hour, and at most a day more", () => {
    for (let latest = LATEST; latest < LATEST + 2 * 86_400; latest += H) {
      const cut = splitPoint(latest);
      expect(cut % 86_400).toBe(0);
      expect(latest - cut).toBeGreaterThanOrEqual(RECENT_HOURS * H);
      expect(latest - cut).toBeLessThan((RECENT_HOURS + 24) * H);
    }
  });
});

describe("the runner's split load", () => {
  const rows = fullRows();
  const cutoff = splitPoint(LATEST);

  it("joins the cached older part and the fresh part into exactly the market of a full load", () => {
    const joined = joinParts(olderPart(rows, cutoff), recentPart(rows, cutoff), cutoff, FROM)!;
    expect(joined).toEqual(trim(rows));
    expect(marketFromRows(joined, START, LATEST, HOURS)).toEqual(marketFromRows(trim(rows), START, LATEST, HOURS));
  });

  it("uses the fresh value when a recent candle was repaired after the cache was filled", () => {
    const repaired = rows.map((row) => ({ ...row, candles: row.candles.map((candle) => (candle[0] === LATEST - 5 * H ? ([candle[0], candle[1] * 1.01, ...candle.slice(2)] as RawToken["candles"][number]) : candle)) }));
    const joined = joinParts(olderPart(rows, cutoff), recentPart(repaired, cutoff), cutoff, FROM)!;
    expect(marketFromRows(joined, START, LATEST, HOURS)).toEqual(marketFromRows(trim(repaired), START, LATEST, HOURS));
  });

  it("refuses to join when a token was added or removed, or a fresh candle is older than the split", () => {
    const extra: RawToken = { address: "0xnew", symbol: "NEW", name: "New", candles: [[LATEST, 1]] };
    expect(joinParts(olderPart(rows, cutoff), [...recentPart(rows, cutoff), extra], cutoff, FROM)).toBeNull();
    expect(joinParts(olderPart(rows, cutoff), recentPart(rows, cutoff).slice(1), cutoff, FROM)).toBeNull();
    expect(joinParts(olderPart(rows, cutoff), recentPart(rows, cutoff - H), cutoff, FROM)).toBeNull();
  });
});
