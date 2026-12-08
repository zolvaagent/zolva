import { describe, expect, it } from "vitest";

import { equityAt, simulate, type AgentParams } from "../engine/engine.ts";
import { RULE_TEMPLATES } from "../engine/rules.ts";

import { buildLedger, type LedgerInput } from "./ledger.ts";
import { hoursMissingPrevious, ledgerRunHours } from "./ledger-inputs.ts";

/** A seeded random walk around 100. */
function walk(seed: number, length: number, step = 0.02): number[] {
  let state = seed;
  let price = 100;
  return Array.from({ length }, () => {
    state = (state * 16807) % 2147483647;
    price *= 1 + (state / 2147483647 - 0.5) * step;
    return price;
  });
}

const HOUR = 3600;
const START = 1_700_006_400; // 00:00 UTC, so daily resizes happen

/**
 * Runs the real engine, then hands the ledger exactly what Zolva records: the fills as trades,
 * the cash after every hour, the final positions and the last prices.
 */
function recorded(params: AgentParams, series: Record<string, number[]>, funding?: Record<string, number[]>) {
  const capital = 10_000;
  const times = series[Object.keys(series)[0]].map((_, i) => START + i * HOUR);
  const result = simulate({ series, params, capital, fromIndex: 200, times, ...(funding ? { funding } : {}) });
  const last = times.length - 1;
  const prices = Object.fromEntries(Object.entries(series).map(([token, closes]) => [token, closes[last]]));
  const input: LedgerInput = {
    startCapital: capital,
    trades: result.fills.map((fill) => ({ ts: times[fill.index], token: fill.token, symbol: fill.token, side: fill.side, quantity: fill.quantity, price: fill.price, costUsd: fill.costUsd, reason: fill.reason, txHash: null })),
    runs: result.runs.map((run) => ({ ts: times[run.index], cash: run.cash })),
    cash: result.state.cash,
    positions: Object.entries(result.state.positions).map(([token, position]) => ({
      token,
      quantity: position.quantity,
      entryPrice: position.entryPrice,
      side: position.side === "short" ? "short" : "long",
      margin: position.margin ?? null,
    })),
    prices,
    ...(funding
      ? { funding: Object.fromEntries(Object.entries(funding).map(([token, rates]) => [token, rates.map((rate, i) => ({ ts: times[i], close: series[token][i], rate }))])) }
      : {}),
    ...(params.leverage ? { leverage: params.leverage } : {}),
    ...(params.portfolio ? { portfolio: true } : {}),
  };
  return { input, result, equity: equityAt(result.state, prices) };
}

function expectBalanced(input: LedgerInput, equity: number) {
  const ledger = buildLedger(input);
  const { totals } = ledger;
  expect(totals.balances).toBe(true);
  expect(totals.ledgerCash).toBeCloseTo(input.cash, 6);
  expect(totals.valueNow).toBeCloseTo(equity, 6);
  expect(totals.startCapital + totals.realisedPnl + totals.unrealisedPnl).toBeCloseTo(totals.valueNow, 6);
  expect(totals.quantityMismatches).toEqual([]);
  return ledger;
}

const series = { AAA: walk(7, 900), BBB: walk(42, 900), CCC: walk(99, 900) };
const funding = Object.fromEntries(Object.keys(series).map((token, t) => [token, series[token as keyof typeof series].map((_, i) => Math.sin(i / 17 + t) * 0.00004)]));

