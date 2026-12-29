import { describe, expect, it } from "vitest";

import { leftOutNote, splitLiveMarkets } from "./live-markets";

const LIVE = new Set(["GOOGL", "NVDA", "QQQ"]);

describe("real money markets", () => {
  it("leaves out what real money cannot buy and says so", () => {
    const split = splitLiveMarkets(["GOOGL", "META", "NVDA"], LIVE);
    expect(split).toEqual({ traded: ["GOOGL", "NVDA"], leftOut: ["META"] });
    expect(leftOutNote(split)).toBe("META can't be bought with real money yet, so this agent trades GOOGL and NVDA.");
  });

  it("asks for another market when none is left", () => {
    expect(leftOutNote(splitLiveMarkets(["META", "SPY"], LIVE))).toBe("META and SPY can't be bought with real money yet. Pick another market.");
  });

  it("says nothing when every pick works", () => {
    expect(leftOutNote(splitLiveMarkets(["QQQ"], LIVE))).toBeNull();
  });
});
