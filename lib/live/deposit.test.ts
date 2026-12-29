import { decodeFunctionData } from "viem";
import { describe, expect, it } from "vitest";

import { WETH } from "../swap-zolva";
import { EXACT_INPUT_SINGLE_ABI, SWAP_ROUTER_02, USDG } from "./contracts";
import { depositProblem, depositSources, ethDepositCall, ethFor, GAS_RESERVE_WEI, pickSource, quoteIsFair, typeAmount } from "./deposit";

const ETH = 10n ** 18n;
const none = { usdg: 0n, eth: 0n };

describe("depositSources", () => {
  it("offers ETH already in the trading wallet without its gas reserve", () => {
    const [source] = depositSources({ usdg: 0n, eth: (8n * ETH) / 1000n }, null, 2000);
    expect(source.id).toBe("trading-eth");
    // (0.008 - 0.0002) ETH * $2,000 * 0.99
    expect(source.usd).toBe(15.44);
  });

  it("offers nothing for empty wallets, dust or an email account without ETH", () => {
    expect(depositSources(none, none, 2000)).toEqual([]);
    expect(depositSources(none, null, 2000)).toEqual([]);
    expect(depositSources({ usdg: 0n, eth: GAS_RESERVE_WEI }, null, 2000)).toEqual([]);
  });

  it("does not offer USDG that has no ETH beside it for gas", () => {
    expect(depositSources(none, { usdg: 50_000_000n, eth: 0n }, 2000)).toEqual([]);
    expect(depositSources(none, { usdg: 50_000_000n, eth: 1n }, 2000).map((source) => source.id)).toEqual(["wallet-usdg"]);
  });

  it("starts with the first source that covers the amount, else the largest", () => {
    const sources = depositSources({ usdg: 0n, eth: (8n * ETH) / 1000n }, { usdg: 12_000_000n, eth: ETH / 10n }, 2000);
    expect(pickSource(sources, 10)?.id).toBe("trading-eth");
    expect(pickSource(sources, 50)?.id).toBe("wallet-eth");
    expect(pickSource(sources, 5000)?.id).toBe("wallet-eth");
    expect(pickSource([], 10)).toBeNull();
  });
});

describe("amounts", () => {
  it("types like a keypad, with at most two decimals", () => {
    expect(["2", "5", ".", "5", "0", "9"].reduce(typeAmount, "")).toBe("25.50");
    expect(typeAmount("", ".")).toBe("0.");
    expect(typeAmount("0", "7")).toBe("7");
    expect(typeAmount("1.", ".")).toBe("1.");
    expect(typeAmount("25", "back")).toBe("2");
  });

  it("says what is wrong", () => {
    const source = { id: "wallet-usdg", symbol: "USDG", balance: 20, usd: 20 } as const;
    expect(depositProblem(0, 10, source)).toBe("Enter an amount");
    expect(depositProblem(5, 10, source)).toBe("Add at least $10 to launch");
    expect(depositProblem(25, 10, source)).toBe("You can use up to $20.00 from here");
    expect(depositProblem(20, 10, source)).toBeNull();
  });
});

describe("ETH deposits", () => {
  it("sends enough ETH for the amount plus half a percent", () => {
    // Probe: 0.005 ETH gives 9.95 USDG.
    const ethIn = ethFor(10_000_000n, (5n * ETH) / 1000n, 9_950_000n);
    expect((ethIn * 9_950_000n) / ((5n * ETH) / 1000n)).toBeGreaterThanOrEqual(10_050_000n);
    expect(Number(ethIn) / 1e18).toBeCloseTo(0.0050503, 6);
  });

  it("refuses a quote more than 2% from Chainlink, or without a price", () => {
    const price = 2000n * 10n ** 8n;
    expect(quoteIsFair(ETH, 1_970_000_000n, price)).toBe(true);
    expect(quoteIsFair(ETH, 1_950_000_000n, price)).toBe(false);
    expect(quoteIsFair(ETH, 2_050_000_000n, price)).toBe(false);
    expect(quoteIsFair(ETH, 2_000_000_000n, 0n)).toBe(false);
  });

  it("pays the USDG to the trading wallet and never less than asked", () => {
    const recipient = "0x1111111111111111111111111111111111111111";
    const call = ethDepositCall({ ethIn: 123n, usdgOut: 10_000_000n, fee: 100, recipient });
    expect(call.to).toBe(SWAP_ROUTER_02);
    expect(call.value).toBe(123n);
    const { args } = decodeFunctionData({ abi: EXACT_INPUT_SINGLE_ABI, data: call.data });
    expect(args[0].tokenIn.toLowerCase()).toBe(WETH.toLowerCase());
    expect(args[0].tokenOut.toLowerCase()).toBe(USDG);
    expect(args[0]).toMatchObject({ fee: 100, recipient, amountIn: 123n, amountOutMinimum: 10_000_000n });
  });
});
