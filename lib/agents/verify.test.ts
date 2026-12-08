import { describe, expect, it } from "vitest";

import { paramsLookback, runHour, type AgentParams, type AgentState, type Decision } from "../engine/engine";
import { anchorsFromRecord, MAX_LISTED_DIFFERENCES, priceRevisions, verifyAgent, type VerifyInput } from "./verify";

function walk(seed: number, length: number): number[] {
  let state = seed;
  const random = () => ((state = (state * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
  const prices = [100];
  for (let i = 1; i < length; i++) prices.push(prices[i - 1] * (1 + (random() - 0.5) * 0.03 + Math.sin(i / 40) * 0.002));
  return prices;
}

const START = 1_790_000_000 - (1_790_000_000 % 3600);
const momentum: AgentParams = { strategy: "momentum", maxPositionPct: 50, stopLossPct: 8 };
const series = { "0xaaa": walk(7, 600), "0xbbb": walk(42, 600) };

/** What the hourly runner would have recorded, over the given hours, with optional vetoes. */
function record(params: AgentParams, hours: number[], vetoAt?: (index: number, decisions: Decision[]) => Map<string, string> | undefined) {
  let state: AgentState = { cash: 1000, positions: {} };
  const runs: VerifyInput["runs"] = [];
  const trades: VerifyInput["trades"] = [];
  for (const index of hours) {
    const ts = START + index * 3600;
    const probe = runHour(state, params, series, index, ts);
    const veto = vetoAt?.(index, probe.decisions);
    const hour = veto ? runHour(state, params, series, index, ts, { veto }) : probe;
    state = hour.state;
    const decisions = veto ? hour.decisions.map((d) => (veto.has(d.token) ? { ...d, ai: { model: "m", verdict: "passed" as const, reasoning: veto.get(d.token)! } } : d)) : hour.decisions;
    runs.push({ ts, equity: hour.equity, decisions });
    trades.push(...hour.fills.map((fill) => ({ ts, token: fill.token, side: fill.side })));
  }
  return { runs, trades };
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const input = (recorded: ReturnType<typeof record>, params = momentum): VerifyInput => ({ params, startCapital: 1000, series, funding: {}, startTs: START, ...recorded });

describe("verifyAgent", () => {
  it("matches an honest record exactly, trade for trade", () => {
    const recorded = record(momentum, range(60, 599));
    expect(recorded.trades.length).toBeGreaterThan(5);
    const result = verifyAgent(input(recorded));
    expect(result).toMatchObject({ status: "match", hours: 540, firstDifference: null, trades: { replay: recorded.trades.length, recorded: recorded.trades.length, matched: recorded.trades.length } });
    expect(result.value.gapPct).toBe(0);
  });

  it("replays only the hours the agent ran (a paused week is skipped, not replayed)", () => {
    const hours = [...range(60, 200), ...range(370, 599)];
    expect(verifyAgent(input(record(momentum, hours)))).toMatchObject({ status: "match", hours: hours.length });
  });

  it("names the first hour a trade was changed", () => {
    const recorded = record(momentum, range(60, 599));
    const tampered = { ...recorded, trades: recorded.trades.map((trade, i) => (i === 2 ? { ...trade, side: trade.side === "buy" ? "sell" : "buy" } : trade)) };
    const result = verifyAgent(input(tampered));
    expect(result.status).toBe("differs");
    expect(result.firstDifference).toMatchObject({ at: recorded.trades[2].ts, detail: expect.stringMatching(/^trades differ/) });
  });

  it("names the first hour the value was changed", () => {
    const recorded = record(momentum, range(60, 599));
    const runs = recorded.runs.map((run, i) => (i === 100 ? { ...run, equity: run.equity * 1.01 } : run));
    expect(verifyAgent(input({ ...recorded, runs })).firstDifference).toMatchObject({ at: recorded.runs[100].ts, detail: expect.stringMatching(/^value differs/) });
  });

  it("keeps the most recent differing hours, at most MAX_LISTED_DIFFERENCES, oldest first", () => {
    const recorded = record(momentum, range(60, 599));
    const runs = recorded.runs.map((run, i) => (i >= 100 && i < 130 ? { ...run, equity: run.equity * 1.01 } : run));
    const result = verifyAgent(input({ ...recorded, runs }));
    expect(result.hoursDiffering).toBe(30);
    expect(result.differences).toHaveLength(MAX_LISTED_DIFFERENCES);
    expect(result.differences[0].at).toBe(recorded.runs[130 - MAX_LISTED_DIFFERENCES].ts);
    expect(result.differences.at(-1)).toEqual(result.lastDifference);
    expect(verifyAgent(input(recorded)).differences).toEqual([]);
  });

  it("replays each hour with the settings in force then, so a later change does not create differences", () => {
    const before: AgentParams = { ...momentum, maxPositionPct: 30 };
    // Hours 60..299 ran with maxPositionPct 30, hours 300..599 with 50 (the change took effect at hour 300's close).
    let state: AgentState = { cash: 1000, positions: {} };
    const runs: VerifyInput["runs"] = [];
    const trades: VerifyInput["trades"] = [];
    for (const index of range(60, 599)) {
      const ts = START + index * 3600;
      const hour = runHour(state, index < 300 ? before : momentum, series, index, ts);
      state = hour.state;
      runs.push({ ts, equity: hour.equity, decisions: hour.decisions });
      trades.push(...hour.fills.map((fill) => ({ ts, token: fill.token, side: fill.side })));
    }
    const markets = Object.keys(series);
    const versions = [
      { from: START, params: before, markets },
      { from: START + 300 * 3600 + 600, params: momentum, markets },
    ];
    expect(verifyAgent(input({ runs, trades })).status).toBe("differs");
    expect(verifyAgent({ ...input({ runs, trades }), versions })).toMatchObject({ status: "match", hoursDiffering: 0 });
  });

  it("replays the AI co-pilot's vetoes from the stored decisions", () => {
    // The co-pilot passes on every buy signal in the first 200 hours.
    const recorded = record(momentum, range(60, 400), (index, decisions) => {
      if (index > 200) return undefined;
      const buys = decisions.filter((d) => d.action === "buy");
      return buys.length ? new Map(buys.map((d) => [d.token, "Earnings tomorrow."])) : undefined;
    });
    expect(verifyAgent(input(recorded)).status).toBe("match");
    // Without the stored verdicts the replay would trade those hours.
    const stripped = { ...recorded, runs: recorded.runs.map(({ ts, equity }) => ({ ts, equity })) };
    expect(verifyAgent(input(stripped)).status).toBe("differs");
  });

  it("says so when the agent has not run yet", () => {
    expect(verifyAgent(input({ runs: [], trades: [] })).status).toBe("no_history");
  });
});

describe("priceRevisions", () => {
  it("lists closes that changed after the agent acted, and says when it cannot tell", () => {
    const decisions = [
      { token: "0xaaa", action: "hold", reasoning: "x", price: 100 },
      { token: "0xbbb", action: "hold", reasoning: "x", price: series["0xbbb"][10] },
    ] as Decision[];
    expect(priceRevisions(decisions, { "0xaaa": Array(11).fill(101), "0xbbb": series["0xbbb"] }, 10)).toEqual([{ token: "0xaaa", then: 100, now: 101 }]);
    expect(priceRevisions([{ token: "0xaaa", action: "hold", reasoning: "x" }], series, 10)).toBeNull();
  });
});

describe("hour by hour from the recorded state", () => {
  /** The runner's record with the extra fields anchorsFromRecord needs. */
  function fullRecord(hours: number[]) {
    let state: AgentState = { cash: 1000, positions: {} };
    const runs: { ts: number; equity: number; cash: number }[] = [];
    const trades: { ts: number; token: string; side: string; quantity: number; price: number; costUsd: number }[] = [];
    for (const index of hours) {
      const ts = START + index * 3600;
      const hour = runHour(state, momentum, series, index, ts);
      state = hour.state;
      runs.push({ ts, equity: hour.equity, cash: hour.state.cash });
      trades.push(...hour.fills.map((fill) => ({ ts, token: fill.token, side: fill.side, quantity: fill.quantity, price: fill.price, costUsd: fill.costUsd })));
    }
    return { runs, trades };
  }

  it("rebuilds every hour's starting state and matches an honest record", () => {
    const { runs, trades } = fullRecord(range(60, 599));
    const anchors = anchorsFromRecord(1000, runs, trades);
    expect(verifyAgent({ ...input({ runs, trades }), anchors })).toMatchObject({ status: "match", method: "hour_by_hour", hoursDiffering: 0 });
  });

  it("keeps a price corrected in one hour to that hour: later hours still match", () => {
    const { runs, trades } = fullRecord(range(60, 599));
    // The close of one hour (with no trade around it) changes after the agent acted.
    const quiet = runs.findIndex((run, i) => i > 50 && !trades.some((t) => Math.abs(t.ts - run.ts) <= 3 * 3600)) + 60;
    const corrected = { ...series, "0xaaa": series["0xaaa"].map((close, i) => (i === quiet ? close * 1.001 : close)) };
    const anchors = anchorsFromRecord(1000, runs, trades);
    const result = verifyAgent({ ...input({ runs, trades }), series: corrected, anchors });
    expect(result.method).toBe("hour_by_hour");
    expect(result.hoursDiffering).toBeGreaterThan(0);
    expect(result.hoursDiffering).toBeLessThanOrEqual(3);
    expect(result.lastDifference!.at).toBeLessThan(START + (quiet + 50) * 3600);
    // Every recorded trade still matches.
    expect(result.trades.matched).toBe(trades.length);
  });
});

describe("closes the agent saw (stored since 2026-11-14)", () => {
  /** The runner's record where decisions from `pricedFrom` on store the close, as the runner does. */
  function pricedRecord(hours: number[], pricedFrom: number) {
    let state: AgentState = { cash: 1000, positions: {} };
    const runs: { ts: number; equity: number; cash: number; decisions: Decision[] }[] = [];
    const trades: { ts: number; token: string; side: string; quantity: number; price: number; costUsd: number }[] = [];
    for (const index of hours) {
      const ts = START + index * 3600;
      const hour = runHour(state, momentum, series, index, ts);
      state = hour.state;
      const decisions = hour.decisions.map(({ price, ...decision }) => (index >= pricedFrom ? { ...decision, price } : decision));
      runs.push({ ts, equity: hour.equity, cash: hour.state.cash, decisions });
      trades.push(...hour.fills.map((fill) => ({ ts, token: fill.token, side: fill.side, quantity: fill.quantity, price: fill.price, costUsd: fill.costUsd })));
    }
    return { runs, trades };
  }
  const shift = (from: number, to: number, factor: number) => ({ ...series, "0xaaa": series["0xaaa"].map((close, i) => (i >= from && i <= to ? close * factor : close)) });

  it("replays on the stored closes: a candle corrected later is a price correction, not a difference", () => {
    const { runs, trades } = pricedRecord(range(60, 599), 300);
    expect(runs[300].decisions[0].price).toBeTypeOf("number");
    // A repair moves 40 hours of 0xaaa by 3% after the agent acted, enough to change trades and value.
    const repaired = shift(400, 440, 1.03);
    const plain = verifyAgent({ ...input({ runs, trades }), series: repaired, anchors: anchorsFromRecord(1000, runs, trades) });
    // Verifiable from the first hour whose whole look-back was stored.
    const lookback = paramsLookback(momentum);
    expect(plain).toMatchObject({ status: "match", verifiedSince: START + (300 + lookback) * 3600, hoursDiffering: 0, unverifiable: { hours: 240 + lookback, hoursDiffering: 0 } });
    expect(plain.priceCorrections.hours).toBe(41);
    expect(plain.priceCorrections.recent).toHaveLength(5);
    expect(plain.priceCorrections.recent.at(-1)).toMatchObject({ token: "0xaaa", at: START + 440 * 3600 });
    expect(plain.trades.matched).toBe(trades.length);
    // Without the stored closes the same repair makes hours differ.
    const unpriced = runs.map((run) => ({ ...run, decisions: run.decisions.map((decision) => ({ ...decision, price: undefined })) }));
    expect(verifyAgent({ ...input({ runs: unpriced, trades }), series: repaired, anchors: anchorsFromRecord(1000, unpriced, trades) }).status).toBe("differs");
  });

  it("reports a difference before stored prices apart, without changing the status", () => {
    const { runs, trades } = pricedRecord(range(60, 599), 300);
    const result = verifyAgent({ ...input({ runs, trades }), series: shift(150, 190, 1.03), anchors: anchorsFromRecord(1000, runs, trades) });
    expect(result.status).toBe("match");
    expect(result.unverifiable!.hoursDiffering).toBeGreaterThan(0);
    expect(result.unverifiable!.lastDifference!.at).toBeLessThan(START + 300 * 3600);
    expect(result.firstDifference).toBeNull();
  });

  it("counts an hour whose look-back reads an unstored, corrected close as unverifiable", () => {
    const { runs, trades } = pricedRecord(range(60, 599), 300);
    // Corrected closes just before stored prices began: hours from 300 read them in their look-back.
    const result = verifyAgent({ ...input({ runs, trades }), series: shift(260, 299, 1.05), anchors: anchorsFromRecord(1000, runs, trades) });
    expect(result.status).toBe("match");
    expect(result.unverifiable!.lastDifference!.at).toBeGreaterThanOrEqual(START + 300 * 3600);
  });

  it("matches hours that ran after a repair, on today's closes", () => {
    // Hours before 450 run on the original closes; at 450 a repair moves hours 400 to 440, so from then
    // on the agent's look-back reads the corrected closes while hours 400 to 440 keep the stored originals.
    const repaired = shift(400, 440, 1.03);
    let state: AgentState = { cash: 1000, positions: {} };
    const runs: { ts: number; equity: number; cash: number; decisions: Decision[] }[] = [];
    const trades: { ts: number; token: string; side: string; quantity: number; price: number; costUsd: number }[] = [];
    for (const index of range(300, 599)) {
      const ts = START + index * 3600;
      const hour = runHour(state, momentum, index < 450 ? series : repaired, index, ts);
      state = hour.state;
      runs.push({ ts, equity: hour.equity, cash: hour.state.cash, decisions: hour.decisions });
      trades.push(...hour.fills.map((fill) => ({ ts, token: fill.token, side: fill.side, quantity: fill.quantity, price: fill.price, costUsd: fill.costUsd })));
    }
    const result = verifyAgent({ ...input({ runs, trades }), series: repaired, anchors: anchorsFromRecord(1000, runs, trades) });
    expect(result).toMatchObject({ status: "match", hoursDiffering: 0 });
    expect(result.trades.matched).toBe(trades.length);
  });

  it("still catches a changed record after stored prices", () => {
    const { runs, trades } = pricedRecord(range(60, 599), 300);
    const tampered = runs.map((run, i) => (i === 400 ? { ...run, equity: run.equity * 1.01 } : run));
    const result = verifyAgent({ ...input({ runs: tampered, trades }), anchors: anchorsFromRecord(1000, tampered, trades) });
    expect(result).toMatchObject({ status: "differs", hoursDiffering: 1, firstDifference: { at: runs[400].ts } });
  });

  it("lets older hours decide when no hour stored prices", () => {
    const { runs, trades } = pricedRecord(range(60, 599), 10_000);
    const result = verifyAgent({ ...input({ runs, trades }), series: shift(150, 190, 1.03), anchors: anchorsFromRecord(1000, runs, trades) });
    expect(result).toMatchObject({ status: "differs", verifiedSince: null, unverifiable: null });
  });
});

describe("hour by hour for DCA (several buys of the same market)", () => {
  it("adds each buy to the position like the engine, so a DCA agent matches", () => {
    const dca: AgentParams = { strategy: "dca", maxPositionPct: 100, stopLossPct: 8, dca: { buys: 5, everyHours: 24, startTs: START + 60 * 3600 } };
    let state: AgentState = { cash: 1000, positions: {} };
    const runs: { ts: number; equity: number; cash: number }[] = [];
    const trades: { ts: number; token: string; side: string; quantity: number; price: number; costUsd: number }[] = [];
    for (const index of range(60, 260)) {
      const ts = START + index * 3600;
      const hour = runHour(state, dca, { "0xaaa": series["0xaaa"] }, index, ts);
      state = hour.state;
      runs.push({ ts, equity: hour.equity, cash: hour.state.cash });
      trades.push(...hour.fills.map((fill) => ({ ts, token: fill.token, side: fill.side, quantity: fill.quantity, price: fill.price, costUsd: fill.costUsd })));
    }
    expect(trades.length).toBe(5);
    const anchors = anchorsFromRecord(1000, runs, trades);
    const result = verifyAgent({ params: dca, startCapital: 1000, series: { "0xaaa": series["0xaaa"] }, funding: {}, startTs: START, runs, trades, anchors });
    expect(result).toMatchObject({ status: "match", method: "hour_by_hour", hoursDiffering: 0 });
    // After all five buys the rebuilt position holds every token bought.
    const last = anchors.get(runs[runs.length - 1].ts)!;
    expect(last.positions["0xaaa"].quantity).toBeCloseTo(trades.reduce((sum, trade) => sum + trade.quantity, 0), 9);
  });
});
