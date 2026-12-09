import type { NextRequest } from "next/server";

import { recordBody, TTL } from "@/lib/public-api/data";
import { publicGet, publicOptions } from "@/lib/public-api/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/v1/agents/{id}/record: everything the replay of one published paper agent reads (its settings,
 * every hour it ran with its decisions, its trades and the raw candles of its markets), in the format
 * lib/agents/replay-bundle.ts reads. `npm run verify:local -- {id}` replays it on your own computer with the same
 * code as /verify. Private, live and unknown agents return 404. Cached 6 hours (TTL.verify), shared with /verify.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicGet(request, TTL.verify, () => recordBody(id));
}

export const OPTIONS = publicOptions;
