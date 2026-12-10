import { describe, expect, it } from "vitest";

import { runHour, type AgentParams, type Decision } from "../engine/engine";
import { VOL_TREND_1200_LS } from "./house";
import { checkLive, describeLiveCheck, mergeLiveChecks, verifiedLive, type LiveRun } from "./live-check";
import { stateFromRows, type PositionRow } from "./plan";

const HOURS = 1400;
const START = 1_790_000_000 - (1_790_000_000 % 3600);
const params: AgentParams = {
  strategy: "custom",
  rules: VOL_TREND_1200_LS,
  maxPositionPct: 100,
  stopLossPct: 15,
  venue: "perps",
  sizing: { kind: "volTarget", targetPct: 20, hours: 720 },
  portfolio: { leverage: 2 },
};

// Two markets that have fallen far below their 1,200 hour average with positive funding: the rule shorts both.
const falling = (base: number) => Array.from({ length: HOURS }, (_, i) => (i < HOURS - 100 ? base + Math.sin(i / 9) : base * 0.7 + Math.sin(i / 9)));
const series = { a: falling(100), b: falling(50) };
const funding = { a: series.a.map(() => 0.00001), b: series.b.map(() => 0.00001) };
const input = { params, series, funding, startTs: START };
const ts = (index: number) => START + index * 3600;
const flat: { cash: number; positions: PositionRow[] } = { cash: 500, positions: [] };

/** What runHour really decides for an hour from a state: the record a correct runner would write. */
function decided(index: number, state = flat): Decision[] {
  return runHour(stateFromRows(state.cash, state.positions), params, series, index, ts(index), { funding }).decisions;
}

describe("checkLive: decisions", () => {
  it("matches when the recorded decisions are what runHour decides from the stored start state", () => {
    const runs: LiveRun[] = [{ ts: ts(HOURS - 2), decisions: decided(HOURS - 2), startState: flat }];
    expect(decided(HOURS - 2).map((decision) => decision.action)).toEqual(["short", "short"]);
    const check = checkLive({ ...input, runs, trades: [] });
    expect(check.decisions).toMatchObject({ checked: 1, matching: 1, notCheckable: 0, differences: [] });
  });

  it("reports an hour whose recorded decision is not what the rules decide", () => {
    const tampered = decided(HOURS - 2).map((decision, i) => (i === 0 ? { ...decision, action: "hold" as const } : decision));
    const check = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions: tampered, startState: flat }], trades: [] });
    expect(check.decisions).toMatchObject({ checked: 1, matching: 0 });
    expect(check.decisions.differences[0]).toEqual({ at: ts(HOURS - 2), detail: "replay a:short, b:short, recorded b:short" });
  });

  it("counts hours without a stored start state apart instead of guessing it", () => {
    const check = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions: decided(HOURS - 2), startState: null }], trades: [] });
    expect(check.decisions).toMatchObject({ checked: 0, matching: 0, notCheckable: 1 });
  });

  it("replays on the close the agent stored, not on a candle corrected later", () => {
    const recorded = decided(HOURS - 2);
    // Today's candle for that hour was rewritten high enough to cancel the short; the stored close was not.
    const rewritten = { ...series, a: series.a.map((close, i) => (i === HOURS - 2 ? 500 : close)) };
    const check = checkLive({ ...input, series: rewritten, runs: [{ ts: ts(HOURS - 2), decisions: recorded, startState: flat }], trades: [] });
    expect(check.decisions.matching).toBe(1);
  });
});

describe("checkLive: orders", () => {
  const decisions = decided(HOURS - 2);

  it("counts every trade a decision asked for that was filled", () => {
    const trades = [{ ts: ts(HOURS - 2), token: "a", side: "short" }, { ts: ts(HOURS - 2), token: "b", side: "short" }];
    const check = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions, startState: null }], trades });
    expect(check.orders).toMatchObject({ hours: 1, asked: 2, filled: 2, missing: 0, extra: 0, differences: [] });
  });

  it("reports orders that did not fill (the first live hour: 1 of 6) and fills without a decision", () => {
    const missing = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions, startState: null }], trades: [{ ts: ts(HOURS - 2), token: "a", side: "short" }] });
    expect(missing.orders).toMatchObject({ asked: 2, filled: 1, missing: 1, extra: 0 });
    expect(missing.orders.differences).toEqual([{ at: ts(HOURS - 2), detail: "not filled: b:short" }]);

    const holds = decisions.map((decision) => ({ ...decision, action: "hold" as const }));
    const extra = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions: holds, startState: null }], trades: [{ ts: ts(HOURS - 2), token: "a", side: "cover" }] });
    expect(extra.orders).toMatchObject({ asked: 0, filled: 0, missing: 0, extra: 1 });
    expect(extra.orders.differences[0].detail).toBe("filled without a decision: a:cover");
  });

  it("counts hours that asked for nothing and traded nothing as clean", () => {
    const holds = decisions.map((decision) => ({ ...decision, action: "hold" as const }));
    expect(checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions: holds, startState: null }], trades: [] }).orders).toMatchObject({ hours: 1, asked: 0, differences: [] });
  });
});

