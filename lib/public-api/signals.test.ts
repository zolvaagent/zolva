import { describe, expect, it } from "vitest";

import { VOL_TREND_1200_LS } from "../agents/house";
import { runHour, type AgentParams, type AgentState } from "../engine/engine";
import { parseCapital, volTrendDetail, volTrendPortfolio, volTrendSignals, type SignalMarketInput } from "./signals";

const HOURS = 1400;
const START = 1_790_000_000;

const params: AgentParams = {
  strategy: "custom",
  rules: VOL_TREND_1200_LS,
  maxPositionPct: 100,
  stopLossPct: 15,
  venue: "perps",
  sizing: { kind: "volTarget", targetPct: 20, hours: 720 },
  portfolio: { leverage: 2 },
};

/** A flat price of 100 for the whole window, then `last` in the newest hour, with a steady funding rate. */
function market(symbol: string, last: number, fundingRate = 0): SignalMarketInput {
  const closes = Array.from({ length: HOURS }, (_, hour) => (hour === HOURS - 1 ? last : 100 + Math.sin(hour / 7)));
  return { address: `addr-${symbol}`, symbol, closes, funding: closes.map(() => fundingRate) };
}

const run = (markets: SignalMarketInput[], held: Record<string, "long" | "short"> = {}) =>
  volTrendSignals({ params, markets, hours: HOURS, startTs: START, held });

describe("volTrendSignals", () => {
  it("says long when the price is far above its average, short when far below, none in the band", () => {
    const { markets } = run([market("UP", 130), market("DOWN", 70), market("BAND", 101)]);
    expect(markets.map((row) => [row.market, row.entry])).toEqual([
      ["UP", "long"],
      ["DOWN", "short"],
      ["BAND", "none"],
    ]);
  });

  it("does not short while funding is negative (shorts would pay longs)", () => {
    expect(run([market("DOWN", 70, -0.001)]).markets[0].entry).toBe("none");
    expect(run([market("DOWN", 70, 0.0001)]).markets[0].entry).toBe("short");
  });

  it("is exactly what runHour says for an empty state, so the signal cannot drift from the rule", () => {
    const rows = [market("UP", 130), market("DOWN", 70), market("BAND", 101)];
    const series = Object.fromEntries(rows.map((row) => [row.address, row.closes]));
    const funding = Object.fromEntries(rows.map((row) => [row.address, row.funding ?? []]));
    const direct = runHour({ cash: 1_000_000, positions: {} }, params, series, HOURS - 1, START + (HOURS - 1) * 3600, { funding });
    const wanted = new Map(direct.decisions.map((decision) => [decision.token, decision.action === "buy" ? "long" : decision.action === "short" ? "short" : "none"]));
    for (const row of run(rows).markets) expect(row.entry).toBe(wanted.get(`addr-${row.market}`));
  });

  it("reports what the paper twin holds, the newest price and the hour it is for", () => {
    const result = run([market("UP", 130), market("DOWN", 70)], { "addr-UP": "long" });
    expect(result.markets.map((row) => row.held)).toEqual(["long", "cash"]);
    expect(result.markets[0].price).toBe(130);
    expect(result.asOf).toBe(new Date((START + (HOURS - 1) * 3600) * 1000).toISOString());
  });

  it("passes the rule's checks through instead of interpreting them", () => {
    const [up] = run([market("UP", 130)]).markets;
    expect(up.longChecks.length).toBeGreaterThan(0);
    expect(up.longChecks[0]).toMatchObject({ left: 130, met: true });
  });

  it("copes with a market that has no price yet", () => {
    const empty: SignalMarketInput = { address: "addr-NEW", symbol: "NEW", closes: Array(HOURS).fill(null), funding: [] };
    const [row] = run([empty]).markets;
    expect(row).toMatchObject({ market: "NEW", entry: "none", price: null });
  });
});

describe("volTrendDetail and volTrendPortfolio", () => {
  const rows = [market("UP", 130), market("DOWN", 70, 0.0001), market("BAND", 101)];
  // A twin that holds a 2x short in DOWN, opened at 80 with 400 margin, and 600 cash.
  const state: AgentState = { cash: 600, positions: { "addr-DOWN": { quantity: 10, entryPrice: 80, side: "short", margin: 400, openedAt: START } } };
  const detail = () => volTrendDetail({ params, markets: rows, hours: HOURS, startTs: START, state });

  it("reports the entry size runHour itself opens from an empty account", () => {
    const series = Object.fromEntries(rows.map((row) => [row.address, row.closes]));
    const funding = Object.fromEntries(rows.map((row) => [row.address, row.funding ?? []]));
    const direct = runHour({ cash: 1_000_000, positions: {} }, params, series, HOURS - 1, START + (HOURS - 1) * 3600, { funding });
    const up = direct.fills.find((fill) => fill.token === "addr-UP")!;
    const [upRow, , bandRow] = detail().markets;
    expect(upRow.entrySize?.exposurePct).toBeCloseTo((up.quantity * up.price) / 10_000, 2);
    // A 2x portfolio puts up half the notional as margin, less the opening cost.
    expect(upRow.entrySize!.marginPct).toBeCloseTo(upRow.entrySize!.exposurePct / 2, 1);
    expect(bandRow.entrySize).toBeNull();
  });

  it("describes the twin's position from its stored state", () => {
    const result = detail();
    const down = result.markets[1];
    expect(down.held).toBe("short");
    // Short from 80 to 70: 12.5% in its favour; notional 700 of equity 600 + 400 + 10 x 10 = 1,100.
    expect(down.position).toMatchObject({ side: "short", entryPrice: 80, movePct: 12.5, since: new Date(START * 1000).toISOString() });
    expect(down.position!.exposurePct).toBeCloseTo((700 / 1100) * 100, 2);
    expect(down.position!.valuePct).toBeCloseTo((500 / 1100) * 100, 2);
    expect(result.cashPct).toBeCloseTo((600 / 1100) * 100, 1);
    expect(result.leverage).toBe(2);
  });

  it("reads the levels and the funding filter from the rule's own checks", () => {
    const [up, down] = detail().markets;
    expect(up.levels.longAbove).toBe(up.longChecks[0].right);
    expect(down.levels.shortBelow).toBe(down.shortChecks[0].right);
    expect(down.funding).toEqual({ annualPct: expect.any(Number), shortsAllowed: true });
    expect(down.funding!.annualPct).toBeGreaterThan(0);
  });

  it("scales the twin's book to the caller's capital", () => {
    const book = volTrendPortfolio(detail(), 20_000);
    expect(book.positions).toHaveLength(1);
    expect(book.positions[0]).toMatchObject({ market: "DOWN", side: "short" });
    expect(book.positions[0].notionalUsd).toBeCloseTo((20_000 * 700) / 1100, 0);
    expect(book.positions[0].valueUsd + book.cashUsd).toBeCloseTo(20_000, 0);
    expect(book.flat.map((row) => row.market)).toEqual(["UP", "BAND"]);
  });

  it("accepts capital in range only", () => {
    expect(parseCapital(null)).toBe(10_000);
    expect(parseCapital("5000")).toBe(5000);
    expect(parseCapital("50")).toBeNull();
    expect(parseCapital("abc")).toBeNull();
  });
});
