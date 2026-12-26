import { describe, expect, it } from "vitest";

import { afterSettleError, EXPIRY_MARGIN_SECONDS, pendingMessage, retryDecision, type PaymentRow } from "./settlement";

const PAYER = "0x00000000000000000000000000000000000000b1";
const PAY_TO = "0x00000000000000000000000000000000000000aa";
const TX = `0x${"ab".repeat(32)}`;
const NOW = 1_800_000_000;

const row = (overrides: Partial<PaymentRow> = {}): PaymentRow => ({ id: 7, status: "pending", tx_hash: TX, payer: PAYER, pay_to: PAY_TO, amount: "20000", endpoint: "/api/x402/v1/scan", ...overrides });
const retry = (overrides: Partial<Parameters<typeof retryDecision>[0]> = {}) =>
  retryDecision({ row: row(), payer: PAYER, payTo: PAY_TO, amount: "20000", endpoint: "/api/x402/v1/scan", validBefore: NOW + 60, nowSeconds: NOW, authorizationUsed: false, ...overrides });

describe("a settle that does not end cleanly", () => {
  it("takes nothing when the send was never attempted", () => {
    expect(afterSettleError({ sendAttempted: false, reverted: false, authorizationUsed: null })).toBe("failed");
  });

  it("lets the token decide when the send threw or its answer was lost", () => {
    expect(afterSettleError({ sendAttempted: true, reverted: false, authorizationUsed: true })).toBe("settled");
    expect(afterSettleError({ sendAttempted: true, reverted: false, authorizationUsed: false })).toBe("pending");
    expect(afterSettleError({ sendAttempted: true, reverted: false, authorizationUsed: null })).toBe("pending");
  });

  it("counts a revert as settled when someone else landed the same authorization first", () => {
    expect(afterSettleError({ sendAttempted: true, reverted: true, authorizationUsed: true })).toBe("settled");
  });

  it("fails a revert only on a definitely unused authorization; unreadable stays pending", () => {
    expect(afterSettleError({ sendAttempted: true, reverted: true, authorizationUsed: false })).toBe("failed");
    expect(afterSettleError({ sendAttempted: true, reverted: true, authorizationUsed: null })).toBe("pending");
  });
});

describe("the same payment sent again", () => {
  it("is a new payment when its nonce was never claimed", () => {
    expect(retry({ row: null })).toEqual({ kind: "new" });
  });

  it("delivers the call once the pending transfer landed", () => {
    expect(retry({ authorizationUsed: true })).toEqual({ kind: "landed", id: 7, txHash: TX });
  });

  it("is still pending while the authorization is unused and valid", () => {
    expect(retry()).toEqual({ kind: "pending", id: 7, txHash: TX });
  });

  it("is void only once definitely unused well past validBefore", () => {
    expect(retry({ nowSeconds: NOW + 60 + EXPIRY_MARGIN_SECONDS + 1 })).toEqual({ kind: "expired", id: 7 });
  });

  it("stays pending just after validBefore, since a lagging node may not show a transfer that landed", () => {
    expect(retry({ nowSeconds: NOW + 61 })).toEqual({ kind: "pending", id: 7, txHash: TX });
    expect(retry({ nowSeconds: NOW + 60 + EXPIRY_MARGIN_SECONDS })).toEqual({ kind: "pending", id: 7, txHash: TX });
  });

  it("stays pending when the token cannot be read, however late", () => {
    expect(retry({ authorizationUsed: null, nowSeconds: NOW + 86_400 })).toEqual({ kind: "pending", id: 7, txHash: TX });
  });

  it("is refused once settled, failed, or claimed by a call that has not sent anything yet", () => {
    expect(retry({ row: row({ status: "settled" }), authorizationUsed: true })).toEqual({ kind: "used" });
    expect(retry({ row: row({ status: "failed" }) })).toEqual({ kind: "used" });
    expect(retry({ row: row({ tx_hash: null }) })).toEqual({ kind: "used" });
  });

  it("is refused when anything differs from the pending payment", () => {
    expect(retry({ payer: "0x00000000000000000000000000000000000000b2", authorizationUsed: true })).toEqual({ kind: "used" });
    expect(retry({ endpoint: "/api/x402/v1/backtest", authorizationUsed: true })).toEqual({ kind: "used" });
    expect(retry({ amount: "30000", authorizationUsed: true })).toEqual({ kind: "used" });
  });

  it("tells the buyer to resend the same payment, never a new one", () => {
    const text = pendingMessage(TX, "X-PAYMENT");
    expect(text).toMatch(/^settlement_pending: /);
    expect(text).toContain(TX);
    expect(text).toContain("same X-PAYMENT header");
    expect(text).toContain("Do not sign a new payment");
  });
});
