import { describe, expect, it } from "vitest";

import { backtestFor, DROP_MARGIN_POINTS, proofOf, replayCheck, VOL_TREND_PORTFOLIO_2X, worstDropPct } from "./proof";

describe("worstDropPct", () => {
  it("is the largest peak to trough fall, not the fall from the start", () => {
    expect(worstDropPct([100, 120, 90, 110, 130, 117])).toBeCloseTo(25, 6);
  });
  it("is 0 for a rising, flat, empty or single point series", () => {
    expect(worstDropPct([100, 110, 120])).toBe(0);
    expect(worstDropPct([100, 100])).toBe(0);
    expect(worstDropPct([])).toBe(0);
    expect(worstDropPct([100])).toBe(0);
  });
});

describe("backtestFor", () => {
  const six = ["BTC-PERP", "ETH-PERP", "SOL-PERP", "XRP-PERP", "NEAR-PERP", "ZEC-PERP"];
  const shortRule = { shortEntry: { join: "all", conditions: [] } } as never;

  it("gives the 2x portfolio its record, with the live pause, and nothing for 1x", () => {
    expect(backtestFor({ tested: true, params: { venue: "perps", portfolio: { leverage: 2 } }, symbols: six })).toBe(VOL_TREND_PORTFOLIO_2X);
    expect(VOL_TREND_PORTFOLIO_2X.livePause).toBe(true);
    expect(backtestFor({ tested: true, params: { venue: "perps", portfolio: { leverage: 1 } }, symbols: six })).toBeNull();
  });

  it("gives Research's single coin figures by market and side, as written", () => {
    const solLong = backtestFor({ tested: true, params: { venue: "perps" }, symbols: ["SOL-PERP"] })!;
    expect(solLong).toMatchObject({ yearly: "+19%", worstDropPct: 20, yearsUp: "5 of 6", leverage: 1, livePause: false, costs: "0.05% a fill plus real funding" });
    const solShort = backtestFor({ tested: true, params: { venue: "perps", rules: shortRule }, symbols: ["SOL-PERP"] })!;
    expect(solShort).toMatchObject({ yearly: "+22%", worstDropPct: 22 });
    expect(backtestFor({ tested: true, params: { venue: "perps" }, symbols: ["NEAR-PERP"] })!.caveat).toContain("touched the 30% limit");
    expect(backtestFor({ tested: true, params: {}, symbols: ["BTC"] })).toMatchObject({ yearly: "about +15%", yearsUp: "4 of 6 (2025 flat)", costs: "0.5% a fill, no funding" });
  });

  it("gives nothing to an Experiment, or to a Tested agent Research gave no figures for", () => {
    expect(backtestFor({ tested: false, params: { venue: "perps" }, symbols: ["SOL-PERP"] })).toBeNull();
    expect(backtestFor({ tested: undefined, params: { venue: "perps", portfolio: { leverage: 2 } }, symbols: six })).toBeNull();
    expect(backtestFor({ tested: true, params: { venue: "perps" }, symbols: ["BTC-PERP"] })).toBeNull();
  });
});

describe("proofOf without a live pause", () => {
  it("sets no pause limit for a single coin record", () => {
    const record = backtestFor({ tested: true, params: { venue: "perps" }, symbols: ["SOL-PERP"] });
    expect(proofOf([{ equity: 100, holdEquity: 100 }, { equity: 70, holdEquity: 100 }], record)).toMatchObject({ pauseAtPct: null, withinLimit: null });
  });
});

