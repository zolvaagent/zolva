import { getAddress } from "viem";

/**
 * Links to RAVN (a separate swap service) that turn BTC or SOL into USDG plus a little ETH for gas
 * on Robinhood Chain, paid to the user's own Zolva wallet. Plain links: no SDK, no API key, and no
 * partner or integrator fee (owner decision 2026-12-22). The amount is left for the user to choose.
 */
export type RavnSource = "bitcoin" | "solana";

const RAVN_APP = "https://app.ravn.exchange/";
const SELL_TOKEN: Record<RavnSource, string> = { bitcoin: "BTC", solana: "SOL" };

/** The recipient is always checksummed here; an invalid address throws rather than producing a link. */
export function ravnFundingUrl(source: RavnSource, recipient: string): string {
  const params = new URLSearchParams({
    sellChain: source,
    sell: SELL_TOKEN[source],
    buyChain: "robinhood",
    buy: "USDG",
    to: getAddress(recipient),
    // RAVN adds about 0.00017 ETH for gas on delivery, several times what an agent's trades need.
    gas: "1",
  });
  return `${RAVN_APP}?${params.toString()}`;
}
