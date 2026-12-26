/**
 * What to do when a settle does not end cleanly, and when a buyer sends a payment again whose
 * transfer was sent but not confirmed. Pure, so it is unit tested; lib/x402/facilitator.ts does the
 * reads and writes.
 *
 * The rule: one signed authorization pays for one call. The guard is the EIP-3009 nonce, unique in
 * x402_payments and spent on the token itself, so the same authorization can never be charged twice,
 * whichever x402 version carries it.
 *
 * A settle that timed out after the transfer was broadcast is not a refusal: the money may still
 * move. Zolva then answers "settlement_pending" with the transaction, and the buyer gets the result
 * by sending the same request with the same payment again (never a new one). On that retry:
 * - the token says the authorization was used: the transfer landed, the call is delivered once;
 * - definitely not used, and validBefore passed more than EXPIRY_MARGIN_SECONDS ago: it can never
 *   land any more, nothing was taken;
 * - anything else (not used yet, or the token could not be read): still pending. "Nothing was
 *   taken" is only ever said on a definite answer from the token.
 */

/** How long after validBefore an unused authorization still counts as pending (a lagging node may not show a transfer that landed just before it). */
export const EXPIRY_MARGIN_SECONDS = 120;

export type AfterSettleError = "failed" | "settled" | "pending";

/**
 * A settle threw. Before the send was attempted nothing can have moved. From the send onward the
 * transaction may be out even if its answer was lost, so the token decides: a used authorization
 * means the transfer landed (the signature fixes the recipient, so whoever sent it, even someone
 * who beat our own transaction and made it revert, the money reached Zolva). Only a revert with a
 * definitely unused authorization is a failure; everything else stays pending.
 */
export function afterSettleError(options: { sendAttempted: boolean; reverted: boolean; authorizationUsed: boolean | null }): AfterSettleError {
  if (!options.sendAttempted) return "failed";
  if (options.authorizationUsed === true) return "settled";
  if (options.reverted && options.authorizationUsed === false) return "failed";
  return "pending";
}

export type PaymentRow = { id: number; status: string; tx_hash: string | null; payer: string; pay_to: string; amount: string | number; endpoint: string };

export type RetryDecision =
  /** No earlier claim: a new payment, the normal path. */
  | { kind: "new" }
  /** Settled, failed, claimed by a call still running, or not the same payment: refused. */
  | { kind: "used" }
  /** The transfer landed: deliver the call once (the caller marks the row settled, only the first wins). */
  | { kind: "landed"; id: number; txHash: string }
  /** It can no longer land: mark the row failed, nothing was taken. */
  | { kind: "expired"; id: number }
  | { kind: "pending"; id: number; txHash: string };

/**
 * A payment whose nonce is already in x402_payments. Only a row still pending with a broadcast
 * transaction can be picked up again, and only by the same payer, amount, recipient and endpoint.
 */
export function retryDecision(options: {
  row: PaymentRow | null;
  payer: string;
  payTo: string;
  amount: string;
  endpoint: string;
  validBefore: number;
  nowSeconds: number;
  /** null when the token could not be read. */
  authorizationUsed: boolean | null;
}): RetryDecision {
  const { row } = options;
  if (!row) return { kind: "new" };
  if (row.status !== "pending" || !row.tx_hash) return { kind: "used" };
  const same =
    row.payer.toLowerCase() === options.payer.toLowerCase() &&
    row.pay_to.toLowerCase() === options.payTo.toLowerCase() &&
    String(row.amount) === options.amount &&
    row.endpoint === options.endpoint;
  if (!same) return { kind: "used" };
  if (options.authorizationUsed === true) return { kind: "landed", id: row.id, txHash: row.tx_hash };
  // The token refuses the transfer after validBefore, so a definitely unused authorization well past it is void.
  if (options.authorizationUsed === false && options.nowSeconds > options.validBefore + EXPIRY_MARGIN_SECONDS) return { kind: "expired", id: row.id };
  return { kind: "pending", id: row.id, txHash: row.tx_hash };
}

/** What the buyer is told while a transfer is sent but not confirmed. */
export function pendingMessage(txHash: string, header: "X-PAYMENT" | "PAYMENT-SIGNATURE"): string {
  return `settlement_pending: your payment was sent (transaction ${txHash}) but is not confirmed yet. Send the same request with the same ${header} header again in about a minute to get the result. Do not sign a new payment.`;
}
