import { arbitrum, base, bsc, citrea, mainnet, monad, polygon } from "viem/chains";

import { ROBINHOOD_CHAIN } from "../lib/chain";

// The same public endpoints for Privy authorizations, the source wallet and Spice Flow.
export const fundingChains = [
  ROBINHOOD_CHAIN,
  mainnet,
  bsc, polygon, monad, citrea, base, arbitrum,
  // Elysium (HYPE gas) is in Spice Flow's chain set; restored 2026-12-21 after we dropped it by mistake.
  {
    id: 99901, name: "Elysium",
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: { default: { http: ["https://rpc.elysium.kinetiq.xyz"] } },
  },
] as const;
