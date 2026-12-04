import { describe, expect, it } from "vitest";

import { leverageText, parsePositionSettings, USER_SIZING } from "./position-settings";

const paperPerps = { strategy: "custom", perps: true, live: false };

describe("parsePositionSettings", () => {
  it("treats missing, null, false and 1x as not used", () => {
    expect(parsePositionSettings({}, paperPerps)).toEqual({ ok: true, value: {} });
    expect(parsePositionSettings({ sizing: null, leverage: 1 }, paperPerps)).toEqual({ ok: true, value: {} });
    expect(parsePositionSettings({ sizing: false, leverage: null }, { ...paperPerps, strategy: "momentum" })).toEqual({ ok: true, value: {} });
  });

  it("accepts volatility sizing within the user bounds, on spot and perps", () => {
    for (const perps of [false, true]) {
      expect(parsePositionSettings({ sizing: { targetPct: 20, hours: 168 } }, { ...paperPerps, perps })).toEqual({ ok: true, value: { sizing: { kind: "volTarget", targetPct: 20, hours: 168 } } });
    }
    for (const sizing of [{ targetPct: USER_SIZING.maxTargetPct + 1, hours: 168 }, { targetPct: 4, hours: 168 }, { targetPct: 20.5, hours: 72 }, { targetPct: 20, hours: 720 }, "yes"]) {
      expect(parsePositionSettings({ sizing }, paperPerps).ok).toBe(false);
    }
  });

  it("keeps sizing to paper custom rules", () => {
    expect(parsePositionSettings({ sizing: { targetPct: 20, hours: 168 } }, { ...paperPerps, live: true })).toEqual({ ok: false, error: "Volatility sizing is for paper agents for now." });
    expect(parsePositionSettings({ sizing: { targetPct: 20, hours: 168 } }, { ...paperPerps, strategy: "momentum" }).ok).toBe(false);
  });

  it("accepts 2x and 3x on paper custom perps rules only", () => {
    expect(parsePositionSettings({ leverage: 3 }, paperPerps)).toEqual({ ok: true, value: { leverage: 3 } });
    expect(parsePositionSettings({ leverage: 4 }, paperPerps)).toEqual({ ok: false, error: "Leverage must be 1x to 3x." });
    expect(parsePositionSettings({ leverage: 2.5 }, paperPerps).ok).toBe(false);
    expect(parsePositionSettings({ leverage: 2 }, { ...paperPerps, perps: false })).toEqual({ ok: false, error: "Leverage is for perps agents only. Switch Markets to trade to Perps." });
    expect(parsePositionSettings({ leverage: 2 }, { ...paperPerps, strategy: "spike_fade" }).ok).toBe(false);
    expect(parsePositionSettings({ leverage: 2 }, { ...paperPerps, live: true }).ok).toBe(false);
  });
});

describe("leverageText", () => {
  it("explains the liquidation line in plain words", () => {
    expect(leverageText(1, 8)).toMatch(/No leverage/);
    const three = leverageText(3, 10);
    expect(three).toContain("every 1% price move is 3% of that cash");
    expect(three).toContain("a 31.7% move against the position loses 95% of that cash");
    expect(three).toContain("Your 10% stop loss comes first and closes it at about a 30% loss of that cash.");
  });

  it("says when the liquidation line comes before the stop", () => {
    expect(leverageText(5, 25)).toContain("That line comes before your 25% stop loss");
  });
});
