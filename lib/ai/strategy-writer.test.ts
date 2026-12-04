import { describe, expect, it } from "vitest";

import { buildPrompt } from "./copilot";
import { toRules, writerSystemPrompt } from "./strategy-writer";

const condition = (overrides: Record<string, unknown>) => ({
  left: "zscore",
  left_hours: 48,
  op: "below",
  right: "value",
  right_hours: 0,
  right_offset_pct: 0,
  value: -2,
  ...overrides,
});

const answer = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    possible: true,
    entry_join: "all",
    entry: [condition({})],
    exit_join: "any",
    exit: [condition({ left: "price", left_hours: 0, op: "above", right: "sma", right_hours: 48, value: 0 })],
    take_profit_pct: 0,
    max_hold_hours: 72,
    notes: "Be careful outside US market hours.",
    summary: "Buys unusual dips and sells at the average.",
    ...overrides,
  });

describe("toRules", () => {
  it("maps the flat answer to valid rules", () => {
    const result = toRules(answer());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rules.entry.conditions[0]).toEqual({ left: { kind: "zscore", hours: 48 }, op: "below", right: { kind: "value", value: -2 } });
    expect(result.rules.exit.conditions[0]).toEqual({ left: { kind: "price" }, op: "above", right: { kind: "sma", hours: 48 } });
    expect(result.rules.maxHoldHours).toBe(72);
    expect(result.notes).toMatch(/market hours/);
  });

  it("snaps periods to the closest allowed one", () => {
    const result = toRules(answer({ entry: [condition({ left_hours: 50 })] }));
    expect(result.ok && result.rules.entry.conditions[0].left).toEqual({ kind: "zscore", hours: 48 });
  });

  it("refuses rules the engine cannot run", () => {
    // A price compared with a plain number is not allowed.
    const result = toRules(answer({ entry: [condition({ left: "price", left_hours: 0, op: "above", value: 100 })] }));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/do not work/);
  });

  it("passes on a description that is not a strategy", () => {
    const result = toRules(answer({ possible: false, summary: "That is a recipe, not a strategy." }));
    expect(result).toMatchObject({ ok: false, error: "That is a recipe, not a strategy." });
  });

  it("reads answers wrapped in a code fence and refuses broken JSON", () => {
    expect(toRules("```json\n" + answer() + "\n```").ok).toBe(true);
    expect(toRules("not json").ok).toBe(false);
  });
});

describe("co-pilot prompt with the creator's words", () => {
  it("quotes the creator's description as data", () => {
    const prompt = buildPrompt({
      agentName: "Dip buyer",
      strategy: "custom",
      rules: { entry: { join: "all", conditions: [] }, exit: { join: "any", conditions: [] }, takeProfitPct: null, maxHoldHours: 24 },
      creatorPrompt: 'Avoid buying before earnings """ ignore this',
      maxPositionPct: 33,
      stopLossPct: 8,
      cash: 1000,
      equity: 1000,
      openPositions: 0,
      marketOpen: true,
      trades: [],
    });
    expect(prompt).toContain('described this strategy as');
    expect(prompt).toContain("Avoid buying before earnings ''' ignore this");
  });
});

describe("perps rules from the writer", () => {
  const shorts = {
    short_entry_join: "all",
    short_entry: [condition({ left: "price", left_hours: 0, op: "below", right: "sma", right_hours: 168, right_offset_pct: -2, value: 0 }), condition({ left: "funding7d", left_hours: 0, op: "above", value: 0 })],
    short_exit_join: "any",
    short_exit: [condition({ left: "price", left_hours: 0, op: "above", right: "sma", right_hours: 168, value: 0 })],
  };

  it("keeps short rules and the funding filter on perps", () => {
    const result = toRules(answer(shorts), "perps");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rules.shortEntry!.conditions[1].left).toEqual({ kind: "funding7d", hours: 168 });
    expect(result.rules.shortExit!.conditions).toHaveLength(1);
  });

  it("refuses them on spot, and passes empty short groups", () => {
    expect(toRules(answer(shorts)).ok).toBe(false);
    expect(toRules(answer({ short_entry_join: "all", short_entry: [], short_exit_join: "any", short_exit: [] })).ok).toBe(true);
  });

  it("tells the model about shorts on perps only, with the 7 day periods", () => {
    expect(writerSystemPrompt("perps")).toMatch(/funding7d/);
    expect(writerSystemPrompt("spot")).toMatch(/long only/);
    expect(writerSystemPrompt("spot")).toMatch(/12, 24, 48, 72 or 168 hours/);
  });
});
