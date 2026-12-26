import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { PREMIUM_ENDPOINTS } from "@/lib/x402/catalog";
import { X402_ASSET, X402_NETWORK, X402_NETWORK_V2 } from "@/lib/x402/protocol";

export const dynamic = "force-dynamic";

/** GET /api/x402/v1 (free): what the premium API offers, its prices and whether it is open. */
export async function GET() {
  const config = env.x402;
  return NextResponse.json(
    {
      open: config !== null && env.x402Relayer !== null,
      protocol: "x402 v1 and v2, exact scheme (v1: X-PAYMENT; v2: PAYMENT-SIGNATURE)",
      network: X402_NETWORK,
      networkV2: X402_NETWORK_V2,
      chainId: 4663,
      asset: { symbol: "USDG", address: X402_ASSET, decimals: 6 },
      payTo: config?.payTo ?? null,
      endpoints: Object.values(PREMIUM_ENDPOINTS).map((endpoint) => ({ ...endpoint, price: `${endpoint.price} USDG`, prepaid: `${endpoint.prepaid} USD of paid credits` })),
      prepaid: {
        how: "Send Authorization: Bearer zk_... with an API key that holds the premium scope. The prepaid price comes out of the account's paid credits (top up with USDG or ZOLVA in Settings); no on-chain payment per call.",
        keys: "https://zolvaagent.app/settings#api-keys",
      },
      docs: "https://zolvaagent.app/docs/premium-api",
    },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" } },
  );
}
