import type { NextRequest } from "next/server";

import { publicGet, publicOptions } from "@/lib/public-api/http";
import { TTL } from "@/lib/public-api/limits";
import { validationBody } from "@/lib/public-api/validations";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/v1/validations/{requestHash}: Zolva's answer to an ERC-8004 validation request
 * (lib/public-api/validations.ts). The responseURI Zolva writes on chain points here. No key needed.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ requestHash: string }> }) {
  const { requestHash } = await params;
  return publicGet(request, TTL.validations, () => validationBody(requestHash));
}

export const OPTIONS = publicOptions;
