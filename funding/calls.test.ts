import { getChainIdsByNetwork } from "@spicenet-io/spiceflow-core";
import type { Asset } from "@spicenet-io/spiceflow-ui";
import { decodeAbiParameters, decodeFunctionData, erc20Abi, getAddress, parseAbi, parseAbiParameters, zeroAddress } from "viem";
import { describe, expect, it, vi } from "vitest";

import { UNIVERSAL_ROUTER, WETH } from "../lib/swap-zolva";
import { ROBINHOOD_CHAIN_ID, USDG } from "../lib/live/contracts";
import { canFundWith, fundingCalls, hasUnresolvedDelivery, shortfall } from "./calls";
import { fundingChains } from "./chains";

const owner = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const executor = "0x3333333333333333333333333333333333333333";
const context = { chainId: ROBINHOOD_CHAIN_ID, executorAddress: executor, userAddress: owner, beneficiary: owner, destinationToken: USDG } as const;
const gas = 20_000_000_000_000n;
const purchase = { fee: 100, maximum: 28_985n };

describe("Zolva wallet funding", () => {
  it("offers only mainnet chains that the installed SDK supports, without Elysium", () => {
    const supported = getChainIdsByNetwork("mainnet");
    const offered = fundingChains.map((chain) => chain.id);
    for (const id of offered) expect(supported).toContain(id);
    expect(offered).not.toContain(99901);
    expect(offered[0]).toBe(4663);
  });

  it.each([
    ["30000000", "0", 20_000_000n, gas],
    ["30000000", gas.toString(), 20_000_000n, 0n],
    ["50000000", "0", 0n, gas],
    ["49999999", (gas - 1n).toString(), 1n, 1n],
    ["75000000", (gas + 1n).toString(), 0n, 0n],
  ] as const)("funds only the difference from %s units and %s wei", (balance, eth, usdg, gas) => {
    expect(shortfall("50", balance, eth, 0.00002)).toEqual({ usdg, gas });
  });

  it("preserves a fractional target and never rounds up excess precision", () => {
    expect(shortfall("42.123456", "30000002", "0", 0.00002)?.usdg).toBe(12_123_454n);
    for (const invalid of ["", "-10", "9.999", "1e3", "50.0000001"]) expect(shortfall(invalid, "0", "0", 0.00002)).toBeNull();
  });

  it("excludes the Zolva wallet as a source on every chain and requires an identified funding wallet", () => {
    const current: Asset = {
      owner, chainId: 4663, address: USDG, location: "embedded", isNative: false,
      symbol: "USDG", name: "USDG", decimals: 6, balance: 30_000_000n, balanceFormatted: 30, balanceUsd: 30,
    };
    expect(canFundWith(current, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, address: other, isNative: true }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, address: WETH }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, chainId: 42161, location: "external" }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, chainId: 4321, location: "rollup" }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, owner: undefined }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, owner: zeroAddress }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, owner: "0xbad" }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, owner: getAddress(USDG) }, USDG, other, executor)).toBe(false);
    expect(canFundWith({ ...current, owner: other, location: "embedded" }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, owner: executor, location: "external" }, owner, other, executor)).toBe(false);
    expect(canFundWith({ ...current, owner: other, location: "external" }, owner, other, executor)).toBe(true);
    expect(canFundWith({ ...current, owner: executor, chainId: 42161 }, owner, other, executor)).toBe(true);
    expect(canFundWith({ ...current, owner: executor, location: "rollup" }, owner, other, executor)).toBe(true);
  });

  it("transfers the complete USDG principal to the approved wallet without an approval or gas purchase", () => {
    const calls = fundingCalls(owner, executor, 20_000_000n, 0n, null, 20_000_000n, context);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ to: USDG, value: 0n });
    expect(decodeFunctionData({ abi: erc20Abi, data: calls[0].data })).toEqual({ functionName: "transfer", args: [owner, 20_000_000n] });
  });

  it.each([0n, 20_000_000n])("buys the exact gas shortfall separately from %s USDG units", (capital) => {
    const calls = fundingCalls(owner, executor, capital, gas, purchase, capital + purchase.maximum, context);
    expect(calls.map((call) => call.to)).toEqual(capital ? [USDG, USDG, UNIVERSAL_ROUTER] : [USDG, UNIVERSAL_ROUTER]);
    expect(calls.every((call) => call.value === 0n)).toBe(true);
    const transfers = calls.slice(0, -1).map(({ data }) => decodeFunctionData({ abi: erc20Abi, data }));
    expect(transfers).toEqual([
      ...(capital ? [{ functionName: "transfer", args: [owner, capital] }] : []),
      { functionName: "transfer", args: [getAddress(UNIVERSAL_ROUTER), purchase.maximum] },
    ]);
    const { args: [commands, inputs] } = decodeFunctionData({
      abi: parseAbi(["function execute(bytes,bytes[]) payable"]), data: calls[calls.length - 1].data,
    });
    expect(commands).toBe("0x010c04");
    expect(inputs).toHaveLength(3);
    expect(decodeAbiParameters(parseAbiParameters("address, uint256, uint256, bytes, bool, uint256[]"), inputs[0])).toEqual([
      getAddress(UNIVERSAL_ROUTER), gas, purchase.maximum, WETH + "000064" + USDG.slice(2), false, [],
    ]);
    expect(decodeAbiParameters(parseAbiParameters("address, uint256"), inputs[1])).toEqual([owner, gas]);
    expect(decodeAbiParameters(parseAbiParameters("address, address, uint256"), inputs[2])).toEqual([getAddress(USDG), owner, 0n]);
  });

  it("rejects an unbound executor, beneficiary, chain, token or amount", () => {
    for (const change of [
      { executorAddress: other }, { executorAddress: owner }, { executorAddress: undefined }, { userAddress: other },
      { beneficiary: other }, { beneficiary: undefined }, { chainId: 1 }, { destinationToken: other },
    ] as const) {
      expect(() => fundingCalls(owner, executor, 0n, gas, purchase, purchase.maximum, { ...context, ...change })).toThrow(/changed/);
    }
    expect(() => fundingCalls(owner, owner, 1n, 0n, null, 1n, { ...context, executorAddress: owner })).toThrow(/changed/);
    expect(() => fundingCalls(owner, zeroAddress, 1n, 0n, null, 1n, { ...context, executorAddress: zeroAddress })).toThrow(/changed/);
    expect(() => fundingCalls(owner, executor, 1n, gas, purchase, purchase.maximum, context)).toThrow(/changed/);
    expect(() => fundingCalls(owner, executor, -1n, gas, purchase, purchase.maximum - 1n, context)).toThrow(/changed/);
  });

  it("rejects missing or inconsistent gas quotes", () => {
    expect(() => fundingCalls(owner, executor, 1n, gas, null, 1n, context)).toThrow(/gas quote/);
    expect(() => fundingCalls(owner, executor, 0n, 0n, purchase, purchase.maximum, context)).toThrow(/gas quote/);
    expect(() => fundingCalls(owner, executor, 1n, gas, { ...purchase, maximum: 0n }, 1n, context)).toThrow(/gas quote/);
  });

  it("rejects a zero recipient and reserved router aliases instead of paying the executor or router", () => {
    for (const recipient of [zeroAddress, "0x0000000000000000000000000000000000000001", "0x0000000000000000000000000000000000000002"] as const) {
      const route = { ...context, userAddress: recipient, beneficiary: recipient };
      expect(() => fundingCalls(recipient, executor, 0n, gas, purchase, purchase.maximum, route)).toThrow(/changed/);
    }
  });
});

