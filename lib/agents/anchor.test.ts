import { describe, expect, it } from "vitest";

import { ANCHOR_TAG, anchorCalldata, anchoredAfterStart, notaryPolicyRules, readAnchor } from "./anchor";

const HASH = "a".repeat(32) + "0123456789abcdef".repeat(2);

describe("anchorCalldata and readAnchor", () => {
  it("writes the tag in ASCII then the 32 byte hash, and reads it back", () => {
    const data = anchorCalldata(HASH);
    expect(data.startsWith("0x7a6f6c76613a7a72313a")).toBe(true); // "zolva:zr1:"
    expect(data.length).toBe(2 + ANCHOR_TAG.length * 2 + 64);
    expect(readAnchor(data)).toBe(HASH);
    expect(readAnchor(data.toUpperCase().replace("0X", "0x"))).toBe(HASH);
  });

  it("refuses anything that is not a lowercase SHA-256", () => {
    expect(() => anchorCalldata("abc")).toThrow();
    expect(() => anchorCalldata(HASH.toUpperCase())).toThrow();
  });

  it("returns null for other input data", () => {
    expect(readAnchor("0x")).toBeNull();
    expect(readAnchor(`0x${"00".repeat(42)}`)).toBeNull();
    expect(readAnchor(anchorCalldata(HASH) + "00")).toBeNull();
  });
});

describe("anchoredAfterStart", () => {
  it("is true only when the chain record came more than an hour after the agent", () => {
    expect(anchoredAfterStart("2026-12-07T10:00:00Z", "2026-12-07T10:00:30Z")).toBe(false);
    expect(anchoredAfterStart("2026-11-10T10:00:00Z", "2026-12-07T10:00:00Z")).toBe(true);
  });
});

describe("notaryPolicyRules", () => {
  it("allows only value 0 transactions to the wallet itself on Robinhood Chain", () => {
    const [rule, ...rest] = notaryPolicyRules("0xABCDEF0000000000000000000000000000000001");
    expect(rest).toEqual([]);
    expect(rule.action).toBe("ALLOW");
    expect(rule.name.length).toBeLessThan(50);
    expect(rule.conditions).toEqual([
      { field_source: "ethereum_transaction", field: "chain_id", operator: "eq", value: "4663" },
      { field_source: "ethereum_transaction", field: "to", operator: "eq", value: "0xabcdef0000000000000000000000000000000001" },
      { field_source: "ethereum_transaction", field: "value", operator: "eq", value: "0" },
    ]);
  });
});
