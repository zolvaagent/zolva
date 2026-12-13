import { describe, expect, it } from "vitest";

import type { ApiCaller } from "../api-keys/keys";
import { microToUsd, runWithCredits, usdToMicro, type ChargeResult, type CreditsLedger } from "./credits";
import { PREMIUM_ENDPOINTS } from "./catalog";

/** An in-memory ledger that behaves like api_call_charge / api_call_refund. */
function memoryLedger(balanceMicro: number, options: { closed?: boolean } = {}) {
  const state = { balance: balanceMicro, calls: [] as { id: number; priceMicro: number; status: "charged" | "refunded"; endpoint: string }[] };
  const ledger: CreditsLedger = {
    async charge({ endpoint, priceMicro }): Promise<ChargeResult> {
      if (options.closed) return { ok: false, reason: "closed" };
      if (state.balance < priceMicro) return { ok: false, reason: "insufficient", leftMicro: state.balance };
      state.balance -= priceMicro;
      const id = state.calls.length + 1;
      state.calls.push({ id, priceMicro, status: "charged", endpoint });
      return { ok: true, callId: id, leftMicro: state.balance };
    },
    async refund(callId) {
      const call = state.calls.find((row) => row.id === callId);
      if (!call || call.status !== "charged") return;
      call.status = "refunded";
      state.balance += call.priceMicro;
    },
  };
  return { ledger, state };
}

const caller = (scopes: ApiCaller["scopes"] = ["premium"]): ApiCaller => ({ keyId: "key-1", owner: "0xowner", scopes });
const SIGNAL = { endpoint: "/api/x402/v1/signals/vol-trend", price: "0.01" };

describe("usdToMicro / microToUsd", () => {
  it("converts decimal prices exactly", () => {
    expect(usdToMicro("0.01")).toBe(10_000);
    expect(usdToMicro("0.015")).toBe(15_000);
    expect(usdToMicro("1")).toBe(1_000_000);
    expect(usdToMicro("12.000001")).toBe(12_000_001);
    expect(microToUsd(15_000)).toBe("0.015");
    expect(microToUsd(1_000_000)).toBe("1");
    expect(microToUsd(0)).toBe("0");
  });

  it("refuses anything that is not a plain decimal", () => {
    expect(() => usdToMicro("-1")).toThrow();
    expect(() => usdToMicro("0.0000001")).toThrow();
    expect(() => usdToMicro("1e-2")).toThrow();
  });

  it("every prepaid price is valid, positive and below the x402 price", () => {
    for (const endpoint of Object.values(PREMIUM_ENDPOINTS)) {
      expect(usdToMicro(endpoint.prepaid)).toBeGreaterThan(0);
      expect(usdToMicro(endpoint.prepaid)).toBeLessThan(usdToMicro(endpoint.price));
    }
  });
});

describe("runWithCredits", () => {
  it("charges the prepaid price and returns the body", async () => {
    const { ledger, state } = memoryLedger(50_000);
    const outcome = await runWithCredits(ledger, caller(), SIGNAL, async () => ({ hello: 1 }));
    expect(outcome).toEqual({ ok: true, body: { hello: 1 }, chargedMicro: 10_000, leftMicro: 40_000 });
    expect(state.calls).toEqual([{ id: 1, priceMicro: 10_000, status: "charged", endpoint: SIGNAL.endpoint }]);
  });

  it("needs the premium scope and charges nothing without it", async () => {
    const { ledger, state } = memoryLedger(50_000);
    let ran = false;
    const outcome = await runWithCredits(ledger, caller(["read:private", "compute"]), SIGNAL, async () => {
      ran = true;
      return {};
    });
    expect(outcome).toMatchObject({ ok: false, status: 403, code: "insufficient_scope" });
    expect(ran).toBe(false);
    expect(state.balance).toBe(50_000);
  });

  it("answers 402 out_of_credits with the balance when it is too small, without running the work", async () => {
    const { ledger, state } = memoryLedger(9_999);
    let ran = false;
    const outcome = await runWithCredits(ledger, caller(), SIGNAL, async () => {
      ran = true;
      return {};
    });
    expect(outcome).toMatchObject({ ok: false, status: 402, code: "out_of_credits" });
    if (!outcome.ok) expect(outcome.message).toContain("0.009999");
    expect(ran).toBe(false);
    expect(state.calls).toHaveLength(0);
  });

  it("refunds when the work fails", async () => {
    const { ledger, state } = memoryLedger(50_000);
    const outcome = await runWithCredits(ledger, caller(), SIGNAL, async () => {
      throw new Error("boom");
    });
    expect(outcome).toMatchObject({ ok: false, status: 500, code: "internal_error" });
    expect(state.balance).toBe(50_000);
    expect(state.calls[0].status).toBe("refunded");
  });

  it("answers 503 when the prepaid rail is closed (migration not applied)", async () => {
    const { ledger } = memoryLedger(50_000, { closed: true });
    const outcome = await runWithCredits(ledger, caller(), SIGNAL, async () => ({}));
    expect(outcome).toMatchObject({ ok: false, status: 503, code: "premium_closed" });
  });

  it("never spends the same cents twice across calls", async () => {
    const { ledger, state } = memoryLedger(25_000);
    const results = await Promise.all([1, 2, 3].map(() => runWithCredits(ledger, caller(), SIGNAL, async () => ({}))));
    expect(results.filter((result) => result.ok)).toHaveLength(2);
    expect(state.balance).toBe(5_000);
  });
});
