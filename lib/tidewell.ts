/**
 * Tidewell (tidewellfi.app): range orders on Uniswap pools on Robinhood Chain. Their "Test on Zolva" button opens
 * /range; these are the links back. Tidewell supports every token with a pool against ETH or USDG, but Zolva only
 * links the pools Tidewell confirmed (2026-12-09), keyed by token address (never by symbol).
 */

export const TIDEWELL_URL = "https://tidewellfi.app";

/** Token addresses (lowercase) whose Tidewell liquidity page Tidewell confirmed: NVDA, ETH. */
const TIDEWELL_POOLS = new Set(["0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec", "0x0bd7d308f8e1639fab988df18a8011f41eacad73"]);

/** Tidewell's liquidity page for this token, or null when it is not one of the confirmed pools. */
export function tidewellPoolUrl(address: string): string | null {
  const wanted = address.toLowerCase();
  return TIDEWELL_POOLS.has(wanted) ? `${TIDEWELL_URL}/liquidity?token=${wanted}` : null;
}