describe("proofOf", () => {
  const runs = [
    { equity: 500, holdEquity: 500 },
    { equity: 540, holdEquity: 510 },
    { equity: 486, holdEquity: 490 },
  ];

  it("measures the return, the hold return and the live drop", () => {
    const proof = proofOf(runs, VOL_TREND_PORTFOLIO_2X);
    expect(proof.hours).toBe(3);
    expect(proof.returnPct).toBeCloseTo(-2.8, 6);
    expect(proof.holdReturnPct).toBeCloseTo(-2, 6);
    expect(proof.liveDropPct).toBeCloseTo(10, 6);
  });

  it("holds the agent to the backtest's worst drop plus the margin", () => {
    expect(proofOf(runs, VOL_TREND_PORTFOLIO_2X).pauseAtPct).toBe(VOL_TREND_PORTFOLIO_2X.worstDropPct + DROP_MARGIN_POINTS);
    expect(proofOf(runs, VOL_TREND_PORTFOLIO_2X).withinLimit).toBe(true);
    expect(proofOf([{ equity: 100, holdEquity: 100 }, { equity: 70, holdEquity: 100 }], VOL_TREND_PORTFOLIO_2X).withinLimit).toBe(false);
  });

  it("says nothing about a limit when there is no backtest, and copes with no runs", () => {
    expect(proofOf(runs, null)).toMatchObject({ pauseAtPct: null, withinLimit: null });
    expect(proofOf([], null)).toMatchObject({ hours: 0, returnPct: 0, holdReturnPct: 0, liveDropPct: 0 });
  });
});

describe("replayCheck", () => {
  const NOW = Date.parse("2026-12-02T03:00:00Z") / 1000;
  const verify = { status: "match" as const, hours: 170, hoursDiffering: 0, unverifiableDiffering: 0, differences: [], checkedAt: "2026-12-02T01:05:00Z" };

  it("says the record matches the replay, with when it was checked", () => {
    const check = replayCheck(verify, { live: false, published: true, nowSeconds: NOW });
    expect(check.kind).toBe("match");
    expect(check.text).toContain("all 170 hours match");
    expect(check.text).toContain("2026-12-02 01:05 UTC");
  });

  it("says how many hours differ, and mentions older unverifiable hours only when there are any", () => {
    expect(replayCheck({ ...verify, status: "differs", hoursDiffering: 3 }, { live: false, published: true, nowSeconds: NOW })).toMatchObject({ kind: "differs" });
    expect(replayCheck({ ...verify, status: "differs", hoursDiffering: 3 }, { live: false, published: true, nowSeconds: NOW }).text).toContain("3 of 170 hours differ");
    expect(replayCheck({ ...verify, unverifiableDiffering: 2 }, { live: false, published: true, nowSeconds: NOW }).text).toContain("2 older hours");
    expect(replayCheck(verify, { live: false, published: true, nowSeconds: NOW }).text).not.toContain("older hours");
  });

  it("never shows an old result as current, and handles no result and no history", () => {
    expect(replayCheck(verify, { live: false, published: true, nowSeconds: NOW + 3 * 86400 }).kind).toBe("stale");
    expect(replayCheck(null, { live: false, published: true, nowSeconds: NOW }).kind).toBe("none");
    expect(replayCheck({ ...verify, status: "no_history", hours: 0 }, { live: false, published: true, nowSeconds: NOW }).text).toBe("No hours to replay yet.");
  });

  it("lists the most recent differing hours, and says when the list is cut short", () => {
    const differences = [{ at: NOW - 7200, detail: "trades differ: replay ETH:buy, recorded none" }];
    const all = replayCheck({ ...verify, status: "differs", hoursDiffering: 1, differences }, { live: false, published: true, nowSeconds: NOW });
    expect(all.differences).toEqual(differences);
    expect(all.text).toContain("They are listed below.");
    const some = replayCheck({ ...verify, status: "differs", hoursDiffering: 30, differences }, { live: false, published: true, nowSeconds: NOW });
    expect(some.text).toContain("The most recent 1 are listed below.");
    expect(replayCheck(verify, { live: false, published: true, nowSeconds: NOW }).differences).toEqual([]);
  });

  it("says private agents are not replayed, even with an old stored result", () => {
    const check = replayCheck(verify, { live: false, published: false, nowSeconds: NOW });
    expect(check.kind).toBe("none");
    expect(check.text).toContain("published agents only");
  });

  it("does not claim a replay for a real money agent", () => {
    const check = replayCheck(verify, { live: true, published: true, nowSeconds: NOW });
    expect(check.kind).toBe("none");
    expect(check.text).toContain("not replayed");
  });
});
