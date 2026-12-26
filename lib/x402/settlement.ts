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
 * - not used and its validBefore has passed: it can never land any more, nothing was taken;
 * - not used yet and still valid: still pending.
 */

export type AfterSettleError = "failed" | "settled" | "pending";

/**
 * A settle threw. Without a broadcast transaction, or when the transaction reverted, nothing was
 * taken. With one that we could not confirm, the token decides: a used authorization means the
 * transfer landed (the signature fixes the recipient, so whoever sent it, the money reached Zolva).
 */
export function afterSettleError(options: { broadcast: boolean; reverted: boolean; authorizationUsed: boolean | null }): AfterSettleError {
  if (!options.broadcast || options.reverted) return "failed";
  if (options.authorizationUsed === true) return "settled";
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
  authorizationUsed: boolean;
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
  if (options.authorizationUsed) return { kind: "landed", id: row.id, txHash: row.tx_hash };
  // The token refuses the transfer after validBefore, so an unused authorization past it is void.
  if (options.nowSeconds > options.validBefore) return { kind: "expired", id: row.id };
  return { kind: "pending", id: row.id, txHash: row.tx_hash };
}

/** What the buyer is told while a transfer is sent but not confirmed. */
export function pendingMessage(txHash: string, header: "X-PAYMENT" | "PAYMENT-SIGNATURE"): string {
  return `settlement_pending: your payment was sent (transaction ${txHash}) but is not confirmed yet. Send the same request with the same ${header} header again in about a minute to get the result. Do not sign a new payment.`;
}