const trendRules = {
  entry: { join: "all" as const, conditions: [{ left: { kind: "price" as const }, op: "above" as const, right: { kind: "sma" as const, hours: 120, offsetPct: 3 } }] },
  exit: { join: "any" as const, conditions: [{ left: { kind: "price" as const }, op: "below" as const, right: { kind: "sma" as const, hours: 120 } }] },
  shortEntry: { join: "all" as const, conditions: [{ left: { kind: "price" as const }, op: "below" as const, right: { kind: "sma" as const, hours: 120, offsetPct: -3 } }] },
  shortExit: { join: "any" as const, conditions: [{ left: { kind: "price" as const }, op: "above" as const, right: { kind: "sma" as const, hours: 120 } }] },
  takeProfitPct: null,
  maxHoldHours: null,
};
const PORTFOLIO_2X: AgentParams = { strategy: "custom", rules: trendRules, maxPositionPct: 100, stopLossPct: 15, venue: "perps", sizing: { kind: "volTarget", targetPct: 20, hours: 72 }, portfolio: { leverage: 2 } };
const trending = { AAA: walk(7, 900, 0.03), BBB: walk(42, 900, 0.03), CCC: walk(99, 900, 0.03) };

describe("buildLedger", () => {
  it("balances a spot agent, with costs and realised P&L on each sell", () => {
    const { input, result, equity } = recorded({ strategy: "momentum", maxPositionPct: 33, stopLossPct: 8 }, series);
    const ledger = expectBalanced(input, equity);
    expect(ledger.rows).toHaveLength(result.fills.length);
    expect(ledger.totals.costs).toBeCloseTo(result.fills.reduce((sum, fill) => sum + fill.costUsd, 0), 9);
    expect(ledger.totals.funding).toBeNull();
    for (const row of ledger.rows) expect(row.realisedPnl === null).toBe(row.side === "buy");
    // The first buy pays its notional, cost included.
    const first = ledger.rows[0];
    expect(first.cashFlow).toBeCloseTo(-(first.quantity * first.price + first.costUsd), 9);
  });

  it("balances volatility sizing with partial resize sells", () => {
    const params: AgentParams = { strategy: "custom", rules: RULE_TEMPLATES.momentum, maxPositionPct: 50, stopLossPct: 15, sizing: { kind: "volTarget", targetPct: 20, hours: 72 } };
    const { input, result, equity } = recorded(params, series);
    expect(result.fills.some((fill) => fill.reason === "resize" && fill.side === "sell")).toBe(true);
    const ledger = expectBalanced(input, equity);
    expect(ledger.rows.filter((row) => row.reason === "resize" && row.side === "sell").every((row) => row.realisedPnl !== null && row.heldAfter > 0)).toBe(true);
  });

  it("balances perps with funding, longs and shorts, and reports the funding", () => {
    const { input, result, equity } = recorded({ strategy: "dip_fade", maxPositionPct: 50, stopLossPct: 10, venue: "perps" }, { ...series, DDD: walk(5, 900), EEE: walk(1234, 900) }, {
      ...funding,
      DDD: walk(5, 900).map((_, i) => 0.00003 * Math.cos(i / 11)),
      EEE: walk(1234, 900).map(() => 0.00002),
    });
    expect(result.fills.some((fill) => fill.side === "short")).toBe(true);
    const ledger = expectBalanced(input, equity);
    expect(ledger.totals.funding).not.toBeNull();
    expect(ledger.totals.funding).not.toBe(0);
  });

  it("balances a leveraged short", () => {
    const fall = walk(3, 900, 0.03).map((price, i) => price * (1 - i / 3000));
    const { input, result, equity } = recorded({ strategy: "bounce_short", maxPositionPct: 100, stopLossPct: 10, venue: "perps", leverage: 3 }, { AAA: fall, BBB: walk(8, 900), CCC: walk(11, 900) }, funding);
    expect(result.fills.some((fill) => fill.side === "short")).toBe(true);
    expectBalanced(input, equity);
  });

  it("balances a Lab portfolio at 2x: margined longs and shorts, resizes and funding", () => {
    const { input, result, equity } = recorded(PORTFOLIO_2X, trending, funding);
    expect(result.fills.some((fill) => fill.side === "buy" && fill.reason === "signal")).toBe(true);
    expect(result.fills.some((fill) => fill.side === "short" && fill.reason === "signal")).toBe(true);
    expect(result.fills.some((fill) => fill.reason === "resize")).toBe(true);
    const ledger = expectBalanced(input, equity);
    expect(ledger.totals.funding).not.toBe(0);
  });

  it("balances a custom perps agent at 3x, long and short, with funding", () => {
    const rules = {
      entry: { join: "all" as const, conditions: [{ left: { kind: "price" as const }, op: "crossesAbove" as const, right: { kind: "sma" as const, hours: 48 } }] },
      exit: { join: "any" as const, conditions: [{ left: { kind: "price" as const }, op: "crossesBelow" as const, right: { kind: "sma" as const, hours: 48 } }] },
      shortEntry: { join: "all" as const, conditions: [{ left: { kind: "price" as const }, op: "crossesBelow" as const, right: { kind: "sma" as const, hours: 48 } }] },
      shortExit: { join: "any" as const, conditions: [{ left: { kind: "price" as const }, op: "crossesAbove" as const, right: { kind: "sma" as const, hours: 48 } }] },
      takeProfitPct: null,
      maxHoldHours: null,
    };
    const { input, result, equity } = recorded({ strategy: "custom", rules, maxPositionPct: 40, stopLossPct: 8, venue: "perps", leverage: 3 }, series, funding);
    expect(result.fills.some((fill) => fill.side === "buy")).toBe(true);
    expect(result.fills.some((fill) => fill.side === "short")).toBe(true);
    const ledger = expectBalanced(input, equity);
    // A leveraged buy puts in a third of the position.
    const buy = ledger.rows.find((row) => row.side === "buy")!;
    expect(buy.cashFlow).toBeCloseTo(-(buy.quantity * buy.price) / 3, 9);
  });

  it("flags a ledger that does not match the recorded cash", () => {
    const { input } = recorded({ strategy: "momentum", maxPositionPct: 33, stopLossPct: 8 }, series);
    const ledger = buildLedger({ ...input, trades: input.trades.slice(1) });
    expect(ledger.totals.balances).toBe(false);
  });
});

