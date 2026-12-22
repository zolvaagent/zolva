import { describe, expect, it } from "vitest";

import { ravnFundingUrl } from "./ravn";

const lower = "0x235c3ccea156dfbbc31ee37c07a7292c4506f628";
const checksum = "0x235c3Ccea156dFbbC31Ee37c07A7292C4506f628";

describe("RAVN funding links", () => {
  it("builds the BTC and SOL links to USDG with gas, paid to the checksummed wallet", () => {
    const btc = new URL(ravnFundingUrl("bitcoin", lower));
    expect(btc.origin + btc.pathname).toBe("https://app.ravn.exchange/");
    expect(Object.fromEntries(btc.searchParams)).toEqual({ sellChain: "bitcoin", sell: "BTC", buyChain: "robinhood", buy: "USDG", to: checksum, gas: "1" });

    const sol = new URL(ravnFundingUrl("solana", lower));
    expect(sol.searchParams.get("sellChain")).toBe("solana");
    expect(sol.searchParams.get("sell")).toBe("SOL");
    expect(sol.searchParams.get("to")).toBe(checksum);
  });

  it("never carries an amount, a partner or a fee", () => {
    const keys = [...new URL(ravnFundingUrl("bitcoin", lower)).searchParams.keys()];
    expect(keys).not.toContain("amount");
    expect(keys.some((key) => /partner|fee|ref|integrator/i.test(key))).toBe(false);
  });

  it("refuses anything that is not an address", () => {
    expect(() => ravnFundingUrl("bitcoin", "0x12")).toThrow();
    expect(() => ravnFundingUrl("solana", "")).toThrow();
  });
});
