import type { NextRequest } from "next/server";

import { chainBody, TTL } from "@/lib/public-api/data";
import { publicGet, publicOptions } from "@/lib/public-api/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/v1/agents/{id}/chain: where each close in the agent's record came from (the block every pool was
 * read at per hour, each market's pool, hours filled off chain). `npm run verify:local -- {id} --prices` rebuilds the
 * closes from the pools' Swap logs on a public RPC with it (lib/agents/price-check.ts). Published paper agents only;
 * others return 404. Cached 6 hours (TTL.verify).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return publicGet(request, TTL.verify, () => chainBody(id));
}

export const OPTIONS = publicOptions;