/** The runs lib/data/ledger.ts loads: trade hours and the hour before each, plus the latest earlier run where that hour is missing. */
function loadedRuns(input: LedgerInput): LedgerInput["runs"] {
  const tradeHours = input.trades.map((trade) => trade.ts);
  const wanted = new Set(ledgerRunHours(tradeHours));
  const runs = input.runs.filter((run) => wanted.has(run.ts));
  for (const ts of hoursMissingPrevious(tradeHours, runs.map((run) => run.ts))) {
    const earlier = input.runs.filter((run) => run.ts < ts).at(-1);
    if (earlier) runs.push(earlier);
  }
  return [...new Map(runs.map((run) => [run.ts, run])).values()].sort((a, b) => a.ts - b.ts);
}

describe("ledger from the trade hours' runs only", () => {
  const cases: [string, AgentParams, Record<string, number[]>, Record<string, number[]> | undefined][] = [
    ["spot momentum", { strategy: "momentum", maxPositionPct: 33, stopLossPct: 8 }, series, undefined],
    ["perps dip fade with shorts", { strategy: "dip_fade", maxPositionPct: 50, stopLossPct: 10, venue: "perps" }, series, funding],
    ["Lab portfolio at 2x", PORTFOLIO_2X, trending, funding],
  ];

  it.each(cases)("%s: same rows and totals as from every run", (_, params, closes, rates) => {
    const { input } = recorded(params, closes, rates);
    const runs = loadedRuns(input);
    expect(runs.length).toBeLessThan(input.runs.length / 2);
    expect(buildLedger({ ...input, runs })).toEqual(buildLedger(input));
  });

  it("finds the cash before a trade hour after a pause", () => {
    const { input } = recorded(PORTFOLIO_2X, trending, funding);
    // Drop the hour before a mid-record trade hour, as if the agent was paused then.
    const trade = input.trades[Math.floor(input.trades.length / 2)];
    const paused = { ...input, runs: input.runs.filter((run) => run.ts !== trade.ts - HOUR) };
    expect(hoursMissingPrevious(paused.trades.map((item) => item.ts), paused.runs.map((run) => run.ts))).toContain(trade.ts);
    expect(buildLedger({ ...paused, runs: loadedRuns(paused) })).toEqual(buildLedger(paused));
  });
});

