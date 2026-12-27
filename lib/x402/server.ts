import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import type { Hex } from "viem";

import { bearerToken } from "@/lib/api-keys/keys";
import { checkApiKey } from "@/lib/api-keys/server";
import { env } from "@/lib/env";
import { checkLimit } from "@/lib/public-api/http";
import { RATE_LIMITS } from "@/lib/public-api/limits";
import { db } from "@/lib/supabase";
import { microToUsd, runWithCredits } from "@/lib/x402/credits";
import { supabaseCreditsLedger } from "@/lib/x402/credits-ledger";
import { claimPayment, createChainClient, findRetry, markRetryExpired, markRetrySettled, relayerFromEnv, releasePayment, settlePayment } from "@/lib/x402/facilitator";
import {
  buildRequirements,
  checkPayment,
  checkPaymentTerms,
  decodePaymentHeader,
  decodePaymentSignature,
  paymentRequiredBody,
  paymentRequiredHeader,
  pickPaymentHeader,
  settlementHeader,
} from "@/lib/x402/protocol";
import { pendingMessage } from "@/lib/x402/settlement";

/**
 * Runs one paid premium API call on one of two payment rails:
 * - With "Authorization: Bearer zk_..." (an API key with the premium scope): the prepaid rail. The
 *   endpoint's `prepaid` price comes out of the account's paid credits (lib/x402/credits.ts), with no
 *   on-chain settle; the input is checked first and a failed call is refunded.
 * - Without a key: x402, below.
 *
 * x402, v1 and v2 side by side (lib/x402/protocol.ts):
 * - Every 402 carries the v1 JSON body, unchanged, and the v2 PAYMENT-REQUIRED header.
 * - X-PAYMENT is paid as v1 and answered with X-PAYMENT-RESPONSE; PAYMENT-SIGNATURE is paid as v2
 *   and answered with PAYMENT-RESPONSE. The same value in both headers is read as v2 (some v2
 *   clients send it that way); two different values: 400.
 * - Both versions claim the same nonce, so one authorization pays for one call in total.
 *
 * 1. Off (no X402_ENABLED, receiving address or relayer): 503, nothing charged.
 * 2. The caller's input is checked first (`prepare`), so a bad request is never charged.
 * 3. No X-PAYMENT header: 402 with the price. A bad one: 402 with the reason.
 * 4. A good one: claimed, the work runs, then the transfer settles on chain, and only then
 *    is the result returned, with the transaction in X-PAYMENT-RESPONSE.
 * 5. Sent but not confirmed in time: 402 "settlement_pending" with the transaction, never
 *    "not paid". The same request with the same payment, sent again, gets the result once the
 *    transfer landed, or is told nothing was taken once it can no longer land
 *    (lib/x402/settlement.ts). A new payment is never needed for it.
 */

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-PAYMENT, PAYMENT-SIGNATURE, Authorization",
  "Access-Control-Expose-Headers": "X-PAYMENT-RESPONSE, PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-Zolva-Credits-Charged, X-Zolva-Credits-Left",
  "Cache-Control": "no-store",
};

function error(status: number, code: string, message: string, extra: Record<string, string> = {}) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { ...HEADERS, ...extra } });
}

export type PaidEndpoint<Input> = {
  /** Price in USDG over x402, as a decimal string ("0.005"). */
  price: string;
  /** Price in USD of paid credits on the prepaid rail (API key with the premium scope). */
  prepaid: string;
  description: string;
  /** Checks the request; returns the input for `run`, or a list of problems (400, not charged). */
  prepare: (request: NextRequest) => Promise<{ input: Input } | { errors: string[] }>;
  run: (input: Input) => Promise<unknown>;
};

