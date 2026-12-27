import { recoverTypedDataAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";

import {
  authorizationTypedData,
  buildRequirements,
  checkPayment,
  checkPaymentTerms,
  claimNonce,
  decodePaymentHeader,
  decodePaymentSignature,
  encodeBase64Json,
  paymentRequiredBody,
  paymentRequiredHeader,
  pickPaymentHeader,
  requirementsV2,
  settlementHeader,
  usdgUnits,
  type Authorization,
  type PaymentPayload,
} from "./protocol";
import { pendingMessage, retryDecision } from "./settlement";

const PAY_TO = "0x00000000000000000000000000000000000000aa" as Hex;
const payer = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const NOW = 1_800_000_000;
const requirements = buildRequirements({ price: "0.005", resource: "https://zolvaagent.app/api/x402/v1/scan", description: "Scan", payTo: PAY_TO });

function authorization(overrides: Partial<Authorization> = {}): Authorization {
  return { from: payer.address, to: PAY_TO, value: "5000", validAfter: String(NOW - 10), validBefore: String(NOW + 120), nonce: `0x${"11".repeat(32)}`, ...overrides };
}

async function payment(overrides: Partial<Authorization> = {}, outer: Partial<PaymentPayload> = {}): Promise<PaymentPayload> {
  const auth = authorization(overrides);
  const signature = await payer.signTypedData(authorizationTypedData(auth));
  return { x402Version: 1, scheme: "exact", network: "robinhood", payload: { signature, authorization: auth }, ...outer };
}

const encode = (value: unknown) => btoa(JSON.stringify(value));

describe("usdgUnits", () => {
  it("turns a USDG price into 6 decimal base units", () => {
    expect(usdgUnits("0.005")).toBe("5000");
    expect(usdgUnits("0.03")).toBe("30000");
    expect(usdgUnits("12")).toBe("12000000");
  });

  it("refuses more than 6 decimals or junk", () => {
    expect(() => usdgUnits("0.0000001")).toThrow();
    expect(() => usdgUnits("-1")).toThrow();
  });
});

describe("buildRequirements", () => {
  it("prices in USDG on Robinhood Chain with the token's EIP-712 domain", () => {
    expect(requirements).toMatchObject({
      scheme: "exact",
      network: "robinhood",
      maxAmountRequired: "5000",
      asset: "0x5fc5360d0400a0fd4f2af552add042d716f1d168",
      payTo: PAY_TO,
      extra: { name: "Global Dollar", version: "1" },
    });
  });
});

describe("decodePaymentHeader", () => {
  it("reads a base64 exact payment", async () => {
    const value = await payment();
    expect(decodePaymentHeader(encode(value))).toEqual(value);
  });

  it("returns null for junk or a missing field", async () => {
    const value = await payment();
    expect(decodePaymentHeader("not base64 json")).toBeNull();
    expect(decodePaymentHeader(encode({ ...value, payload: { ...value.payload, signature: "nope" } }))).toBeNull();
    expect(decodePaymentHeader(encode({ ...value, payload: { ...value.payload, authorization: { ...value.payload.authorization, nonce: "0x12" } } }))).toBeNull();
    expect(decodePaymentHeader(encode({ ...value, payload: { ...value.payload, authorization: { ...value.payload.authorization, value: "-5" } } }))).toBeNull();
  });
});

describe("checkPayment", () => {
  it("passes an exact payment of the price to Zolva", async () => {
    expect(checkPayment(await payment(), requirements, NOW)).toBeNull();
    expect(checkPayment(await payment({}, { network: "eip155:4663" }), requirements, NOW)).toBeNull();
  });

  it("refuses the wrong recipient, amount, network or scheme", async () => {
    expect(checkPayment(await payment({ to: "0x00000000000000000000000000000000000000bb" }), requirements, NOW)).toMatch(/not to Zolva/);
    expect(checkPayment(await payment({ value: "4999" }), requirements, NOW)).toMatch(/below the price/);
    expect(checkPayment(await payment({ value: "5001" }), requirements, NOW)).toMatch(/above the price/);
    expect(checkPayment(await payment({}, { network: "base" }), requirements, NOW)).toMatch(/Network/);
    expect(checkPayment(await payment({}, { scheme: "upto" }), requirements, NOW)).toMatch(/exact/);
    expect(checkPayment(await payment({}, { x402Version: 2 }), requirements, NOW)).toMatch(/x402Version/);
  });

  it("refuses payments outside their time window", async () => {
    expect(checkPayment(await payment({ validAfter: String(NOW + 30) }), requirements, NOW)).toMatch(/not valid yet/);
    expect(checkPayment(await payment({ validBefore: String(NOW + 3) }), requirements, NOW)).toMatch(/expired/);
    expect(checkPayment(await payment({ validBefore: String(NOW + 3600) }), requirements, NOW)).toMatch(/expire within/);
  });

  it("checks the terms without the time window, for a retry of a pending transfer", async () => {
    expect(checkPaymentTerms(await payment({ validBefore: String(NOW - 600) }), requirements)).toBeNull();
    expect(checkPaymentTerms(await payment({ value: "5001" }), requirements)).toMatch(/above the price/);
  });
});

describe("authorizationTypedData", () => {
  it("recovers the payer from a signed authorization, and not from a changed one", async () => {
    const value = await payment();
    const typed = authorizationTypedData(value.payload.authorization);
    expect(await recoverTypedDataAddress({ ...typed, signature: value.payload.signature })).toBe(payer.address);
    const changed = authorizationTypedData({ ...value.payload.authorization, value: "9000000" });
    expect(await recoverTypedDataAddress({ ...changed, signature: value.payload.signature })).not.toBe(payer.address);
  });
});

describe("settlementHeader", () => {
  it("is base64 JSON with the transaction", () => {
    const hash = `0x${"ab".repeat(32)}` as Hex;
    expect(JSON.parse(atob(settlementHeader({ success: true, transaction: hash, payer: payer.address })))).toEqual({ success: true, transaction: hash, network: "robinhood", payer: payer.address });
  });

  it("says settlement_pending with the transaction when the transfer was sent but not confirmed", () => {
    const hash = `0x${"ab".repeat(32)}` as Hex;
    expect(JSON.parse(atob(settlementHeader({ success: false, errorReason: "settlement_pending", transaction: hash, payer: payer.address })))).toEqual({
      success: false,
      errorReason: "settlement_pending",
      transaction: hash,
      network: "robinhood",
      payer: payer.address,
    });
  });
});

// The x402 v2 HTTP transport spec's own examples (coinbase/x402 specs/transports-v2/http.md), Base Sepolia USDC.
const SPEC_PAYMENT_SIGNATURE = "eyJ4NDAyVmVyc2lvbiI6MiwicmVzb3VyY2UiOnsidXJsIjoiaHR0cHM6Ly9hcGkuZXhhbXBsZS5jb20vcHJlbWl1bS1kYXRhIiwiZGVzY3JpcHRpb24iOiJBY2Nlc3MgdG8gcHJlbWl1bSBtYXJrZXQgZGF0YSIsIm1pbWVUeXBlIjoiYXBwbGljYXRpb24vanNvbiJ9LCJhY2NlcHRlZCI6eyJzY2hlbWUiOiJleGFjdCIsIm5ldHdvcmsiOiJlaXAxNTU6ODQ1MzIiLCJhbW91bnQiOiIxMDAwMCIsImFzc2V0IjoiMHgwMzZDYkQ1Mzg0MmM1NDI2NjM0ZTc5Mjk1NDFlQzIzMThmM2RDRjdlIiwicGF5VG8iOiIweDIwOTY5M0JjNmFmYzBDNTMyOGJBMzZGYUYwM0M1MTRFRjMxMjI4N0MiLCJtYXhUaW1lb3V0U2Vjb25kcyI6NjAsImV4dHJhIjp7Im5hbWUiOiJVU0RDIiwidmVyc2lvbiI6IjIifX0sInBheWxvYWQiOnsic2lnbmF0dXJlIjoiMHgyZDZhNzU4OGQ2YWNjYTUwNWNiZjBkOWE0YTIyN2UwYzUyYzZjMzQwMDhjOGU4OTg2YTEyODMyNTk3NjQxNzM2MDhhMmNlNjQ5NjY0MmUzNzdkNmRhOGRiYmY1ODM2ZTliZDE1MDkyZjllY2FiMDVkZWQzZDYyOTNhZjE0OGI1NzFjIiwiYXV0aG9yaXphdGlvbiI6eyJmcm9tIjoiMHg4NTdiMDY1MTlFOTFlM0E1NDUzODc5MWJEYmIwRTIyMzczZTM2YjY2IiwidG8iOiIweDIwOTY5M0JjNmFmYzBDNTMyOGJBMzZGYUYwM0M1MTRFRjMxMjI4N0MiLCJ2YWx1ZSI6IjEwMDAwIiwidmFsaWRBZnRlciI6IjE3NDA2NzIwODkiLCJ2YWxpZEJlZm9yZSI6IjE3NDA2NzIxNTQiLCJub25jZSI6IjB4ZjM3NDY2MTNjMmQ5MjBiNWZkYWJjMDg1NmYyYWViMmQ0Zjg4ZWU2MDM3YjhjYzVkMDRhNzFhNDQ2MmYxMzQ4MCJ9fX0=";
const SPEC_PAYMENT_REQUIRED = "eyJ4NDAyVmVyc2lvbiI6MiwiZXJyb3IiOiJQQVlNRU5ULVNJR05BVFVSRSBoZWFkZXIgaXMgcmVxdWlyZWQiLCJyZXNvdXJjZSI6eyJ1cmwiOiJodHRwczovL2FwaS5leGFtcGxlLmNvbS9wcmVtaXVtLWRhdGEiLCJkZXNjcmlwdGlvbiI6IkFjY2VzcyB0byBwcmVtaXVtIG1hcmtldCBkYXRhIiwibWltZVR5cGUiOiJhcHBsaWNhdGlvbi9qc29uIn0sImFjY2VwdHMiOlt7InNjaGVtZSI6ImV4YWN0IiwibmV0d29yayI6ImVpcDE1NTo4NDUzMiIsImFtb3VudCI6IjEwMDAwIiwiYXNzZXQiOiIweDAzNkNiRDUzODQyYzU0MjY2MzRlNzkyOTU0MWVDMjMxOGYzZENGN2UiLCJwYXlUbyI6IjB4MjA5NjkzQmM2YWZjMEM1MzI4YkEzNkZhRjAzQzUxNEVGMzEyMjg3QyIsIm1heFRpbWVvdXRTZWNvbmRzIjo2MCwiZXh0cmEiOnsibmFtZSI6IlVTREMiLCJ2ZXJzaW9uIjoiMiJ9fV19";

/** A v2 PAYMENT-SIGNATURE as a buyer builds it from our PAYMENT-REQUIRED header. */
async function paymentV2(overrides: Partial<Authorization> = {}, accepted: Record<string, unknown> = {}): Promise<string> {
  const offer = JSON.parse(atob(paymentRequiredHeader(requirements)));
  const auth = authorization(overrides);
  const signature = await payer.signTypedData(authorizationTypedData(auth));
  return encodeBase64Json({ x402Version: 2, resource: offer.resource, accepted: { ...offer.accepts[0], ...accepted }, payload: { signature, authorization: auth } });
}

describe("x402 v2", () => {
  it("reads the spec's example PAYMENT-SIGNATURE, and refuses it for its network and asset", () => {
    const payment = decodePaymentSignature(SPEC_PAYMENT_SIGNATURE);
    expect(payment).not.toBeNull();
    expect(payment?.x402Version).toBe(2);
    expect(payment?.network).toBe("eip155:84532");
    expect(payment?.accepted?.amount).toBe("10000");
    expect(payment?.payload.authorization.value).toBe("10000");
    expect(checkPaymentTerms(payment as PaymentPayload, requirements, 2)).toMatch(/Network must be eip155:4663/);
  });

  it("offers the same shape as the spec's example PAYMENT-REQUIRED, priced in USDG on eip155:4663", () => {
    const spec = JSON.parse(atob(SPEC_PAYMENT_REQUIRED));
    const ours = JSON.parse(atob(paymentRequiredHeader(requirements)));
    expect(Object.keys(ours).sort()).toEqual(Object.keys(spec).sort());
    expect(Object.keys(ours.accepts[0]).sort()).toEqual(Object.keys(spec.accepts[0]).sort());
    expect(ours).toMatchObject({ x402Version: 2, error: "PAYMENT-SIGNATURE header is required", resource: { url: requirements.resource } });
    expect(ours.accepts).toEqual([
      { scheme: "exact", network: "eip155:4663", amount: "5000", asset: requirements.asset, payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { name: "Global Dollar", version: "1" } },
    ]);
    expect(requirementsV2(requirements).amount).toBe(requirements.maxAmountRequired);
  });

  it("leaves the v1 body as it was", () => {
    expect(paymentRequiredBody(requirements)).toEqual({ x402Version: 1, error: "X-PAYMENT header is required", accepts: [requirements] });
  });

  it("passes a v2 payment built from our header", async () => {
    const payment = decodePaymentSignature(await paymentV2());
    expect(payment).not.toBeNull();
    expect(checkPayment(payment as PaymentPayload, requirements, NOW, 2)).toBeNull();
    expect(decodePaymentSignature(await paymentV2({}, { extra: { name: "Global Dollar", version: "1", assetTransferMethod: "eip3009" } }))).not.toBeNull();
  });

  it("refuses an accepted entry that is not ours, and other transfer methods", async () => {
    const check = async (accepted: Record<string, unknown>, overrides: Partial<Authorization> = {}) => checkPayment(decodePaymentSignature(await paymentV2(overrides, accepted)) as PaymentPayload, requirements, NOW, 2);
    expect(await check({ extra: { name: "Global Dollar", version: "1", assetTransferMethod: "permit2" } })).toMatch(/eip3009/);
    expect(await check({ amount: "4000" })).toMatch(/not the price/);
    expect(await check({ payTo: "0x00000000000000000000000000000000000000bb" })).toMatch(/not to Zolva/);
    expect(await check({ asset: "0x00000000000000000000000000000000000000cc" })).toMatch(/not USDG/);
    expect(await check({ network: "robinhood" })).toMatch(/eip155:4663/);
    // The signed value is checked against our price even when accepted says the right amount.
    expect(await check({}, { value: "5001" })).toMatch(/above the price/);
  });

  it("never mixes the versions: a v2 payment is not v1, and a v1 payment is not v2", async () => {
    const v2 = decodePaymentSignature(await paymentV2()) as PaymentPayload;
    expect(checkPaymentTerms(v2, requirements, 1)).toMatch(/x402Version must be 1/);
    const v1 = await payment({}, { network: "eip155:4663" });
    expect(checkPaymentTerms(v1, requirements, 2)).toMatch(/x402Version must be 2/);
    expect(decodePaymentSignature(encode(v1))).toBeNull();
  });

  it("picks the payment header, and refuses both at once", () => {
    const headers = (values: Record<string, string>) => (name: string) => values[name] ?? null;
    expect(pickPaymentHeader(headers({}))).toEqual({ version: null });
    expect(pickPaymentHeader(headers({ "x-payment": "a" }))).toEqual({ version: 1, header: "a" });
    expect(pickPaymentHeader(headers({ "payment-signature": "b" }))).toEqual({ version: 2, header: "b" });
    expect(pickPaymentHeader(headers({ "x-payment": "a", "payment-signature": "b" }))).toEqual({ error: expect.stringMatching(/different payments/) });
  });

  it("reads the same value in both headers as v2, the way some v2 clients send it", async () => {
    const headers = (values: Record<string, string>) => (name: string) => values[name] ?? null;
    const v2 = await paymentV2();
    const picked = pickPaymentHeader(headers({ "x-payment": v2, "payment-signature": v2 }));
    expect(picked).toEqual({ version: 2, header: v2 });
    const payment = decodePaymentSignature((picked as { header: string }).header);
    expect(checkPayment(payment as PaymentPayload, requirements, NOW, 2)).toBeNull();
    // Answered in v2 form, as for PAYMENT-SIGNATURE alone.
    expect(JSON.parse(atob(settlementHeader({ success: true, transaction: `0x${"ab".repeat(32)}` as Hex, payer: payer.address }, 2))).network).toBe("eip155:4663");
  });

  it("refuses an identical v1 payload in both headers before anything is checked on chain", async () => {
    const headers = (values: Record<string, string>) => (name: string) => values[name] ?? null;
    const v1 = encode(await payment({}, { network: "eip155:4663" }));
    const picked = pickPaymentHeader(headers({ "x-payment": v1, "payment-signature": v1 }));
    expect(picked).toEqual({ version: 2, header: v1 });
    // Read as v2, a v1 payload has no accepted entry: malformed, 400, never claimed or charged.
    expect(decodePaymentSignature((picked as { header: string }).header)).toBeNull();
  });

  it("answers in v2 form: network eip155:4663, and settlement_pending with the transaction", () => {
    const hash = `0x${"ab".repeat(32)}` as Hex;
    expect(JSON.parse(atob(settlementHeader({ success: true, transaction: hash, payer: payer.address }, 2)))).toEqual({ success: true, transaction: hash, network: "eip155:4663", payer: payer.address });
    expect(JSON.parse(atob(settlementHeader({ success: false, errorReason: "settlement_pending", transaction: hash, payer: payer.address }, 2)))).toMatchObject({ success: false, errorReason: "settlement_pending", transaction: hash });
    expect(pendingMessage(hash, "PAYMENT-SIGNATURE")).toContain("same PAYMENT-SIGNATURE header");
  });
});

describe("one authorization, two versions", () => {
  const PENDING_TX = `0x${"cd".repeat(32)}`;

  it("claims the same nonce whichever header carries it", async () => {
    const auth = { nonce: `0x${"AB".repeat(32)}` as Hex };
    const v1 = await payment(auth);
    const v2 = decodePaymentSignature(await paymentV2(auth)) as PaymentPayload;
    expect(claimNonce(v1)).toBe(claimNonce(v2));
    expect(claimNonce(v1)).toBe(`0x${"ab".repeat(32)}`);
  });

  it("pays once: sent as v1 and then as v2, or both at once, the second meets the first claim", async () => {
    // x402_payments.nonce is unique: an in-memory stand-in for the insert in claimPayment.
    const claimed = new Set<string>();
    const claim = (p: PaymentPayload) => (claimed.has(claimNonce(p)) ? "already used" : (claimed.add(claimNonce(p)), "claimed"));
    const v1 = await payment();
    const v2 = decodePaymentSignature(await paymentV2()) as PaymentPayload;
    expect([claim(v1), claim(v2)]).toEqual(["claimed", "already used"]);
    claimed.clear();
    expect(await Promise.all([v2, v1].map(async (p) => claim(p)))).toEqual(["claimed", "already used"]);
  });

  it("does not let a settled payment be picked up again in the other version", () => {
    const settled = { id: 1, status: "settled", tx_hash: PENDING_TX, payer: payer.address, pay_to: PAY_TO, amount: "5000", endpoint: "/api/x402/v1/scan" };
    for (const authorizationUsed of [true, false]) {
      expect(retryDecision({ row: settled, payer: payer.address, payTo: PAY_TO, amount: "5000", endpoint: "/api/x402/v1/scan", validBefore: NOW + 60, nowSeconds: NOW, authorizationUsed })).toEqual({ kind: "used" });
    }
  });

  it("lets a pending transfer sent as v1 be picked up by the same authorization sent as v2", () => {
    const pending = { id: 2, status: "pending", tx_hash: PENDING_TX, payer: payer.address.toLowerCase(), pay_to: PAY_TO, amount: "5000", endpoint: "/api/x402/v1/scan" };
    expect(retryDecision({ row: pending, payer: payer.address, payTo: PAY_TO, amount: "5000", endpoint: "/api/x402/v1/scan", validBefore: NOW + 60, nowSeconds: NOW, authorizationUsed: true })).toEqual({ kind: "landed", id: 2, txHash: PENDING_TX });
  });
});
