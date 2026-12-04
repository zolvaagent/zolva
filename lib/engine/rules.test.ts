import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { runHour, simulate, type AgentParams } from "./engine";
import { checkCondition, describeCondition, evaluateRules, indicatorValue, parseRules, RULE_TEMPLATES, rulesLookback, type Rules } from "./rules";
import { decide } from "./strategies";

const flat = (length: number, price = 100) => Array<number>(length).fill(price);

describe("indicatorValue", () => {
  const window = [10, 11, 12, 13, 14, 15];

  it("computes averages, highs and lows of the previous hours", () => {
    expect(indicatorValue({ kind: "sma", hours: 3 }, window)).toBe(14);
    // high/low look at the hours before the current one, so a breakout can exceed them
    expect(indicatorValue({ kind: "high", hours: 3 }, window)).toBe(14);
    expect(indicatorValue({ kind: "low", hours: 3 }, window)).toBe(12);
  });

  it("computes change in percent", () => {
    expect(indicatorValue({ kind: "change", hours: 5 }, window)).toBeCloseTo(50);
  });

  it("computes RSI from up and down moves", () => {
    expect(indicatorValue({ kind: "rsi", hours: 5 }, window)).toBe(100);
    expect(indicatorValue({ kind: "rsi", hours: 2 }, [10, 12, 11])).toBeCloseTo(100 - 100 / (1 + 2 / 1));
  });
});

describe("conditions", () => {
  it("detects a cross only on the hour it happens", () => {
    const condition = { left: { kind: "price" as const }, op: "crossesAbove" as const, right: { kind: "sma" as const, hours: 3 } };
    expect(checkCondition(condition, [10, 10, 10, 9, 12]).met).toBe(true);
    expect(checkCondition(condition, [10, 10, 9, 12, 13]).met).toBe(false);
  });

  it("applies an offset to a price line", () => {
    const condition = { left: { kind: "price" as const }, op: "below" as const, right: { kind: "sma" as const, hours: 2, offsetPct: -3 } };
    expect(checkCondition(condition, [100, 100, 94]).met).toBe(true); // 2h average of 100 and 94 is 97, minus 3% = 94.09
    expect(checkCondition(condition, [100, 100, 99]).met).toBe(false);
  });

  it("describes conditions in plain words with units", () => {
    const text = describeCondition(RULE_TEMPLATES.momentum.entry.conditions[1], 1.234);
    expect(text).toBe("24h change +1.2% above +3.0%");
  });
});

describe("rulesLookback", () => {
  it("needs the longest period plus one, and one more for crosses", () => {
    expect(rulesLookback(RULE_TEMPLATES.momentum)).toBe(49);
    expect(rulesLookback(RULE_TEMPLATES.breakout)).toBe(74);
  });
});

describe("parseRules", () => {
  it("accepts the templates", () => {
    for (const rules of Object.values(RULE_TEMPLATES)) expect(parseRules(rules).errors).toEqual([]);
  });

  it("requires a buy rule and a way to sell", () => {
    const { errors } = parseRules({ entry: { join: "all", conditions: [] }, exit: { join: "any", conditions: [] } });
    expect(errors).toContain("Add at least one buy rule.");
    expect(errors.join(" ")).toMatch(/only sells on its stop loss/);
  });

  it("rejects unknown indicators, periods and mixed units", () => {
    const bad = (condition: unknown) => parseRules({ entry: { join: "all", conditions: [condition] }, exit: { join: "any", conditions: [] }, takeProfitPct: 5 }).errors;
    expect(bad({ left: { kind: "magic" }, op: "above", right: { kind: "value", value: 1 } })).not.toEqual([]);
    expect(bad({ left: { kind: "sma", hours: 13 }, op: "above", right: { kind: "price" } })).not.toEqual([]);
    expect(bad({ left: { kind: "price" }, op: "above", right: { kind: "value", value: 100 } })).not.toEqual([]);
    expect(bad({ left: { kind: "rsi", hours: 14 }, op: "above", right: { kind: "sma", hours: 24 } })).not.toEqual([]);
  });

  it("caps conditions and range checks take profit", () => {
    const condition = RULE_TEMPLATES.mean_reversion.entry.conditions[0];
    expect(parseRules({ entry: { join: "all", conditions: [condition, condition, condition, condition] }, exit: RULE_TEMPLATES.mean_reversion.exit }).errors.join(" ")).toMatch(/at most 3/);
    expect(parseRules({ ...RULE_TEMPLATES.momentum, takeProfitPct: 0 }).errors.join(" ")).toMatch(/Take profit/);
  });
});

