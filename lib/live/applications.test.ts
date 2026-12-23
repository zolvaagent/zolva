import { describe, expect, it } from "vitest";

import type { SupabaseClient } from "@supabase/supabase-js";

import { applicationMessage, parseApplication, submitApplication } from "./applications";

const valid = { residence: "de", notUsPerson: true, venue: "spot", capitalUsd: "150.456", contact: " @someone ", note: "", termsAccepted: true, riskAccepted: true };

describe("parseApplication", () => {
  it("accepts a complete form and cleans it", () => {
    expect(parseApplication(valid)).toEqual({
      ok: true,
      value: { residence: "DE", notUsPerson: true, venue: "spot", capitalUsd: 150.46, contact: "@someone", note: null, termsAccepted: true, riskAccepted: true },
    });
  });

  it("refuses the countries real money is not offered in, the same list as the live geo block", () => {
    for (const residence of ["US", "GB", "SG", "CN", "RU", "IR"]) expect(parseApplication({ ...valid, residence })).toMatchObject({ ok: false });
  });

  it("needs every box ticked", () => {
    expect(parseApplication({ ...valid, notUsPerson: false })).toMatchObject({ ok: false });
    expect(parseApplication({ ...valid, termsAccepted: "true" })).toMatchObject({ ok: false });
    expect(parseApplication({ ...valid, riskAccepted: undefined })).toMatchObject({ ok: false });
  });

  it("refuses an unknown venue, a bad country code and a capital under $10", () => {
    expect(parseApplication({ ...valid, venue: "options" })).toMatchObject({ ok: false });
    expect(parseApplication({ ...valid, residence: "Germany" })).toMatchObject({ ok: false });
    expect(parseApplication({ ...valid, capitalUsd: 5 })).toMatchObject({ ok: false });
    expect(parseApplication(null)).toMatchObject({ ok: false });
  });

  it("strips control characters and caps the free text", () => {
    const parsed = parseApplication({ ...valid, contact: "a\nb", note: "x".repeat(900) });
    expect(parsed.ok && parsed.value.contact).toBe("a b");
    expect(parsed.ok && parsed.value.note?.length).toBe(500);
  });
});

describe("applicationMessage", () => {
  it("says when the IP country differs from the declared one, and how to block the wallet", () => {
    const parsed = parseApplication(valid);
    if (!parsed.ok) throw new Error("expected a valid form");
    const text = applicationMessage("0xabc", parsed.value, "FR");
    expect(text).toContain("Lives in: DE (IP says FR)");
    expect(text).toContain("npm run live:reject -- 0xabc");
  });
});

describe("submitApplication", () => {
  const parsed = parseApplication(valid);
  if (!parsed.ok) throw new Error("expected a valid form");
  const input = parsed.value;

  /** A client that holds one wallet's current status and records what gets written. */
  function fakeDb(status: string | null) {
    const saved: Record<string, unknown>[] = [];
    const db = {
      from: (table: string) => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: status ? { status } : null, error: null }) }) }),
        upsert: async (row: Record<string, unknown>) => {
          saved.push({ table, ...row });
          return { error: null };
        },
        update: () => ({ eq: () => ({ is: async () => ({ error: null }) }) }),
      }),
    } as unknown as SupabaseClient;
    return { db, saved };
  }

  it("switches real money on at once, with what the wallet declared", async () => {
    for (const status of [null, "pending"]) {
      const { db, saved } = fakeDb(status);
      await submitApplication(db, "0xABC", input, "FR");
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ table: "live_applications", address: "0xabc", status: "approved", residence: "DE", not_us_person: true, ip_country: "FR" });
      expect(saved[0].decided_at).toBe(saved[0].terms_accepted_at);
    }
  });

  it("never lets the form undo a block or rewrite an approved wallet", async () => {
    for (const status of ["rejected", "approved"]) {
      const { db, saved } = fakeDb(status);
      await expect(submitApplication(db, "0xabc", input, null)).rejects.toThrow();
      expect(saved).toHaveLength(0);
    }
  });
});
