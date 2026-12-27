/**
 * x402 ("exact" scheme) for Zolva's premium API, paid in USDG on Robinhood Chain. v1 and v2 side by
 * side on the same endpoints (v2 is described at the end of this file).
 *
 * Flow: a call without payment gets 402 and the PaymentRequirements below. The caller
 * signs an EIP-3009 transferWithAuthorization for USDG (no gas), base64-encodes it as the
 * X-PAYMENT header and calls again. Zolva checks it, does the work, then settles the
 * transfer on chain from its relayer wallet (lib/x402/facilitator.ts) and returns the
 * transaction in X-PAYMENT-RESPONSE.
 *
 * The big facilitators do not list Robinhood Chain, so Zolva runs its own. Network name:
 * "robinhood" (v1 style, like "base"); "eip155:4663" is accepted too.
 *
 * Pure and free of Next.js imports so it is unit tested and scripts can share it.
 */
import type { Hex } from "viem";

export const X402_VERSION = 1;
export const X402_NETWORK = "robinhood";
/** x402 v2 names networks in CAIP-2 form only. */
export const X402_NETWORK_V2 = "eip155:4663";
const ACCEPTED_NETWORKS = new Set([X402_NETWORK, "eip155:4663"]);

export const X402_CHAIN_ID = 4663;
/** USDG (Global Dollar), 6 decimals. Supports EIP-3009; its EIP-712 domain is ("Global Dollar", "1"), checked on chain 2026-11-06. */
export const X402_ASSET = "0x5fc5360d0400a0fd4f2af552add042d716f1d168" as const;
export const X402_ASSET_DECIMALS = 6;
export const X402_ASSET_DOMAIN = { name: "Global Dollar", version: "1" } as const;
/** How long a signed payment may stay valid; longer windows are refused. */
export const MAX_TIMEOUT_SECONDS = 300;

export type PaymentRequirements = {
  scheme: "exact";
  network: string;
  /** Price in USDG base units (6 decimals), as a string. */
  maxAmountRequired: string;
  resource: string;
  description: string;
  mimeType: string;
  payTo: Hex;
  maxTimeoutSeconds: number;
  asset: Hex;
  extra: { name: string; version: string };
};

export type Authorization = { from: Hex; to: Hex; value: string; validAfter: string; validBefore: string; nonce: Hex };

export type PaymentPayload = {
  x402Version: number;
  scheme: string;
  network: string;
  payload: { signature: Hex; authorization: Authorization };
  /** v2 only: the option the buyer chose, echoed from our PAYMENT-REQUIRED header. */
  accepted?: AcceptedV2;
};

/** A v2 PaymentRequirements entry (`accepts[]` in PAYMENT-REQUIRED, `accepted` in PAYMENT-SIGNATURE). */
export type AcceptedV2 = {
  scheme: string;
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra?: { name?: string; version?: string; assetTransferMethod?: string; [key: string]: unknown };
};

/** "0.005" USDG to base units ("5000"). */
export function usdgUnits(amount: string): string {
  if (!/^\d+(\.\d{1,6})?$/.test(amount)) throw new Error(`Bad USDG amount: ${amount}`);
  const [whole, fraction = ""] = amount.split(".");
  return (BigInt(whole) * 10n ** 6n + BigInt(fraction.padEnd(6, "0"))).toString();
}

export function buildRequirements(options: { price: string; resource: string; description: string; payTo: Hex; mimeType?: string }): PaymentRequirements {
  return {
    scheme: "exact",
    network: X402_NETWORK,
    maxAmountRequired: usdgUnits(options.price),
    resource: options.resource,
    description: options.description,
    mimeType: options.mimeType ?? "application/json",
    payTo: options.payTo.toLowerCase() as Hex,
    maxTimeoutSeconds: MAX_TIMEOUT_SECONDS,
    asset: X402_ASSET,
    extra: { ...X402_ASSET_DOMAIN },
  };
}

/** The 402 response body. */
export function paymentRequiredBody(requirements: PaymentRequirements, error = "X-PAYMENT header is required") {
  return { x402Version: X402_VERSION, error, accepts: [requirements] };
}

const isAddress = (value: unknown): value is Hex => typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
const isUint = (value: unknown): value is string => typeof value === "string" && /^\d{1,78}$/.test(value);