describe("custom agents in the engine", () => {
  const custom = (rules: Rules): AgentParams => ({ strategy: "custom", rules, maxPositionPct: 50, stopLossPct: 20 });
  const buyAlways: Rules = {
    entry: { join: "all", conditions: [{ left: { kind: "change", hours: 1 }, op: "above", right: { kind: "value", value: -100 } }] },
    exit: { join: "any", conditions: [] },
    takeProfitPct: 5,
    maxHoldHours: 3,
  };

  it("sells on take profit", () => {
    const state = { cash: 0, positions: { A: { quantity: 1, entryPrice: 100, openedAt: 0 } } };
    const hour = runHour(state, custom(buyAlways), { A: [...flat(2), 106] }, 2, 7200);
    expect(hour.fills[0]).toMatchObject({ side: "sell", reason: "take_profit" });
  });

  it("sells after the max holding time", () => {
    const state = { cash: 0, positions: { A: { quantity: 1, entryPrice: 100, openedAt: 0 } } };
    const hour = runHour(state, custom(buyAlways), { A: flat(4) }, 3, 3 * 3600);
    expect(hour.fills[0]).toMatchObject({ side: "sell", reason: "max_hold" });
  });

  it("the momentum template trades exactly like the momentum preset", () => {
    let seed = 3;
    const random = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
    const closes = [100];
    for (let i = 1; i < 500; i++) closes.push(closes[i - 1] * (1 + (random() - 0.5) * 0.04));
    const preset = simulate({ series: { A: closes }, params: { strategy: "momentum", maxPositionPct: 50, stopLossPct: 8 }, capital: 1000, fromIndex: 60 });
    const template = simulate({ series: { A: closes }, params: { ...custom(RULE_TEMPLATES.momentum), stopLossPct: 8 }, capital: 1000, fromIndex: 60 });
    expect(template.fills.map((fill) => `${fill.index}:${fill.side}`)).toEqual(preset.fills.map((fill) => `${fill.index}:${fill.side}`));
    expect(decide("momentum", closes.slice(0, 49), false).action).toBeDefined();
  });
});

