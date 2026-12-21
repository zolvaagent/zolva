import { describe, expect, it } from "vitest";

import { fundingChains } from "./chains";
import { checkWithdrawal } from "./withdraw";

const payer = "0x1111111111111111111111111111111111111111";
const owner = "0x2222222222222222222222222222222222222222";
const token = "0x3333333333333333333333333333333333333333";
const chains = [4663, 1, 8453];

describe("Spice Flow leftover withdrawal", () => {
  it("allows the paying wallet on a listed network, in any letter case", () => {
    expect(() => checkWithdrawal({ chainId: 1, token, recipient: payer }, payer, owner, chains)).not.toThrow();
    expect(() => checkWithdrawal({ chainId: 8453, token, recipient: payer.toUpperCase().replace("0X", "0x") as `0x${string}` }, payer, owner, chains)).not.toThrow();
  });

  it("refuses any other recipient, including the Zolva wallet", () => {
    for (const recipient of [owner, token, "0x0000000000000000000000000000000000000000"] as const) {
      expect(() => checkWithdrawal({ chainId: 1, token, recipient }, payer, owner, chains)).toThrow(/only to your paying wallet/);
    }
    expect(() => checkWithdrawal({ chainId: 1, token, recipient: "" as `0x${string}` }, payer, owner, chains)).toThrow();
  });

  it("refuses unlisted networks and a malformed token", () => {
    expect(() => checkWithdrawal({ chainId: 10, token, recipient: payer }, payer, owner, chains)).toThrow(/listed networks/);
    expect(() => checkWithdrawal({ chainId: 1, token: "0x12" as `0x${string}`, recipient: payer }, payer, owner, chains)).toThrow(/token/);
  });

  it("refuses when the paying wallet is missing or is the Zolva wallet", () => {
    expect(() => checkWithdrawal({ chainId: 1, token, recipient: owner }, owner, owner, chains)).toThrow(/Reconnect/);
    expect(() => checkWithdrawal({ chainId: 1, token, recipient: payer }, "0x0000000000000000000000000000000000000000", owner, chains)).toThrow(/Reconnect/);
  });

  it("allows leftovers back on every offered network, Elysium included", () => {
    const offered = fundingChains.map((chain) => chain.id);
    expect(() => checkWithdrawal({ chainId: 99901, token, recipient: payer }, payer, owner, offered)).not.toThrow();
  });
});
