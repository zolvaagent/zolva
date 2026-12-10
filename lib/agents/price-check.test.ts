import { describe, expect, it } from "vitest";

import { priceFromSqrtPriceX96 } from "../prices/onchain";
import { boundaryHolds, closesAtBoundaries, POOL_MANAGER, samePrice, summarize, swapFilter, swapPrice, V3_SWAP_TOPIC, type ChainPool, type SwapLog } from "./price-check";

const pool: ChainPool = { symbol: "QQQ", pool: "0xd60a5d14db690b7afad71f76b108071d7175597d", kind: "v3", stockIsToken0: false, decimals: 18 };
const word = (value: bigint) => value.toString(16).padStart(64, "0");
// A Swap's data: amount0, amount1, sqrtPriceX96, liquidity, tick.
const swap = (blockNumber: number, logIndex: number, sqrt: bigint): SwapLog => ({ blockNumber, logIndex, data: `0x${word(1n)}${word(2n)}${word(sqrt)}${word(3n)}${word(4n)}` });

describe("price check", () => {
  it("reads the price from the 3rd data word with the ingest's formula", () => {
    const sqrt = 2n ** 96n / 26n;
    expect(swapPrice(swap(1, 0, sqrt).data, pool)).toBe(priceFromSqrtPriceX96(sqrt, false, 18));
  });

  it("takes the last swap at or before each boundary block", () => {
    const logs = [swap(10, 1, 300n * 2n ** 80n), swap(10, 0, 100n * 2n ** 80n), swap(20, 0, 200n * 2n ** 80n)];
    const [atNine, atTen, atFifteen, atTwenty] = closesAtBoundaries(logs, [9, 10, 15, 20], pool);
    expect(atNine).toBeNull();
    // Block 10 has two swaps: the higher log index is the state at the end of the block.
    expect(atTen).toBe(swapPrice(logs[0].data, pool));
    expect(atFifteen).toBe(atTen);
    expect(atTwenty).toBe(swapPrice(logs[2].data, pool));
  });

  it("checks that the block is the last one before the hour ends", () => {
    const hour = 1_790_000_000 - (1_790_000_000 % 3600);
    expect(boundaryHolds(hour, hour + 3599, hour + 3600)).toBe(true);
    expect(boundaryHolds(hour, hour + 3598, hour + 3599)).toBe(false);
    expect(boundaryHolds(hour, hour + 3600, hour + 3601)).toBe(false);
  });

  it("filters v3 by pool address and v4 by pool id in the PoolManager", () => {
    expect(swapFilter(pool)).toEqual({ address: pool.pool, topics: [V3_SWAP_TOPIC] });
    expect(swapFilter({ ...pool, kind: "v4", pool: "0xABC" }).address).toBe(POOL_MANAGER);
    expect(swapFilter({ ...pool, kind: "v4", pool: "0xABC" }).topics[1]).toBe("0xabc");
  });

  it("compares with a tiny tolerance and summarises", () => {
    expect(samePrice(712.5547618561535, 712.5547618561535)).toBe(true);
    expect(samePrice(712.55, 712.56)).toBe(false);
    const summary = summarize([
      { market: "QQQ", hour: 1, stored: 1, chain: 1, status: "match" },
      { market: "QQQ", hour: 2, stored: 1, chain: 2, status: "differs" },
      { market: "QQQ", hour: 3, stored: 1, chain: null, status: "off_chain" },
    ]);
    expect(summary).toMatchObject({ hours: 3, match: 1, differs: 1, unchecked: { offChain: 1, noBlock: 0 } });
  });
});
