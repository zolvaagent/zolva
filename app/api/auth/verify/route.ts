import { NextResponse, type NextRequest } from "next/server";
import { parseSiweMessage, validateSiweMessage } from "viem/siwe";

import { BLOCKED_MESSAGE, countryFromHeaders, isBlockedCountry } from "@/lib/auth/geo";
import { NONCE_COOKIE } from "@/lib/auth/session";
import { startSession } from "@/lib/auth/start-session";
import { verifySignIn } from "@/lib/auth/verify-signature";
import { env } from "@/lib/env";
import { recordFunnelEvent } from "@/lib/funnel-server";
import { createChainClient } from "@/lib/prices/onchain";
import { db } from "@/lib/supabase";

/**
 * Step 2 of Sign-In with Ethereum: checks the signed message and starts a
 * session. The message must be for this site, carry the nonce issued to this
 * browser, and not be expired. Blocked countries are refused here.
 *
 * Regular wallets are checked with plain ECDSA recovery. Smart-contract wallets
 * (ERC-1271: token-bound accounts, Safes) are checked by asking the wallet on
 * Robinhood Chain (lib/auth/verify-signature.ts). Email and Google sign in go
 * through /api/auth/privy.
 */
export async function POST(request: NextRequest) {
  const client = db();
  const country = countryFromHeaders(request.headers);
  if (isBlockedCountry(country)) {
    return NextResponse.json({ error: BLOCKED_MESSAGE }, { status: 451 });
  }

  const body = (await request.json().catch(() => null)) as { message?: unknown; signature?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message : "";
  const signature = typeof body?.signature === "string" ? body.signature : "";
  if (!message || !/^0x[0-9a-fA-F]+$/.test(signature)) {
    return NextResponse.json({ error: "Missing message or signature" }, { status: 400 });
  }

  const fields = parseSiweMessage(message);
  const nonce = request.cookies.get(NONCE_COOKIE)?.value;
  const valid =
    Boolean(nonce) &&
    validateSiweMessage({ message: fields, domain: request.nextUrl.host, nonce }) &&
    fields.address !== undefined &&
    (await verifySignIn(fields.address, message, signature as `0x${string}`, chainClient()));

  if (!valid || !fields.address) {
    return NextResponse.json({ error: "Signature could not be verified" }, { status: 401 });
  }

  const response = await startSession(client, fields.address, country, "wallet");
  if (response.ok) await recordFunnelEvent(client, request, "login_ok", fields.address, "wallet");
  return response;
}

/** The server's Robinhood Chain client, only needed when a signature is not a regular wallet's. */
function chainClient() {
  try {
    return createChainClient(env.robinhoodRpcUrl);
  } catch {
    return null;
  }
}