export async function paidCall<Input>(request: NextRequest, endpoint: PaidEndpoint<Input>): Promise<Response> {
  if (bearerToken(request.headers) !== null) return creditsCall(request, endpoint);
  const config = env.x402;
  const relayer = relayerFromEnv();
  if (!config || !relayer) return error(503, "premium_closed", "The premium API is not open yet. The free public API is at /api/public/v1.");

  if ((await checkLimit(request)) === "limited") return error(429, "rate_limited", `Too many requests: about ${RATE_LIMITS.ipPerMinute} a minute per IP.`, { "Retry-After": "60" });

  const url = new URL(request.url);
  const resource = `${url.origin}${url.pathname}`;
  const requirements = buildRequirements({ price: endpoint.price, resource, description: endpoint.description, payTo: config.payTo });
  // The v1 body is what v1 clients read; the v2 header carries the same price for v2 clients.
  const paymentRequired = (reason?: string, status = 402, extra: Record<string, string> = {}) =>
    NextResponse.json(paymentRequiredBody(requirements, reason), { status, headers: { ...HEADERS, "PAYMENT-REQUIRED": paymentRequiredHeader(requirements, reason), ...extra } });

  let prepared: Awaited<ReturnType<PaidEndpoint<Input>["prepare"]>>;
  try {
    prepared = await endpoint.prepare(request);
  } catch (cause) {
    console.error("x402 prepare", url.pathname, cause);
    return error(500, "internal_error", "Something went wrong on our side. Nothing was charged.");
  }
  if ("errors" in prepared) return NextResponse.json({ error: { code: "bad_request", message: "The request is not valid. Nothing was charged.", details: prepared.errors } }, { status: 400, headers: HEADERS });

  const picked = pickPaymentHeader((name) => request.headers.get(name));
  if ("error" in picked) return paymentRequired(picked.error, 400);
  if (picked.version === null) return paymentRequired();
  const version = picked.version;
  const headerName = version === 1 ? "X-PAYMENT" : "PAYMENT-SIGNATURE";
  const responseHeader = version === 1 ? "X-PAYMENT-RESPONSE" : "PAYMENT-RESPONSE";
  const payment = version === 1 ? decodePaymentHeader(picked.header) : decodePaymentSignature(picked.header);
  // v1 keeps its 402 for a malformed payment; v2's HTTP transport answers 400.
  if (!payment) return paymentRequired(`${headerName} is not a valid x402 exact payment`, version === 1 ? 402 : 400);
  const terms = checkPaymentTerms(payment, requirements, version);
  if (terms) return paymentRequired(terms);

  const client = db();
  const chain = createChainClient(env.robinhoodRpcUrl);
  const nowSeconds = Math.floor(Date.now() / 1000);
  const payer = payment.payload.authorization.from.toLowerCase() as Hex;
  const pending = (txHash: string) =>
    paymentRequired(pendingMessage(txHash, headerName), 402, { [responseHeader]: settlementHeader({ success: false, errorReason: "settlement_pending", transaction: txHash as Hex, payer }, version) });
  const paid = (body: unknown, txHash: string, payerAddress: Hex) =>
    NextResponse.json(body, { headers: { ...HEADERS, [responseHeader]: settlementHeader({ success: true, transaction: txHash as Hex, payer: payerAddress }, version) } });

  let retry: Awaited<ReturnType<typeof findRetry>>;
  try {
    retry = await findRetry(client, chain, payment, requirements, url.pathname, nowSeconds);
  } catch (cause) {
    console.error("x402 retry", url.pathname, cause);
    return error(500, "internal_error", "Something went wrong on our side. Nothing new was charged.");
  }
  if (retry.kind === "used") return paymentRequired("This payment was already used");
  if (retry.kind === "pending") return pending(retry.txHash);
  if (retry.kind === "expired") {
    await markRetryExpired(client, retry.id);
    return paymentRequired("The earlier transfer never landed and its authorization has expired. Nothing was taken; sign a new payment.");
  }
  if (retry.kind === "landed") {
    // The transfer of an earlier attempt landed: deliver the call now. The work runs first, so a failure leaves the row pending for the next try.
    let body: unknown;
    try {
      body = await endpoint.run(prepared.input);
    } catch (cause) {
      console.error("x402 run (retry)", url.pathname, cause);
      return error(500, "internal_error", `Your payment went through (transaction ${retry.txHash}) but the call failed. Send the same request with the same payment again to get the result.`);
    }
    if (!(await markRetrySettled(client, retry.id))) return paymentRequired("This payment was already used");
    return paid(body, retry.txHash, payer);
  }

  const problem = checkPayment(payment, requirements, nowSeconds, version);
  if (problem) return paymentRequired(problem);
  const claim = await claimPayment(client, chain, payment, requirements, url.pathname);
  if (!claim.ok) return paymentRequired(claim.reason);

  let body: unknown;
  try {
    body = await endpoint.run(prepared.input);
  } catch (cause) {
    console.error("x402 run", url.pathname, cause);
    await releasePayment(client, claim.id, "the paid work failed");
    return error(500, "internal_error", "Something went wrong on our side. Nothing was charged.");
  }

  const settlement = await settlePayment(client, chain, relayer, claim.id, payment);
  if (!settlement.ok) {
    console.error("x402 settle", url.pathname, settlement.reason);
    if (settlement.pending) return pending(settlement.txHash);
    if ("delivered" in settlement) return paymentRequired(settlement.reason);
    return paymentRequired(`The payment could not be settled: ${settlement.reason}`);
  }
  return paid(body, settlement.txHash, claim.payer);
}

/** The prepaid rail: an API key pays from its account's paid credits. */
async function creditsCall<Input>(request: NextRequest, endpoint: PaidEndpoint<Input>): Promise<Response> {
  if ((await checkLimit(request)) === "limited") return error(429, "rate_limited", `Too many requests: about ${RATE_LIMITS.ipPerMinute} a minute per IP.`, { "Retry-After": "60" });
  const client = db();
  const key = await checkApiKey(client, request.headers);
  if (key.kind !== "ok") return error(401, "invalid_key", "This API key is not valid or was revoked. Make one in your Settings, or call without a key to pay over x402. Nothing was charged.");

  const url = new URL(request.url);
  let prepared: Awaited<ReturnType<PaidEndpoint<Input>["prepare"]>>;
  try {
    prepared = await endpoint.prepare(request);
  } catch (cause) {
    console.error("prepaid prepare", url.pathname, cause);
    return error(500, "internal_error", "Something went wrong on our side. Nothing was charged.");
  }
  if ("errors" in prepared) return NextResponse.json({ error: { code: "bad_request", message: "The request is not valid. Nothing was charged.", details: prepared.errors } }, { status: 400, headers: HEADERS });
  const input = prepared.input;

  let outcome: Awaited<ReturnType<typeof runWithCredits<unknown>>>;
  try {
    outcome = await runWithCredits(supabaseCreditsLedger(client), key.caller, { endpoint: url.pathname, price: endpoint.prepaid }, () => endpoint.run(input), (message, cause) => console.error(message, cause));
  } catch (cause) {
    console.error("prepaid charge", url.pathname, cause);
    return error(500, "internal_error", "Something went wrong on our side. Nothing was charged.");
  }
  if (!outcome.ok) return error(outcome.status, outcome.code, outcome.message);
  return NextResponse.json(outcome.body, { headers: { ...HEADERS, "X-Zolva-Credits-Charged": microToUsd(outcome.chargedMicro), "X-Zolva-Credits-Left": microToUsd(outcome.leftMicro) } });
}

export function paidOptions() {
  return new Response(null, { status: 204, headers: { ...HEADERS, "Access-Control-Max-Age": "86400" } });
}
