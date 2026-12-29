/**
 * Deposits into the wallet a real money agent trades from (the Studio's deposit window). The money ends as
 * USDG, in one of three ways: USDG sent from the user's own browser wallet, ETH from that wallet swapped on
 * the way, or ETH that already sits in the trading wallet swapped in place. The user signs every one of them.
 *
 * Swaps go through SwapRouter02 on the same ETH/USDG pool the agents trade, without Zolva's swap fee, since
 * this is a deposit. Pure apart from ethPriceUsd and quoteEthDeposit, which read the public chain.
 */
import { createPublicClient, http, parseAbi, type Hex } from "viem";

import { ROBINHOOD_CHAIN } from "../chain";
import { swapCall } from "../swap";
import { WETH } from "../swap-zolva";
import { QUOTE_EXACT_INPUT_SINGLE_ABI, QUOTER_V2, SWAP_ROUTER_02, USDG } from "./contracts";

/** Chainlink ETH / USD on Robinhood Chain. */
const ETH_USD_FEED: Hex = "0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9";
/** The v3 pool Zolva's ETH market is priced from. */
const WETH_USDG_POOL: Hex = "0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca";

/** ETH kept back in whichever wallet pays, for gas (wei, 0.0002 ETH). */
export const GAS_RESERVE_WEI = 200_000_000_000_000n;
/** Least USDG a real money agent starts with. */
export const MIN_FUNDS_USD = 10;
/** How far the pool may sit from Chainlink's ETH price before a deposit is refused. */
const MAX_DEVIATION_BPS = 200n;
/** ETH is sent for this much more than asked; the amount asked is the least the swap may pay out. */
const HEADROOM_BPS = 50n;

export type DepositSourceId = "trading-eth" | "wallet-usdg" | "wallet-eth";
export type DepositSource = { id: DepositSourceId; symbol: "USDG" | "ETH"; balance: number; usd: number };
export type Balances = { usdg: bigint; eth: bigint };

const spendableEth = (wei: bigint) => (wei > GAS_RESERVE_WEI ? Number(wei - GAS_RESERVE_WEI) / 1e18 : 0);

/**
 * Where the money can come from: ETH already in the trading wallet, then USDG and ETH in the browser wallet,
 * each only when it is worth a dollar. `wallet` is null for email and Google accounts, which have none.
 * The dollar value of ETH leaves out the gas reserve and the swap's headroom.
 */
export function depositSources(trading: Balances, wallet: Balances | null, ethPrice: number): DepositSource[] {
  const ethUsd = (wei: bigint) => Math.floor(spendableEth(wei) * ethPrice * 0.99 * 100) / 100;
  const sources: DepositSource[] = [{ id: "trading-eth", symbol: "ETH", balance: Number(trading.eth) / 1e18, usd: ethUsd(trading.eth) }];
  if (wallet) {
    // Sending USDG still takes a little ETH for gas.
    const usdg = wallet.eth > 0n ? Math.floor(Number(wallet.usdg) / 1e4) / 100 : 0;
    sources.push({ id: "wallet-usdg", symbol: "USDG", balance: Number(wallet.usdg) / 1e6, usd: usdg });
    sources.push({ id: "wallet-eth", symbol: "ETH", balance: Number(wallet.eth) / 1e18, usd: ethUsd(wallet.eth) });
  }
  return sources.filter((source) => source.usd >= 1);
}

/** The source to start with: the first that covers the amount, else the one with the most. */
export function pickSource(sources: DepositSource[], usd: number): DepositSource | null {
  return sources.find((source) => source.usd >= usd) ?? sources.reduce<DepositSource | null>((best, source) => (!best || source.usd > best.usd ? source : best), null);
}

/** What is wrong with an amount, or null. `minUsd` is what the wallet still needs to reach the $10 minimum. */
export function depositProblem(usd: number, minUsd: number, source: DepositSource | null): string | null {
  if (!Number.isFinite(usd) || usd <= 0) return "Enter an amount";
  if (source && usd > source.usd) return `You can use up to $${source.usd.toFixed(2)} from here`;
  if (usd < minUsd) return `Add at least $${minUsd} to launch`;
  return null;
}

