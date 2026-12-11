import type { NextRequest } from "next/server";

import { DISCLAIMER } from "@/lib/public-api/format";
import { parseCapital, PORTFOLIO_CAPITAL, volTrendPortfolio } from "@/lib/public-api/signals";
import { volTrendDetailBody, type VolTrendDetailBody } from "@/lib/public-api/signals-data";
import { PREMIUM_ENDPOINTS } from "@/lib/x402/catalog";
import { paidCall, paidOptions } from "@/lib/x402/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/x402/v1/signals/vol-trend/portfolio?capital=10000 (paid, x402): the paper twin's open positions scaled
 * to the caller's capital. Reads the same cached body as /signals/vol-trend, so it costs no extra database read.
 */
export async function GET(request: NextRequest) {
  return paidCall<{ body: VolTrendDetailBody; capital: number }>(request, {
    price: PREMIUM_ENDPOINTS.portfolio.price,
    description: PREMIUM_ENDPOINTS.portfolio.description,
    prepare: async (req) => {
      const capital = parseCapital(new URL(req.url).searchParams.get("capital"));
      if (capital === null) return { errors: [`capital must be a number from ${PORTFOLIO_CAPITAL.min} to ${PORTFOLIO_CAPITAL.max} (USD)`] };
      const body = await volTrendDetailBody();
      return body ? { input: { body, capital } } : { errors: ["The signal source is not available right now"] };
    },
    run: async ({ body, capital }) => ({
      signal: "vol-trend-portfolio",
      ...volTrendPortfolio(body, capital),
      source: body.source,
      note: "The paper twin's open positions at its own weights, scaled to your capital. exposurePct is notional as a percent of equity (the twin uses 2x portfolio leverage); valueUsd is what each position is worth at that size. Results are hypothetical.",
      disclaimer: DISCLAIMER,
    }),
  });
}

export const OPTIONS = paidOptions;