describe("describeLiveCheck", () => {
  const since = Date.parse("2026-11-30T03:00:00Z") / 1000;
  const name = (token: string) => ({ a: "BTC-PERP", b: "ETH-PERP" })[token] ?? token;

  it("puts the first live hour's unfilled orders in plain words, with market names", () => {
    const check = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions: decided(HOURS - 2), startState: null }], trades: [{ ts: ts(HOURS - 2), token: "a", side: "short" }] });
    const summary = describeLiveCheck(check, since, name);
    expect(summary.orders).toBe("Since 2026-11-30 03:00 UTC the decisions asked for 2 trades: 1 filled, 1 not filled.");
    expect(summary.decisions).toBe("No hour can be replayed yet: the state each hour is decided from is kept from now on. 1 earlier hours have no stored start state and are not checked.");
    expect(summary.differences).toEqual([{ at: ts(HOURS - 2), text: "Orders: not filled: ETH-PERP short" }]);
  });

  it("counts matching decision hours, and says so when nothing was asked for", () => {
    const holds = decided(HOURS - 2).map((decision) => ({ ...decision, action: "hold" as const }));
    const check = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions: decided(HOURS - 2), startState: flat }], trades: [{ ts: ts(HOURS - 2), token: "a", side: "short" }, { ts: ts(HOURS - 2), token: "b", side: "short" }] });
    expect(describeLiveCheck(check, since).decisions).toBe("1 of 1 hours replayed from the state they were decided from match the rules.");
    const quiet = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions: holds, startState: null }], trades: [] });
    expect(describeLiveCheck(quiet, since).orders).toBe("Since 2026-11-30 03:00 UTC no decision asked for a trade.");
  });
});

describe("verifiedLive", () => {
  const index = HOURS - 2;
  const hours = (count: number, startState: LiveRun["startState"] = flat): LiveRun[] =>
    Array.from({ length: count }, (_, i) => ({ ts: ts(index - count + 1 + i), decisions: decided(index - count + 1 + i, startState ?? flat), startState }));
  const fills = (runs: LiveRun[]) => runs.flatMap((run) => run.decisions.filter((d) => d.action !== "hold").map((d) => ({ ts: run.ts, token: d.token, side: d.action })));

  it("needs a full day of checked hours, every decision matching and every asked trade filled", () => {
    const day = hours(24);
    const result = verifiedLive(checkLive({ ...input, runs: day, trades: fills(day) }));
    expect(result).toEqual({ ok: true, since: day[0].ts, hours: 24 });
    const short = hours(23);
    expect(verifiedLive(checkLive({ ...input, runs: short, trades: fills(short) })).ok).toBe(false);
  });

  it("is not verified when a checked hour's decision differs or its order did not fill", () => {
    const day = hours(24);
    const tampered = day.map((run, i) => (i === 5 ? { ...run, decisions: run.decisions.map((d) => ({ ...d, action: "hold" as const })) } : run));
    expect(verifiedLive(checkLive({ ...input, runs: tampered, trades: fills(day) })).ok).toBe(false);
    expect(verifiedLive(checkLive({ ...input, runs: day, trades: fills(day).slice(1) })).ok).toBe(false);
  });

  it("does not hold an order problem from before the checked window against it", () => {
    const before: LiveRun = { ts: ts(index - 30), decisions: decided(index - 30), startState: null };
    const day = hours(24);
    const result = verifiedLive(checkLive({ ...input, runs: [before, ...day], trades: fills(day) }));
    expect(result.ok).toBe(true);
    expect(checkLive({ ...input, runs: [before, ...day], trades: fills(day) }).orders.missing).toBeGreaterThan(0);
  });

  it("is never verified without a stored start state", () => {
    expect(verifiedLive(checkLive({ ...input, runs: hours(30, null), trades: [] }))).toEqual({ ok: false, since: null, hours: 0 });
  });
});

describe("mergeLiveChecks: the hourly job adds only the new hours", () => {
  it("equals one check over all hours when the later hours are checked apart", () => {
    const hours = [HOURS - 4, HOURS - 3, HOURS - 2];
    const runs: LiveRun[] = hours.map((index) => ({ ts: ts(index), decisions: decided(index), startState: flat }));
    // One tampered hour and one missing fill, so the differences are merged too.
    runs[2] = { ...runs[2], decisions: runs[2].decisions.map((decision, i) => (i === 0 ? { ...decision, action: "hold" as const } : decision)) };
    const trades = [{ ts: ts(HOURS - 4), token: "a", side: "short" }];
    const whole = checkLive({ ...input, runs, trades });
    const earlier = checkLive({ ...input, runs: runs.slice(0, 1), trades: trades.filter((trade) => trade.ts <= ts(HOURS - 4)) });
    const later = checkLive({ ...input, runs: runs.slice(1), trades: trades.filter((trade) => trade.ts > ts(HOURS - 4)) });
    expect(mergeLiveChecks(earlier, later)).toEqual(whole);
    expect(verifiedLive(mergeLiveChecks(earlier, later))).toEqual(verifiedLive(whole));
  });

  it("keeps the first checkable hour from the earlier check", () => {
    const earlier = checkLive({ ...input, runs: [{ ts: ts(HOURS - 3), decisions: decided(HOURS - 3), startState: null }], trades: [] });
    const later = checkLive({ ...input, runs: [{ ts: ts(HOURS - 2), decisions: decided(HOURS - 2), startState: flat }], trades: [] });
    expect(mergeLiveChecks(earlier, later).decisions).toMatchObject({ checked: 1, notCheckable: 1, since: ts(HOURS - 2) });
  });
});
