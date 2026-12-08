import { describe, expect, it } from "vitest";

import { describeChange, paramsVersions, seriesFor, versionAt, type SettingsVersionRow } from "./settings-versions";

const row = (version: number, validFrom: string, params: Record<string, unknown>, markets = ["0xaaa", "0xbbb"]): SettingsVersionRow => ({
  version,
  valid_from: validFrom,
  strategy: "momentum",
  params,
  token_addresses: markets,
  rules_hash: null,
  time_source: "database",
  anchor_tx: null,
  anchor_at: null,
});

describe("versionAt", () => {
  const versions = paramsVersions([
    row(2, "2026-12-08T04:10:00Z", { max_position_pct: 40, stop_loss_pct: 8 }),
    row(1, "2026-11-26T06:00:00Z", { max_position_pct: 20, stop_loss_pct: 8 }),
  ]);
  const at = (iso: string) => versionAt(versions, Date.parse(iso) / 1000)?.params.maxPositionPct;

  it("uses the settings in force when the hour was decided (at its close)", () => {
    expect(at("2026-12-08T03:00:00Z")).toBe(20); // closes 04:00, decided before the 04:10 change
    expect(at("2026-12-08T04:00:00Z")).toBe(40); // closes 05:00, after it
    expect(at("2026-11-20T00:00:00Z")).toBe(20); // before version 1's time: still version 1
  });

  it("is null without versions, so the current settings apply", () => {
    expect(versionAt([], 0)).toBeNull();
  });
});

describe("seriesFor", () => {
  const series = { "0xaaa": [1], "0xbbb": [2], "0xccc": [3] };
  it("keeps only a version's markets, in its order", () => {
    expect(Object.keys(seriesFor(series, ["0xccc", "0xaaa"]))).toEqual(["0xccc", "0xaaa"]);
  });
  it("returns the same object when nothing differs", () => {
    expect(seriesFor(series, ["0xaaa", "0xbbb", "0xccc"])).toBe(series);
  });
});

describe("describeChange", () => {
  it("names each changed setting, also ones the fingerprint leaves out, and skips bookkeeping", () => {
    const before = row(1, "2026-11-26T06:00:00Z", { sizing: { kind: "volTarget", targetPct: 20 }, portfolio: { leverage: 2, backtestDropPct: 20 }, start_prices: { a: 1 } });
    const after = row(2, "2026-12-08T04:10:00Z", { sizing: { kind: "volTarget", targetPct: 40 }, portfolio: { leverage: 2 }, start_prices: { a: 2 } });
    expect(describeChange(before, after)).toEqual(["portfolio.backtestDropPct: 20 → removed", "sizing.targetPct: 20 → 40"]);
  });

  it("summarises rule edits and lists market changes by symbol", () => {
    const before = row(1, "2026-11-26T06:00:00Z", { rules: { entry: { join: "all", conditions: [] } } }, ["0xaaa"]);
    const after = row(2, "2026-12-08T04:10:00Z", { rules: { entry: { join: "any", conditions: [] } } }, ["0xaaa", "0xbbb"]);
    expect(describeChange(before, after, (address) => (address === "0xbbb" ? "BBB" : address))).toEqual(["rules changed", "markets added: BBB"]);
  });
});