/** The EIP-3009 part of a payment, the same in v1 and v2; null when a field is missing or malformed. */
function readExactPayload(payload: unknown): PaymentPayload["payload"] | null {
  const value = payload as Partial<PaymentPayload["payload"]> | null | undefined;
  const auth = value?.authorization as Partial<Authorization> | undefined;
  const signature = value?.signature;
  if (!auth) return null;
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(signature)) return null;
  if (!isAddress(auth.from) || !isAddress(auth.to)) return null;
  if (!isUint(auth.value) || !isUint(auth.validAfter) || !isUint(auth.validBefore)) return null;
  if (typeof auth.nonce !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(auth.nonce)) return null;
  return value as PaymentPayload["payload"];
}

/** Decodes the X-PAYMENT header (base64 JSON); null when it is not a well formed exact payment. */
export function decodePaymentHeader(header: string): PaymentPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(atob(header.trim()));
  } catch {
    return null;
  }
  const value = parsed as Partial<PaymentPayload> | null;
  if (!value || typeof value.scheme !== "string" || typeof value.network !== "string") return null;
  if (!readExactPayload(value.payload)) return null;
  return value as PaymentPayload;
}

/**
 * The terms of a payment, which do not change with time: version, scheme, network, recipient and
 * amount. A retry of a payment that was sent but not confirmed is checked with these only, since it
 * may arrive after its validBefore.
 */
export function checkPaymentTerms(payment: PaymentPayload, requirements: PaymentRequirements, version: 1 | 2 = 1): string | null {
  const auth = payment.payload.authorization;
  if (payment.x402Version !== version) return `x402Version must be ${version}`;
  if (version === 2) {
    const problem = checkAcceptedV2(payment.accepted, requirements);
    if (problem) return problem;
  }
  if (payment.scheme !== "exact") return "Only the exact scheme is accepted";
  if (version === 1 ? !ACCEPTED_NETWORKS.has(payment.network) : payment.network !== X402_NETWORK_V2) return `Network must be ${version === 1 ? X402_NETWORK : X402_NETWORK_V2}`;
  if (auth.to.toLowerCase() !== requirements.payTo.toLowerCase()) return "Payment is not to Zolva's address";
  if (BigInt(auth.value) < BigInt(requirements.maxAmountRequired)) return "Payment is below the price";
  // Overpaying is refused too, so a mistyped amount never costs the caller more than the price.
  if (BigInt(auth.value) > BigInt(requirements.maxAmountRequired)) return "Payment is above the price";
  return null;
}

/**
 * Everything about a payment that can be checked without the chain: the terms above and the time
 * window. Returns a reason, or null when it passes. The signature, the nonce and the balance are
 * checked by the facilitator.
 */
export function checkPayment(payment: PaymentPayload, requirements: PaymentRequirements, nowSeconds: number, version: 1 | 2 = 1): string | null {
  const auth = payment.payload.authorization;
  const terms = checkPaymentTerms(payment, requirements, version);
  if (terms) return terms;
  if (Number(auth.validAfter) > nowSeconds) return "Payment is not valid yet";
  // Leave a few seconds to settle on chain before it expires.
  if (Number(auth.validBefore) < nowSeconds + 6) return "Payment has expired";
  if (Number(auth.validBefore) > nowSeconds + requirements.maxTimeoutSeconds + 60) return `Payment must expire within ${requirements.maxTimeoutSeconds} seconds`;
  return null;
}

/** EIP-712 typed data the payer signed, for signature checks. */
export function authorizationTypedData(auth: Authorization) {
  return {
    domain: { ...X402_ASSET_DOMAIN, chainId: X402_CHAIN_ID, verifyingContract: X402_ASSET },
    types: {
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "TransferWithAuthorization" as const,
    message: {
      from: auth.from,
      to: auth.to,
      value: BigInt(auth.value),
      validAfter: BigInt(auth.validAfter),
      validBefore: BigInt(auth.validBefore),
      nonce: auth.nonce,
    },
  };
}

/**
 * The X-PAYMENT-RESPONSE header: base64 JSON with the settlement transaction. A transfer that was
 * sent but not confirmed carries success false, errorReason "settlement_pending" and its transaction.
 */
export function settlementHeader(result: { success: boolean; transaction: Hex | null; payer: Hex; errorReason?: string }, version: 1 | 2 = 1): string {
  return encodeBase64Json({
    success: result.success,
    ...(result.errorReason ? { errorReason: result.errorReason } : {}),
    transaction: result.transaction ?? "",
    network: version === 1 ? X402_NETWORK : X402_NETWORK_V2,
    payer: result.payer,
  });
}

/* ------------------------------------------------------------------------------------------------
 * x402 v2 (specs/x402-specification-v2.md and transports-v2/http.md in coinbase/x402).
 *
 * Same endpoints, same price, same USDG and the same EIP-3009 authorization as v1: only the wrapping
 * differs. The 402 keeps the v1 JSON body unchanged and adds a PAYMENT-REQUIRED header; the buyer
 * answers with PAYMENT-SIGNATURE instead of X-PAYMENT; the result carries PAYMENT-RESPONSE instead of
 * X-PAYMENT-RESPONSE. Both versions claim the same nonce in x402_payments, so one signed
 * authorization pays for one call whichever header carries it.
 * ---------------------------------------------------------------------------------------------- */

/** Base64 of JSON, safe for any UTF-8 text (btoa alone throws outside Latin-1). */
export function encodeBase64Json(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64Json(text: string): unknown {
  const binary = atob(text.trim());
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))));
}

