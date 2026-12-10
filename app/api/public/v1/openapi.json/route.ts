import { NextResponse } from "next/server";

import { openApiSpec } from "@/lib/docs-reference/openapi";
import { publicOptions } from "@/lib/public-api/http";

/**
 * GET /api/public/v1/openapi.json: the OpenAPI 3.1 description of the Public API (lib/docs-reference/openapi.ts),
 * built from the code at build time. No database reads, so no rate limit; cached an hour.
 */
export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(openApiSpec(), {
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600", "Access-Control-Allow-Origin": "*" },
  });
}

export const OPTIONS = publicOptions;