describe("parity with the prototype rule engine", () => {
  const prototype = createRequire(import.meta.url)("../../prototype/engine.js") as {
    simulate: (options: object) => { returnPct: number; trades: { index: number; side: string; symbol: string; reason: string }[] };
  };

  function walk(seed: number, length: number): number[] {
    let state = seed;
    const random = () => ((state = (state * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
    const prices = [100];
    for (let i = 1; i < length; i++) prices.push(prices[i - 1] * (1 + (random() - 0.5) * 0.03 + Math.sin(i / 30) * 0.003));
    return prices;
  }

  for (const [name, rules] of Object.entries(RULE_TEMPLATES)) {
    it(`matches the prototype for the ${name} template`, () => {
      const series = { AAA: walk(5, 700), BBB: walk(77, 700) };
      const params: AgentParams = { strategy: "custom", rules, maxPositionPct: 40, stopLossPct: 6 };
      const ours = simulate({ series, params, capital: 10_000, fromIndex: 100 });
      const theirs = prototype.simulate({
        tokens: Object.entries(series).map(([symbol, closes]) => ({ symbol, closes })),
        strategy: "custom",
        rules,
        capital: 10_000,
        maxPositionPct: 40,
        stopLossPct: 6,
        fromIndex: 100,
      });
      expect(ours.fills.length).toBeGreaterThan(0);
      expect(ours.fills.map((fill) => `${fill.index}:${fill.side}:${fill.token}:${fill.reason}`)).toEqual(
        theirs.trades.map((trade) => `${trade.index}:${trade.side}:${trade.symbol}:${trade.reason}`),
      );
      expect(ours.returnPct).toBeCloseTo(theirs.returnPct, 9);
    });
  }
});

describe("oiChange (Lab only)", () => {
  const gate = { left: { kind: "oiChange" as const, hours: 3 }, op: "above" as const, right: { kind: "value" as const, value: 0 } };
  const closes = [10, 10, 10, 10, 10];

  it("is the open interest change over its hours, in percent", () => {
    expect(indicatorValue(gate.left, closes, { openInterest: [100, 90, 95, 100, 110] })).toBeCloseTo(((110 / 90) - 1) * 100);
    expect(checkCondition(gate, closes, { openInterest: [100, 90, 95, 100, 110] }).met).toBe(true);
    expect(checkCondition(gate, closes, { openInterest: [100, 120, 95, 100, 110] }).met).toBe(false);
  });

  it("is unknown while either end is not stored, and then meets no condition", () => {
    for (const openInterest of [[100, null, 95, 100, 110], [100, 90, 95, 100, null], [100, 90], undefined]) {
      expect(Number.isNaN(indicatorValue(gate.left, closes, { openInterest }))).toBe(true);
      expect(checkCondition(gate, closes, { openInterest }).met).toBe(false);
      expect(checkCondition({ ...gate, op: "below" }, closes, { openInterest }).met).toBe(false);
    }
    expect(checkCondition(gate, closes, {}).text).toBe("3h open interest change unknown (not enough stored hours yet)");
  });

  it("is never accepted from users", () => {
    const rules = { ...RULE_TEMPLATES.momentum, entry: { join: "all", conditions: [gate] } };
    expect(parseRules(rules).rules).toBeNull();
  });
});

describe("7 day periods", () => {
  const weekly: Rules = {
    entry: { join: "all", conditions: [{ left: { kind: "price" }, op: "crossesAbove", right: { kind: "high", hours: 168 } }] },
    exit: { join: "any", conditions: [{ left: { kind: "price" }, op: "below", right: { kind: "sma", hours: 168, offsetPct: -2 } }] },
    takeProfitPct: null,
    maxHoldHours: null,
  };

  it("accepts 168 hours on average, highest, lowest and change, and needs 170 hours of history", () => {
    const withChange = { ...weekly, entry: { join: "all", conditions: [...weekly.entry.conditions, { left: { kind: "change", hours: 168 }, op: "above", right: { kind: "value", value: 5 } }, { left: { kind: "price" }, op: "above", right: { kind: "low", hours: 168 } }] } };
    const parsed = parseRules(withChange);
    expect(parsed.errors).toEqual([]);
    expect(rulesLookback(parsed.rules!)).toBe(170);
  });

  it("still refuses periods that are not on the list", () => {
    expect(parseRules({ ...weekly, entry: { join: "all", conditions: [{ left: { kind: "zscore", hours: 168 }, op: "below", right: { kind: "value", value: -2 } }] } }).rules).toBeNull();
    expect(parseRules({ ...weekly, entry: { join: "all", conditions: [{ left: { kind: "change", hours: 169 }, op: "above", right: { kind: "value", value: 1 } }] } }).rules).toBeNull();
  });

  it("computes the 7 day change against the close 168 hours back", () => {
    const window = Array.from({ length: 169 }, (_, i) => 100 + i);
    expect(indicatorValue({ kind: "change", hours: 168 }, window)).toBeCloseTo((268 / 100 - 1) * 100);
  });

  it("trades exactly like the prototype", () => {
    const prototype = createRequire(import.meta.url)("../../prototype/engine.js") as {
      simulate: (options: object) => { returnPct: number; trades: { index: number; side: string; symbol: string; reason: string }[] };
    };
    let state = 11;
    const random = () => ((state = (state * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
    const closes = [100];
    for (let i = 1; i < 900; i++) closes.push(closes[i - 1] * (1 + (random() - 0.5) * 0.03 + Math.sin(i / 60) * 0.004));
    const ours = simulate({ series: { AAA: closes }, params: { strategy: "custom", rules: weekly, maxPositionPct: 50, stopLossPct: 10 }, capital: 10_000, fromIndex: 200 });
    const theirs = prototype.simulate({ tokens: [{ symbol: "AAA", closes }], strategy: "custom", rules: weekly, capital: 10_000, maxPositionPct: 50, stopLossPct: 10, fromIndex: 200 });
    expect(ours.fills.length).toBeGreaterThan(0);
    expect(ours.fills.map((fill) => `${fill.index}:${fill.side}:${fill.reason}`)).toEqual(theirs.trades.map((trade) => `${trade.index}:${trade.side}:${trade.reason}`));
    expect(ours.returnPct).toBeCloseTo(theirs.returnPct, 9);
  });
});

describe("perps rules: shorts and the 7d funding filter", () => {
  const below = { left: { kind: "price" as const }, op: "below" as const, right: { kind: "sma" as const, hours: 48, offsetPct: -1 } };
  const above = { left: { kind: "price" as const }, op: "above" as const, right: { kind: "sma" as const, hours: 48 } };
  const fundingPositive = { left: { kind: "funding7d" as const }, op: "above" as const, right: { kind: "value" as const, value: 0 } };
  const longShort: Rules = {
    entry: { join: "all", conditions: [{ left: { kind: "price" }, op: "above", right: { kind: "sma", hours: 48, offsetPct: 1 } }] },
    exit: { join: "any", conditions: [{ left: { kind: "price" }, op: "below", right: { kind: "sma", hours: 48 } }] },
    shortEntry: { join: "all", conditions: [below, fundingPositive] },
    shortExit: { join: "any", conditions: [above] },
    takeProfitPct: 4,
    maxHoldHours: 96,
  };

  it("are refused on spot with one plain message", () => {
    const parsed = parseRules(longShort);
    expect(parsed.rules).toBeNull();
    expect(parsed.errors).toEqual(["Short rules and the 7d funding filter are for perps agents only. Switch Markets to trade to Perps."]);
    expect(parseRules({ ...RULE_TEMPLATES.momentum, entry: { join: "all", conditions: [fundingPositive] } }, { venue: "dex" }).rules).toBeNull();
  });

  it("are accepted on perps, with the funding filter stored over 168 hours", () => {
    const parsed = parseRules(longShort, { venue: "perps" });
    expect(parsed.errors).toEqual([]);
    expect(parsed.rules!.shortEntry!.conditions[1].left).toEqual({ kind: "funding7d", hours: 168 });
    expect(rulesLookback(parsed.rules!)).toBe(169);
  });

  it("allow a short only agent, and need a way to cover", () => {
    const shortOnly = { entry: { join: "all", conditions: [] }, exit: { join: "any", conditions: [] }, shortEntry: { join: "all", conditions: [below] }, shortExit: { join: "any", conditions: [above] }, takeProfitPct: null, maxHoldHours: null };
    expect(parseRules(shortOnly, { venue: "perps" }).errors).toEqual([]);
    expect(parseRules({ ...shortOnly, shortExit: undefined }, { venue: "perps" }).errors).toEqual([
      "Add a cover rule, a take profit or a max holding time, or the agent only covers its shorts on the stop loss.",
    ]);
    expect(parseRules({ ...shortOnly, shortExit: undefined, maxHoldHours: 48 }, { venue: "perps" }).errors).toEqual([]);
    // Cover rules alone never run, so they do not count as rules.
    expect(parseRules({ ...shortOnly, shortEntry: undefined }, { venue: "perps" }).errors).toContain("Add at least one buy rule.");
  });

  it("says the funding filter in words, without an hours prefix", () => {
    expect(describeCondition({ left: { kind: "funding7d", hours: 168 }, op: "above", right: { kind: "value", value: 10 } }, 12.3, 10)).toBe("7d funding +12.3% above +10.0%");
    expect(describeCondition({ left: { kind: "funding7d", hours: 168 }, op: "above", right: { kind: "value", value: 0 } }, 4)).toBe("7d funding zero or positive (+4.0% a year)");
  });

  it("a short only agent shorts on its short rule and covers on its cover rule", () => {
    const rules = parseRules({ entry: { join: "all", conditions: [] }, exit: { join: "any", conditions: [] }, shortEntry: { join: "all", conditions: [below] }, shortExit: { join: "any", conditions: [above] }, takeProfitPct: null, maxHoldHours: null }, { venue: "perps" }).rules!;
    const falling = [...flat(48, 100), 95];
    expect(evaluateRules(rules, falling, false).action).toBe("short");
    expect(evaluateRules(rules, flat(49, 100), false).reasoning).toMatch(/^Waiting\. For a short, not yet: /);
    expect(evaluateRules(rules, [...flat(48, 100), 105], "short").action).toBe("cover");
  });

  it("covers a short at its take profit (a fall) and after the max holding time, never sells it", () => {
    const params: AgentParams = { strategy: "custom", rules: { ...longShort, shortEntry: { join: "all", conditions: [below] }, shortExit: { join: "any", conditions: [] } }, maxPositionPct: 50, stopLossPct: 20, venue: "perps" };
    const short = { quantity: 10, entryPrice: 100, openedAt: 0, side: "short" as const, stopPrice: 100 };
    const state = { cash: 9_000, positions: { AAA: short } };
    // 5% below the entry: take profit (4%), covered.
    const profit = runHour(state, params, { AAA: [...flat(59, 100), 95] }, 59, 3600);
    expect(profit.fills).toEqual([expect.objectContaining({ side: "cover", reason: "take_profit" })]);
    expect(profit.decisions[0].reasoning).toBe("Take profit hit: -5.0% from the short entry. Covering everything.");
    expect(profit.state.cash).toBeCloseTo(9_000 + 10 * (200 - 95) - 10 * 95 * 0.0005);
    // A rise is not a take profit for a short.
    expect(runHour(state, params, { AAA: [...flat(59, 100), 105] }, 59, 3600).fills).toEqual([]);
    // Held 96 hours: covered.
    const old = runHour(state, params, { AAA: [...flat(59, 100), 99] }, 59, 96 * 3600);
    expect(old.fills).toEqual([expect.objectContaining({ side: "cover", reason: "max_hold" })]);
    expect(old.decisions[0]).toMatchObject({ action: "cover", reasoning: "Held for 96 hours, the maximum. Covering." });
  });

  it("trades exactly like the prototype, with funding, take profit and max holding time", () => {
    const prototype = createRequire(import.meta.url)("../../prototype/engine.js") as {
      simulate: (options: object) => { returnPct: number; trades: { index: number; side: string; symbol: string; reason: string }[] };
    };
    const walkOf = (seed: number) => {
      let state = seed;
      const random = () => ((state = (state * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
      const closes = [100];
      for (let i = 1; i < 900; i++) closes.push(closes[i - 1] * (1 + (random() - 0.5) * 0.03 + Math.sin(i / 40) * 0.004));
      return closes;
    };
    const series = { AAA: walkOf(21), BBB: walkOf(8) };
    const funding = Object.fromEntries(Object.keys(series).map((token, t) => [token, series[token as keyof typeof series].map((_, i) => Math.sin(i / 50 + t) * 0.00004)]));
    const rules = parseRules(longShort, { venue: "perps" }).rules!;
    const shortOnly = parseRules({ ...longShort, entry: { join: "all", conditions: [] }, exit: { join: "any", conditions: [] } }, { venue: "perps" }).rules!;
    for (const tried of [rules, shortOnly]) {
      const ours = simulate({ series, params: { strategy: "custom", rules: tried, maxPositionPct: 40, stopLossPct: 6, venue: "perps" }, capital: 10_000, fromIndex: 200, funding });
      const theirs = prototype.simulate({
        tokens: Object.entries(series).map(([symbol, closes]) => ({ symbol, closes, funding: funding[symbol] })),
        strategy: "custom",
        rules: tried,
        venue: "perps",
        capital: 10_000,
        maxPositionPct: 40,
        stopLossPct: 6,
        fromIndex: 200,
      });
      expect(ours.fills.filter((fill) => fill.side === "short").length).toBeGreaterThan(0);
      expect(ours.fills.some((fill) => fill.side === "cover" && fill.reason === "take_profit")).toBe(true);
      expect(ours.fills.map((fill) => `${fill.index}:${fill.side}:${fill.token}:${fill.reason}`)).toEqual(theirs.trades.map((trade) => `${trade.index}:${trade.side}:${trade.symbol}:${trade.reason}`));
      expect(ours.returnPct).toBeCloseTo(theirs.returnPct, 9);
    }
  });
});
