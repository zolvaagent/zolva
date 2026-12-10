/**
 * Tidewell (tidewellfi.app): range orders on Uniswap pools on Robinhood Chain. Their "Test on Zolva" button opens
 * /range; these are the links back. Tidewell's liquidity page works for any token with a Uniswap pool against ETH
 * or USDG (Tidewell, 2026-12-09), and every spot market Zolva prices is read from its token/USDG Uniswap pool, so
 * every spot market links there, by token address (never by symbol). Lighter perps are not on Robinhood Chain.
 */

export const TIDEWELL_URL = "https://tidewellfi.app";

/** Tidewell's liquidity page for a spot token (lowercase address in the link). */
export function tidewellPoolUrl(address: string): string {
  return `${TIDEWELL_URL}/liquidity?token=${address.toLowerCase()}`;
}
