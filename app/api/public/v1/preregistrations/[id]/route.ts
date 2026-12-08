import type { NextRequest } from "next/server";

import { publicGet, publicOptions } from "@/lib/public-api/http";
import { TTL } from "@/lib/public-api/limits";
import { preregistrationBody } from "@/lib/public-api/preregistrations";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/v1/preregistrations/{id}: one pre-registered set of rules with its hash and Robinhood Chain
 * transaction (lib/public-api/preregistrations.ts). No key needed. Cached a minute, so the transaction shows
 * soon after the hourly tick sends it.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicGet(request, TTL.preregistrations, () => preregistrationBody(id));
}

export const OPTIONS = publicOptions;