/** Our one v2 option: the v1 requirement in v2 field names. */
export function requirementsV2(requirements: PaymentRequirements): AcceptedV2 {
  return {
    scheme: "exact",
    network: X402_NETWORK_V2,
    amount: requirements.maxAmountRequired,
    asset: requirements.asset,
    payTo: requirements.payTo,
    maxTimeoutSeconds: requirements.maxTimeoutSeconds,
    extra: { ...requirements.extra },
  };
}

/** The PAYMENT-REQUIRED header (base64 JSON PaymentRequired, x402Version 2). */
export function paymentRequiredHeader(requirements: PaymentRequirements, error = "PAYMENT-SIGNATURE header is required"): string {
  return encodeBase64Json({
    x402Version: 2,
    error,
    resource: { url: requirements.resource, description: requirements.description, mimeType: requirements.mimeType },
    accepts: [requirementsV2(requirements)],
  });
}

/**
 * Decodes PAYMENT-SIGNATURE into the shape v1 uses (scheme and network taken from `accepted`), keeping
 * `accepted` for the check. Null when it is not a well formed exact payment.
 */
export function decodePaymentSignature(header: string): PaymentPayload | null {
  let parsed: unknown;
  try {
    parsed = decodeBase64Json(header);
  } catch {
    return null;
  }
  const value = parsed as { x402Version?: unknown; accepted?: Partial<AcceptedV2>; payload?: unknown } | null;
  const accepted = value?.accepted;
  if (!value || typeof value.x402Version !== "number" || !accepted || typeof accepted !== "object") return null;
  if (typeof accepted.scheme !== "string" || typeof accepted.network !== "string" || typeof accepted.amount !== "string") return null;
  if (typeof accepted.asset !== "string" || typeof accepted.payTo !== "string") return null;
  const payload = readExactPayload(value.payload);
  if (!payload) return null;
  return { x402Version: value.x402Version, scheme: accepted.scheme, network: accepted.network, payload, accepted: accepted as AcceptedV2 };
}

/**
 * The option a v2 buyer says it chose must be ours. The signed authorization is still checked against
 * our own requirement (checkPaymentTerms), never against what the buyer wrote here.
 */
export function checkAcceptedV2(accepted: AcceptedV2 | undefined, requirements: PaymentRequirements): string | null {
  if (!accepted) return "accepted is required";
  const method = accepted.extra?.assetTransferMethod;
  if (method !== undefined && method !== "eip3009") return "Only the eip3009 transfer method is accepted";
  if (accepted.scheme !== "exact") return "Only the exact scheme is accepted";
  if (accepted.network !== X402_NETWORK_V2) return `Network must be ${X402_NETWORK_V2}`;
  if (accepted.asset.toLowerCase() !== requirements.asset.toLowerCase()) return "accepted is not USDG";
  if (accepted.payTo.toLowerCase() !== requirements.payTo.toLowerCase()) return "accepted is not to Zolva's address";
  if (accepted.amount !== requirements.maxAmountRequired) return "accepted is not the price";
  return null;
}

/** The key a payment is claimed under in x402_payments: the EIP-3009 nonce alone, never with the version. */
export function claimNonce(payment: PaymentPayload): string {
  return payment.payload.authorization.nonce.toLowerCase();
}

/**
 * Which payment a request carries. Some v2 clients send the same v2 payment in both headers (for
 * sellers that still read X-PAYMENT), so identical values are read as v2. Two different values are
 * refused: we never pick one silently.
 */
export function pickPaymentHeader(get: (name: string) => string | null): { version: 1 | 2; header: string } | { version: null } | { error: string } {
  const v1 = get("x-payment");
  const v2 = get("payment-signature");
  if (v1 && v2) {
    if (v1.trim() === v2.trim()) return { version: 2, header: v2 };
    return { error: "X-PAYMENT and PAYMENT-SIGNATURE hold different payments: send one, or the same value in both" };
  }
  if (v2) return { version: 2, header: v2 };
  if (v1) return { version: 1, header: v1 };
  return { version: null };
}
