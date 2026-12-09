import { describe, expect, it } from "vitest";

import { BUNDLE_FORMAT, closesFromTs, rangesFromRaw, replayBundle, replayPlan, replayStartTs, type ReplayBundle } from "./replay-bundle";
import { paramsLookback, type AgentParams } from "../engine/engine";
import { OUTLIER_WINDOW } from "../engine/series";

const HOUR = 3600;
const START = 1_790_000_000 - (1_790_000_000 % HOUR);

function bundle(overrides: Partial<ReplayBundle> = {}): ReplayBundle {
  return {
    format: BUNDLE_FORMAT,
    agentId: "00000000-0000-0000-0000-000000000001",
    engineCommit: null,
    builtAt: "2026-12-09T00:00:00.000Z",
    agent: {
      id: "00000000-0000-0000-0000-000000000001",
      strategy: "momentum",
      params: { max_position_pct: 50, stop_loss_pct: 8, start_prices: {} },
      token_addresses: ["0xaaa"],
      start_capital: "1000",
    } as unknown as ReplayBundle["agent"],
    versions: [],
    runs: [],
    trades: [],
    symbols: { "0xaaa": "AAA" },
    closesFrom: null,
    candles: {},
    ranges: null,
    ...overrides,
  };
}

describe("replayBundle", () => {
  it("refuses a bundle in a format it does not read", () => {
    expect(() => replayBundle({ ...bundle(), format: "zolva-replay/9" as typeof BUNDLE_FORMAT })).toThrow(/Unknown bundle format/);
  });

  it("reports no history for an agent that never ran", () => {
    const report = replayBundle(bundle());
    expect(report.status).toBe("no_history");
    expect(report.firstHour).toBeNull();
    expect(report.agentId).toBe("00000000-0000-0000-0000-000000000001");
  });
});

describe("replay window", () => {
  const params: AgentParams = { strategy: "momentum", maxPositionPct: 50, stopLossPct: 8 };

  it("starts the series a look-back and a day before the first hour, and the stored hours an outlier window before that", () => {
    const startTs = replayStartTs(params, START);
    expect(startTs).toBe(START - (paramsLookback(params) + 24) * HOUR);
    expect(closesFromTs(startTs)).toBe(startTs - OUTLIER_WINDOW * HOUR);
  });

  it("loads every market a settings version traded, current markets first, with the longest look-back", () => {
    const longer: AgentParams = { strategy: "mean_reversion", maxPositionPct: 50, stopLossPct: 8 };
    const plan = replayPlan(params, ["0xaaa"], [{ from: START, params: longer, markets: ["0xbbb", "0xaaa"] }]);
    expect(plan.markets).toEqual(["0xaaa", "0xbbb"]);
    expect(plan.lookbackParams).toBe(paramsLookback(longer) > paramsLookback(params) ? longer : params);
  });
});

describe("rangesFromRaw", () => {
  it("places stored highs and lows by hour and fills a missing hour with a flat bar at its close", () => {
    const ranges = rangesFromRaw({ "0xaaa": [[START, "11", "9"]] }, ["0xaaa", "0xbbb"], START, 3, START, { "0xaaa": [10, 10.5, null], "0xbbb": [null, 5, 5] });
    expect(ranges["0xaaa"]).toEqual({ high: [11, 10.5, null], low: [9, 10.5, null] });
    expect(ranges["0xbbb"]).toEqual({ high: [null, 5, 5], low: [null, 5, 5] });
  });
});