/** The amount after one keypad key: digits, "." or "back". At most two decimals. */
export function typeAmount(current: string, key: string): string {
  if (key === "back") return current.slice(0, -1);
  const next = key === "." && !current ? "0." : current === "0" && key !== "." ? key : current + key;
  return /^\d{0,6}(\.\d{0,2})?$/.test(next) ? next : current;
}

/** ETH to send so that `usdgOut` plus the headroom comes back, from a probe quote on the same pool. */
export function ethFor(usdgOut: bigint, probeIn: bigint, probeOut: bigint): bigint {
  return (usdgOut * (10_000n + HEADROOM_BPS) * probeIn) / (probeOut * 10_000n) + 1n;
}

/** Whether a pool quote is close enough to Chainlink's price (8 decimals) to sign. */
export function quoteIsFair(ethIn: bigint, usdgOut: bigint, price: bigint): boolean {
  // wei (18) * price (8) / 10^20 = USDG (6).
  const expected = (ethIn * price) / 10n ** 20n;
  if (expected <= 0n) return false;
  const gap = usdgOut > expected ? usdgOut - expected : expected - usdgOut;
  return gap * 10_000n <= expected * MAX_DEVIATION_BPS;
}

export type DepositCall = { to: Hex; data: Hex; value: bigint };

/** The router call: ETH in, at least `usdgOut` paid to `recipient`, or the whole call reverts. */
export function ethDepositCall(options: { ethIn: bigint; usdgOut: bigint; fee: number; recipient: Hex }): DepositCall {
  return {
    to: SWAP_ROUTER_02,
    value: options.ethIn,
    // tokenIn is WETH: the router wraps the ETH sent along with the call.
    data: swapCall({ tokenIn: WETH, tokenOut: USDG, fees: [options.fee], recipient: options.recipient, amountIn: options.ethIn, minOut: options.usdgOut }),
  };
}

const FEED_ABI = parseAbi(["function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)"]);
const POOL_ABI = parseAbi(["function fee() view returns (uint24)"]);
const publicChain = () => createPublicClient({ chain: ROBINHOOD_CHAIN, transport: http(undefined, { retryCount: 2, timeout: 10_000 }) });

async function chainlinkEthPrice(chain: ReturnType<typeof publicChain>): Promise<bigint> {
  const [, answer] = await chain.readContract({ address: ETH_USD_FEED, abi: FEED_ABI, functionName: "latestRoundData" });
  if (answer <= 0n) throw new Error("No ETH price right now.");
  return answer;
}

/** Dollars per ETH from Chainlink, to show what a wallet's ETH is worth. */
export const ethPriceUsd = async (): Promise<number> => Number(await chainlinkEthPrice(publicChain())) / 1e8;

/** Prices an ETH deposit of `usdgOut` and builds its call. Throws when the pool is far from Chainlink. */
export async function quoteEthDeposit(usdgOut: bigint, recipient: Hex): Promise<DepositCall> {
  const chain = publicChain();
  const [price, fee] = await Promise.all([chainlinkEthPrice(chain), chain.readContract({ address: WETH_USDG_POOL, abi: POOL_ABI, functionName: "fee" })]);
  const probeIn = (usdgOut * 10n ** 20n) / price;
  const { result } = await chain.simulateContract({
    address: QUOTER_V2,
    abi: QUOTE_EXACT_INPUT_SINGLE_ABI,
    functionName: "quoteExactInputSingle",
    args: [{ tokenIn: WETH, tokenOut: USDG, amountIn: probeIn, fee, sqrtPriceLimitX96: 0n }],
  });
  if (!quoteIsFair(probeIn, result[0], price)) throw new Error("The ETH price is moving too much right now.");
  return ethDepositCall({ ethIn: ethFor(usdgOut, probeIn, result[0]), usdgOut, fee, recipient });
}

/** The transaction is in a block but reverted, so nothing moved. */
export class DepositFailedError extends Error {}

/** Resolves once the transaction is in a block; throws DepositFailedError when it reverted, or viem's timeout after a minute. */
export async function waitForDeposit(hash: Hex): Promise<void> {
  const receipt = await publicChain().waitForTransactionReceipt({ hash, timeout: 60_000, pollingInterval: 2_000 });
  if (receipt.status !== "success") throw new DepositFailedError();
}
