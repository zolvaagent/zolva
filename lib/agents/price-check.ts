/**
 * Independent price check for a replay (npm run verify:local -- <id> --prices): rebuilds each recorded hourly close
 * from the pool's own Swap logs on Robinhood Chain and compares it with the close Zolva stored and replayed.
 *
 * Zolva reads a close as the pool price at the last block before the hour ends (lib/prices/ingest.ts) and stores
 * that block (candle_blocks). Anyone can check both parts with a public RPC:
 * 1. the block is really the last one before the hour ends: its timestamp is before the hour end and the next
 *    block's is not (boundaryHolds);
 * 2. the pool price at that block is the sqrtPriceX96 of the last Swap at or before it (closesAtBoundaries), the
 *    same number the ingest read from slot0, turned into USD by the same formula (lib/prices/onchain.ts).
 *
 * Pure functions only (no RPC, no database): Node runs this file directly, like replay-bundle.ts.
 */
import { priceFromSqrtPriceX96 } from "../prices/onchain.ts";

/** Uniswap v3 pool Swap and v4 PoolManager Swap topics: sqrtPriceX96 is the 3rd data word in both. */
export const V3_SWAP_TOPIC = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
export const V4_SWAP_TOPIC = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
export const POOL_MANAGER = "0x8366a39CC670B4001A1121B8F6A443A643e40951";

/** Relative gap under which a rebuilt close counts as the same number (both come from the same float formula). */
export const PRICE_TOLERANCE = 1e-9;

export type ChainPool = {
  symbol: string;
  /** v3: the pool contract; v4: the pool id inside the PoolManager. */
  pool: string;
  kind: "v3" | "v4";
  stockIsToken0: boolean;
  decimals: number;
};

/** What GET /api/public/v1/agents/{id}/chain returns: where each recorded close came from. */
export type ChainSources = {
  agentId: string;
  /** The agent's first and last hour (unix seconds, hour starts); only closes in between are checked. */
  from: number | null;
  to: number | null;
  /** [hour start, block number]: the block every pool was read at for that hour. */
  blocks: [number, number][];
  /** Markets read on chain, by token address. Others (Lighter perps) are not on Robinhood Chain. */
  pools: Record<string, ChainPool>;
  /** Hours (unix seconds) whose stored close did not come from the chain (GeckoTerminal fills), by token address. */
  offChain: Record<string, number[]>;
};

export type SwapLog = { blockNumber: number; logIndex: number; data: string };

/** The filter for one pool's Swap logs. */
export function swapFilter(pool: ChainPool): { address: string; topics: string[] } {
  return pool.kind === "v4" ? { address: POOL_MANAGER, topics: [V4_SWAP_TOPIC, pool.pool.toLowerCase()] } : { address: pool.pool, topics: [V3_SWAP_TOPIC] };
}

/** USD price after one Swap, from its sqrtPriceX96 (3rd 32-byte data word). */
export function swapPrice(data: string, pool: ChainPool): number {
  const word = data.replace(/^0x/, "").slice(128, 192);
  return priceFromSqrtPriceX96(BigInt(`0x${word}`), pool.stockIsToken0, pool.decimals);
}

/** True when `block` is the last block before `hourStart + 1 hour`: its time is earlier and the next one's is not. */
export function boundaryHolds(hourStart: number, blockTime: number, nextBlockTime: number): boolean {
  const end = hourStart + 3600;
  return blockTime < end && nextBlockTime >= end;
}

/**
 * The pool price at each boundary block: the last Swap at or before it. `logs` in any order; null for a boundary
 * with no Swap at or before it in `logs` (scan further back, or the pool had not traded yet).
 */
export function closesAtBoundaries(logs: readonly SwapLog[], boundaries: readonly number[], pool: ChainPool): (number | null)[] {
  const sorted = [...logs].sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
  const order = boundaries.map((block, index) => ({ block, index })).sort((a, b) => a.block - b.block);
  const out = new Array<number | null>(boundaries.length).fill(null);
  let cursor = -1;
  for (const { block, index } of order) {
    while (cursor + 1 < sorted.length && sorted[cursor + 1].blockNumber <= block) cursor += 1;
    out[index] = cursor >= 0 ? swapPrice(sorted[cursor].data, pool) : null;
  }
  return out;
}

export const samePrice = (stored: number, chain: number) => Math.abs(chain - stored) <= PRICE_TOLERANCE * Math.abs(stored);

export type HourCheck = { market: string; hour: number; stored: number; chain: number | null; status: "match" | "differs" | "no_block" | "bad_block" | "off_chain" | "no_swap" };

export type PriceCheckSummary = {
  hours: number;
  match: number;
  differs: number;
  /** Not checkable: no stored block, the block failed its timestamp check, a GeckoTerminal fill, or no Swap found. */
  unchecked: { noBlock: number; badBlock: number; offChain: number; noSwap: number };
  firstDifferences: HourCheck[];
};

export function summarize(checks: readonly HourCheck[]): PriceCheckSummary {
  const count = (status: HourCheck["status"]) => checks.filter((check) => check.status === status).length;
  return {
    hours: checks.length,
    match: count("match"),
    differs: count("differs"),
    unchecked: { noBlock: count("no_block"), badBlock: count("bad_block"), offChain: count("off_chain"), noSwap: count("no_swap") },
    firstDifferences: checks.filter((check) => check.status === "differs").slice(0, 5),
  };
}
