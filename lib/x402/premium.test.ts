import { describe, expect, it } from "vitest";

import { parseBacktestRequest, runBacktest, scanMarkets, type MarketData } from "./premium";

const HOURS = 24 * 32;

/** A smooth wave plus a trend, so strategies trade and indicators move. */
function wave(base: number, amplitude: number, trend: number, period = 30): number[] {
  return Array.from({ length: HOURS }, (_, i) => base * (1 + trend * (i / HOURS)) + amplitude * Math.sin((2 * Math.PI * i) / period));
}

const dipping = wave(100, 2, 0);
// The last hours fall hard: a deep dip at the latest close.
for (let i = HOURS - 4; i < HOURS; i++) dipping[i] = 100 - (i - (HOURS - 5)) * 4;

const market: MarketData = {
  startTs: 1_790_000_000 - ((1_790_000_000 % 3600) || 0),
  hours: HOURS,
  tokens: [
    { address: "0xaaa", symbol: "NVDA", name: "NVIDIA", assetClass: "stock", closes: wave(180, 4, 0.1) },
    { address: "0xbbb", symbol: "TSLA", name: "Tesla", assetClass: "stock", closes: dipping },
    { address: "0xccc", symbol: "ETH", name: "Ether", assetClass: "crypto", closes: wave(2300, 40, -0.05) },
    // Too new to scan: only a day of prices.
    { address: "0xddd", symbol: "NEW", name: "Newcomer", assetClass: "stock", closes: [...Array(HOURS - 24).fill(null), ...Array(24).fill(10)] },
  ],
};

describe("scanMarkets", () => {
  it("lists every market with enough history, deepest dip first", () => {
    const scan = scanMarkets(market);
    expect(scan.markets.map((row) => row.symbol)).not.toContain("NEW");
    expect(scan.markets[0].symbol).toBe("TSLA");
    expect(scan.markets[0].zscore48h).toBeLessThan(-2.5);
    expect(scan.markets[0].trend24h).toBe("below");
    for (const row of scan.markets) {
      expect(row.rsi14h).toBeGreaterThanOrEqual(0);
      expect(row.rsi14h).toBeLessThanOrEqual(100);
    }
    expect(scan.asOf).toBe(new Date((market.startTs + (HOURS - 1) * 3600) * 1000).toISOString());
  });
});

describe("parseBacktestRequest", () => {
  it("accepts symbols or addresses from the allowlist and fills defaults", () => {
    const parsed = parseBacktestRequest({ strategy: "momentum", markets: ["nvda", "0xccc"] }, market);
    expect(parsed.errors).toEqual([]);
    expect(parsed.request).toEqual({ strategy: "momentum", rules: null, tokens: ["0xaaa", "0xccc"], capital: 10_000, maxPositionPct: 33, stopLossPct: 8, days: 30, compact: false, venue: "spot" });
  });

  it("refuses unknown markets, too many markets and out of range settings", () => {
    expect(parseBacktestRequest({ strategy: "momentum", markets: ["0x1234"] }, market).errors.join(" ")).toMatch(/Unknown market/);
    expect(parseBacktestRequest({ strategy: "momentum", markets: ["NVDA", "TSLA", "ETH", "NEW"] }, market).errors.join(" ")).toMatch(/1 to 3/);
    expect(parseBacktestRequest({ strategy: "yolo", markets: ["NVDA"] }, market).errors.join(" ")).toMatch(/strategy/);
    expect(parseBacktestRequest({ strategy: "momentum", markets: ["NVDA"], stopLossPct: 90, days: 2.5 }, market).errors).toHaveLength(2);
  });

  it("checks custom rules with the Studio's parser", () => {
    expect(parseBacktestRequest({ strategy: "custom", markets: ["NVDA"], rules: { entry: {} } }, market).errors.join(" ")).toMatch(/rules:/);
  });
});

describe("runBacktest", () => {
  it("replays the requested days and compares with holding", () => {
    const parsed = parseBacktestRequest({ strategy: "mean_reversion", markets: ["NVDA", "ETH"], days: 14 }, market);
    const report = runBacktest(parsed.request!, market);
    expect(report.settings.markets).toEqual(["NVDA", "ETH"]);
    expect(Date.parse(report.to) - Date.parse(report.from)).toBe((14 * 24 - 1) * 3600 * 1000);
    expect(report.result.edgePts).toBeCloseTo(report.result.returnPct - report.result.holdReturnPct, 1);
    for (const trade of report.trades) {
      expect(["NVDA", "ETH"]).toContain(trade.market);
      expect(typeof trade.reasoning).toBe("string");
    }
    expect(report.equity.at(-1)![1]).toBeCloseTo(report.result.finalEquity, 1);
  });

  it("holds the same markets over the whole window (regression: the cost was passed as the end index)", () => {
    const report = runBacktest(parseBacktestRequest({ strategy: "momentum", markets: ["NVDA", "ETH"], days: 30 }, market).request!, market);
    const from = HOURS - 30 * 24;
    // Equal weight, 0.5% cost once, held to the last close.
    const expected = (0.5 * 0.995 * (market.tokens[0].closes[HOURS - 1]! / market.tokens[0].closes[from]!) + 0.5 * 0.995 * (market.tokens[2].closes[HOURS - 1]! / market.tokens[2].closes[from]!) - 1) * 100;
    expect(report.result.holdReturnPct).toBeCloseTo(expected, 1);
    expect(report.result.holdReturnPct).not.toBe(0);
    expect(new Set(report.equity.map((point) => point[2])).size).toBeGreaterThan(1);
  });
});

