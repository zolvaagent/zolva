/**
 * The prepaid rail of the premium API (lib/x402/server.ts paidCall): a call with an API key that holds
 * the `premium` scope pays from the account's paid credits instead of over x402. The charge is taken
 * before the work runs and refunded when the work fails, so a failed call costs nothing.
 *
 * No server imports: the ledger comes in as CreditsLedger, so the tests run this on an in-memory one.
 * The real ledger is the api_call_charge / api_call_refund functions (migration 20261213000100).
 */
import type { ApiCaller } from "../api-keys/keys";

export const PREMIUM_SCOPE = "premium" as const;

/** Where to add paid credits (USDG or ZOLVA top-up in Settings). */
export const TOP_UP_URL = "https://zolvaagent.app/settings#credits";
/** Where to make a key with the premium scope. */
export const KEYS_URL = "https://zolvaagent.app/settings#api-keys";

export type ChargeResult = { ok: true; callId: number; leftMicro: number } | { ok: false; reason: "insufficient"; leftMicro: number } | { ok: false; reason: "closed" };

export type CreditsLedger = {
  charge(input: { owner: string; keyId: string; endpoint: string; priceMicro: number }): Promise<ChargeResult>;
  refund(callId: number, note: string): Promise<void>;
};

export type CreditsOutcome<T> =
  | { ok: true; body: T; chargedMicro: number; leftMicro: number }
  | { ok: false; status: number; code: string; message: string };

/** "0.015" USDG (or USD of credits) as micro dollars (15000). Throws on anything that is not a plain decimal. */
export function usdToMicro(value: string): number {
  if (!/^\d+(\.\d{1,6})?$/.test(value)) throw new Error(`Not a price: ${value}`);
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 1_000_000 + Number(fraction.padEnd(6, "0"));
}

/** Micro dollars as a short USD string for headers and messages ("0.015"). */
export function microToUsd(micro: number): string {
  return (micro / 1_000_000).toFixed(6).replace(/\.?0+$/, "") || "0";
}

/**
 * Runs one prepaid call: scope check, charge, work, refund if the work throws.
 * `endpoint` is the path that goes in api_calls and the ledger note.
 */
export async function runWithCredits<T>(
  ledger: CreditsLedger,
  caller: ApiCaller,
  call: { endpoint: string; price: string },
  work: () => Promise<T>,
  log: (message: string, cause: unknown) => void = () => {},
): Promise<CreditsOutcome<T>> {
  if (!caller.scopes.includes(PREMIUM_SCOPE)) {
    return {
      ok: false,
      status: 403,
      code: "insufficient_scope",
      message: `This key cannot pay for premium calls: it needs the premium scope. Make a key with it in your Settings (${KEYS_URL}), or call without a key and pay over x402. Nothing was charged.`,
    };
  }
  const priceMicro = usdToMicro(call.price);
  const charge = await ledger.charge({ owner: caller.owner, keyId: caller.keyId, endpoint: call.endpoint, priceMicro });
  if (!charge.ok) {
    if (charge.reason === "closed") return { ok: false, status: 503, code: "premium_closed", message: "Prepaid premium calls are not open yet. Call without a key to pay over x402. Nothing was charged." };
    return {
      ok: false,
      status: 402,
      code: "out_of_credits",
      message: `This call costs ${call.price} USD of paid credits and the account has ${microToUsd(charge.leftMicro)}. Top up with USDG or ZOLVA in Settings (${TOP_UP_URL}). Free credits do not pay for API calls. Nothing was charged.`,
    };
  }
  try {
    const body = await work();
    return { ok: true, body, chargedMicro: priceMicro, leftMicro: charge.leftMicro };
  } catch (cause) {
    log(`prepaid run ${call.endpoint}`, cause);
    await ledger.refund(charge.callId, "the paid work failed").catch((refundError) => log(`prepaid refund ${charge.callId}`, refundError));
    return { ok: false, status: 500, code: "internal_error", message: "Something went wrong on our side. The charge was refunded." };
  }
}
