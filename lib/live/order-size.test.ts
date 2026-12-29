import { describe, expect, it } from "vitest";

import { liveBuyProblem, liveDcaBuys, liveMinPositionPct, liveSellQuantity, MIN_LIVE_ORDER_USD, tooSmallReason, unitsFromDecimal } from "./order-size";

describe("liveSellQuantity", () => {
  it("sells only the resized part on a daily resize", () => {
    expect(liveSellQuantity({ quantity: 0.002, reason: "resize" }, 0.01)).toBe(0.002);
    // Never more than the agent holds.
    expect(liveSellQuantity({ quantity: 0.02, reason: "resize" }, 0.01)).toBe(0.01);
  });

  it("sells everything on a full exit, unchanged", () => {
    for (const reason of ["signal", "stop_loss", "take_profit", "max_hold", "manual"]) {
      expect(liveSellQuantity({ quantity: 0.009, reason }, 0.01)).toBe(0.01);
    }
    expect(liveSellQuantity({ quantity: 0.009, reason: "signal" }, null)).toBe(0.009);
  });
});

describe("tooSmallReason", () => {
  it("skips buys and resize sells under the minimum", () => {
    expect(tooSmallReason({ side: "buy", reason: "signal", usd: MIN_LIVE_ORDER_USD - 0.01 })).toContain("under the $5");
    expect(tooSmallReason({ side: "sell", reason: "resize", usd: 3 })).toContain("under the $5");
    expect(tooSmallReason({ side: "buy", reason: "resize", usd: 5 })).toBeNull();
  });

  it("never holds back a full exit", () => {
    expect(tooSmallReason({ side: "sell", reason: "stop_loss", usd: 0.5 })).toBeNull();
    expect(tooSmallReason({ side: "sell", reason: "signal", usd: 1 })).toBeNull();
  });
});

describe("real money buys reach the minimum", () => {
  it("counts the DCA buys an amount covers", () => {
    expect(liveDcaBuys(10, 3)).toBe(0);
    expect(liveDcaBuys(10, 1)).toBe(2);
    expect(liveDcaBuys(50, 3)).toBe(3);
    expect(liveDcaBuys(100, 1)).toBe(20);
  });

  it("never lets through a plan the runner would skip", () => {
    for (const capitalUsd of [10, 25, 33.33, 50, 100]) {
      for (const markets of [1, 2, 3]) {
        for (let buys = 2; buys <= 30; buys++) {
          const accepted = liveBuyProblem({ capitalUsd, markets, maxPositionPct: 100, buys }) === null;
          const skipped = tooSmallReason({ side: "buy", reason: "scheduled", usd: capitalUsd / buys / markets }) !== null;
          expect(accepted && skipped).toBe(false);
        }
      }
    }
  });

  it("refuses $10 at 33% per token and accepts what the Studio offers instead", () => {
    const agent = { capitalUsd: 10, markets: 3, buys: null };
    expect(liveBuyProblem({ ...agent, maxPositionPct: 33 })).toContain("50% or more");
    expect(liveMinPositionPct(10)).toBe(60);
    expect(liveBuyProblem({ ...agent, maxPositionPct: liveMinPositionPct(10) })).toBeNull();
    expect(liveMinPositionPct(100)).toBe(10);
  });

  it("sends a $5 buy that floating point left a hair under", () => {
    expect(tooSmallReason({ side: "buy", reason: "scheduled", usd: 4.9999999 })).toBeNull();
  });
});

describe("unitsFromDecimal", () => {
  it("reads an exact numeric text into base units", () => {
    expect(unitsFromDecimal("12.345678", 6)).toBe(12_345_678n);
    expect(unitsFromDecimal("5", 6)).toBe(5_000_000n);
    expect(unitsFromDecimal("0.0000001", 18)).toBe(100_000_000_000n);
    // 24 digits, beyond what a JS number keeps.
    expect(unitsFromDecimal("194085.617749115638277500", 18)).toBe(194_085_617_749_115_638_277_500n);
  });

  it("cuts digits past the token's decimals instead of rounding up", () => {
    expect(unitsFromDecimal("1.2345679", 6)).toBe(1_234_567n);
  });

  it("rejects exponent form and junk", () => {
    expect(() => unitsFromDecimal("1e-7", 18)).toThrow();
    expect(() => unitsFromDecimal("-1", 6)).toThrow();
    expect(() => unitsFromDecimal("", 6)).toThrow();
  });
});