describe("live perps on Lighter (liveMargin)", () => {
  const T0 = START;
  // The live Vol Trend Portfolio 2x: two shorts at 2x, closed by hand, then a new short still open.
  const base: LedgerInput = {
    startCapital: 500,
    trades: [
      { ts: T0, token: "btc", symbol: "BTC-PERP", side: "short", quantity: 0.001, price: 60_000, costUsd: 0, reason: "signal", txHash: null },
      { ts: T0, token: "zec", symbol: "ZEC-PERP", side: "short", quantity: 0.04, price: 750, costUsd: 0, reason: "signal", txHash: null },
      { ts: T0 + 90 * HOUR, token: "btc", symbol: "BTC-PERP", side: "cover", quantity: 0.001, price: 50_000, costUsd: 0, reason: "manual", txHash: null },
      { ts: T0 + 90 * HOUR, token: "zec", symbol: "ZEC-PERP", side: "cover", quantity: 0.04, price: 900, costUsd: 0, reason: "manual", txHash: null },
      { ts: T0 + 140 * HOUR, token: "btc", symbol: "BTC-PERP", side: "short", quantity: 0.001, price: 46_000, costUsd: 0, reason: "signal", txHash: null },
    ],
    runs: [],
    // 500 + 10 (BTC) - 6 (ZEC) + 0.25 funding - 23 margin for the open BTC short.
    cash: 481.25,
    positions: [{ token: "btc", quantity: 0.001, entryPrice: 46_000, side: "short", margin: 23 }],
    prices: { btc: 45_000 },
    liveMargin: { leverage: 2 },
  };

  it("takes margin out for a short, gives margin plus P&L back on the close, and funding is the gap to Lighter's cash", () => {
    const { rows, totals } = buildLedger(base);
    expect(rows.map((row) => Number(row.cashFlow.toFixed(4)))).toEqual([-30, -15, 40, 9, -23]);
    expect(rows.map((row) => row.realisedPnl === null ? null : Number(row.realisedPnl.toFixed(4)))).toEqual([null, null, 10, -6, null]);
    expect(totals.funding).toBeCloseTo(0.25, 9);
    expect(totals.realisedPnl).toBeCloseTo(4.25, 9);
    expect(totals.unrealisedPnl).toBeCloseTo(1, 9);
    expect(totals.valueNow).toBeCloseTo(481.25 + 23 + 1, 9);
    expect(totals.balances).toBe(true);
    expect(totals.fundingFromVenue).toBe(true);
    // start + realised + unrealised = value now
    expect(totals.startCapital + totals.realisedPnl + totals.unrealisedPnl).toBeCloseTo(totals.valueNow, 9);
    expect(totals.quantityMismatches).toEqual([]);
  });

  it("does not hide a missing order as funding", () => {
    // Without the manual closes the orders still hold the first shorts: far from Lighter's cash.
    const { totals } = buildLedger({ ...base, trades: base.trades.filter((trade) => trade.reason !== "manual") });
    expect(totals.balances).toBe(false);
    expect(totals.ledgerCash).toBeCloseTo(500 - 30 - 15 - 23, 9);
  });

  it("closes part of a position and keeps the rest at its entry", () => {
    const { rows } = buildLedger({
      ...base,
      trades: [base.trades[0], { ...base.trades[2], quantity: 0.0004, reason: "resize" }],
      cash: 500 - 30 + 0.4 * 30 + 4,
      positions: [{ token: "btc", quantity: 0.0006, entryPrice: 60_000, side: "short", margin: 18 }],
      prices: { btc: 60_000 },
    });
    expect(Number(rows[1].cashFlow.toFixed(4))).toBe(16);
    expect(Number(rows[1].realisedPnl!.toFixed(4))).toBe(4);
    expect(rows[1].heldAfter).toBeCloseTo(0.0006, 12);
  });
});
