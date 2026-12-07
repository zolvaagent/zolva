import { describe, expect, it } from "vitest";

import type { Decision } from "../engine/engine";
import { attachDecisions, latestDecisionHours, loadsTradeHours, LOG_HOURS, TRADED_RUN_FILTER } from "./run-decisions";

const hold = (token: string): Decision => ({ token, action: "hold", reasoning: "Held." });
const buy = (token: string): Decision => ({ token, action: "buy", reasoning: "Bought." });

describe("latestDecisionHours", () => {
  it("loads the decision log's hours, none, or a set number", () => {
    expect(latestDecisionHours("log")).toBe(LOG_HOURS);
    expect(latestDecisionHours("none")).toBe(0);
    expect(latestDecisionHours({ hours: 169 })).toBe(169);
    expect(latestDecisionHours({ hours: -3 })).toBe(0);
  });

  it("loads older trade hours only for the decision log", () => {
    expect(loadsTradeHours("log")).toBe(true);
    expect(loadsTradeHours("none")).toBe(false);
    expect(loadsTradeHours({ hours: 169 })).toBe(false);
  });
});

describe("TRADED_RUN_FILTER", () => {
  it("matches every non-hold action and has no stray separators", () => {
    expect(TRADED_RUN_FILTER).toBe('decisions.cs.[{"action":"buy"}],decisions.cs.[{"action":"sell"}],decisions.cs.[{"action":"short"}],decisions.cs.[{"action":"cover"}]');
    expect(TRADED_RUN_FILTER).not.toMatch(/[()]/);
  });
});

describe("attachDecisions", () => {
  const runs = [{ ts: 100, equity: 1 }, { ts: 200, equity: 2 }, { ts: 300, equity: 3 }];

  it("puts decisions back on their hour and leaves the rest empty", () => {
    const result = attachDecisions(runs, [{ ts: 300, decisions: [hold("A")] }, { ts: 100, decisions: [buy("A")] }]);
    expect(result.map((run) => run.decisions.map((decision) => decision.action))).toEqual([["buy"], [], ["hold"]]);
    expect(result[1]).toEqual({ ts: 200, equity: 2, decisions: [] });
  });

  it("keeps the first row of a repeated hour and treats null as no decisions", () => {
    const result = attachDecisions(runs, [{ ts: 200, decisions: [buy("A")] }, { ts: 200, decisions: [hold("A")] }, { ts: 300, decisions: null }]);
    expect(result[1].decisions).toEqual([buy("A")]);
    expect(result[2].decisions).toEqual([]);
  });
});
