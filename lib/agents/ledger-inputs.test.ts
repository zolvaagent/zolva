import { describe, expect, it } from "vitest";

import { fundingFromMarket, hoursMissingPrevious, joinFunding, ledgerRunHours } from "./ledger-inputs";

const H = 3600;

describe("ledgerRunHours", () => {
  it("lists each trade hour and the hour before, once, oldest first", () => {
    expect(ledgerRunHours([10 * H, 5 * H, 10 * H, 6 * H])).toEqual([4 * H, 5 * H, 6 * H, 9 * H, 10 * H]);
    expect(ledgerRunHours([])).toEqual([]);
  });
});

describe("hoursMissingPrevious", () => {
  it("returns trade hours whose previous hour did not run", () => {
    expect(hoursMissingPrevious([5 * H, 10 * H, 10 * H], [4 * H, 5 * H, 10 * H])).toEqual([10 * H]);
    expect(hoursMissingPrevious([5 * H], [4 * H, 5 * H])).toEqual([]);
  });
});

describe("fundingFromMarket", () => {
  const market = {
    startTs: 100 * H,
    tokens: [
      { address: "A", closes: [null, 10, 11, 12], funding: [null, 0.001, null, -0.002] },
      { address: "B", closes: [5, 6, 7, 8] },
    ],
  };

  it("takes each hour with a close from fromTs on, funding 0 when unknown", () => {
    expect(fundingFromMarket(market, ["A", "B", "C"], 101 * H)).toEqual({
      A: [
        { ts: 101 * H, close: 10, rate: 0.001 },
        { ts: 102 * H, close: 11, rate: 0 },
        { ts: 103 * H, close: 12, rate: -0.002 },
      ],
      B: [
        { ts: 101 * H, close: 6, rate: 0 },
        { ts: 102 * H, close: 7, rate: 0 },
        { ts: 103 * H, close: 8, rate: 0 },
      ],
      C: [],
    });
  });
});

describe("joinFunding", () => {
  it("puts older database hours before the market's, without overlap", () => {
    const older = { A: [{ ts: 1, close: 1, rate: 0 }, { ts: 2, close: 2, rate: 0 }] };
    const recent = { A: [{ ts: 2, close: 9, rate: 0.1 }, { ts: 3, close: 3, rate: 0 }], B: [{ ts: 3, close: 1, rate: 0 }] };
    expect(joinFunding(older, recent)).toEqual({
      A: [{ ts: 1, close: 1, rate: 0 }, { ts: 2, close: 9, rate: 0.1 }, { ts: 3, close: 3, rate: 0 }],
      B: [{ ts: 3, close: 1, rate: 0 }],
    });
  });
});