describe("interrupted funding", () => {
  const signal = new AbortController().signal;
  const steps = [
    { index: 0, chainId: 1, status: "success", transactionHash: "0x" + "a".repeat(64) },
    { index: 1, chainId: 4321, status: "success", transactionHash: null },
    { index: 2, chainId: 4663, status: "error", transactionHash: null },
  ];
  const stopped = {
    actionId: "deposit", user: owner, autoContinue: true, status: "error", createdAt: "2026-01-01T00:00:00Z",
    intents: [{ intentId: "deposit/0", status: "error", steps }],
  };

  it.each(["unresolved", "completed", "cancelled"] as const)("uses recovery status %s even after the action leaves the pending list", async (status) => {
    const service = {
      getWalletActions: vi.fn(async () => [stopped]),
      getIntentRecoveryStatus: vi.fn(async () => status),
    };
    expect(await hasUnresolvedDelivery(service, owner, signal)).toBe(status === "unresolved");
    expect(service.getWalletActions).toHaveBeenCalledWith(owner, { signal });
    expect(service.getIntentRecoveryStatus).toHaveBeenCalledWith("deposit", 0, { signal });
  });

  it.each(["unresolved", "completed", "cancelled"] as const)("checks %s recovery for a payment from existing credit", async (status) => {
    const fromCredit = steps.slice(1).map((step, index) => ({ ...step, index }));
    const service = {
      getWalletActions: async () => [{ ...stopped, intents: [{ ...stopped.intents[0], steps: fromCredit }] }],
      getIntentRecoveryStatus: vi.fn(async () => status),
    };
    expect(await hasUnresolvedDelivery(service, owner, signal)).toBe(status === "unresolved");
    expect(service.getIntentRecoveryStatus).toHaveBeenCalledWith("deposit", 0, { signal });
  });

  const failedCredit = { ...steps[1], status: "error" };
  const unsentOrUnconfirmed = { ...steps[0], status: "error", transactionHash: null };
  it.each([
    ["source paid but credit failed", [steps[0], failedCredit, steps[2]]],
    ["source hash missing", [{ ...steps[0], transactionHash: null }, steps[1], steps[2]]],
    ["source settlement proof pending", [{ ...steps[0], status: "executing" }, steps[1], steps[2]]],
    ["source marked failed with a hash", [{ ...steps[0], status: "error" }, steps[1], steps[2]]],
    ["no hash on a stopped route", [unsentOrUnconfirmed, failedCredit, steps[2]]],
    ["payout proof pending", [steps[0], steps[1], { ...steps[2], status: "executing" }]],
    ["same-chain payment", [{ ...steps[2], index: 0 }]],
  ] as const)("requires an authoritative result for %s", async (_, route) => {
    const service = {
      getWalletActions: async () => [{ ...stopped, intents: [{ ...stopped.intents[0], steps: [...route] }] }],
      getIntentRecoveryStatus: vi.fn(async () => "unresolved" as const),
    };
    expect(await hasUnresolvedDelivery(service, owner, signal)).toBe(true);
    expect(service.getIntentRecoveryStatus).toHaveBeenCalledExactlyOnceWith("deposit", 0, { signal });
  });

  it("clears a stopped, unspent route when recovery confirms cancellation", async () => {
    const service = {
      getWalletActions: async () => [{ ...stopped, intents: [{ ...stopped.intents[0], steps: [unsentOrUnconfirmed, failedCredit, steps[2]] }] }],
      getIntentRecoveryStatus: vi.fn(async () => "cancelled" as const),
    };
    expect(await hasUnresolvedDelivery(service, owner, signal)).toBe(false);
    expect(service.getIntentRecoveryStatus).toHaveBeenCalledOnce();
  });

  it("ignores other destinations, cancelled, successful and SDK-managed pending actions", async () => {
    const elsewhere = { ...stopped, intents: [{ ...stopped.intents[0], steps: [steps[0], steps[1], { ...steps[2], chainId: 1 }] }] };
    const service = {
      getWalletActions: async () => [elsewhere, ...["cancelled", "success", "executing"].map((status) => ({ ...stopped, status }))],
      getIntentRecoveryStatus: vi.fn(async () => "unresolved" as const),
    };
    expect(await hasUnresolvedDelivery(service, owner, signal)).toBe(false);
    expect(service.getIntentRecoveryStatus).not.toHaveBeenCalled();
  });

  it.each(["unresolved", "completed", "cancelled"] as const)("checks %s withdrawals to other chains against the funding wallet", async status => {
    const toBase = { ...stopped, intents: [{ ...stopped.intents[0], steps: [steps[0], steps[1], { ...steps[2], chainId: 8453 }] }] };
    const service = {
      getWalletActions: vi.fn(async () => [toBase]),
      getIntentRecoveryStatus: vi.fn(async () => status),
    };
    expect(await hasUnresolvedDelivery(service, executor, signal, "withdrawal")).toBe(status === "unresolved");
    expect(service.getWalletActions).toHaveBeenCalledExactlyOnceWith(executor, { signal });
    expect(service.getIntentRecoveryStatus).toHaveBeenCalledExactlyOnceWith("deposit", 0, { signal });
  });

  it("never clears a truncated step list", async () => {
    const service = {
      getWalletActions: async () => [{ ...stopped, intents: [{ ...stopped.intents[0], steps: steps.slice(1) }] }],
      getIntentRecoveryStatus: vi.fn(async () => "completed" as const),
    };
    await expect(hasUnresolvedDelivery(service, owner, signal)).rejects.toThrow(/incomplete/);
    expect(service.getIntentRecoveryStatus).not.toHaveBeenCalled();
  });

  it("checks older activity and never treats a failed read as clearance", async () => {
    const service = {
      getWalletActions: async () => [{ ...stopped, actionId: "new" }, stopped],
      getIntentRecoveryStatus: async (id: string) => {
        if (id === "new") return "cancelled" as const;
        throw new Error("Recovery unavailable");
      },
    };
    await expect(hasUnresolvedDelivery(service, owner, signal)).rejects.toThrow("Recovery unavailable");
  });
});