describe("compact backtest", () => {
  // A short average that the waves cross every day, so there are many trades to cut down.
  const rules = {
    entry: { join: "all", conditions: [{ left: { kind: "price" }, op: "above", right: { kind: "sma", hours: 24 } }] },
    exit: { join: "any", conditions: [{ left: { kind: "price" }, op: "below", right: { kind: "sma", hours: 24 } }] },
    takeProfitPct: null,
    maxHoldHours: null,
  };
  const body = { strategy: "custom", rules, markets: ["NVDA", "TSLA", "ETH"], days: 30 };
  const full = runBacktest(parseBacktestRequest(body, market).request!, market);
  const compact = runBacktest(parseBacktestRequest({ ...body, compact: true }, market).request!, market) as ReturnType<typeof runBacktest> & {
    compact: { tradesShown: number; tradesTotal: number; equityEveryHours: number };
    exits: Record<string, number>;
  };

  it("is off by default, and a non boolean value is refused before any charge", () => {
    expect(parseBacktestRequest(body, market).request?.compact).toBe(false);
    expect(parseBacktestRequest({ ...body, compact: "yes" }, market).errors).toEqual(["compact must be true or false"]);
    expect("compact" in full).toBe(false);
  });

  it("keeps the same numbers and puts the important keys first", () => {
    expect(compact.result).toEqual(full.result);
    expect(compact.settings).toEqual(full.settings);
    expect(Object.keys(compact).slice(0, 5)).toEqual(["compact", "from", "to", "settings", "result"]);
  });

  it("keeps the newest trades, says how many were left out, and counts every exit by its reason", () => {
    expect(full.trades.length).toBeGreaterThan(10);
    expect(compact.trades).toEqual(full.trades.slice(-10));
    expect(compact.compact).toMatchObject({ tradesShown: 10, tradesTotal: full.trades.length, equityEveryHours: 24 });
    const closing = full.trades.filter((trade) => trade.side === "sell" || trade.side === "cover").length;
    expect(Object.values(compact.exits).reduce((sum, count) => sum + count, 0)).toBe(closing);
  });

  it("gives the equity once a day, ending on the last hour, and is much shorter", () => {
    expect(compact.equity.length).toBeLessThan(full.equity.length / 4);
    expect(compact.equity.at(-1)).toEqual(full.equity.at(-1));
    expect(JSON.stringify(compact).length).toBeLessThan(JSON.stringify(full).length / 2);
  });
});

describe("perps backtests", () => {
  const perpsMarket: MarketData = {
    ...market,
    tokens: [{ address: "0xeee", symbol: "BTC-PERP", name: "Bitcoin perp", assetClass: "crypto", closes: wave(60_000, 1500, -0.1, 40), funding: Array(HOURS).fill(0.00002) }],
  };
  const longShort = {
    entry: { join: "all", conditions: [{ left: { kind: "price" }, op: "crossesAbove", right: { kind: "sma", hours: 24 } }] },
    exit: { join: "any", conditions: [{ left: { kind: "price" }, op: "crossesBelow", right: { kind: "sma", hours: 24 } }] },
    shortEntry: { join: "all", conditions: [{ left: { kind: "price" }, op: "crossesBelow", right: { kind: "sma", hours: 24 } }, { left: { kind: "funding7d" }, op: "above", right: { kind: "value", value: 0 } }] },
    shortExit: { join: "any", conditions: [{ left: { kind: "price" }, op: "crossesAbove", right: { kind: "sma", hours: 24 } }] },
    takeProfitPct: null,
    maxHoldHours: null,
  };

  it("accept short rules and the funding filter on perps only", () => {
    expect(parseBacktestRequest({ strategy: "custom", rules: longShort, markets: ["BTC-PERP"] }, perpsMarket).errors.join(" ")).toMatch(/perps agents only/);
    expect(parseBacktestRequest({ strategy: "custom", rules: longShort, markets: ["BTC-PERP"], venue: "perps" }, perpsMarket).errors).toEqual([]);
  });

  it("short, pay perps costs and earn funding", () => {
    const parsed = parseBacktestRequest({ strategy: "custom", rules: longShort, markets: ["BTC-PERP"], venue: "perps" }, perpsMarket);
    const report = runBacktest(parsed.request!, perpsMarket);
    expect(report.trades.some((trade) => trade.side === "short")).toBe(true);
    expect(report.costs).toMatch(/0\.05%/);
  });
});
