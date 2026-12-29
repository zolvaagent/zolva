import { describe, expect, it } from "vitest";

import { launchFixLabel, parseLaunchFix } from "./launch-fix";

describe("launch fixes", () => {
  it("names what the button does", () => {
    expect(launchFixLabel({ kind: "remove_markets", symbols: ["META"] })).toBe("Remove META");
    expect(launchFixLabel({ kind: "amount", usd: 30 })).toBe("Use $30");
  });

  it("ignores a fix it does not know or cannot apply", () => {
    expect(parseLaunchFix({ kind: "remove_markets", symbols: ["META"] })).toEqual({ kind: "remove_markets", symbols: ["META"] });
    for (const bad of [undefined, null, {}, { kind: "sell" }, { kind: "remove_markets", symbols: [] }, { kind: "amount", usd: 4 }]) expect(parseLaunchFix(bad)).toBeNull();
  });
});
