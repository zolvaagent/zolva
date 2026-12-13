import type { NextRequest } from "next/server";

import { volTrendDetailBody, type VolTrendDetailBody } from "@/lib/public-api/signals-data";
import { PREMIUM_ENDPOINTS } from "@/lib/x402/catalog";
import { paidCall, paidOptions } from "@/lib/x402/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/x402/v1/signals/vol-trend (paid, x402): the Vol Trend signal with levels, the paper twin's positions,
 * the size the rule opens and the funding filter (lib/public-api/signals.ts volTrendDetail). The body is loaded
 * before any charge (edge cached, see volTrendDetailBody), so a missing source is never paid for.
 */
export async function GET(request: NextRequest) {
  return paidCall<VolTrendDetailBody>(request, {
    price: PREMIUM_ENDPOINTS.signal.price,
    prepaid: PREMIUM_ENDPOINTS.signal.prepaid,
    description: PREMIUM_ENDPOINTS.signal.description,
    prepare: async () => {
      const body = await volTrendDetailBody();
      return body ? { input: body } : { errors: ["The signal source is not available right now"] };
    },
    run: async (body) => body,
  });
}

export const OPTIONS = paidOptions;
